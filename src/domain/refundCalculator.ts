import { allocateByWeights, assertMoney, sumMoney, type Money } from "./money.js";
import { badRequest, conflict } from "./errors.js";
import { assertUniqueLineRequests } from "./lineRequests.js";
import type { Order, ReturnLineRequest } from "./order.js";
import { allocateShippingByFulfillment } from "./shipping.js";

export interface ReturnRefundLine {
  lineItemId: string;
  quantity: number;
  grossAmount: Money;
  discountReversal: Money;
  vatRefund: Money;
  shippingDeduction: Money;
  netRefund: Money;
}

export interface ReturnRefundQuote {
  currency: string;
  lines: ReturnRefundLine[];
  subtotalRefund: Money;
  discountReversal: Money;
  vatRefund: Money;
  shippingDeduction: Money;
  totalRefund: Money;
}

export function quoteReturnRefund(order: Order, requests: ReturnLineRequest[]): ReturnRefundQuote {
  if (requests.length === 0) {
    throw badRequest("EMPTY_RETURN", "At least one return line is required");
  }

  assertUniqueLineRequests(requests, "Return");

  const provisionalLines = requests.map((request) => {
    const item = order.items.find((candidate) => candidate.lineItemId === request.lineItemId);
    if (!item) {
      throw badRequest("UNKNOWN_LINE_ITEM", `Unknown line item ${request.lineItemId}`);
    }

    if (!Number.isInteger(request.quantity) || request.quantity <= 0) {
      throw badRequest("INVALID_RETURN_QUANTITY", `Return quantity for ${request.lineItemId} must be a positive integer`);
    }

    const remainingReturnable = item.quantity - item.returnedQuantity - item.cancelledQuantity;
    if (request.quantity > remainingReturnable) {
      throw conflict("RETURN_QUANTITY_EXCEEDED", `Return quantity for ${request.lineItemId} exceeds returnable quantity`);
    }

    const grossAmount = item.unitPrice * request.quantity;
    const discountReversal = allocateByWeights(item.proratedDiscount, Array(item.quantity).fill(item.unitPrice))
      .slice(item.returnedQuantity, item.returnedQuantity + request.quantity)
      .reduce((total, amount) => total + amount, 0);
    const vatRefund = allocateByWeights(item.proratedVat, Array(item.quantity).fill(item.unitPrice))
      .slice(item.returnedQuantity, item.returnedQuantity + request.quantity)
      .reduce((total, amount) => total + amount, 0);

    return {
      lineItemId: item.lineItemId,
      quantity: request.quantity,
      grossAmount,
      discountReversal,
      vatRefund,
    };
  });

  const itemShippingByLine = allocateShippingByFulfillment(order);

  const shippingDeductions = provisionalLines.map((line) => {
    const item = order.items.find((candidate) => candidate.lineItemId === line.lineItemId);
    if (!item) throw badRequest("UNKNOWN_LINE_ITEM", `Unknown line item ${line.lineItemId}`);
    const allocatedLineShipping = itemShippingByLine.get(line.lineItemId) ?? 0;
    return allocateByWeights(allocatedLineShipping, Array(item.quantity).fill(item.unitWeightGrams))
      .slice(item.returnedQuantity, item.returnedQuantity + line.quantity)
      .reduce((total, amount) => total + amount, 0);
  });

  const lines = provisionalLines.map((line, index): ReturnRefundLine => {
    const maximumRefundBeforeShipping = line.grossAmount - line.discountReversal + line.vatRefund;
    const shippingDeduction = Math.min(shippingDeductions[index] ?? 0, maximumRefundBeforeShipping);
    const netRefund = line.grossAmount - line.discountReversal + line.vatRefund - shippingDeduction;
    assertMoney(netRefund, "netRefund");

    return {
      lineItemId: line.lineItemId,
      quantity: line.quantity,
      grossAmount: line.grossAmount,
      discountReversal: line.discountReversal,
      vatRefund: line.vatRefund,
      shippingDeduction,
      netRefund,
    };
  });

  return {
    currency: order.currency,
    lines,
    subtotalRefund: sumMoney(lines.map((line) => line.grossAmount)),
    discountReversal: sumMoney(lines.map((line) => line.discountReversal)),
    vatRefund: sumMoney(lines.map((line) => line.vatRefund)),
    shippingDeduction: sumMoney(lines.map((line) => line.shippingDeduction)),
    totalRefund: sumMoney(lines.map((line) => line.netRefund)),
  };
}
