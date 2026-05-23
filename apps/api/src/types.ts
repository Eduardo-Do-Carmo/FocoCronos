import type {
  CalendarEvent,
  CycleSession,
  Discipline,
  Planning,
  ReviewItem,
  StudyCycle,
  StudyLog,
  StudyPlan,
  Topic,
  UserProfile
} from "@sistema/shared";
import type { Request } from "express";

export interface UserRecord extends UserProfile {
  passwordHash: string;
  createdAt: string;
}

export interface TokenRecord {
  id: string;
  userId: string;
  tokenHash: string;
  expiresAt: string;
  usedAt: string | null;
  createdAt: string;
}

export interface RefreshTokenRecord {
  id: string;
  userId: string;
  tokenHash: string;
  expiresAt: string;
  revokedAt: string | null;
  createdAt: string;
}

export interface MetricResetRecord {
  id: string;
  userId: string;
  resetAt: string;
  reason?: string;
}

export interface AppState {
  users: UserRecord[];
  emailVerificationTokens: TokenRecord[];
  passwordResetTokens: TokenRecord[];
  refreshTokens: RefreshTokenRecord[];
  plans: StudyPlan[];
  logs: StudyLog[];
  reviewItems: ReviewItem[];
  metricResets: MetricResetRecord[];
}

export interface AuthenticatedRequest extends Request {
  userId?: string;
}

export type { CalendarEvent, CycleSession, Discipline, Planning, ReviewItem, StudyCycle, StudyLog, StudyPlan, Topic };
