import type { Money } from "./money.js";

export type OrderStatus =
  | "PLACED"
  | "PAYMENT_CAPTURED"
  | "PARTIALLY_CANCELLED"
  | "PARTIALLY_SHIPPED"
  | "SHIPPED"
  | "DELIVERED"
  | "CANCELLED"
  | "PARTIALLY_RETURNED"
  | "RETURNED";

export type FulfillmentStatus =
  | "PENDING"
  | "ALLOCATED"
  | "SHIPPED"
  | "DELIVERED"
  | "CANCELLED"
  | "RETURN_TO_SENDER"
  | "EXCEPTION_LOST"
  | "EXCEPTION_DESTROYED";

export interface OrderLineItem {
  lineItemId: string;
  sku: string;
  name: string;
  quantity: number;
  unitPrice: Money;
  unitWeightGrams: number;
  proratedDiscount: Money;
  proratedVat: Money;
  fulfillmentId: string;
  returnedQuantity: number;
  cancelledQuantity: number;
}

export interface FulfillmentGroup {
  fulfillmentId: string;
  status: FulfillmentStatus;
  shippingFee: Money;
}

export interface Order {
  orderId: string;
  customerId: string;
  currency: string;
  status: OrderStatus;
  items: OrderLineItem[];
  fulfillments: FulfillmentGroup[];
  createdAt: string;
  deliveredAt?: string;
}

export interface ReturnLineRequest {
  lineItemId: string;
  quantity: number;
  reason: string;
}

export interface CancellationLineRequest {
  lineItemId: string;
  quantity: number;
  reason: string;
}
