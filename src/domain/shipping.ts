import { badRequest } from "./errors.js";
import { allocateByWeights, type Money } from "./money.js";
import type { Order } from "./order.js";

export function allocateShippingByFulfillment(order: Order): Map<string, Money> {
  const shippingByLineItem = new Map<string, Money>();

  for (const fulfillment of order.fulfillments) {
    const fulfillmentItems = order.items.filter((item) => item.fulfillmentId === fulfillment.fulfillmentId);
    const weights = fulfillmentItems.map((item) => item.unitWeightGrams * item.quantity);

    if (fulfillment.shippingFee > 0 && fulfillmentItems.length === 0) {
      throw badRequest(
        "FULFILLMENT_WITHOUT_ITEMS",
        `Fulfillment ${fulfillment.fulfillmentId} has shipping but no line items`,
      );
    }

    const allocations = allocateByWeights(fulfillment.shippingFee, weights);

    fulfillmentItems.forEach((item, index) => {
      shippingByLineItem.set(item.lineItemId, allocations[index] ?? 0);
    });
  }

  return shippingByLineItem;
}
