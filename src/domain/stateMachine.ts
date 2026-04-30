import { conflict } from "./errors.js";
import type { Order } from "./order.js";

const cancellableOrderStatuses = new Set(["PLACED", "PAYMENT_CAPTURED", "PARTIALLY_CANCELLED"]);
const returnableOrderStatuses = new Set(["DELIVERED", "PARTIALLY_RETURNED"]);
const maxReturnWindowDays = 15;

export function assertCanCancel(order: Order): void {
  if (!cancellableOrderStatuses.has(order.status)) {
    throw conflict("ORDER_NOT_CANCELLABLE", `Order ${order.orderId} cannot be cancelled from ${order.status}`);
  }
}

export function assertCanReturn(order: Order): void {
  if (!returnableOrderStatuses.has(order.status)) {
    throw conflict("ORDER_NOT_RETURNABLE", `Order ${order.orderId} cannot be returned from ${order.status}`);
  }

  if (!order.deliveredAt) {
    return;
  }

  const deliveredAt = new Date(order.deliveredAt).getTime();
  const ageDays = (Date.now() - deliveredAt) / (24 * 60 * 60 * 1000);
  if (ageDays > maxReturnWindowDays) {
    throw conflict("RETURN_WINDOW_CLOSED", `Order ${order.orderId} is outside the return window`);
  }
}

export function deriveOrderStatusAfterReturn(order: Order): Order["status"] {
  const allReturned = order.items.every((item) => item.returnedQuantity + item.cancelledQuantity === item.quantity);
  return allReturned ? "RETURNED" : "PARTIALLY_RETURNED";
}

export function deriveOrderStatusAfterCancellation(order: Order): Order["status"] {
  const allCancelled = order.items.every((item) => item.cancelledQuantity === item.quantity);
  return allCancelled ? "CANCELLED" : "PARTIALLY_CANCELLED";
}
