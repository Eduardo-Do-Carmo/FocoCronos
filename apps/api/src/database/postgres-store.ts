import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import pg from "pg";
import type {
  AppState,
  CalendarEvent,
  CycleSession,
  Discipline,
  RefreshTokenRecord,
  ReviewItem,
  StudyCycle,
  StudyLog,
  StudyPlan,
  TokenRecord,
  UserRecord
} from "../types.js";

const { Pool } = pg;

let pool: pg.Pool | null = null;

export function isPostgresEnabled() {
  return Boolean(process.env.DATABASE_URL);
}

export function getStorageKind() {
  return isPostgresEnabled() ? "postgres" : "json-dev";
}

function getPool() {
  if (!pool) {
    if (!process.env.DATABASE_URL) {
      throw new Error("DATABASE_URL nao configurada.");
    }

    pool = new Pool({
      connectionString: process.env.DATABASE_URL,
      max: Number(process.env.PG_POOL_MAX ?? 10)
    });
  }

  return pool;
}

export async function runMigrations() {
  const schemaPath = fileURLToPath(new URL("../../../../database/schema.sql", import.meta.url));
  const schema = await readFile(schemaPath, "utf8");
  const database = getPool();
  const version = "20260522_initial_schema";

  await database.query(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version TEXT PRIMARY KEY,
      applied_at TIMESTAMPTZ NOT NULL DEFAULT now()
    )
  `);

  const existing = await database.query("SELECT 1 FROM schema_migrations WHERE version = $1", [version]);
  if (existing.rowCount) return false;

  const client = await database.connect();
  try {
    await client.query("BEGIN");
    await client.query(schema);
    await client.query("INSERT INTO schema_migrations (version) VALUES ($1)", [version]);
    await client.query("COMMIT");
    return true;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

export async function closePostgresPool() {
  if (pool) {
    await pool.end();
    pool = null;
  }
}

export async function loadPostgresState(): Promise<AppState> {
  const client = await getPool().connect();

  try {
    const [
      usersResult,
      emailTokensResult,
      passwordTokensResult,
      refreshTokensResult,
      plansResult,
      disciplinesResult,
      topicsResult,
      settingsResult,
      restDaysResult,
      planningsResult,
      cyclesResult,
      cycleSessionsResult,
      calendarEventsResult,
      resetsResult,
      logsResult,
      reviewItemsResult
    ] = await Promise.all([
      client.query("SELECT u.*, coalesce(p.theme::text, 'system') AS theme FROM users u LEFT JOIN user_preferences p ON p.user_id = u.id WHERE u.deleted_at IS NULL"),
      client.query("SELECT * FROM email_verification_tokens"),
      client.query("SELECT * FROM password_reset_tokens"),
      client.query("SELECT * FROM refresh_tokens"),
      client.query("SELECT * FROM study_plans"),
      client.query("SELECT * FROM disciplines"),
      client.query("SELECT * FROM topics"),
      client.query("SELECT * FROM planning_settings"),
      client.query("SELECT * FROM planning_rest_days"),
      client.query("SELECT * FROM plannings"),
      client.query("SELECT * FROM study_cycles"),
      client.query("SELECT * FROM cycle_sessions"),
      client.query("SELECT * FROM calendar_events"),
      client.query("SELECT * FROM metric_resets"),
      client.query("SELECT * FROM study_logs"),
      client.query("SELECT * FROM review_items")
    ]);

    const topicsByDiscipline = new Map<string, Discipline["topics"]>();
    for (const row of topicsResult.rows) {
      const topic = {
        id: row.id,
        disciplineId: row.discipline_id,
        name: row.name,
        position: row.position,
        isActive: row.is_active
      };
      topicsByDiscipline.set(row.discipline_id, [...(topicsByDiscipline.get(row.discipline_id) ?? []), topic]);
    }

    const disciplinesByPlan = new Map<string, Discipline[]>();
    for (const row of disciplinesResult.rows) {
      const discipline: Discipline = {
        id: row.id,
        planId: row.plan_id,
        name: row.name,
        position: row.position,
        weight: row.weight,
        importance: row.importance,
        isActive: row.is_active,
        topics: (topicsByDiscipline.get(row.id) ?? []).sort((a, b) => a.position - b.position)
      };
      disciplinesByPlan.set(row.plan_id, [...(disciplinesByPlan.get(row.plan_id) ?? []), discipline]);
    }

    const settingsByPlan = new Map(settingsResult.rows.map((row) => [row.plan_id, row]));
    const restDaysByPlan = new Map<string, number[]>();
    for (const row of restDaysResult.rows) {
      restDaysByPlan.set(row.plan_id, [...(restDaysByPlan.get(row.plan_id) ?? []), row.weekday]);
    }

    const sessionsByCycle = new Map<string, CycleSession[]>();
    for (const row of cycleSessionsResult.rows) {
      const session: CycleSession = {
        id: row.id,
        disciplineId: row.discipline_id,
        topicId: row.topic_id,
        plannedMinutes: row.planned_minutes,
        sortOrder: row.sort_order,
        studiedMinutes: 0
      };
      sessionsByCycle.set(row.cycle_id, [...(sessionsByCycle.get(row.cycle_id) ?? []), session]);
    }

    const cyclesByPlanning = new Map<string, StudyCycle[]>();
    for (const row of cyclesResult.rows) {
      const cycle: StudyCycle = {
        id: row.id,
        cycleNumber: row.cycle_number,
        title: row.title,
        sessions: (sessionsByCycle.get(row.id) ?? []).sort((a, b) => a.sortOrder - b.sortOrder)
      };
      cyclesByPlanning.set(row.planning_id, [...(cyclesByPlanning.get(row.planning_id) ?? []), cycle]);
    }

    const calendarByPlanning = new Map<string, CalendarEvent[]>();
    for (const row of calendarEventsResult.rows) {
      const event: CalendarEvent = {
        id: row.id,
        disciplineId: row.discipline_id,
        topicId: row.topic_id,
        scheduledOn: isoDate(row.scheduled_on),
        plannedMinutes: row.planned_minutes,
        status: row.status,
        studiedMinutes: 0
      };
      calendarByPlanning.set(row.planning_id, [...(calendarByPlanning.get(row.planning_id) ?? []), event]);
    }

    const planningByPlan = new Map<string, StudyPlan["planning"]>();
    for (const row of planningsResult.rows) {
      const settings = settingsByPlan.get(row.plan_id);
      planningByPlan.set(row.plan_id, {
        id: row.id,
        type: row.type,
        weeklyMinutes: settings?.weekly_minutes ?? 60,
        dailyMinutes: settings?.daily_minutes ?? 60,
        restDays: (restDaysByPlan.get(row.plan_id) ?? []).sort((a, b) => a - b),
        isLooping: row.is_looping,
        cycles: (cyclesByPlanning.get(row.id) ?? []).sort((a, b) => a.cycleNumber - b.cycleNumber),
        calendarEvents: (calendarByPlanning.get(row.id) ?? []).sort((a, b) => a.scheduledOn.localeCompare(b.scheduledOn))
      });
    }

    return {
      users: usersResult.rows.map(mapUser),
      emailVerificationTokens: emailTokensResult.rows.map(mapToken),
      passwordResetTokens: passwordTokensResult.rows.map(mapToken),
      refreshTokens: refreshTokensResult.rows.map(mapRefreshToken),
      plans: plansResult.rows.map((row): StudyPlan => ({
        id: row.id,
        userId: row.user_id,
        name: row.name,
        status: row.status,
        createdAt: isoDateTime(row.created_at),
        disciplines: (disciplinesByPlan.get(row.id) ?? []).sort((a, b) => a.position - b.position),
        planning: planningByPlan.get(row.id)
      })),
      logs: logsResult.rows.map(mapStudyLog),
      reviewItems: reviewItemsResult.rows.map(mapReviewItem),
      metricResets: resetsResult.rows.map((row) => ({
        id: row.id,
        userId: row.user_id,
        resetAt: isoDateTime(row.reset_at),
        reason: row.reason ?? undefined
      }))
    };
  } finally {
    client.release();
  }
}

export async function savePostgresState(state: AppState) {
  const client = await getPool().connect();

  try {
    await client.query("BEGIN");
    await client.query("SELECT pg_advisory_xact_lock(8600522)");

    for (const user of state.users) {
      await client.query(
        `INSERT INTO users (id, name, email, password_hash, email_verified_at, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, now())
         ON CONFLICT (id) DO UPDATE SET
           name = EXCLUDED.name,
           email = EXCLUDED.email,
           password_hash = EXCLUDED.password_hash,
           email_verified_at = EXCLUDED.email_verified_at,
           updated_at = now()`,
        [user.id, user.name, user.email, user.passwordHash, user.emailVerifiedAt, user.createdAt]
      );
      await client.query(
        `INSERT INTO user_preferences (user_id, theme, updated_at)
         VALUES ($1, $2, now())
         ON CONFLICT (user_id) DO UPDATE SET
           theme = EXCLUDED.theme,
           updated_at = now()`,
        [user.id, user.theme ?? "system"]
      );
    }

    for (const token of state.emailVerificationTokens) {
      await insertToken(client, "email_verification_tokens", token);
    }
    for (const token of state.passwordResetTokens) {
      await insertToken(client, "password_reset_tokens", token);
    }
    for (const token of state.refreshTokens) {
      await client.query(
        `INSERT INTO refresh_tokens (id, user_id, token_hash, expires_at, revoked_at, created_at)
         VALUES ($1, $2, $3, $4, $5, $6)
         ON CONFLICT (id) DO UPDATE SET
           token_hash = EXCLUDED.token_hash,
           expires_at = EXCLUDED.expires_at,
           revoked_at = EXCLUDED.revoked_at`,
        [token.id, token.userId, token.tokenHash, token.expiresAt, token.revokedAt, token.createdAt]
      );
    }

    for (const plan of state.plans) {
      await client.query(
        `INSERT INTO study_plans (id, user_id, name, status, created_at, updated_at, archived_at)
         VALUES ($1, $2, $3, $4, $5, now(), CASE WHEN $4 = 'archived' THEN now() ELSE NULL END)
         ON CONFLICT (id) DO UPDATE SET
           name = EXCLUDED.name,
           status = EXCLUDED.status,
           archived_at = CASE
             WHEN EXCLUDED.status = 'archived' THEN coalesce(study_plans.archived_at, now())
             ELSE NULL
           END,
           updated_at = now()`,
        [plan.id, plan.userId, plan.name, plan.status, plan.createdAt]
      );

      for (const discipline of plan.disciplines) {
        await client.query(
          `INSERT INTO disciplines (id, plan_id, name, position, weight, importance, is_active, created_at, updated_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, now(), now())
           ON CONFLICT (id) DO UPDATE SET
             name = EXCLUDED.name,
             position = EXCLUDED.position,
             weight = EXCLUDED.weight,
             importance = EXCLUDED.importance,
             is_active = EXCLUDED.is_active,
             updated_at = now()`,
          [
            discipline.id,
            plan.id,
            discipline.name,
            discipline.position,
            discipline.weight,
            discipline.importance,
            discipline.isActive
          ]
        );

        for (const topic of discipline.topics) {
          await client.query(
            `INSERT INTO topics (id, discipline_id, name, position, is_active, created_at, updated_at)
             VALUES ($1, $2, $3, $4, $5, now(), now())
             ON CONFLICT (id) DO UPDATE SET
               name = EXCLUDED.name,
               position = EXCLUDED.position,
               is_active = EXCLUDED.is_active,
               updated_at = now()`,
            [topic.id, discipline.id, topic.name, topic.position, topic.isActive]
          );
        }
      }

      if (plan.planning) {
        await replacePlanningChildren(client, plan.id, plan.planning.id);
        await client.query(
          `INSERT INTO planning_settings (plan_id, weekly_minutes, daily_minutes, preferred_type, created_at, updated_at)
           VALUES ($1, $2, $3, $4, now(), now())
           ON CONFLICT (plan_id) DO UPDATE SET
             weekly_minutes = EXCLUDED.weekly_minutes,
             daily_minutes = EXCLUDED.daily_minutes,
             preferred_type = EXCLUDED.preferred_type,
             updated_at = now()`,
          [plan.id, plan.planning.weeklyMinutes, plan.planning.dailyMinutes, plan.planning.type]
        );

        await client.query("DELETE FROM planning_rest_days WHERE plan_id = $1", [plan.id]);
        for (const weekday of plan.planning.restDays) {
          await client.query(
            "INSERT INTO planning_rest_days (plan_id, weekday) VALUES ($1, $2) ON CONFLICT DO NOTHING",
            [plan.id, weekday]
          );
        }

        await client.query(
          `INSERT INTO plannings (id, plan_id, type, title, starts_on, is_active, is_looping, created_at, updated_at)
           VALUES ($1, $2, $3, $4, CURRENT_DATE, true, $5, now(), now())
           ON CONFLICT (id) DO UPDATE SET
             type = EXCLUDED.type,
             title = EXCLUDED.title,
             is_active = EXCLUDED.is_active,
             is_looping = EXCLUDED.is_looping,
             updated_at = now()`,
          [plan.planning.id, plan.id, plan.planning.type, plan.planning.type === "cycle" ? "Ciclo de estudos" : "Cronograma", plan.planning.isLooping]
        );

        for (const cycle of plan.planning.cycles) {
          await client.query(
            `INSERT INTO study_cycles (id, planning_id, cycle_number, title, created_at)
             VALUES ($1, $2, $3, $4, now())
             ON CONFLICT (id) DO UPDATE SET
               cycle_number = EXCLUDED.cycle_number,
               title = EXCLUDED.title`,
            [cycle.id, plan.planning.id, cycle.cycleNumber, cycle.title]
          );

          for (const session of cycle.sessions) {
            await client.query(
              `INSERT INTO cycle_sessions (id, cycle_id, discipline_id, topic_id, planned_minutes, sort_order, created_at)
               VALUES ($1, $2, $3, $4, $5, $6, now())
               ON CONFLICT (id) DO UPDATE SET
                 discipline_id = EXCLUDED.discipline_id,
                 topic_id = EXCLUDED.topic_id,
                 planned_minutes = EXCLUDED.planned_minutes,
                 sort_order = EXCLUDED.sort_order`,
              [session.id, cycle.id, session.disciplineId, session.topicId, session.plannedMinutes, session.sortOrder]
            );
          }
        }

        for (const [index, event] of plan.planning.calendarEvents.entries()) {
          await client.query(
            `INSERT INTO calendar_events (id, planning_id, discipline_id, topic_id, scheduled_on, planned_minutes, status, sort_order, created_at, updated_at)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, now(), now())
             ON CONFLICT (id) DO UPDATE SET
               discipline_id = EXCLUDED.discipline_id,
               topic_id = EXCLUDED.topic_id,
               scheduled_on = EXCLUDED.scheduled_on,
               planned_minutes = EXCLUDED.planned_minutes,
               status = EXCLUDED.status,
               sort_order = EXCLUDED.sort_order,
               updated_at = now()`,
            [event.id, plan.planning.id, event.disciplineId, event.topicId, event.scheduledOn, event.plannedMinutes, event.status, index + 1]
          );
        }
      } else {
        await replacePlanningChildren(client, plan.id, null);
        await client.query("DELETE FROM planning_rest_days WHERE plan_id = $1", [plan.id]);
      }
    }

    for (const reset of state.metricResets) {
      await client.query(
        `INSERT INTO metric_resets (id, user_id, reset_at, reason, created_at)
         VALUES ($1, $2, $3, $4, now())
         ON CONFLICT (id) DO UPDATE SET reason = EXCLUDED.reason`,
        [reset.id, reset.userId, reset.resetAt, reset.reason ?? null]
      );
    }

    for (const log of state.logs) {
      await client.query(
        `INSERT INTO study_logs (
          id, user_id, plan_id, discipline_id, topic_id, calendar_event_id, studied_at, studied_minutes,
          questions_total, errors_total, quick_note, is_archived, archived_at, archived_by_reset_id, created_at, updated_at
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, now(), now())
        ON CONFLICT (id) DO UPDATE SET
          calendar_event_id = EXCLUDED.calendar_event_id,
          studied_at = EXCLUDED.studied_at,
          studied_minutes = EXCLUDED.studied_minutes,
          questions_total = EXCLUDED.questions_total,
          errors_total = EXCLUDED.errors_total,
          quick_note = EXCLUDED.quick_note,
          is_archived = EXCLUDED.is_archived,
          archived_at = CASE
            WHEN EXCLUDED.is_archived THEN coalesce(study_logs.archived_at, now())
            ELSE NULL
          END,
          archived_by_reset_id = EXCLUDED.archived_by_reset_id,
          updated_at = now()`,
        [
          log.id,
          log.userId,
          log.planId,
          log.disciplineId,
          log.topicId,
          log.calendarEventId ?? null,
          log.studiedAt,
          log.studiedMinutes,
          log.questionsTotal,
          log.errorsTotal,
          log.quickNote ?? null,
          log.isArchived,
          log.isArchived ? log.studiedAt : null,
          log.archivedByResetId ?? null
        ]
      );
    }

    for (const review of state.reviewItems) {
      await client.query(
        `INSERT INTO review_items (
          id, user_id, plan_id, discipline_id, topic_id, proficiency,
          accuracy_rate, due_date, priority_score, created_at, updated_at
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, now(), now())
        ON CONFLICT (id) DO UPDATE SET
          proficiency = EXCLUDED.proficiency,
          accuracy_rate = EXCLUDED.accuracy_rate,
          due_date = EXCLUDED.due_date,
          priority_score = EXCLUDED.priority_score,
          updated_at = now()`,
        [
          review.id,
          review.userId,
          review.planId,
          review.disciplineId,
          review.topicId,
          review.proficiency,
          review.accuracyRate,
          review.dueDate,
          review.priorityScore
        ]
      );
    }

    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

async function replacePlanningChildren(client: pg.PoolClient, planId: string, currentPlanningId: string | null) {
  await client.query(
    `DELETE FROM calendar_events
     WHERE planning_id IN (
       SELECT id FROM plannings WHERE plan_id = $1 AND ($2::uuid IS NULL OR id <> $2::uuid)
     )`,
    [planId, currentPlanningId]
  );
  await client.query(
    `DELETE FROM cycle_sessions
     WHERE cycle_id IN (
       SELECT cycle.id
       FROM study_cycles cycle
       JOIN plannings planning ON planning.id = cycle.planning_id
       WHERE planning.plan_id = $1 AND ($2::uuid IS NULL OR planning.id <> $2::uuid)
     )`,
    [planId, currentPlanningId]
  );
  await client.query(
    `DELETE FROM study_cycles
     WHERE planning_id IN (
       SELECT id FROM plannings WHERE plan_id = $1 AND ($2::uuid IS NULL OR id <> $2::uuid)
     )`,
    [planId, currentPlanningId]
  );
  await client.query(
    "DELETE FROM plannings WHERE plan_id = $1 AND ($2::uuid IS NULL OR id <> $2::uuid)",
    [planId, currentPlanningId]
  );

  if (!currentPlanningId) return;

  await client.query("DELETE FROM calendar_events WHERE planning_id = $1", [currentPlanningId]);
  await client.query(
    "DELETE FROM cycle_sessions WHERE cycle_id IN (SELECT id FROM study_cycles WHERE planning_id = $1)",
    [currentPlanningId]
  );
  await client.query("DELETE FROM study_cycles WHERE planning_id = $1", [currentPlanningId]);
}

function mapUser(row: Record<string, unknown>): UserRecord {
  return {
    id: String(row.id),
    name: String(row.name),
    email: String(row.email),
    passwordHash: String(row.password_hash),
    emailVerifiedAt: row.email_verified_at ? isoDateTime(row.email_verified_at) : null,
    theme: row.theme === "light" || row.theme === "dark" ? row.theme : "system",
    createdAt: isoDateTime(row.created_at)
  };
}

function mapToken(row: Record<string, unknown>): TokenRecord {
  return {
    id: String(row.id),
    userId: String(row.user_id),
    tokenHash: String(row.token_hash),
    expiresAt: isoDateTime(row.expires_at),
    usedAt: row.used_at ? isoDateTime(row.used_at) : null,
    createdAt: isoDateTime(row.created_at)
  };
}

function mapRefreshToken(row: Record<string, unknown>): RefreshTokenRecord {
  return {
    id: String(row.id),
    userId: String(row.user_id),
    tokenHash: String(row.token_hash),
    expiresAt: isoDateTime(row.expires_at),
    revokedAt: row.revoked_at ? isoDateTime(row.revoked_at) : null,
    createdAt: isoDateTime(row.created_at)
  };
}

function mapStudyLog(row: Record<string, unknown>): StudyLog {
  return {
    id: String(row.id),
    userId: String(row.user_id),
    planId: String(row.plan_id),
    disciplineId: String(row.discipline_id),
    topicId: row.topic_id ? String(row.topic_id) : null,
    calendarEventId: row.calendar_event_id ? String(row.calendar_event_id) : null,
    studiedAt: isoDateTime(row.studied_at),
    studiedMinutes: Number(row.studied_minutes),
    questionsTotal: Number(row.questions_total),
    errorsTotal: Number(row.errors_total),
    quickNote: row.quick_note ? String(row.quick_note) : "",
    isArchived: Boolean(row.is_archived),
    archivedByResetId: row.archived_by_reset_id ? String(row.archived_by_reset_id) : null
  };
}

function mapReviewItem(row: Record<string, unknown>): ReviewItem {
  return {
    id: String(row.id),
    userId: String(row.user_id),
    planId: String(row.plan_id),
    disciplineId: String(row.discipline_id),
    topicId: row.topic_id ? String(row.topic_id) : null,
    title: "",
    proficiency: Number(row.proficiency),
    accuracyRate: row.accuracy_rate === null ? null : Number(row.accuracy_rate),
    dueDate: isoDate(row.due_date),
    priorityScore: Number(row.priority_score),
    questionsTotal: 0,
    errorsTotal: 0
  };
}

async function insertToken(client: pg.PoolClient, table: string, token: TokenRecord) {
  await client.query(
    `INSERT INTO ${table} (id, user_id, token_hash, expires_at, used_at, created_at)
     VALUES ($1, $2, $3, $4, $5, $6)
     ON CONFLICT (id) DO UPDATE SET
       expires_at = EXCLUDED.expires_at,
       used_at = EXCLUDED.used_at`,
    [token.id, token.userId, token.tokenHash, token.expiresAt, token.usedAt, token.createdAt]
  );
}

function isoDateTime(value: unknown) {
  return value instanceof Date ? value.toISOString() : new Date(String(value)).toISOString();
}

function isoDate(value: unknown) {
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  return String(value).slice(0, 10);
}
