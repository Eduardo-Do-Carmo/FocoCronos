import "dotenv/config";
import bcrypt from "bcryptjs";
import cors from "cors";
import express, { type NextFunction, type Request, type Response } from "express";
import rateLimit from "express-rate-limit";
import helmet from "helmet";
import morgan from "morgan";
import { randomBytes, randomUUID } from "node:crypto";
import {
  PLAN_LIMITS,
  confirmPasswordResetSchema,
  createPlanSchema,
  createTopicsSchema,
  loginSchema,
  planningSettingsSchema,
  registerSchema,
  requestPasswordResetSchema,
  studyLogSchema,
  updateDisciplineSchema
} from "@sistema/shared";
import { requireAuth, signAccessToken } from "./auth.js";
import { sendPasswordResetEmail, sendVerificationEmail } from "./mailer.js";
import { hashToken, loadState, saveState } from "./store.js";
import { getStorageKind } from "./store.js";
import type { AuthenticatedRequest, CalendarEvent, CycleSession, StudyCycle, StudyLog, StudyPlan } from "./types.js";
import {
  addDaysIso,
  assertDiscipline,
  assertOwnedPlan,
  buildDashboardMetrics,
  hydratePlanProgress,
  nowIso,
  parseBulkText,
  publicUser,
  todayIso,
  upsertReviewItem
} from "./utils.js";

const app = express();
const port = Number(process.env.API_PORT ?? 4000);
const isProduction = process.env.NODE_ENV === "production";
const webOrigins = (process.env.WEB_ORIGIN ?? "http://localhost:3000,http://localhost:3001")
  .split(",")
  .map((origin) => origin.trim());

app.use(helmet());
app.use(
  cors({
    origin(origin, callback) {
      if (!origin || webOrigins.includes(origin) || /^http:\/\/localhost:\d+$/.test(origin)) {
        callback(null, true);
        return;
      }
      callback(new Error("Origem nao permitida pelo CORS."));
    },
    credentials: true
  })
);
app.use(express.json({ limit: "1mb" }));
app.use(morgan("dev"));
app.use(
  rateLimit({
    windowMs: 60_000,
    limit: 180,
    standardHeaders: true,
    legacyHeaders: false
  })
);

app.get("/health", async (_req, res) => {
  const state = await loadState();
  res.json({
    ok: true,
    storage: getStorageKind(),
    users: state.users.length,
    plans: state.plans.length,
    time: nowIso()
  });
});

app.post("/auth/register", asyncHandler(async (req, res) => {
  const input = registerSchema.parse(req.body);
  const state = await loadState();
  const existing = state.users.find((user) => user.email.toLowerCase() === input.email.toLowerCase());

  if (existing) {
    throw httpError(409, "Ja existe uma conta com este e-mail.");
  }

  const user = {
    id: randomUUID(),
    name: input.name,
    email: input.email.toLowerCase(),
    passwordHash: await bcrypt.hash(input.password, 12),
    emailVerifiedAt: null,
    theme: "system" as const,
    createdAt: nowIso()
  };
  const verificationToken = secureToken();

  state.users.push(user);
  state.emailVerificationTokens.push({
    id: randomUUID(),
    userId: user.id,
    tokenHash: hashToken(verificationToken),
    expiresAt: addDaysIso(2),
    usedAt: null,
    createdAt: nowIso()
  });

  await sendVerificationEmail(user.email, verificationToken);
  await saveState();

  res.status(201).json({
    user: publicUser(user),
    verificationRequired: true,
    verificationTokenDev: isProduction ? undefined : verificationToken
  });
}));

app.post("/auth/login", asyncHandler(async (req, res) => {
  const input = loginSchema.parse(req.body);
  const state = await loadState();
  const user = state.users.find((item) => item.email.toLowerCase() === input.email.toLowerCase());

  if (!user || !(await bcrypt.compare(input.password, user.passwordHash))) {
    throw httpError(401, "E-mail ou senha invalidos.");
  }

  if (!user.emailVerifiedAt) {
    throw httpError(403, "Verifique seu e-mail antes de entrar.");
  }

  const refreshToken = await createRefreshToken(user.id, state);
  const accessToken = signAccessToken(user.id);
  await saveState();
  setAuthCookies(res, accessToken, refreshToken);

  res.json({
    user: publicUser(user),
    accessToken,
    refreshToken
  });
}));

