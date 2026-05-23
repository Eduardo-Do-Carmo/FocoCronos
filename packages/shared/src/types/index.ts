export type ThemeMode = "light" | "dark" | "system";
export type PlanStatus = "active" | "archived";
export type PlanningType = "cycle" | "calendar";
export type CalendarStatus = "pending" | "partial" | "completed" | "skipped";

export interface UserProfile {
  id: string;
  name: string;
  email: string;
  emailVerifiedAt: string | null;
  theme: ThemeMode;
}

export interface Topic {
  id: string;
  disciplineId: string;
  name: string;
  position: number;
  isActive: boolean;
}

export interface Discipline {
  id: string;
  planId: string;
  name: string;
  position: number;
  weight: number;
  importance: number;
  isActive: boolean;
  topics: Topic[];
}

export interface StudyPlan {
  id: string;
  userId: string;
  name: string;
  status: PlanStatus;
  createdAt: string;
  disciplines: Discipline[];
  planning?: Planning;
}

export interface CycleSession {
  id: string;
  disciplineId: string;
  topicId?: string | null;
  plannedMinutes: number;
  sortOrder: number;
  studiedMinutes: number;
}

export interface StudyCycle {
  id: string;
  cycleNumber: number;
  title: string;
  sessions: CycleSession[];
}

export interface CalendarEvent {
  id: string;
  disciplineId: string;
  topicId?: string | null;
  scheduledOn: string;
  plannedMinutes: number;
  status: CalendarStatus;
  studiedMinutes: number;
}

export interface Planning {
  id: string;
  type: PlanningType;
  weeklyMinutes: number;
  dailyMinutes: number;
  restDays: number[];
  isLooping: boolean;
  cycles: StudyCycle[];
  calendarEvents: CalendarEvent[];
}

export interface StudyLog {
  id: string;
  userId: string;
  planId: string;
  disciplineId: string;
  topicId?: string | null;
  calendarEventId?: string | null;
  studiedAt: string;
  studiedMinutes: number;
  questionsTotal: number;
  errorsTotal: number;
  quickNote?: string;
  isArchived: boolean;
  archivedByResetId?: string | null;
}

export interface DashboardMetrics {
  studiedMinutes: number;
  questionsTotal: number;
  errorsTotal: number;
  accuracyPercent: number | null;
  activePlans: number;
  studyLogCount: number;
}

export interface ReviewItem {
  id: string;
  userId: string;
  planId: string;
  disciplineId: string;
  topicId?: string | null;
  title: string;
  proficiency: number;
  accuracyRate: number | null;
  dueDate: string;
  priorityScore: number;
  questionsTotal: number;
  errorsTotal: number;
}
