import { badRequest } from "./errors.js";

export interface QuantityLineRequest {
  lineItemId: string;
  quantity: number;
  reason: string;
}

export function assertUniqueLineRequests(requests: QuantityLineRequest[], operation: string): void {
  const seen = new Set<string>();

  for (const request of requests) {
    if (seen.has(request.lineItemId)) {
      throw badRequest(
        "DUPLICATE_LINE_ITEM",
        `${operation} request contains duplicate line item ${request.lineItemId}`,
      );
    }

    seen.add(request.lineItemId);
  }
}
