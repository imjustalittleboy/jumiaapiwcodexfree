import { describe, expect, it } from "vitest";
import { CancellationService } from "../src/application/cancellationService.js";
import { ReturnService } from "../src/application/returnService.js";
import { assertBalanced } from "../src/domain/ledger.js";
import { quoteReturnRefund } from "../src/domain/refundCalculator.js";
import type { Order } from "../src/domain/order.js";
import {
  InMemoryCancellationRepository,
  InMemoryIdempotencyStore,
  InMemoryLedgerRepository,
  InMemoryOrderRepository,
  InMemoryOutboxRepository,
  InMemoryReturnRepository,
} from "../src/infrastructure/memoryRepositories.js";
import { seedOrders } from "../src/infrastructure/seed.js";

describe("realistic return and cancellation simulations", () => {
  it("rejects duplicate return lines in a single payload", () => {
    const order = structuredClone(seedOrders[0]);

    expect(() =>
      quoteReturnRefund(order, [
        { lineItemId: "li_charger", quantity: 1, reason: "Wrong item" },
        { lineItemId: "li_charger", quantity: 1, reason: "Duplicate line" },
      ]),
    ).toThrow("duplicate line item");
  });

  it("prevents over-returning across multiple accepted partial returns", async () => {
    const orders = new InMemoryOrderRepository(seedOrders);
    const service = new ReturnService(
      orders,
      new InMemoryReturnRepository(),
      new InMemoryLedgerRepository(),
      new InMemoryOutboxRepository(),
      new InMemoryIdempotencyStore(),
    );

    await service.createReturn({
      orderId: "ord_demo_001",
      idempotencyKey: "partial-1",
      lines: [{ lineItemId: "li_phone_case", quantity: 1, reason: "Damaged" }],
    });

    await service.createReturn({
      orderId: "ord_demo_001",
      idempotencyKey: "partial-2",
      lines: [{ lineItemId: "li_phone_case", quantity: 1, reason: "Damaged" }],
    });

    await expect(
      service.createReturn({
        orderId: "ord_demo_001",
        idempotencyKey: "partial-3",
        lines: [{ lineItemId: "li_phone_case", quantity: 1, reason: "Extra attempt" }],
      }),
    ).rejects.toThrow("exceeds returnable quantity");
  });

  it("serializes concurrent retries so one idempotent return produces one ledger transaction", async () => {
    const orders = new InMemoryOrderRepository(seedOrders);
    const ledger = new InMemoryLedgerRepository();
    const outbox = new InMemoryOutboxRepository();
    const service = new ReturnService(
      orders,
      new InMemoryReturnRepository(),
      ledger,
      outbox,
      new InMemoryIdempotencyStore(),
    );
    const command = {
      orderId: "ord_demo_001",
      idempotencyKey: "concurrent-idem",
      lines: [{ lineItemId: "li_headphones", quantity: 1, reason: "Changed mind" }],
    };

    const [first, second, third] = await Promise.all([
      service.createReturn(command),
      service.createReturn(command),
      service.createReturn(command),
    ]);

    expect(first).toEqual(second);
    expect(second).toEqual(third);
    expect(await ledger.listByOrder("ord_demo_001")).toHaveLength(5);
    expect(await outbox.listPending()).toHaveLength(1);
  });

  it("rejects a return for an order that is not delivered", async () => {
    const service = new ReturnService(
      new InMemoryOrderRepository(seedOrders),
      new InMemoryReturnRepository(),
      new InMemoryLedgerRepository(),
      new InMemoryOutboxRepository(),
      new InMemoryIdempotencyStore(),
    );

    await expect(
      service.createReturn({
        orderId: "ord_cancel_001",
        idempotencyKey: "not-delivered",
        lines: [{ lineItemId: "li_sneakers", quantity: 1, reason: "Trying early" }],
      }),
    ).rejects.toThrow("cannot be returned");
  });

  it("creates balanced ledger entries when cancelling a captured order", async () => {
    const ledger = new InMemoryLedgerRepository();
    const cancellations = new InMemoryCancellationRepository();
    const service = new CancellationService(
      new InMemoryOrderRepository(seedOrders),
      cancellations,
      ledger,
      new InMemoryOutboxRepository(),
      new InMemoryIdempotencyStore(),
    );

    const response = await service.cancel({
      orderId: "ord_cancel_001",
      idempotencyKey: "cancel-full",
      reason: "Customer requested cancellation",
    });
    const entries = await ledger.listByOrder("ord_cancel_001");

    expect(response.status).toBe("CANCELLED");
    expect(response.quote.totalRefund).toBe(2504000);
    await expect(cancellations.listByOrder("ord_cancel_001")).resolves.toHaveLength(1);
    expect(() => assertBalanced(entries)).not.toThrow();
  });

  it("allocates shipping per fulfillment group for split shipments", () => {
    const order: Order = {
      orderId: "ord_split_001",
      customerId: "cus_split",
      currency: "NGN",
      status: "DELIVERED",
      createdAt: "2026-04-30T00:00:00.000Z",
      fulfillments: [
        { fulfillmentId: "ful_light", status: "DELIVERED", shippingFee: 100000 },
        { fulfillmentId: "ful_heavy", status: "DELIVERED", shippingFee: 900000 },
      ],
      items: [
        {
          lineItemId: "li_light",
          sku: "LIGHT",
          name: "Light item",
          quantity: 1,
          unitPrice: 100000,
          unitWeightGrams: 100,
          proratedDiscount: 0,
          proratedVat: 7500,
          fulfillmentId: "ful_light",
          returnedQuantity: 0,
          cancelledQuantity: 0,
        },
        {
          lineItemId: "li_heavy",
          sku: "HEAVY",
          name: "Heavy item",
          quantity: 1,
          unitPrice: 900000,
          unitWeightGrams: 900,
          proratedDiscount: 0,
          proratedVat: 67500,
          fulfillmentId: "ful_heavy",
          returnedQuantity: 0,
          cancelledQuantity: 0,
        },
      ],
    };

    const quote = quoteReturnRefund(order, [{ lineItemId: "li_light", quantity: 1, reason: "Damaged" }]);

    expect(quote.shippingDeduction).toBe(100000);
    expect(quote.totalRefund).toBe(7500);
  });
});
