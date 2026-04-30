import { describe, expect, it } from "vitest";
import { ReturnService } from "../src/application/returnService.js";
import {
  InMemoryIdempotencyStore,
  InMemoryLedgerRepository,
  InMemoryOrderRepository,
  InMemoryOutboxRepository,
  InMemoryReturnRepository,
} from "../src/infrastructure/memoryRepositories.js";
import { seedOrders } from "../src/infrastructure/seed.js";

describe("ReturnService", () => {
  it("is idempotent for matching retry payloads", async () => {
    const orders = new InMemoryOrderRepository(seedOrders);
    const ledger = new InMemoryLedgerRepository();
    const outbox = new InMemoryOutboxRepository();
    const returns = new InMemoryReturnRepository();
    const service = new ReturnService(orders, returns, ledger, outbox, new InMemoryIdempotencyStore());

    const command = {
      orderId: "ord_demo_001",
      idempotencyKey: "idem_return_001",
      lines: [{ lineItemId: "li_headphones", quantity: 1, reason: "Changed mind" }],
    };

    const first = await service.createReturn(command);
    const second = await service.createReturn(command);

    expect(second).toEqual(first);
    expect(await ledger.listByOrder("ord_demo_001")).toHaveLength(5);
    expect(await outbox.listPending()).toHaveLength(1);
  });

  it("rejects idempotency key reuse with a different payload", async () => {
    const service = new ReturnService(
      new InMemoryOrderRepository(seedOrders),
      new InMemoryReturnRepository(),
      new InMemoryLedgerRepository(),
      new InMemoryOutboxRepository(),
      new InMemoryIdempotencyStore(),
    );

    await service.createReturn({
      orderId: "ord_demo_001",
      idempotencyKey: "idem_return_002",
      lines: [{ lineItemId: "li_headphones", quantity: 1, reason: "Changed mind" }],
    });

    await expect(
      service.createReturn({
        orderId: "ord_demo_001",
        idempotencyKey: "idem_return_002",
        lines: [{ lineItemId: "li_charger", quantity: 1, reason: "Changed mind" }],
      }),
    ).rejects.toThrow("different payload");
  });
});
