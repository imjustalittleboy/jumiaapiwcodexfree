import { badRequest, conflict } from "./errors.js";
import { assertUniqueLineRequests } from "./lineRequests.js";
import { allocateByWeights, sumMoney, type Money } from "./money.js";
import type { CancellationLineRequest, Order } from "./order.js";
import { allocateShippingByFulfillment } from "./shipping.js";

export interface CancellationRefundLine {
  lineItemId: string;
  quantity: number;
  grossAmount: Money;
  discountReversal: Money;
  vatRefund: Money;
  shippingRefund: Money;
  netRefund: Money;
}

export interface CancellationRefundQuote {
  currency: string;
  lines: CancellationRefundLine[];
  subtotalRefund: Money;
  discountReversal: Money;
  vatRefund: Money;
  shippingRefund: Money;
  totalRefund: Money;
}

export function quoteCancellationRefund(order: Order, requests: CancellationLineRequest[]): CancellationRefundQuote {
  if (requests.length === 0) {
    throw badRequest("EMPTY_CANCELLATION", "At least one cancellation line is required");
  }

  assertUniqueLineRequests(requests, "Cancellation");

  const itemShippingByLine = allocateShippingByFulfillment(order);
  const lines = requests.map((request): CancellationRefundLine => {
    const item = order.items.find((candidate) => candidate.lineItemId === request.lineItemId);
    if (!item) {
      throw badRequest("UNKNOWN_LINE_ITEM", `Unknown line item ${request.lineItemId}`);
    }

    const cancellable = item.quantity - item.cancelledQuantity - item.returnedQuantity;
    if (!Number.isInteger(request.quantity) || request.quantity <= 0 || request.quantity > cancellable) {
      throw conflict("CANCELLATION_QUANTITY_EXCEEDED", `Cancellation quantity for ${request.lineItemId} exceeds cancellable quantity`);
    }

    const grossAmount = item.unitPrice * request.quantity;
    const discountReversal = allocateByWeights(item.proratedDiscount, Array(item.quantity).fill(item.unitPrice))
      .slice(item.cancelledQuantity, item.cancelledQuantity + request.quantity)
      .reduce((total, amount) => total + amount, 0);
    const vatRefund = allocateByWeights(item.proratedVat, Array(item.quantity).fill(item.unitPrice))
      .slice(item.cancelledQuantity, item.cancelledQuantity + request.quantity)
      .reduce((total, amount) => total + amount, 0);
    const allocatedLineShipping = itemShippingByLine.get(item.lineItemId) ?? 0;
    const shippingRefund = allocateByWeights(allocatedLineShipping, Array(item.quantity).fill(item.unitWeightGrams))
      .slice(item.cancelledQuantity, item.cancelledQuantity + request.quantity)
      .reduce((total, amount) => total + amount, 0);

    return {
      lineItemId: item.lineItemId,
      quantity: request.quantity,
      grossAmount,
      discountReversal,
      vatRefund,
      shippingRefund,
      netRefund: grossAmount - discountReversal + vatRefund + shippingRefund,
    };
  });

  return {
    currency: order.currency,
    lines,
    subtotalRefund: sumMoney(lines.map((line) => line.grossAmount)),
    discountReversal: sumMoney(lines.map((line) => line.discountReversal)),
    vatRefund: sumMoney(lines.map((line) => line.vatRefund)),
    shippingRefund: sumMoney(lines.map((line) => line.shippingRefund)),
    totalRefund: sumMoney(lines.map((line) => line.netRefund)),
  };
}