app.post("/auth/refresh", asyncHandler(async (req, res) => {
  const refreshToken = String(req.body?.refreshToken ?? getCookie(req.headers.cookie, "refreshToken") ?? "");
  const state = await loadState();
  const record = state.refreshTokens.find((item) => item.tokenHash === hashToken(refreshToken));

  if (!record || record.revokedAt || new Date(record.expiresAt) < new Date()) {
    throw httpError(401, "Refresh token invalido.");
  }

  record.revokedAt = nowIso();
  const nextRefreshToken = await createRefreshToken(record.userId, state);
  const accessToken = signAccessToken(record.userId);
  await saveState();
  setAuthCookies(res, accessToken, nextRefreshToken);

  res.json({ accessToken, refreshToken: nextRefreshToken });
}));

app.get("/auth/me", requireAuth, asyncHandler(async (req: AuthenticatedRequest, res) => {
  const state = await loadState();
  const user = state.users.find((item) => item.id === req.userId);
  res.json({ user: publicUser(user!) });
}));

app.post("/auth/verify-email", asyncHandler(async (req, res) => {
  const token = String(req.body.token ?? "");
  const state = await loadState();
  const record = state.emailVerificationTokens.find((item) => item.tokenHash === hashToken(token));

  if (!record || record.usedAt || new Date(record.expiresAt) < new Date()) {
    throw httpError(400, "Token de verificacao invalido ou expirado.");
  }

  const user = state.users.find((item) => item.id === record.userId);
  if (!user) throw httpError(404, "Usuario nao encontrado.");

  record.usedAt = nowIso();
  user.emailVerifiedAt = nowIso();
  const refreshToken = await createRefreshToken(user.id, state);
  const accessToken = signAccessToken(user.id);
  await saveState();
  setAuthCookies(res, accessToken, refreshToken);
  res.json({
    user: publicUser(user),
    accessToken,
    refreshToken,
    message: "E-mail verificado com sucesso."
  });
}));

app.post("/auth/logout", asyncHandler(async (req, res) => {
  const refreshToken = getCookie(req.headers.cookie, "refreshToken") ?? String(req.body?.refreshToken ?? "");
  if (refreshToken) {
    const state = await loadState();
    const record = state.refreshTokens.find((item) => item.tokenHash === hashToken(refreshToken));
    if (record && !record.revokedAt) {
      record.revokedAt = nowIso();
      await saveState();
    }
  }

  clearAuthCookies(res);
  res.json({ message: "Sessao encerrada." });
}));

app.post("/auth/request-password-reset", asyncHandler(async (req, res) => {
  const input = requestPasswordResetSchema.parse(req.body);
  const state = await loadState();
  const user = state.users.find((item) => item.email.toLowerCase() === input.email.toLowerCase());
  let resetTokenDev: string | null = null;

  if (user) {
    resetTokenDev = secureToken();
    const tokenRecord = {
      id: randomUUID(),
      userId: user.id,
      tokenHash: hashToken(resetTokenDev),
      expiresAt: addDaysIso(1),
      usedAt: null,
      createdAt: nowIso()
    };
    await sendPasswordResetEmail(user.email, resetTokenDev);
    state.passwordResetTokens.push(tokenRecord);
    await saveState();
  }

  res.json({
    message: "Se o e-mail existir, enviaremos instrucoes de recuperacao.",
    resetTokenDev: isProduction ? null : resetTokenDev
  });
}));

app.post("/auth/confirm-password-reset", asyncHandler(async (req, res) => {
  const input = confirmPasswordResetSchema.parse(req.body);
  const state = await loadState();
  const record = state.passwordResetTokens.find((item) => item.tokenHash === hashToken(input.token));

  if (!record || record.usedAt || new Date(record.expiresAt) < new Date()) {
    throw httpError(400, "Token de recuperacao invalido ou expirado.");
  }

  const user = state.users.find((item) => item.id === record.userId);
  if (!user) throw httpError(404, "Usuario nao encontrado.");

  record.usedAt = nowIso();
  user.passwordHash = await bcrypt.hash(input.password, 12);
  await saveState();
  res.json({ message: "Senha atualizada com sucesso." });
}));

