import { randomUUID } from "node:crypto";
import type { CalendarEvent, Discipline, Planning, ReviewItem, StudyLog, StudyPlan } from "./types.js";

export function nowIso() {
  return new Date().toISOString();
}

export function todayIso() {
  return new Date().toISOString().slice(0, 10);
}

export function addDaysIso(days: number) {
  const date = new Date();
  date.setDate(date.getDate() + days);
  return date.toISOString().slice(0, 10);
}

export function publicUser<T extends { passwordHash?: string }>(user: T) {
  const { passwordHash: _passwordHash, ...safeUser } = user;
  return safeUser;
}

export function parseBulkText(text: string, maxItems: number) {
  const seen = new Set<string>();

  return text
    .split(/\r?\n/)
    .map((line) => line.replace(/^[-*•\d.)\s]+/, "").trim())
    .filter(Boolean)
    .filter((line) => {
      const key = line.toLowerCase();
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .slice(0, maxItems);
}

export function calculateAccuracy(questions: number, errors: number) {
  if (questions <= 0) return null;
  return (questions - errors) / questions;
}

export function calculateProficiency(questions: number, errors: number) {
  const accuracy = calculateAccuracy(questions, errors);
  if (accuracy === null) return 0;
  return Math.round(accuracy * 10000) / 100;
}

export function assertOwnedPlan(plans: StudyPlan[], userId: string, planId: string) {
  const plan = plans.find((item) => item.id === planId && item.userId === userId && item.status === "active");
  if (!plan) {
    const error = new Error("Plano nao encontrado");
    (error as Error & { status?: number }).status = 404;
    throw error;
  }
  return plan;
}

export function assertDiscipline(plan: StudyPlan, disciplineId: string) {
  const discipline = plan.disciplines.find((item) => item.id === disciplineId && item.isActive);
  if (!discipline) {
    const error = new Error("Disciplina nao encontrada");
    (error as Error & { status?: number }).status = 404;
    throw error;
  }
  return discipline;
}

export function hydratePlanProgress(plan: StudyPlan, logs: StudyLog[]) {
  if (!plan.planning) return plan;

  const currentLogs = logs.filter((log) => log.planId === plan.id && !log.isArchived);
  const minutesByDiscipline = new Map<string, number>();

  for (const log of currentLogs) {
    minutesByDiscipline.set(
      log.disciplineId,
      (minutesByDiscipline.get(log.disciplineId) ?? 0) + log.studiedMinutes
    );
  }

  const planning: Planning = {
    ...plan.planning,
    cycles: plan.planning.cycles.map((cycle) => ({
      ...cycle,
      sessions: cycle.sessions.map((session) => ({
        ...session,
        studiedMinutes: Math.min(session.plannedMinutes, minutesByDiscipline.get(session.disciplineId) ?? 0)
      }))
    })),
    calendarEvents: plan.planning.calendarEvents.map((event) => hydrateCalendarEvent(event, currentLogs))
  };

  return { ...plan, planning };
}

function hydrateCalendarEvent(event: CalendarEvent, logs: StudyLog[]) {
  const studiedMinutes = logs
    .filter((log) => log.calendarEventId === event.id)
    .reduce((total, log) => total + log.studiedMinutes, 0);
  const clamped = Math.min(studiedMinutes, event.plannedMinutes);

  return {
    ...event,
    studiedMinutes: clamped,
    status:
      clamped >= event.plannedMinutes
        ? "completed"
        : clamped > 0
          ? "partial"
          : event.status
  } satisfies CalendarEvent;
}

export function buildDashboardMetrics(plans: StudyPlan[], logs: StudyLog[], userId: string) {
  const currentLogs = logs.filter((log) => log.userId === userId && !log.isArchived);
  const questionsTotal = currentLogs.reduce((total, log) => total + log.questionsTotal, 0);
  const errorsTotal = currentLogs.reduce((total, log) => total + log.errorsTotal, 0);

  return {
    studiedMinutes: currentLogs.reduce((total, log) => total + log.studiedMinutes, 0),
    questionsTotal,
    errorsTotal,
    accuracyPercent: questionsTotal > 0 ? Math.round(((questionsTotal - errorsTotal) / questionsTotal) * 10000) / 100 : null,
    activePlans: plans.filter((plan) => plan.userId === userId && plan.status === "active").length,
    studyLogCount: currentLogs.length
  };
}

export function upsertReviewItem(items: ReviewItem[], plan: StudyPlan, discipline: Discipline, log: StudyLog) {
  const topic = discipline.topics.find((item) => item.id === log.topicId);
  const existing = items.find((item) => item.userId === log.userId && item.disciplineId === discipline.id && item.topicId === (topic?.id ?? null));
  const relatedLogs = [log];
  const questionsTotal = relatedLogs.reduce((total, item) => total + item.questionsTotal, 0);
  const errorsTotal = relatedLogs.reduce((total, item) => total + item.errorsTotal, 0);
  const accuracy = calculateAccuracy(questionsTotal, errorsTotal);
  const proficiency = calculateProficiency(questionsTotal, errorsTotal);
  const priorityScore = Math.round(((1 - (accuracy ?? 0.5)) * 100 + discipline.importance * 3 + discipline.weight * 2) * 100) / 100;

  if (existing) {
    existing.questionsTotal += questionsTotal;
    existing.errorsTotal += errorsTotal;
    const nextAccuracy = calculateAccuracy(existing.questionsTotal, existing.errorsTotal);
    existing.accuracyRate = nextAccuracy;
    existing.proficiency = calculateProficiency(existing.questionsTotal, existing.errorsTotal);
    existing.priorityScore = Math.round(((1 - (nextAccuracy ?? 0.5)) * 100 + discipline.importance * 3 + discipline.weight * 2) * 100) / 100;
    existing.dueDate = todayIso();
    return existing;
  }

  const reviewItem: ReviewItem = {
    id: randomUUID(),
    userId: log.userId,
    planId: plan.id,
    disciplineId: discipline.id,
    topicId: topic?.id ?? null,
    title: topic ? `${discipline.name} - ${topic.name}` : discipline.name,
    proficiency,
    accuracyRate: accuracy,
    dueDate: todayIso(),
    priorityScore,
    questionsTotal,
    errorsTotal
  };

  items.push(reviewItem);
  return reviewItem;
}
