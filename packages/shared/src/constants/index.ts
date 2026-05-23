export const PLAN_LIMITS = {
  maxActivePlansPerUser: 2,
  maxDisciplinesPerPlan: 100,
  maxTopicsPerDiscipline: 100,
  minDisciplineWeight: 1,
  maxDisciplineWeight: 3,
  minDisciplineImportance: 1,
  maxDisciplineImportance: 5
} as const;

export const THEME_PALETTE = {
  light: {
    primary: "#0E9F6E",
    background: "#F9FAFB",
    surface: "#FFFFFF",
    text: "#111827",
    muted: "#6B7280",
    danger: "#E02424"
  },
  dark: {
    primary: "#31C48D",
    background: "#111827",
    surface: "#1F2937",
    text: "#F9FAFB",
    muted: "#9CA3AF",
    danger: "#F87171"
  }
} as const;

export const WEEKDAYS = [
  "Domingo",
  "Segunda",
  "Terca",
  "Quarta",
  "Quinta",
  "Sexta",
  "Sabado"
] as const;