app.get("/plans", requireAuth, asyncHandler(async (req: AuthenticatedRequest, res) => {
  const state = await loadState();
  const plans = state.plans
    .filter((plan) => plan.userId === req.userId && plan.status === "active")
    .map((plan) => hydratePlanProgress(plan, state.logs));
  res.json({ plans });
}));

app.post("/plans", requireAuth, asyncHandler(async (req: AuthenticatedRequest, res) => {
  const input = createPlanSchema.parse(req.body);
  const state = await loadState();
  const activeCount = state.plans.filter((plan) => plan.userId === req.userId && plan.status === "active").length;

  if (activeCount >= PLAN_LIMITS.maxActivePlansPerUser) {
    throw httpError(409, "Voce ja possui 2 planos ativos. Arquive um plano antes de criar outro.");
  }

  const disciplineNames = parseBulkText(input.disciplinesText, Number.MAX_SAFE_INTEGER);
  if (disciplineNames.length === 0) throw httpError(400, "Cole pelo menos uma disciplina.");
  if (disciplineNames.length > PLAN_LIMITS.maxDisciplinesPerPlan) {
    throw httpError(422, "O limite e de 100 disciplinas por plano.");
  }

  const planId = randomUUID();
  const plan: StudyPlan = {
    id: planId,
    userId: req.userId!,
    name: input.name,
    status: "active",
    createdAt: nowIso(),
    disciplines: disciplineNames.map((name, index) => ({
      id: randomUUID(),
      planId,
      name,
      position: index + 1,
      weight: 1,
      importance: 3,
      isActive: true,
      topics: []
    }))
  };

  state.plans.push(plan);
  await saveState();
  res.status(201).json({ plan });
}));

app.patch("/plans/:planId", requireAuth, asyncHandler(async (req: AuthenticatedRequest, res) => {
  const state = await loadState();
  const plan = assertOwnedPlan(state.plans, req.userId!, req.params.planId);
  const nextName = typeof req.body.name === "string" ? req.body.name.trim() : "";

  if (nextName.length < 2 || nextName.length > 120) {
    throw httpError(422, "Nome do plano deve ter entre 2 e 120 caracteres.");
  }

  plan.name = nextName;
  await saveState();
  res.json({ plan: hydratePlanProgress(plan, state.logs) });
}));

app.post("/plans/:planId/archive", requireAuth, asyncHandler(async (req: AuthenticatedRequest, res) => {
  const state = await loadState();
  const plan = assertOwnedPlan(state.plans, req.userId!, req.params.planId);

  plan.status = "archived";
  await saveState();
  res.json({ message: "Plano arquivado com sucesso." });
}));

app.post("/plans/:planId/disciplines/:disciplineId/topics", requireAuth, asyncHandler(async (req: AuthenticatedRequest, res) => {
  const input = createTopicsSchema.parse(req.body);
  const state = await loadState();
  const plan = assertOwnedPlan(state.plans, req.userId!, req.params.planId);
  const discipline = assertDiscipline(plan, req.params.disciplineId);
  const remainingSlots = PLAN_LIMITS.maxTopicsPerDiscipline - discipline.topics.length;

  if (remainingSlots <= 0) {
    throw httpError(409, "Esta disciplina ja possui 100 topicos.");
  }

  const names = parseBulkText(input.topicsText, Number.MAX_SAFE_INTEGER);
  const existing = new Set(discipline.topics.map((topic) => topic.name.toLowerCase()));
  const newNames = names.filter((name) => !existing.has(name.toLowerCase()));

  if (newNames.length > remainingSlots) {
    throw httpError(422, `O limite e de 100 topicos por disciplina. Restam ${remainingSlots} vagas.`);
  }

  const created = newNames
    .map((name, index) => ({
      id: randomUUID(),
      disciplineId: discipline.id,
      name,
      position: discipline.topics.length + index + 1,
      isActive: true
    }));

  discipline.topics.push(...created);
  await saveState();
  res.status(201).json({ discipline, createdCount: created.length });
}));

