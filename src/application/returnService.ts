import { buildReturnLedgerEntries } from "../domain/ledger.js";
import { conflict, notFound } from "../domain/errors.js";
import type { ReturnLineRequest } from "../domain/order.js";
import { quoteReturnRefund, type ReturnRefundQuote } from "../domain/refundCalculator.js";
import { deriveOrderStatusAfterReturn, assertCanReturn } from "../domain/stateMachine.js";
import { stablePayloadHash } from "./hash.js";
import { KeyedMutex } from "./mutex.js";
import type { IdempotencyStore, LedgerRepository, OrderRepository, OutboxRepository, ReturnRepository } from "./ports.js";

export interface CreateReturnCommand {
  orderId: string;
  idempotencyKey: string;
  lines: ReturnLineRequest[];
}

export interface ReturnResponse {
  returnId: string;
  orderId: string;
  status: "REFUND_PENDING";
  quote: ReturnRefundQuote;
  createdAt: string;
}

export class ReturnService {
  constructor(
    private readonly orders: OrderRepository,
    private readonly returns: ReturnRepository,
    private readonly ledger: LedgerRepository,
    private readonly outbox: OutboxRepository,
    private readonly idempotency: IdempotencyStore,
    private readonly mutex = new KeyedMutex(),
  ) {}

  async createReturn(command: CreateReturnCommand): Promise<ReturnResponse> {
    return this.mutex.runExclusive(`order:${command.orderId}`, () => this.createReturnUnsafe(command));
  }

  private async createReturnUnsafe(command: CreateReturnCommand): Promise<ReturnResponse> {
    const payloadHash = stablePayloadHash({ orderId: command.orderId, lines: command.lines });
    const previous = await this.idempotency.get<ReturnResponse>(command.idempotencyKey);

    if (previous) {
      if (previous.payloadHash !== payloadHash) {
        throw conflict("IDEMPOTENCY_PAYLOAD_MISMATCH", "Idempotency key was reused with a different payload");
      }

      return previous.response;
    }

    const order = await this.orders.getById(command.orderId);
    if (!order) {
      throw notFound("ORDER_NOT_FOUND", `Order ${command.orderId} was not found`);
    }

    assertCanReturn(order);

    const now = new Date().toISOString();
    const returnId = crypto.randomUUID();
    const quote = quoteReturnRefund(order, command.lines);
    const response: ReturnResponse = {
      returnId,
      orderId: order.orderId,
      status: "REFUND_PENDING",
      quote,
      createdAt: now,
    };

    for (const request of command.lines) {
      const item = order.items.find((candidate) => candidate.lineItemId === request.lineItemId);
      if (item) {
        item.returnedQuantity += request.quantity;
      }
    }

    order.status = deriveOrderStatusAfterReturn(order);

    const ledgerEntries = buildReturnLedgerEntries({
      transactionId: returnId,
      orderId: order.orderId,
      quote,
      now,
    });

    await this.orders.save(order);
    await this.returns.save(response);
    await this.ledger.append(ledgerEntries);
    await this.outbox.append({
      eventId: crypto.randomUUID(),
      aggregateType: "return",
      aggregateId: returnId,
      type: "return.refund_requested",
      payload: response,
      createdAt: now,
    });
    await this.idempotency.save({
      key: command.idempotencyKey,
      payloadHash,
      response,
      createdAt: now,
    });

    return response;
  }
}
