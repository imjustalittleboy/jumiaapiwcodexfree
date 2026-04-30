# SSLTF Returns API

API-first order cancellation and return engine for ecommerce scenarios.

The first slice focuses on the business core:

- partial and full returns
- cancellation before shipment
- VAT, discount, and shipping proration
- double-entry ledger transactions
- idempotency-safe mutation endpoints
- outbox events for downstream payment/logistics/accounting workers
- quote endpoints for side-effect-free refund previews
- trace IDs on API responses

## API Surface

```http
GET  /health
GET  /orders
GET  /orders/:orderId
POST /orders/:orderId/returns/quote
POST /orders/:orderId/returns
GET  /orders/:orderId/returns
POST /orders/:orderId/cancel/quote
POST /orders/:orderId/cancel
GET  /orders/:orderId/cancellations
GET  /orders/:orderId/ledger
GET  /outbox/pending
```

Mutating endpoints require an `Idempotency-Key` header.

## Reliability Coverage

Current tests simulate:

- partial returns
- full returns
- repeat partial returns
- duplicate line-item rejection
- over-return prevention
- concurrent idempotent retries
- non-delivered return rejection
- pre-shipment cancellation refunds
- balanced ledger entries
- split-shipment shipping proration
- quote endpoints that do not mutate financial records

## Commands

```bash
npm.cmd install
npm.cmd run test
npm.cmd run dev
```

Swagger UI will be available at `http://localhost:3000/docs` when the server is running.
