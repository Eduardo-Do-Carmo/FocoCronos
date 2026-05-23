import { z } from "zod";

export const studyLogSchema = z.object({
  planId: z.string().uuid(),
  disciplineId: z.string().uuid(),
  topicId: z.string().uuid().optional().nullable(),
  calendarEventId: z.string().uuid().optional().nullable(),
  studiedMinutes: z.number().int().min(1).max(1440),
  questionsTotal: z.number().int().min(0).max(10000),
  errorsTotal: z.number().int().min(0).max(10000),
  quickNote: z.string().max(2000).optional().default("")
}).refine((data) => data.errorsTotal <= data.questionsTotal, {
  path: ["errorsTotal"],
  message: "Erros nao podem exceder o total de questoes"
});

export type StudyLogInput = z.infer<typeof studyLogSchema>;
