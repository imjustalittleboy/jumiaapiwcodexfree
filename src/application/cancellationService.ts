import { buildCancellationLedgerEntries } from "../domain/ledger.js";
import { quoteCancellationRefund, type CancellationRefundQuote } from "../domain/cancellationCalculator.js";
import type { CancellationLineRequest } from "../domain/order.js";
import { conflict, notFound } from "../domain/errors.js";
import { assertCanCancel, deriveOrderStatusAfterCancellation } from "../domain/stateMachine.js";
import { stablePayloadHash } from "./hash.js";
import { KeyedMutex } from "./mutex.js";
import type {
  CancellationRepository,
  IdempotencyStore,
  LedgerRepository,
  OrderRepository,
  OutboxRepository,
} from "./ports.js";

export interface CancelOrderCommand {
  orderId: string;
  idempotencyKey: string;
  lines?: CancellationLineRequest[];
  reason: string;
}

export interface CancellationResponse {
  cancellationId: string;
  orderId: string;
  status: "CANCELLED" | "PARTIAL_CANCELLATION_ACCEPTED";
  quote: CancellationRefundQuote;
  createdAt: string;
}

export class CancellationService {
  constructor(
    private readonly orders: OrderRepository,
    private readonly cancellations: CancellationRepository,
    private readonly ledger: LedgerRepository,
    private readonly outbox: OutboxRepository,
    private readonly idempotency: IdempotencyStore,
    private readonly mutex = new KeyedMutex(),
  ) {}

  async cancel(command: CancelOrderCommand): Promise<CancellationResponse> {
    return this.mutex.runExclusive(`order:${command.orderId}`, () => this.cancelUnsafe(command));
  }

  private async cancelUnsafe(command: CancelOrderCommand): Promise<CancellationResponse> {
    const payloadHash = stablePayloadHash({ orderId: command.orderId, reason: command.reason, lines: command.lines });
    const previous = await this.idempotency.get<CancellationResponse>(command.idempotencyKey);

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

    assertCanCancel(order);

    const lines = command.lines ?? order.items
      .map((item) => ({
        lineItemId: item.lineItemId,
        quantity: item.quantity - item.cancelledQuantity - item.returnedQuantity,
        reason: command.reason,
      }))
      .filter((line) => line.quantity > 0);
    const quote = quoteCancellationRefund(order, lines);

    for (const request of lines) {
      const item = order.items.find((candidate) => candidate.lineItemId === request.lineItemId);
      if (!item) {
        throw notFound("LINE_ITEM_NOT_FOUND", `Line item ${request.lineItemId} was not found`);
      }

      item.cancelledQuantity += request.quantity;
    }

    order.status = deriveOrderStatusAfterCancellation(order);

    const now = new Date().toISOString();
    const response: CancellationResponse = {
      cancellationId: crypto.randomUUID(),
      orderId: order.orderId,
      status: order.status === "CANCELLED" ? "CANCELLED" : "PARTIAL_CANCELLATION_ACCEPTED",
      quote,
      createdAt: now,
    };
    const ledgerEntries = buildCancellationLedgerEntries({
      transactionId: response.cancellationId,
      orderId: order.orderId,
      quote,
      now,
    });

    await this.orders.save(order);
    await this.cancellations.save({
      ...response,
      reason: command.reason,
    });
    await this.ledger.append(ledgerEntries);
    await this.outbox.append({
      eventId: crypto.randomUUID(),
      aggregateType: "order",
      aggregateId: order.orderId,
      type: "order.cancellation_requested",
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