app.patch("/plans/:planId/disciplines/:disciplineId", requireAuth, asyncHandler(async (req: AuthenticatedRequest, res) => {
  const input = updateDisciplineSchema.parse(req.body);
  const state = await loadState();
  const plan = assertOwnedPlan(state.plans, req.userId!, req.params.planId);
  const discipline = assertDiscipline(plan, req.params.disciplineId);

  discipline.weight = input.weight;
  discipline.importance = input.importance;
  await saveState();
  res.json({ discipline });
}));

app.post("/plans/:planId/planning/generate", requireAuth, asyncHandler(async (req: AuthenticatedRequest, res) => {
  const input = planningSettingsSchema.parse(req.body);
  const state = await loadState();
  const plan = assertOwnedPlan(state.plans, req.userId!, req.params.planId);

  if (plan.disciplines.length === 0) {
    throw httpError(400, "Crie disciplinas antes de gerar um planejamento.");
  }

  plan.planning = {
    id: randomUUID(),
    type: input.type,
    weeklyMinutes: input.weeklyMinutes,
    dailyMinutes: input.dailyMinutes,
    restDays: input.restDays,
    isLooping: input.isLooping,
    cycles: input.type === "cycle"
      ? input.manualSessions?.length
        ? buildManualCycles(plan, input.manualSessions, input.cycleCount)
        : buildCycles(plan, input.weeklyMinutes)
      : [],
    calendarEvents: input.type === "calendar" ? buildCalendar(plan, input.dailyMinutes, input.restDays) : []
  };

  await saveState();
  res.json({ plan: hydratePlanProgress(plan, state.logs) });
}));

app.post("/study-logs", requireAuth, asyncHandler(async (req: AuthenticatedRequest, res) => {
  const input = studyLogSchema.parse(req.body);
  const state = await loadState();
  const plan = assertOwnedPlan(state.plans, req.userId!, input.planId);
  const discipline = assertDiscipline(plan, input.disciplineId);

  if (input.topicId && !discipline.topics.some((topic) => topic.id === input.topicId)) {
    throw httpError(400, "Topico nao pertence a disciplina selecionada.");
  }

  if (input.calendarEventId) {
    const event = plan.planning?.calendarEvents.find((item) => item.id === input.calendarEventId);
    if (!event || event.disciplineId !== discipline.id) {
      throw httpError(400, "Evento de calendario invalido para a disciplina selecionada.");
    }
  }

  const log: StudyLog = {
    id: randomUUID(),
    userId: req.userId!,
    planId: plan.id,
    disciplineId: discipline.id,
    topicId: input.topicId ?? null,
    calendarEventId: input.calendarEventId ?? null,
    studiedAt: nowIso(),
    studiedMinutes: input.studiedMinutes,
    questionsTotal: input.questionsTotal,
    errorsTotal: input.errorsTotal,
    quickNote: input.quickNote ?? "",
    isArchived: false
  };

  state.logs.push(log);
  upsertReviewItem(state.reviewItems, plan, discipline, log);
  await saveState();

  res.status(201).json({
    log,
    metrics: buildDashboardMetrics(state.plans, state.logs, req.userId!),
    plan: hydratePlanProgress(plan, state.logs)
  });
}));

app.get("/study-logs", requireAuth, asyncHandler(async (req: AuthenticatedRequest, res) => {
  const state = await loadState();
  const logs = state.logs
    .filter((log) => log.userId === req.userId && !log.isArchived)
    .sort((a, b) => b.studiedAt.localeCompare(a.studiedAt));
  res.json({ logs });
}));

app.get("/metrics/dashboard", requireAuth, asyncHandler(async (req: AuthenticatedRequest, res) => {
  const state = await loadState();
  res.json({ metrics: buildDashboardMetrics(state.plans, state.logs, req.userId!) });
}));

