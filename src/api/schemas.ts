import { z } from "zod";

export const returnLineSchema = z.object({
  lineItemId: z.string().min(1),
  quantity: z.number().int().positive(),
  reason: z.string().min(1),
}).strict();

export const createReturnSchema = z.object({
  lines: z.array(returnLineSchema).min(1),
}).strict();

export const cancellationLineSchema = z.object({
  lineItemId: z.string().min(1),
  quantity: z.number().int().positive(),
  reason: z.string().min(1),
}).strict();

export const cancelOrderSchema = z.object({
  reason: z.string().min(1),
  lines: z.array(cancellationLineSchema).min(1).optional(),
}).strict();
