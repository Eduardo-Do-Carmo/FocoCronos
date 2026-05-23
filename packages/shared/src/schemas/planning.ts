import { z } from "zod";

export const planningTypeSchema = z.enum(["cycle", "calendar"]);

export const planningSettingsSchema = z.object({
  type: planningTypeSchema,
  weeklyMinutes: z.number().int().min(60).max(10080),
  dailyMinutes: z.number().int().min(15).max(1440),
  restDays: z.array(z.number().int().min(0).max(6)).max(6),
  isLooping: z.boolean().default(true),
  cycleCount: z.number().int().min(1).max(4).optional().default(4),
  manualSessions: z.array(z.object({
    disciplineId: z.string().uuid(),
    topicId: z.string().uuid().optional().nullable(),
    plannedMinutes: z.number().int().min(15).max(1440)
  })).max(100).optional()
});

export type PlanningSettingsInput = z.infer<typeof planningSettingsSchema>;