app.post("/metrics/reset", requireAuth, asyncHandler(async (req: AuthenticatedRequest, res) => {
  const state = await loadState();
  const reset = {
    id: randomUUID(),
    userId: req.userId!,
    resetAt: nowIso(),
    reason: typeof req.body.reason === "string" ? req.body.reason : undefined
  };

  state.metricResets.push(reset);
  for (const log of state.logs) {
    if (log.userId === req.userId && !log.isArchived) {
      log.isArchived = true;
      log.archivedByResetId = reset.id;
    }
  }

  await saveState();
  res.json({ reset, metrics: buildDashboardMetrics(state.plans, state.logs, req.userId!) });
}));

app.get("/reviews", requireAuth, asyncHandler(async (req: AuthenticatedRequest, res) => {
  const state = await loadState();
  const today = todayIso();
  const reviews = state.reviewItems
    .filter((item) => item.userId === req.userId && item.dueDate <= today)
    .map((item) => ({
      ...item,
      priorityScore: item.dueDate <= today ? item.priorityScore + 20 : item.priorityScore
    }))
    .sort((a, b) => {
      if (a.dueDate !== b.dueDate) return a.dueDate.localeCompare(b.dueDate);
      return b.priorityScore - a.priorityScore;
    });

  res.json({ reviews });
}));

app.post("/reviews/:reviewId/complete", requireAuth, asyncHandler(async (req: AuthenticatedRequest, res) => {
  const state = await loadState();
  const item = state.reviewItems.find((review) => review.id === req.params.reviewId && review.userId === req.userId);

  if (!item) throw httpError(404, "Item de revisao nao encontrado.");

  const accuracy = item.accuracyRate ?? 0.5;
  const interval = accuracy >= 0.85 ? 7 : accuracy >= 0.65 ? 3 : 1;
  item.dueDate = addDaysIso(interval);
  item.proficiency = Math.min(100, Math.round((item.proficiency + interval * 4) * 100) / 100);
  item.priorityScore = Math.max(0, Math.round((item.priorityScore - interval * 8) * 100) / 100);

  await saveState();
  res.json({ review: item });
}));

app.use((error: Error & { status?: number; issues?: unknown[] }, _req: Request, res: Response, _next: NextFunction) => {
  if (error.name === "ZodError") {
    res.status(422).json({ message: "Revise os campos informados.", issues: error.issues });
    return;
  }

  res.status(error.status ?? 500).json({
    message: error.status ? error.message : "Nao foi possivel concluir a operacao agora."
  });
});

export { app };

if (process.env.NODE_ENV !== "test") {
  app.listen(port, async () => {
    await loadState();
    console.log(`API pronta em http://localhost:${port}`);
  });
}

function asyncHandler<TReq extends Request = Request>(
  handler: (req: TReq, res: Response, next: NextFunction) => Promise<void>
) {
  return (req: TReq, res: Response, next: NextFunction) => {
    handler(req, res, next).catch(next);
  };
}

function httpError(status: number, message: string) {
  const error = new Error(message) as Error & { status: number };
  error.status = status;
  return error;
}

function secureToken() {
  return randomBytes(32).toString("base64url");
}

async function createRefreshToken(userId: string, state: Awaited<ReturnType<typeof loadState>>) {
  const refreshToken = secureToken();
  const expiresAt = new Date();
  expiresAt.setDate(expiresAt.getDate() + Number(process.env.REFRESH_TOKEN_EXPIRES_DAYS ?? 30));

  state.refreshTokens.push({
    id: randomUUID(),
    userId,
    tokenHash: hashToken(refreshToken),
    expiresAt: expiresAt.toISOString(),
    revokedAt: null,
    createdAt: nowIso()
  });

  return refreshToken;
}

function setAuthCookies(res: Response, accessToken: string, refreshToken: string) {
  const secure = isProduction || process.env.COOKIE_SECURE === "true";
  const sameSite = (process.env.COOKIE_SAMESITE ?? "lax") as "lax" | "strict" | "none";

  res.cookie("accessToken", accessToken, {
    httpOnly: true,
    secure,
    sameSite,
    path: "/",
    maxAge: 2 * 60 * 60 * 1000
  });
  res.cookie("refreshToken", refreshToken, {
    httpOnly: true,
    secure,
    sameSite,
    path: "/",
    maxAge: Number(process.env.REFRESH_TOKEN_EXPIRES_DAYS ?? 30) * 24 * 60 * 60 * 1000
  });
}

