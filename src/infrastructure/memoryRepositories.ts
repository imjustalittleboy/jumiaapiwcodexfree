import type { LedgerEntry } from "../domain/ledger.js";
import type { Order } from "../domain/order.js";
import type {
  IdempotencyRecord,
  IdempotencyStore,
  CancellationRecord,
  CancellationRepository,
  LedgerRepository,
  OrderRepository,
  OutboxEvent,
  OutboxRepository,
  ReturnRecord,
  ReturnRepository,
} from "../application/ports.js";

export class InMemoryOrderRepository implements OrderRepository {
  private readonly orders = new Map<string, Order>();

  constructor(seedOrders: Order[] = []) {
    for (const order of seedOrders) {
      this.orders.set(order.orderId, structuredClone(order));
    }
  }

  async getById(orderId: string): Promise<Order | undefined> {
    const order = this.orders.get(orderId);
    return order ? structuredClone(order) : undefined;
  }

  async save(order: Order): Promise<void> {
    this.orders.set(order.orderId, structuredClone(order));
  }

  async list(): Promise<Order[]> {
    return Array.from(this.orders.values()).map((order) => structuredClone(order));
  }
}

export class InMemoryLedgerRepository implements LedgerRepository {
  private readonly entries: LedgerEntry[] = [];

  async append(entries: LedgerEntry[]): Promise<void> {
    this.entries.push(...structuredClone(entries));
  }

  async listByOrder(orderId: string): Promise<LedgerEntry[]> {
    return structuredClone(this.entries.filter((entry) => entry.orderId === orderId));
  }
}

export class InMemoryReturnRepository implements ReturnRepository {
  private readonly records = new Map<string, ReturnRecord>();

  async save(record: ReturnRecord): Promise<void> {
    this.records.set(record.returnId, structuredClone(record));
  }

  async getById(returnId: string): Promise<ReturnRecord | undefined> {
    const record = this.records.get(returnId);
    return record ? structuredClone(record) : undefined;
  }

  async listByOrder(orderId: string): Promise<ReturnRecord[]> {
    return structuredClone(Array.from(this.records.values()).filter((record) => record.orderId === orderId));
  }
}

export class InMemoryCancellationRepository implements CancellationRepository {
  private readonly records = new Map<string, CancellationRecord>();

  async save(record: CancellationRecord): Promise<void> {
    this.records.set(record.cancellationId, structuredClone(record));
  }

  async getById(cancellationId: string): Promise<CancellationRecord | undefined> {
    const record = this.records.get(cancellationId);
    return record ? structuredClone(record) : undefined;
  }

  async listByOrder(orderId: string): Promise<CancellationRecord[]> {
    return structuredClone(Array.from(this.records.values()).filter((record) => record.orderId === orderId));
  }
}

export class InMemoryOutboxRepository implements OutboxRepository {
  private readonly events: OutboxEvent[] = [];

  async append(event: OutboxEvent): Promise<void> {
    this.events.push(structuredClone(event));
  }

  async listPending(): Promise<OutboxEvent[]> {
    return structuredClone(this.events.filter((event) => !event.processedAt));
  }
}

export class InMemoryIdempotencyStore implements IdempotencyStore {
  private readonly records = new Map<string, IdempotencyRecord>();

  async get<T>(key: string): Promise<IdempotencyRecord<T> | undefined> {
    const record = this.records.get(key);
    return record ? (structuredClone(record) as IdempotencyRecord<T>) : undefined;
  }

  async save<T>(record: IdempotencyRecord<T>): Promise<void> {
    this.records.set(record.key, structuredClone(record) as IdempotencyRecord);
  }
}
