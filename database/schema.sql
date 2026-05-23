CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE EXTENSION IF NOT EXISTS citext;

DO $$ BEGIN CREATE TYPE user_theme AS ENUM ('system', 'light', 'dark'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE plan_status AS ENUM ('active', 'archived'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE planning_type AS ENUM ('cycle', 'calendar'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE study_source AS ENUM ('timer', 'manual'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE calendar_status AS ENUM ('pending', 'partial', 'completed', 'skipped'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE bulk_import_entity AS ENUM ('discipline', 'topic'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name VARCHAR(120) NOT NULL,
  email CITEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  email_verified_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  deleted_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS user_preferences (
  user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE RESTRICT,
  theme user_theme NOT NULL DEFAULT 'system',
  timezone VARCHAR(80) NOT NULL DEFAULT 'America/Sao_Paulo',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS email_verification_tokens (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  expires_at TIMESTAMPTZ NOT NULL,
  used_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS password_reset_tokens (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  expires_at TIMESTAMPTZ NOT NULL,
  used_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS refresh_tokens (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  user_agent TEXT,
  ip_address INET,
  expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS study_plans (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  name VARCHAR(120) NOT NULL,
  description TEXT,
  status plan_status NOT NULL DEFAULT 'active',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  archived_at TIMESTAMPTZ,
  UNIQUE (id, user_id)
);

CREATE TABLE IF NOT EXISTS disciplines (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  plan_id UUID NOT NULL REFERENCES study_plans(id) ON DELETE RESTRICT,
  name VARCHAR(160) NOT NULL,
  position SMALLINT NOT NULL CHECK (position BETWEEN 1 AND 100),
  weight SMALLINT NOT NULL DEFAULT 1 CHECK (weight BETWEEN 1 AND 3),
  importance SMALLINT NOT NULL DEFAULT 3 CHECK (importance BETWEEN 1 AND 5),
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (plan_id, position),
  UNIQUE (plan_id, name),
  UNIQUE (id, plan_id)
);

CREATE TABLE IF NOT EXISTS topics (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  discipline_id UUID NOT NULL REFERENCES disciplines(id) ON DELETE RESTRICT,
  name VARCHAR(180) NOT NULL,
  position SMALLINT NOT NULL CHECK (position BETWEEN 1 AND 100),
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (discipline_id, position),
  UNIQUE (discipline_id, name),
  UNIQUE (id, discipline_id)
);

CREATE TABLE IF NOT EXISTS bulk_import_batches (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  plan_id UUID NOT NULL REFERENCES study_plans(id) ON DELETE RESTRICT,
  entity bulk_import_entity NOT NULL,
  discipline_id UUID REFERENCES disciplines(id) ON DELETE RESTRICT,
  raw_text TEXT NOT NULL,
  created_count INTEGER NOT NULL DEFAULT 0 CHECK (created_count >= 0),
  rejected_count INTEGER NOT NULL DEFAULT 0 CHECK (rejected_count >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT topic_import_requires_discipline CHECK (
    entity = 'discipline'
    OR discipline_id IS NOT NULL
  )
);

CREATE TABLE IF NOT EXISTS planning_settings (
  plan_id UUID PRIMARY KEY REFERENCES study_plans(id) ON DELETE RESTRICT,
  weekly_minutes INTEGER NOT NULL CHECK (weekly_minutes > 0),
  daily_minutes INTEGER NOT NULL CHECK (daily_minutes > 0),
  preferred_type planning_type NOT NULL DEFAULT 'cycle',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS planning_rest_days (
  plan_id UUID NOT NULL REFERENCES study_plans(id) ON DELETE RESTRICT,
  weekday SMALLINT NOT NULL CHECK (weekday BETWEEN 0 AND 6),
  PRIMARY KEY (plan_id, weekday)
);

CREATE TABLE IF NOT EXISTS plannings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  plan_id UUID NOT NULL REFERENCES study_plans(id) ON DELETE RESTRICT,
  type planning_type NOT NULL,
  title VARCHAR(120) NOT NULL,
  starts_on DATE NOT NULL,
  ends_on DATE,
  is_active BOOLEAN NOT NULL DEFAULT true,
  is_looping BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS study_cycles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  planning_id UUID NOT NULL REFERENCES plannings(id) ON DELETE RESTRICT,
  cycle_number SMALLINT NOT NULL CHECK (cycle_number BETWEEN 1 AND 4),
  title VARCHAR(80) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (planning_id, cycle_number)
);

CREATE TABLE IF NOT EXISTS cycle_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  cycle_id UUID NOT NULL REFERENCES study_cycles(id) ON DELETE RESTRICT,
  discipline_id UUID NOT NULL REFERENCES disciplines(id) ON DELETE RESTRICT,
  topic_id UUID REFERENCES topics(id) ON DELETE RESTRICT,
  planned_minutes INTEGER NOT NULL CHECK (planned_minutes > 0),
  sort_order SMALLINT NOT NULL CHECK (sort_order > 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (cycle_id, sort_order)
);

CREATE TABLE IF NOT EXISTS calendar_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  planning_id UUID NOT NULL REFERENCES plannings(id) ON DELETE RESTRICT,
  discipline_id UUID NOT NULL REFERENCES disciplines(id) ON DELETE RESTRICT,
  topic_id UUID REFERENCES topics(id) ON DELETE RESTRICT,
  scheduled_on DATE NOT NULL,
  planned_minutes INTEGER NOT NULL CHECK (planned_minutes > 0),
  status calendar_status NOT NULL DEFAULT 'pending',
  sort_order SMALLINT NOT NULL DEFAULT 1 CHECK (sort_order > 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS metric_resets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  reset_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS study_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  plan_id UUID NOT NULL REFERENCES study_plans(id) ON DELETE RESTRICT,
  discipline_id UUID NOT NULL REFERENCES disciplines(id) ON DELETE RESTRICT,
  topic_id UUID REFERENCES topics(id) ON DELETE RESTRICT,
  planning_id UUID REFERENCES plannings(id) ON DELETE SET NULL,
  cycle_session_id UUID REFERENCES cycle_sessions(id) ON DELETE SET NULL,
  calendar_event_id UUID REFERENCES calendar_events(id) ON DELETE SET NULL,
  source study_source NOT NULL DEFAULT 'manual',
  studied_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  started_at TIMESTAMPTZ,
  ended_at TIMESTAMPTZ,
  studied_minutes INTEGER NOT NULL CHECK (studied_minutes > 0),
  questions_total INTEGER NOT NULL DEFAULT 0 CHECK (questions_total >= 0),
  errors_total INTEGER NOT NULL DEFAULT 0 CHECK (errors_total >= 0),
  quick_note TEXT,
  is_archived BOOLEAN NOT NULL DEFAULT false,
  archived_at TIMESTAMPTZ,
  archived_by_reset_id UUID REFERENCES metric_resets(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  FOREIGN KEY (plan_id, user_id) REFERENCES study_plans(id, user_id) ON DELETE RESTRICT,
  FOREIGN KEY (discipline_id, plan_id) REFERENCES disciplines(id, plan_id) ON DELETE RESTRICT,
  FOREIGN KEY (topic_id, discipline_id) REFERENCES topics(id, discipline_id) ON DELETE RESTRICT,
  CONSTRAINT questions_errors_valid CHECK (errors_total <= questions_total),
  CONSTRAINT timer_range_valid CHECK (
    started_at IS NULL
    OR ended_at IS NULL
    OR ended_at >= started_at
  )
);

CREATE TABLE IF NOT EXISTS review_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  plan_id UUID NOT NULL REFERENCES study_plans(id) ON DELETE RESTRICT,
  discipline_id UUID NOT NULL REFERENCES disciplines(id) ON DELETE RESTRICT,
  topic_id UUID REFERENCES topics(id) ON DELETE RESTRICT,
  proficiency NUMERIC(5,2) NOT NULL DEFAULT 0 CHECK (proficiency BETWEEN 0 AND 100),
  accuracy_rate NUMERIC(5,4) CHECK (accuracy_rate BETWEEN 0 AND 1),
  due_date DATE NOT NULL DEFAULT CURRENT_DATE,
  last_reviewed_at TIMESTAMPTZ,
  interval_days INTEGER NOT NULL DEFAULT 1 CHECK (interval_days > 0),
  priority_score NUMERIC(8,4) NOT NULL DEFAULT 0,
  is_suspended BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
  ,
  FOREIGN KEY (plan_id, user_id) REFERENCES study_plans(id, user_id) ON DELETE RESTRICT,
  FOREIGN KEY (discipline_id, plan_id) REFERENCES disciplines(id, plan_id) ON DELETE RESTRICT,
  FOREIGN KEY (topic_id, discipline_id) REFERENCES topics(id, discipline_id) ON DELETE RESTRICT
);

CREATE TABLE IF NOT EXISTS review_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  review_item_id UUID NOT NULL REFERENCES review_items(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  reviewed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  questions_total INTEGER NOT NULL DEFAULT 0 CHECK (questions_total >= 0),
  errors_total INTEGER NOT NULL DEFAULT 0 CHECK (errors_total >= 0),
  proficiency_before NUMERIC(5,2) CHECK (proficiency_before BETWEEN 0 AND 100),
  proficiency_after NUMERIC(5,2) CHECK (proficiency_after BETWEEN 0 AND 100),
  next_due_date DATE NOT NULL,
  note TEXT,
  CONSTRAINT review_questions_errors_valid CHECK (errors_total <= questions_total)
);

CREATE OR REPLACE FUNCTION enforce_active_plan_limit()
RETURNS TRIGGER AS $$
BEGIN
  IF NEW.status = 'active' THEN
    IF (
      SELECT count(*)
      FROM study_plans
      WHERE user_id = NEW.user_id
        AND status = 'active'
        AND id <> NEW.id
    ) >= 2 THEN
      RAISE EXCEPTION 'active_plan_limit_exceeded';
    END IF;
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_enforce_active_plan_limit ON study_plans;

CREATE TRIGGER trg_enforce_active_plan_limit
BEFORE INSERT OR UPDATE OF status, user_id ON study_plans
FOR EACH ROW
EXECUTE FUNCTION enforce_active_plan_limit();

CREATE INDEX IF NOT EXISTS idx_refresh_tokens_user_active
  ON refresh_tokens (user_id, expires_at)
  WHERE revoked_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_study_plans_user_status
  ON study_plans (user_id, status);

CREATE INDEX IF NOT EXISTS idx_disciplines_plan_active
  ON disciplines (plan_id, is_active);

CREATE INDEX IF NOT EXISTS idx_topics_discipline_active
  ON topics (discipline_id, is_active);

CREATE INDEX IF NOT EXISTS idx_plannings_plan_active
  ON plannings (plan_id, is_active);

CREATE INDEX IF NOT EXISTS idx_calendar_events_planning_date
  ON calendar_events (planning_id, scheduled_on);

CREATE INDEX IF NOT EXISTS idx_study_logs_user_current
  ON study_logs (user_id, is_archived, studied_at DESC);

CREATE INDEX IF NOT EXISTS idx_study_logs_plan_filters
  ON study_logs (plan_id, discipline_id, topic_id, studied_at DESC);

CREATE INDEX IF NOT EXISTS idx_review_items_queue
  ON review_items (user_id, due_date, priority_score DESC)
  WHERE is_suspended = false;

CREATE UNIQUE INDEX IF NOT EXISTS uq_review_items_topic
  ON review_items (user_id, discipline_id, topic_id)
  WHERE topic_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_review_items_discipline_only
  ON review_items (user_id, discipline_id)
  WHERE topic_id IS NULL;

CREATE OR REPLACE VIEW dashboard_metrics_current AS
SELECT
  user_id,
  count(*) AS study_log_count,
  coalesce(sum(studied_minutes), 0) AS studied_minutes,
  coalesce(sum(questions_total), 0) AS questions_total,
  coalesce(sum(errors_total), 0) AS errors_total,
  CASE
    WHEN coalesce(sum(questions_total), 0) = 0 THEN NULL
    ELSE round(
      ((sum(questions_total) - sum(errors_total))::numeric / sum(questions_total)::numeric) * 100,
      2
    )
  END AS accuracy_percent
FROM study_logs
WHERE is_archived = false
GROUP BY user_id;
