import { mkdir, readFile, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { AppState } from "./types.js";
import {
  getStorageKind,
  isPostgresEnabled,
  loadPostgresState,
  savePostgresState
} from "./database/postgres-store.js";

const dataFile = fileURLToPath(new URL("../../../.data/dev-db.json", import.meta.url));

const initialState: AppState = {
  users: [],
  emailVerificationTokens: [],
  passwordResetTokens: [],
  refreshTokens: [],
  plans: [],
  logs: [],
  reviewItems: [],
  metricResets: []
};

let state: AppState | null = null;

export function hashToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

export async function loadState() {
  if (isPostgresEnabled()) {
    state = await loadPostgresState();
    enrichReviewItems(state);
    return state;
  }

  if (state) return state;

  try {
    const raw = await readFile(dataFile, "utf8");
    state = { ...initialState, ...JSON.parse(raw) } as AppState;
  } catch {
    state = structuredClone(initialState);
    await saveState();
  }

  return state;
}

export async function saveState() {
  if (!state) state = structuredClone(initialState);
  if (isPostgresEnabled()) {
    await savePostgresState(state);
    return;
  }

  await mkdir(path.dirname(dataFile), { recursive: true });
  await writeFile(dataFile, JSON.stringify(state, null, 2), "utf8");
}

export async function resetStateForTests() {
  state = structuredClone(initialState);
  await saveState();
}

export function clearStateCacheForTests() {
  state = null;
}

export { getStorageKind };

function enrichReviewItems(currentState: AppState) {
  for (const item of currentState.reviewItems) {
    const plan = currentState.plans.find((candidate) => candidate.id === item.planId);
    const discipline = plan?.disciplines.find((candidate) => candidate.id === item.disciplineId);
    const topic = discipline?.topics.find((candidate) => candidate.id === item.topicId);
    const logs = currentState.logs.filter(
      (log) =>
        log.userId === item.userId &&
        log.disciplineId === item.disciplineId &&
        (log.topicId ?? null) === (item.topicId ?? null)
    );

    item.title = topic ? `${discipline?.name ?? "Disciplina"} - ${topic.name}` : discipline?.name ?? "Revisao";
    item.questionsTotal = logs.reduce((total, log) => total + log.questionsTotal, 0);
    item.errorsTotal = logs.reduce((total, log) => total + log.errorsTotal, 0);
  }
}
