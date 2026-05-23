import { z } from "zod";
import { PLAN_LIMITS } from "../constants/index.js";

export const bulkTextSchema = z
  .string()
  .trim()
  .min(1, "Cole pelo menos um item")
  .max(30000, "Lista muito grande");

export const createPlanSchema = z.object({
  name: z.string().trim().min(2).max(120),
  disciplinesText: bulkTextSchema
});

export const createTopicsSchema = z.object({
  topicsText: bulkTextSchema
});

export const updateDisciplineSchema = z.object({
  weight: z.number().int().min(PLAN_LIMITS.minDisciplineWeight).max(PLAN_LIMITS.maxDisciplineWeight),
  importance: z
    .number()
    .int()
    .min(PLAN_LIMITS.minDisciplineImportance)
    .max(PLAN_LIMITS.maxDisciplineImportance)
});

export type CreatePlanInput = z.infer<typeof createPlanSchema>;
export type CreateTopicsInput = z.infer<typeof createTopicsSchema>;
export type UpdateDisciplineInput = z.infer<typeof updateDisciplineSchema>;