function clearAuthCookies(res: Response) {
  const secure = isProduction || process.env.COOKIE_SECURE === "true";
  const sameSite = (process.env.COOKIE_SAMESITE ?? "lax") as "lax" | "strict" | "none";

  res.clearCookie("accessToken", { httpOnly: true, secure, sameSite, path: "/" });
  res.clearCookie("refreshToken", { httpOnly: true, secure, sameSite, path: "/" });
}

function getCookie(cookieHeader: string | undefined, name: string) {
  if (!cookieHeader) return null;

  const cookies = cookieHeader.split(";").map((item) => item.trim());
  for (const cookie of cookies) {
    const [key, ...value] = cookie.split("=");
    if (key === name) return decodeURIComponent(value.join("="));
  }

  return null;
}

function buildCycles(plan: StudyPlan, weeklyMinutes: number): StudyCycle[] {
  const scoreTotal = plan.disciplines.reduce((total, discipline) => total + discipline.weight * discipline.importance, 0);
  const perCycleMinutes = Math.max(60, Math.floor(weeklyMinutes / 4));

  return [1, 2, 3, 4].map((cycleNumber) => ({
    id: randomUUID(),
    cycleNumber,
    title: `Ciclo ${cycleNumber}`,
    sessions: plan.disciplines.map((discipline, index) => {
      const score = discipline.weight * discipline.importance;
      const rawMinutes = Math.max(15, Math.round((perCycleMinutes * score) / scoreTotal / 5) * 5);
      return {
        id: randomUUID(),
        disciplineId: discipline.id,
        topicId: discipline.topics[0]?.id ?? null,
        plannedMinutes: rawMinutes,
        sortOrder: index + 1,
        studiedMinutes: 0
      } satisfies CycleSession;
    })
  }));
}

function buildManualCycles(
  plan: StudyPlan,
  sessions: Array<{ disciplineId: string; topicId?: string | null; plannedMinutes: number }>,
  cycleCount: number
): StudyCycle[] {
  const validSessions: Array<{ disciplineId: string; topicId: string | null; plannedMinutes: number }> = [];
  for (const session of sessions) {
      const discipline = plan.disciplines.find((item) => item.id === session.disciplineId && item.isActive);
      if (!discipline) continue;
      const topicId = session.topicId && discipline.topics.some((topic) => topic.id === session.topicId)
        ? session.topicId
        : discipline.topics[0]?.id ?? null;

      validSessions.push({
        disciplineId: discipline.id,
        topicId,
        plannedMinutes: session.plannedMinutes
      });
  }

  if (validSessions.length === 0) {
    throw httpError(400, "Informe pelo menos uma disciplina valida para montar o ciclo manual.");
  }

  return Array.from({ length: cycleCount }, (_, cycleIndex) => ({
    id: randomUUID(),
    cycleNumber: cycleIndex + 1,
    title: `Ciclo ${cycleIndex + 1}`,
    sessions: validSessions.map((session, sessionIndex) => ({
      id: randomUUID(),
      disciplineId: session.disciplineId,
      topicId: session.topicId,
      plannedMinutes: session.plannedMinutes,
      sortOrder: sessionIndex + 1,
      studiedMinutes: 0
    }))
  }));
}

function buildCalendar(plan: StudyPlan, dailyMinutes: number, restDays: number[]): CalendarEvent[] {
  const events: CalendarEvent[] = [];
  const weightedQueue = plan.disciplines.flatMap((discipline) => {
    const repeat = Math.max(1, discipline.weight + discipline.importance);
    return Array.from({ length: repeat }, () => discipline);
  });
  const date = new Date();
  let queueIndex = 0;

  while (events.length < 30) {
    date.setDate(date.getDate() + 1);
    if (restDays.includes(date.getDay())) continue;

    const discipline = weightedQueue[queueIndex % weightedQueue.length];
    queueIndex += 1;
    events.push({
      id: randomUUID(),
      disciplineId: discipline.id,
      topicId: discipline.topics[0]?.id ?? null,
      scheduledOn: date.toISOString().slice(0, 10),
      plannedMinutes: dailyMinutes,
      status: "pending",
      studiedMinutes: 0
    });
  }

  return events;
}
