import { describe, expect, it } from "vitest";
import { buildServer } from "../src/api/server.js";

describe("API", () => {
  it("creates a return through HTTP and records ledger entries", async () => {
    const app = await buildServer();

    const response = await app.inject({
      method: "POST",
      url: "/orders/ord_demo_001/returns",
      headers: {
        "idempotency-key": "http_idem_001",
      },
      payload: {
        lines: [{ lineItemId: "li_charger", quantity: 1, reason: "Not needed" }],
      },
    });

    expect(response.statusCode).toBe(201);
    expect(response.json().quote.totalRefund).toBeGreaterThan(0);

    const ledger = await app.inject({
      method: "GET",
      url: "/orders/ord_demo_001/ledger",
    });

    expect(ledger.statusCode).toBe(200);
    expect(ledger.json().data).toHaveLength(5);

    await app.close();
  });

  it("requires an idempotency key for mutating endpoints", async () => {
    const app = await buildServer();

    const response = await app.inject({
      method: "POST",
      url: "/orders/ord_demo_001/returns",
      payload: {
        lines: [{ lineItemId: "li_charger", quantity: 1, reason: "Not needed" }],
      },
    });

    expect(response.statusCode).toBe(400);
    expect(response.json().error).toBe("IDEMPOTENCY_KEY_REQUIRED");

    await app.close();
  });

  it("quotes returns without mutating the order or ledger", async () => {
    const app = await buildServer();

    const response = await app.inject({
      method: "POST",
      url: "/orders/ord_demo_001/returns/quote",
      payload: {
        lines: [{ lineItemId: "li_charger", quantity: 1, reason: "Not needed" }],
      },
    });
    const ledger = await app.inject({
      method: "GET",
      url: "/orders/ord_demo_001/ledger",
    });

    expect(response.statusCode).toBe(200);
    expect(response.headers["trace-id"]).toBeDefined();
    expect(response.json().quote.totalRefund).toBeGreaterThan(0);
    expect(ledger.json().data).toHaveLength(0);

    await app.close();
  });

  it("cancels an order through HTTP and records refund ledger entries", async () => {
    const app = await buildServer();

    const response = await app.inject({
      method: "POST",
      url: "/orders/ord_cancel_001/cancel",
      headers: {
        "idempotency-key": "http_cancel_001",
      },
      payload: {
        reason: "Customer requested cancellation",
      },
    });
    const ledger = await app.inject({
      method: "GET",
      url: "/orders/ord_cancel_001/ledger",
    });

    expect(response.statusCode).toBe(201);
    expect(response.json().status).toBe("CANCELLED");
    expect(response.json().quote.totalRefund).toBe(2504000);
    expect(ledger.json().data).toHaveLength(4);

    await app.close();
  });
});
