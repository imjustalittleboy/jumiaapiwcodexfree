import Fastify, { type FastifyInstance, type FastifyReply } from "fastify";
import swagger from "@fastify/swagger";
import swaggerUi from "@fastify/swagger-ui";
import { CancellationService } from "../application/cancellationService.js";
import { ReturnService } from "../application/returnService.js";
import type { CancellationRepository, LedgerRepository, OrderRepository, ReturnRepository } from "../application/ports.js";
import { AppError } from "../domain/errors.js";
import { quoteCancellationRefund } from "../domain/cancellationCalculator.js";
import { quoteReturnRefund } from "../domain/refundCalculator.js";
import { assertCanCancel, assertCanReturn } from "../domain/stateMachine.js";
import {
  InMemoryCancellationRepository,
  InMemoryIdempotencyStore,
  InMemoryLedgerRepository,
  InMemoryOrderRepository,
  InMemoryOutboxRepository,
  InMemoryReturnRepository,
} from "../infrastructure/memoryRepositories.js";
import { seedOrders } from "../infrastructure/seed.js";
import { cancelOrderSchema, createReturnSchema } from "./schemas.js";

export interface AppDependencies {
  orders?: OrderRepository;
  ledger?: LedgerRepository;
  returns?: ReturnRepository;
  cancellations?: CancellationRepository;
}

export async function buildServer(dependencies: AppDependencies = {}): Promise<FastifyInstance> {
  const orders = dependencies.orders ?? new InMemoryOrderRepository(seedOrders);
  const ledger = dependencies.ledger ?? new InMemoryLedgerRepository();
  const returns = dependencies.returns ?? new InMemoryReturnRepository();
  const cancellations = dependencies.cancellations ?? new InMemoryCancellationRepository();
  const outbox = new InMemoryOutboxRepository();
  const idempotency = new InMemoryIdempotencyStore();
  const returnService = new ReturnService(orders, returns, ledger, outbox, idempotency);
  const cancellationService = new CancellationService(orders, cancellations, ledger, outbox, idempotency);

  const app = Fastify({
    logger: true,
  });

  app.addHook("onRequest", async (request, reply) => {
    reply.header("trace-id", request.id);
  });

  await app.register(swagger, {
    openapi: {
      info: {
        title: "SSLTF Returns API",
        version: "0.1.0",
      },
    },
  });
  await app.register(swaggerUi, {
    routePrefix: "/docs",
  });

  app.get("/health", async () => ({ status: "ok" }));

  app.get("/orders", async () => ({ data: await orders.list() }));

  app.get<{ Params: { orderId: string } }>("/orders/:orderId", async (request, reply) => {
    const order = await orders.getById(request.params.orderId);
    if (!order) {
      return reply.status(404).send({ error: "ORDER_NOT_FOUND" });
    }

    return order;
  });

  app.post<{ Params: { orderId: string } }>("/orders/:orderId/returns/quote", async (request, reply) => {
    const parsed = createReturnSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: "VALIDATION_ERROR", details: parsed.error.flatten() });
    }

    try {
      const order = await orders.getById(request.params.orderId);
      if (!order) {
        return reply.status(404).send({ error: "ORDER_NOT_FOUND" });
      }

      assertCanReturn(order);
      return { orderId: order.orderId, quote: quoteReturnRefund(order, parsed.data.lines) };
    } catch (error) {
      return sendError(reply, error, "RETURN_QUOTE_REJECTED");
    }
  });

  app.post<{ Params: { orderId: string } }>("/orders/:orderId/returns", async (request, reply) => {
    const idempotencyKey = parseIdempotencyKey(request.headers["idempotency-key"]);
    if (!idempotencyKey.ok) {
      return reply.status(400).send({ error: idempotencyKey.error });
    }

    const parsed = createReturnSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: "VALIDATION_ERROR", details: parsed.error.flatten() });
    }

    try {
      const response = await returnService.createReturn({
        orderId: request.params.orderId,
        idempotencyKey: idempotencyKey.value,
        lines: parsed.data.lines,
      });
      return reply.status(201).send(response);
    } catch (error) {
      return sendError(reply, error, "RETURN_REJECTED");
    }
  });

  app.post<{ Params: { orderId: string } }>("/orders/:orderId/cancel/quote", async (request, reply) => {
    const parsed = cancelOrderSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: "VALIDATION_ERROR", details: parsed.error.flatten() });
    }

    try {
      const order = await orders.getById(request.params.orderId);
      if (!order) {
        return reply.status(404).send({ error: "ORDER_NOT_FOUND" });
      }

      assertCanCancel(order);
      const lines = parsed.data.lines ?? order.items.map((item) => ({
        lineItemId: item.lineItemId,
        quantity: item.quantity - item.cancelledQuantity,
        reason: parsed.data.reason,
      }));

      return { orderId: order.orderId, quote: quoteCancellationRefund(order, lines) };
    } catch (error) {
      return sendError(reply, error, "CANCELLATION_QUOTE_REJECTED");
    }
  });

  app.post<{ Params: { orderId: string } }>("/orders/:orderId/cancel", async (request, reply) => {
    const idempotencyKey = parseIdempotencyKey(request.headers["idempotency-key"]);
    if (!idempotencyKey.ok) {
      return reply.status(400).send({ error: idempotencyKey.error });
    }

    const parsed = cancelOrderSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: "VALIDATION_ERROR", details: parsed.error.flatten() });
    }

    try {
      const response = await cancellationService.cancel({
        orderId: request.params.orderId,
        idempotencyKey: idempotencyKey.value,
        reason: parsed.data.reason,
        lines: parsed.data.lines,
      });
      return reply.status(201).send(response);
    } catch (error) {
      return sendError(reply, error, "CANCELLATION_REJECTED");
    }
  });

  app.get<{ Params: { orderId: string } }>("/orders/:orderId/returns", async (request) => ({
    data: await returns.listByOrder(request.params.orderId),
  }));

  app.get<{ Params: { orderId: string } }>("/orders/:orderId/cancellations", async (request) => ({
    data: await cancellations.listByOrder(request.params.orderId),
  }));

  app.get<{ Params: { orderId: string } }>("/orders/:orderId/ledger", async (request) => ({
    data: await ledger.listByOrder(request.params.orderId),
  }));

  app.get("/outbox/pending", async () => ({ data: await outbox.listPending() }));

  return app;
}

function parseIdempotencyKey(value: string | string[] | undefined): { ok: true; value: string } | { ok: false; error: string } {
  if (typeof value !== "string") {
    return { ok: false, error: "IDEMPOTENCY_KEY_REQUIRED" };
  }

  const key = value.trim();
  if (key.length === 0) {
    return { ok: false, error: "IDEMPOTENCY_KEY_REQUIRED" };
  }

  if (key.length > 255) {
    return { ok: false, error: "IDEMPOTENCY_KEY_TOO_LONG" };
  }

  return { ok: true, value: key };
}

function sendError(reply: FastifyReply, error: unknown, fallbackCode: string) {
  if (error instanceof AppError) {
    return reply.status(error.statusCode).send({ error: error.code, message: error.message });
  }

  const message = error instanceof Error ? error.message : "Unknown error";
  return reply.status(500).send({ error: fallbackCode, message });
}
