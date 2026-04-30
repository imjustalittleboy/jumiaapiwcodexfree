import { describe, expect, it } from "vitest";
import { assertBalanced, buildReturnLedgerEntries } from "../src/domain/ledger.js";
import { quoteReturnRefund } from "../src/domain/refundCalculator.js";
import { seedOrders } from "../src/infrastructure/seed.js";

describe("return refund calculator", () => {
  it("quotes a partial return with VAT refund and shipping deduction", () => {
    const order = structuredClone(seedOrders[0]);
    const quote = quoteReturnRefund(order, [
      {
        lineItemId: "li_phone_case",
        quantity: 1,
        reason: "Damaged item",
      },
      {
        lineItemId: "li_charger",
        quantity: 1,
        reason: "Wrong item",
      },
    ]);

    expect(quote.subtotalRefund).toBe(850000);
    expect(quote.discountReversal).toBe(55000);
    expect(quote.vatRefund).toBe(59500);
    expect(quote.shippingDeduction).toBe(78125);
    expect(quote.totalRefund).toBe(776375);
  });

  it("produces balanced ledger entries for a full return", () => {
    const order = structuredClone(seedOrders[0]);
    const quote = quoteReturnRefund(
      order,
      order.items.map((item) => ({
        lineItemId: item.lineItemId,
        quantity: item.quantity,
        reason: "Customer return",
      })),
    );

    const entries = buildReturnLedgerEntries({
      transactionId: "ret_test_001",
      orderId: order.orderId,
      quote,
      now: "2026-04-30T00:00:00.000Z",
    });

    expect(() => assertBalanced(entries)).not.toThrow();
    expect(quote.shippingDeduction).toBe(250000);
    expect(quote.totalRefund).toBe(2974000);
  });

  it("rejects attempts to return more than the remaining quantity", () => {
    const order = structuredClone(seedOrders[0]);
    order.items[0].returnedQuantity = 1;

    expect(() =>
      quoteReturnRefund(order, [
        {
          lineItemId: "li_phone_case",
          quantity: 2,
          reason: "Duplicate attempt",
        },
      ]),
    ).toThrow("exceeds returnable quantity");
  });
});
