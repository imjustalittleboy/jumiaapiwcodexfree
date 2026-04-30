import type { LedgerEntry } from "../domain/ledger.js";
import type { Order } from "../domain/order.js";
import type { CancellationRefundQuote } from "../domain/cancellationCalculator.js";
import type { ReturnRefundQuote } from "../domain/refundCalculator.js";

export interface IdempotencyRecord<T = unknown> {
  key: string;
  payloadHash: string;
  response: T;
  createdAt: string;
}

export interface IdempotencyStore {
  get<T>(key: string): Promise<IdempotencyRecord<T> | undefined>;
  save<T>(record: IdempotencyRecord<T>): Promise<void>;
}

export interface OrderRepository {
  getById(orderId: string): Promise<Order | undefined>;
  save(order: Order): Promise<void>;
  list(): Promise<Order[]>;
}

export interface ReturnRecord {
  returnId: string;
  orderId: string;
  status: "REFUND_PENDING" | "REFUNDED" | "REJECTED";
  quote: ReturnRefundQuote;
  createdAt: string;
}

export interface ReturnRepository {
  save(record: ReturnRecord): Promise<void>;
  getById(returnId: string): Promise<ReturnRecord | undefined>;
  listByOrder(orderId: string): Promise<ReturnRecord[]>;
}

export interface CancellationRecord {
  cancellationId: string;
  orderId: string;
  status: "CANCELLED" | "PARTIAL_CANCELLATION_ACCEPTED";
  reason: string;
  quote: CancellationRefundQuote;
  createdAt: string;
}

export interface CancellationRepository {
  save(record: CancellationRecord): Promise<void>;
  getById(cancellationId: string): Promise<CancellationRecord | undefined>;
  listByOrder(orderId: string): Promise<CancellationRecord[]>;
}

export interface LedgerRepository {
  append(entries: LedgerEntry[]): Promise<void>;
  listByOrder(orderId: string): Promise<LedgerEntry[]>;
}

export interface OutboxEvent {
  eventId: string;
  aggregateType: string;
  aggregateId: string;
  type: string;
  payload: unknown;
  processedAt?: string;
  createdAt: string;
}

export interface OutboxRepository {
  append(event: OutboxEvent): Promise<void>;
  listPending(): Promise<OutboxEvent[]>;
}
