"use client";

import { useRouter } from "next/navigation";
import {
  BookOpen,
  CalendarDays,
  Check,
  ClipboardList,
  Clock3,
  LogOut,
  Pencil,
  Play,
  Plus,
  RefreshCcw,
  Save,
  Square,
  Target,
  Trash2
} from "lucide-react";
import { type FormEvent, type ReactNode, useEffect, useMemo, useState } from "react";
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from "recharts";
import type { DashboardMetrics, Discipline, ReviewItem, StudyLog, StudyPlan, UserProfile } from "@sistema/shared";
import { WEEKDAYS } from "@sistema/shared";
import { Button } from "@/components/ui/button";
import { Input, Label, Select, Textarea } from "@/components/ui/field";
import { ThemeToggle } from "@/components/ui/theme-toggle";
import { apiFetch, clearSession } from "@/lib/api";
import { applyTheme, getInitialTheme } from "@/lib/theme";

const emptyMetrics: DashboardMetrics = {
  studiedMinutes: 0,
  questionsTotal: 0,
  errorsTotal: 0,
  accuracyPercent: null,
  activePlans: 0,
  studyLogCount: 0
};

export default function DashboardPage() {
  const router = useRouter();
  const [user, setUser] = useState<UserProfile | null>(null);
  const [plans, setPlans] = useState<StudyPlan[]>([]);
  const [selectedPlanId, setSelectedPlanId] = useState("");
  const [metrics, setMetrics] = useState<DashboardMetrics>(emptyMetrics);
  const [logs, setLogs] = useState<StudyLog[]>([]);
  const [reviews, setReviews] = useState<ReviewItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState("");
  const [message, setMessage] = useState("");

  const [planName, setPlanName] = useState("Plano Concurso 2026");
  const [renamePlanName, setRenamePlanName] = useState("");
  const [disciplinesText, setDisciplinesText] = useState("Direito Constitucional\nPortugues\nRaciocinio Logico\nInformatica");
  const [topicTextByDiscipline, setTopicTextByDiscipline] = useState<Record<string, string>>({});

  const [planningType, setPlanningType] = useState<"cycle" | "calendar">("cycle");
  const [weeklyMinutes, setWeeklyMinutes] = useState(900);
  const [dailyMinutes, setDailyMinutes] = useState(120);
  const [restDays, setRestDays] = useState<number[]>([0]);
  const [manualCycle, setManualCycle] = useState(false);
  const [cycleCount, setCycleCount] = useState(4);
  const [manualMinutesByDiscipline, setManualMinutesByDiscipline] = useState<Record<string, number>>({});

  const [logDisciplineId, setLogDisciplineId] = useState("");
  const [logTopicId, setLogTopicId] = useState("");
  const [logCalendarEventId, setLogCalendarEventId] = useState("");
  const [studiedMinutes, setStudiedMinutes] = useState(60);
  const [timerSeconds, setTimerSeconds] = useState(0);
  const [timerRunning, setTimerRunning] = useState(false);
  const [questionsTotal, setQuestionsTotal] = useState(20);
  const [errorsTotal, setErrorsTotal] = useState(3);
  const [quickNote, setQuickNote] = useState("");
  const [metricDateFrom, setMetricDateFrom] = useState("");
  const [metricDateTo, setMetricDateTo] = useState("");
  const [metricDisciplineId, setMetricDisciplineId] = useState("");
  const [metricTopicId, setMetricTopicId] = useState("");

  const selectedPlan = plans.find((plan) => plan.id === selectedPlanId) ?? plans[0] ?? null;
  const selectedDiscipline = selectedPlan?.disciplines.find((discipline) => discipline.id === logDisciplineId) ?? null;

  useEffect(() => {
    applyTheme(getInitialTheme());
    loadDashboard();
  }, [router]);

  useEffect(() => {
    if (!selectedPlan && plans.length > 0) {
      setSelectedPlanId(plans[0].id);
    }
    if (selectedPlan && !logDisciplineId && selectedPlan.disciplines[0]) {
      setLogDisciplineId(selectedPlan.disciplines[0].id);
    }
  }, [plans, selectedPlan, logDisciplineId]);

  useEffect(() => {
    setRenamePlanName(selectedPlan?.name ?? "");
  }, [selectedPlan?.id, selectedPlan?.name]);

  useEffect(() => {
    if (!timerRunning) return;
    const interval = window.setInterval(() => {
      setTimerSeconds((current) => current + 1);
    }, 1000);
    return () => window.clearInterval(interval);
  }, [timerRunning]);

  const chartData = useMemo(() => {
    if (!selectedPlan?.planning?.cycles.length) return [];
    const totals = new Map<string, { name: string; planned: number; studied: number }>();
    for (const discipline of selectedPlan.disciplines) {
      totals.set(discipline.id, { name: discipline.name, planned: 0, studied: 0 });
    }
    for (const cycle of selectedPlan.planning.cycles) {
      for (const session of cycle.sessions) {
        const total = totals.get(session.disciplineId);
        if (total) {
          total.planned += session.plannedMinutes;
          total.studied += session.studiedMinutes;
        }
      }
    }
    return Array.from(totals.values()).filter((item) => item.planned > 0);
  }, [selectedPlan]);

  const metricTopicOptions = useMemo(() => {
    if (!selectedPlan || !metricDisciplineId) return [];
    return selectedPlan.disciplines.find((discipline) => discipline.id === metricDisciplineId)?.topics ?? [];
  }, [metricDisciplineId, selectedPlan]);

  const filteredLogs = useMemo(() => {
    return logs.filter((log) => {
      const studiedOn = log.studiedAt.slice(0, 10);
      return (
        (!metricDateFrom || studiedOn >= metricDateFrom) &&
        (!metricDateTo || studiedOn <= metricDateTo) &&
        (!metricDisciplineId || log.disciplineId === metricDisciplineId) &&
        (!metricTopicId || log.topicId === metricTopicId)
      );
    });
  }, [logs, metricDateFrom, metricDateTo, metricDisciplineId, metricTopicId]);

  const filteredMetricSummary = useMemo(() => {
    const questions = filteredLogs.reduce((total, log) => total + log.questionsTotal, 0);
    const errors = filteredLogs.reduce((total, log) => total + log.errorsTotal, 0);
    const minutes = filteredLogs.reduce((total, log) => total + log.studiedMinutes, 0);

    return {
      minutes,
      questions,
      errors,
      accuracy: questions > 0 ? Math.round(((questions - errors) / questions) * 10000) / 100 : null
    };
  }, [filteredLogs]);

  async function loadDashboard() {
    setLoading(true);
    setMessage("");
    try {
      const [me, plansResponse, metricsResponse, reviewsResponse, logsResponse] = await Promise.all([
        apiFetch<{ user: UserProfile }>("/auth/me"),
        apiFetch<{ plans: StudyPlan[] }>("/plans"),
        apiFetch<{ metrics: DashboardMetrics }>("/metrics/dashboard"),
        apiFetch<{ reviews: ReviewItem[] }>("/reviews"),
        apiFetch<{ logs: StudyLog[] }>("/study-logs")
      ]);
      setUser(me.user);
      setPlans(plansResponse.plans);
      setSelectedPlanId((current) => current || plansResponse.plans[0]?.id || "");
      setMetrics(metricsResponse.metrics);
      setReviews(reviewsResponse.reviews);
      setLogs(logsResponse.logs);
    } catch (error) {
      const text = (error as { message?: string }).message ?? "Sessao invalida.";
      setMessage(text);
      if (text.toLowerCase().includes("sessao")) {
        clearSession();
        router.replace("/auth");
      }
    } finally {
      setLoading(false);
    }
  }

  async function logout() {
    await apiFetch("/auth/logout", { method: "POST", body: "{}" }).catch(() => null);
    clearSession();
    router.push("/");
  }

  async function createPlan(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving("plan");
    setMessage("");
    try {
      const response = await apiFetch<{ plan: StudyPlan }>("/plans", {
        method: "POST",
        body: JSON.stringify({ name: planName, disciplinesText })
      });
      setPlans((current) => [...current, response.plan]);
      setSelectedPlanId(response.plan.id);
      setMessage("Plano criado com disciplinas importadas.");
    } catch (error) {
      setMessage((error as { message?: string }).message ?? "Nao foi possivel criar o plano.");
    } finally {
      setSaving("");
    }
  }

  async function addTopics(discipline: Discipline) {
    const topicsText = topicTextByDiscipline[discipline.id] ?? "";
    setSaving(`topics-${discipline.id}`);
    setMessage("");
    try {
      await apiFetch(`/plans/${discipline.planId}/disciplines/${discipline.id}/topics`, {
        method: "POST",
        body: JSON.stringify({ topicsText })
      });
      setTopicTextByDiscipline((current) => ({ ...current, [discipline.id]: "" }));
      await loadDashboard();
      setMessage("Topicos adicionados.");
    } catch (error) {
      setMessage((error as { message?: string }).message ?? "Nao foi possivel adicionar topicos.");
    } finally {
      setSaving("");
    }
  }

  async function updateDiscipline(discipline: Discipline, field: "weight" | "importance", value: number) {
    setPlans((current) =>
      current.map((plan) =>
        plan.id !== discipline.planId
          ? plan
          : {
              ...plan,
              disciplines: plan.disciplines.map((item) =>
                item.id === discipline.id ? { ...item, [field]: value } : item
              )
            }
      )
    );

    await apiFetch(`/plans/${discipline.planId}/disciplines/${discipline.id}`, {
      method: "PATCH",
      body: JSON.stringify({
        weight: field === "weight" ? value : discipline.weight,
        importance: field === "importance" ? value : discipline.importance
      })
    });
  }

  async function generatePlanning(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedPlan) return;
    setSaving("planning");
    setMessage("");
    try {
      const response = await apiFetch<{ plan: StudyPlan }>(`/plans/${selectedPlan.id}/planning/generate`, {
        method: "POST",
        body: JSON.stringify({
          type: planningType,
          weeklyMinutes,
          dailyMinutes,
          restDays,
          isLooping: true,
          cycleCount,
          manualSessions: planningType === "cycle" && manualCycle
            ? selectedPlan.disciplines.map((discipline) => ({
                disciplineId: discipline.id,
                topicId: discipline.topics[0]?.id ?? null,
                plannedMinutes: manualMinutesByDiscipline[discipline.id] ?? getDefaultManualMinutes(selectedPlan.disciplines.length, weeklyMinutes, cycleCount)
              }))
            : undefined
        })
      });
      setPlans((current) => current.map((plan) => (plan.id === response.plan.id ? response.plan : plan)));
      setMessage("Planejamento gerado.");
    } catch (error) {
      setMessage((error as { message?: string }).message ?? "Nao foi possivel gerar planejamento.");
    } finally {
      setSaving("");
    }
  }

  async function renamePlan() {
    if (!selectedPlan) return;
    setSaving("rename");
    setMessage("");
    try {
      const response = await apiFetch<{ plan: StudyPlan }>(`/plans/${selectedPlan.id}`, {
        method: "PATCH",
        body: JSON.stringify({ name: renamePlanName })
      });
      setPlans((current) => current.map((plan) => (plan.id === response.plan.id ? response.plan : plan)));
      setMessage("Plano renomeado.");
    } catch (error) {
      setMessage((error as { message?: string }).message ?? "Nao foi possivel renomear o plano.");
    } finally {
      setSaving("");
    }
  }

  async function archivePlan() {
    if (!selectedPlan || !window.confirm("Arquivar este plano? Ele sai da area ativa, sem apagar historico.")) return;
    setSaving("archive");
    setMessage("");
    try {
      await apiFetch(`/plans/${selectedPlan.id}/archive`, { method: "POST", body: "{}" });
      await loadDashboard();
      setSelectedPlanId("");
      setMessage("Plano arquivado.");
    } catch (error) {
      setMessage((error as { message?: string }).message ?? "Nao foi possivel arquivar o plano.");
    } finally {
      setSaving("");
    }
  }

  async function saveLog(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedPlan || !logDisciplineId) return;
    setSaving("log");
    setMessage("");
    try {
      await apiFetch("/study-logs", {
        method: "POST",
        body: JSON.stringify({
          planId: selectedPlan.id,
          disciplineId: logDisciplineId,
          topicId: logTopicId || null,
          calendarEventId: logCalendarEventId || null,
          studiedMinutes,
          questionsTotal,
          errorsTotal,
          quickNote
        })
      });
      setQuickNote("");
      setLogCalendarEventId("");
      await loadDashboard();
      setMessage("Sessao registrada e metricas atualizadas.");
    } catch (error) {
      setMessage((error as { message?: string }).message ?? "Nao foi possivel registrar estudo.");
    } finally {
      setSaving("");
    }
  }

  async function completeReview(reviewId: string) {
    setSaving(`review-${reviewId}`);
    try {
      await apiFetch(`/reviews/${reviewId}/complete`, { method: "POST", body: "{}" });
      await loadDashboard();
    } catch (error) {
      setMessage((error as { message?: string }).message ?? "Nao foi possivel concluir revisao.");
    } finally {
      setSaving("");
    }
  }

  async function resetMetrics() {
    if (!window.confirm("Resetar metricas atuais? O historico sera arquivado e mantido no banco de desenvolvimento.")) return;
    setSaving("reset");
    try {
      const response = await apiFetch<{ metrics: DashboardMetrics }>("/metrics/reset", {
        method: "POST",
        body: JSON.stringify({ reason: "Reset pelo dashboard" })
      });
      setMetrics(response.metrics);
      await loadDashboard();
      setMessage("Metricas resetadas com soft delete.");
    } catch (error) {
      setMessage((error as { message?: string }).message ?? "Nao foi possivel resetar metricas.");
    } finally {
      setSaving("");
    }
  }

  function toggleRestDay(day: number) {
    setRestDays((current) => (current.includes(day) ? current.filter((item) => item !== day) : [...current, day]));
  }

  function prepareCalendarLog(eventId: string, disciplineId: string) {
    const event = selectedPlan?.planning?.calendarEvents.find((item) => item.id === eventId);
    setLogCalendarEventId(eventId);
    setLogDisciplineId(disciplineId);
    setLogTopicId(event?.topicId ?? "");
    setMessage("Registro rapido vinculado ao dia selecionado do cronograma.");
  }

  function applyTimerMinutes() {
    setStudiedMinutes(Math.max(1, Math.ceil(timerSeconds / 60)));
    setTimerRunning(false);
  }

  if (loading) {
    return (
      <main className="grid min-h-screen place-items-center bg-app-bg text-app-text">
        <div className="text-sm font-semibold text-app-muted">Carregando área de estudos...</div>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-app-bg text-app-text">
      <header className="sticky top-0 z-20 border-b border-app-border bg-app-bg/95 px-5 py-4 backdrop-blur">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4">
          <div>
            <div className="text-xs font-bold uppercase tracking-wide text-app-primary">Sistema de Estudos</div>
            <h1 className="text-xl font-black">{user?.name ?? "Área de Estudos"}</h1>
          </div>
          <div className="flex items-center gap-2">
            <ThemeToggle />
            <Button variant="secondary" onClick={logout} icon={<LogOut className="h-4 w-4" />}>
              Sair
            </Button>
          </div>
        </div>
      </header>

      <div className="mx-auto grid max-w-7xl gap-5 px-5 py-6 xl:grid-cols-[280px_1fr]">
        <aside className="space-y-5">
          <section className="rounded-app border border-app-border bg-app-surface p-4">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="font-bold">Planos</h2>
              <span className="text-xs font-semibold text-app-muted">{metrics.activePlans}/2</span>
            </div>
            <div className="grid gap-2">
              {plans.map((plan) => (
                <button
                  key={plan.id}
                  onClick={() => setSelectedPlanId(plan.id)}
                  className={`focus-ring rounded-app border px-3 py-3 text-left text-sm transition ${
                    selectedPlan?.id === plan.id
                      ? "border-app-primary bg-app-bg text-app-text"
                      : "border-app-border text-app-muted hover:text-app-text"
                  }`}
                >
                  <span className="font-bold">{plan.name}</span>
                  <span className="mt-1 block text-xs">{plan.disciplines.length} disciplinas</span>
                </button>
              ))}
            </div>
          </section>

          <form onSubmit={createPlan} className="rounded-app border border-app-border bg-app-surface p-4">
            <div className="mb-4 flex items-center gap-2">
              <Plus className="h-4 w-4 text-app-primary" />
              <h2 className="font-bold">Novo plano</h2>
            </div>
            <div className="grid gap-3">
              <div>
                <Label>Nome</Label>
                <Input value={planName} onChange={(event) => setPlanName(event.target.value)} />
              </div>
              <div>
                <Label>Disciplinas por linha</Label>
                <Textarea value={disciplinesText} onChange={(event) => setDisciplinesText(event.target.value)} />
              </div>
              <Button loading={saving === "plan"} icon={<Save className="h-4 w-4" />}>
                Criar plano
              </Button>
            </div>
          </form>
        </aside>

        <div className="space-y-5">
          {message && (
            <div className="rounded-app border border-app-border bg-app-surface px-4 py-3 text-sm text-app-muted">
              {message}
            </div>
          )}

          <section className="grid gap-4 md:grid-cols-4">
            <MetricCard icon={<Clock3 />} label="Horas estudadas" value={formatHours(metrics.studiedMinutes)} />
            <MetricCard icon={<ClipboardList />} label="Questoes" value={metrics.questionsTotal.toString()} />
            <MetricCard icon={<Target />} label="Acertos" value={metrics.accuracyPercent === null ? "0%" : `${metrics.accuracyPercent}%`} />
            <MetricCard icon={<BookOpen />} label="Planos ativos" value={metrics.activePlans.toString()} />
          </section>

          {!selectedPlan ? (
            <section className="rounded-app border border-app-border bg-app-surface p-8 text-center">
              <BookOpen className="mx-auto mb-4 h-8 w-8 text-app-primary" />
              <h2 className="text-xl font-black">Crie seu primeiro plano</h2>
              <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-app-muted">
                Cole uma lista de disciplinas no painel lateral para liberar planejamento, registro e revisoes.
              </p>
            </section>
          ) : (
            <>
              <section className="grid gap-5 lg:grid-cols-[1.1fr_0.9fr]">
                <div className="rounded-app border border-app-border bg-app-surface p-5">
                  <div className="mb-4 flex items-center justify-between gap-3">
                    <div>
                      <h2 className="text-lg font-black">{selectedPlan.name}</h2>
                      <p className="text-sm text-app-muted">Peso, importancia e topicos importados em massa.</p>
                    </div>
                    <Button type="button" variant="danger" loading={saving === "archive"} onClick={archivePlan} icon={<Trash2 className="h-4 w-4" />}>
                      Arquivar
                    </Button>
                  </div>
                  <div className="mb-4 grid gap-2 md:grid-cols-[1fr_auto]">
                    <Input value={renamePlanName} onChange={(event) => setRenamePlanName(event.target.value)} />
                    <Button type="button" variant="secondary" loading={saving === "rename"} onClick={renamePlan} icon={<Pencil className="h-4 w-4" />}>
                      Renomear
                    </Button>
                  </div>
                  <div className="grid gap-3">
                    {selectedPlan.disciplines.map((discipline) => (
                      <article key={discipline.id} className="rounded-app border border-app-border p-4">
                        <div className="grid gap-3 md:grid-cols-[1fr_88px_112px] md:items-center">
                          <div>
                            <h3 className="font-bold">{discipline.name}</h3>
                            <p className="text-xs text-app-muted">{discipline.topics.length} topicos</p>
                          </div>
                          <div>
                            <Label>Peso</Label>
                            <Select
                              value={discipline.weight}
                              onChange={(event) => updateDiscipline(discipline, "weight", Number(event.target.value))}
                            >
                              {[1, 2, 3].map((value) => <option key={value}>{value}</option>)}
                            </Select>
                          </div>
                          <div>
                            <Label>Importancia</Label>
                            <Select
                              value={discipline.importance}
                              onChange={(event) => updateDiscipline(discipline, "importance", Number(event.target.value))}
                            >
                              {[1, 2, 3, 4, 5].map((value) => <option key={value}>{value}</option>)}
                            </Select>
                          </div>
                        </div>
                        <div className="mt-3 grid gap-2 md:grid-cols-[1fr_auto]">
                          <Textarea
                            className="min-h-20"
                            value={topicTextByDiscipline[discipline.id] ?? ""}
                            onChange={(event) =>
                              setTopicTextByDiscipline((current) => ({ ...current, [discipline.id]: event.target.value }))
                            }
                            placeholder="Cole topicos, um por linha"
                          />
                          <Button
                            type="button"
                            variant="secondary"
                            loading={saving === `topics-${discipline.id}`}
                            onClick={() => addTopics(discipline)}
                            icon={<Plus className="h-4 w-4" />}
                          >
                            Adicionar
                          </Button>
                        </div>
                      </article>
                    ))}
                  </div>
                </div>

                <form onSubmit={generatePlanning} className="rounded-app border border-app-border bg-app-surface p-5">
                  <div className="mb-4 flex items-center gap-2">
                    <CalendarDays className="h-5 w-5 text-app-primary" />
                    <h2 className="text-lg font-black">Planejamento</h2>
                  </div>
                  <div className="grid gap-4">
                    <div>
                      <Label>Modo</Label>
                      <div className="mt-1 grid grid-cols-2 rounded-app border border-app-border p-1">
                        {(["cycle", "calendar"] as const).map((type) => (
                          <button
                            key={type}
                            type="button"
                            onClick={() => setPlanningType(type)}
                            className={`focus-ring rounded-app px-3 py-2 text-sm font-bold ${planningType === type ? "bg-app-primary text-white" : "text-app-muted"}`}
                          >
                            {type === "cycle" ? "Ciclo" : "Cronograma"}
                          </button>
                        ))}
                      </div>
                    </div>
	                    <div className="grid gap-3 md:grid-cols-2">
	                      <div>
	                        <Label>Minutos semanais</Label>
	                        <Input type="number" min={60} value={weeklyMinutes} onChange={(event) => setWeeklyMinutes(Number(event.target.value))} />
	                      </div>
	                      <div>
	                        <Label>Minutos por dia</Label>
	                        <Input type="number" min={15} value={dailyMinutes} onChange={(event) => setDailyMinutes(Number(event.target.value))} />
	                      </div>
	                    </div>
	                    {planningType === "cycle" && (
	                      <div className="rounded-app border border-app-border bg-app-bg p-3">
	                        <div className="mb-3 flex items-center justify-between gap-3">
	                          <Label className="mb-0">Ciclo manual</Label>
	                          <button
	                            type="button"
	                            onClick={() => setManualCycle((current) => !current)}
	                            className={`focus-ring rounded-app border px-3 py-1.5 text-xs font-bold ${
	                              manualCycle ? "border-app-primary bg-app-primary text-white" : "border-app-border text-app-muted"
	                            }`}
	                          >
	                            {manualCycle ? "Ativo" : "Automático"}
	                          </button>
	                        </div>
	                        <div className="grid gap-3 md:grid-cols-[120px_1fr]">
	                          <div>
	                            <Label>Qtde. ciclos</Label>
	                            <Input
	                              type="number"
	                              min={1}
	                              max={4}
	                              value={cycleCount}
	                              onChange={(event) => setCycleCount(Math.min(4, Math.max(1, Number(event.target.value))))}
	                            />
	                          </div>
	                          {manualCycle && (
	                            <div className="grid gap-2">
	                              {selectedPlan.disciplines.map((discipline) => (
	                                <label key={discipline.id} className="grid grid-cols-[1fr_96px] items-center gap-2 text-sm">
	                                  <span className="truncate font-semibold">{discipline.name}</span>
	                                  <Input
	                                    type="number"
	                                    min={15}
	                                    value={manualMinutesByDiscipline[discipline.id] ?? getDefaultManualMinutes(selectedPlan.disciplines.length, weeklyMinutes, cycleCount)}
	                                    onChange={(event) =>
	                                      setManualMinutesByDiscipline((current) => ({
	                                        ...current,
	                                        [discipline.id]: Number(event.target.value)
	                                      }))
	                                    }
	                                  />
	                                </label>
	                              ))}
	                            </div>
	                          )}
	                        </div>
	                      </div>
	                    )}
	                    <div>
	                      <Label>Dias de descanso</Label>
                      <div className="mt-2 grid grid-cols-7 gap-1">
                        {WEEKDAYS.map((weekday, index) => (
                          <button
                            key={weekday}
                            type="button"
                            title={weekday}
                            onClick={() => toggleRestDay(index)}
                            className={`focus-ring h-9 rounded-app border text-xs font-bold ${
                              restDays.includes(index)
                                ? "border-app-primary bg-app-primary text-white"
                                : "border-app-border text-app-muted"
                            }`}
                          >
                            {weekday.slice(0, 3)}
                          </button>
                        ))}
                      </div>
                    </div>
                    <Button loading={saving === "planning"} icon={<RefreshCcw className="h-4 w-4" />}>
                      Gerar planejamento
                    </Button>
                  </div>
                </form>
              </section>

              <section className="grid gap-5 lg:grid-cols-[1fr_360px]">
                <div className="rounded-app border border-app-border bg-app-surface p-5">
                  <div className="mb-4 flex items-center justify-between">
                    <h2 className="text-lg font-black">Visual do ciclo</h2>
                    <span className="text-sm font-semibold text-app-muted">
                      {selectedPlan.planning?.type === "calendar" ? "Cronograma" : "Ciclo"}
                    </span>
                  </div>
                  {selectedPlan.planning?.type === "calendar" ? (
	                    <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
	                      {selectedPlan.planning.calendarEvents.map((event) => (
                        <div
                          key={event.id}
                          className={`rounded-app border p-3 ${
                            event.status === "completed"
                              ? "border-app-primary"
                              : event.status === "partial"
                                ? "border-app-primary/60"
                                : "border-app-border"
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="text-xs font-bold text-app-muted">{new Date(event.scheduledOn).toLocaleDateString("pt-BR")}</div>
                            <span className="rounded-app bg-app-bg px-2 py-1 text-[11px] font-bold text-app-muted">
                              {event.status === "completed" ? "Concluido" : event.status === "partial" ? "Parcial" : "Pendente"}
                            </span>
                          </div>
                          <div className="mt-1 text-sm font-semibold">
                            {selectedPlan.disciplines.find((discipline) => discipline.id === event.disciplineId)?.name}
                          </div>
                          <div className="mt-3 h-2 rounded-full bg-app-bg">
                            <div
                              className="h-2 rounded-full bg-app-primary"
                              style={{ width: `${Math.min(100, (event.studiedMinutes / event.plannedMinutes) * 100)}%` }}
                            />
                          </div>
                          <Button
                            type="button"
                            variant={logCalendarEventId === event.id ? "primary" : "secondary"}
                            className="mt-3 w-full"
                            onClick={() => prepareCalendarLog(event.id, event.disciplineId)}
                          >
                            Registrar
                          </Button>
                        </div>
                      ))}
                    </div>
                  ) : chartData.length > 0 ? (
                    <div className="grid gap-4 lg:grid-cols-[300px_1fr]">
                      <div className="h-72">
                        <ResponsiveContainer width="100%" height="100%">
                          <PieChart>
                            <Pie data={chartData} dataKey="planned" nameKey="name" innerRadius={60} outerRadius={88} paddingAngle={2}>
                              {chartData.map((_, index) => (
                                <Cell key={index} fill="var(--primary)" opacity={0.35 + index * 0.08} />
                              ))}
                            </Pie>
                            <Pie data={chartData} dataKey="studied" nameKey="name" innerRadius={96} outerRadius={108} paddingAngle={3}>
                              {chartData.map((_, index) => (
                                <Cell key={index} fill="var(--primary)" opacity={0.55 + index * 0.07} />
                              ))}
                            </Pie>
                            <Tooltip
                              contentStyle={{
                                background: "var(--surface)",
                                border: "1px solid var(--border)",
                                color: "var(--text)",
                                borderRadius: 8
                              }}
                            />
                          </PieChart>
                        </ResponsiveContainer>
                      </div>
                      <div className="grid content-start gap-2">
                        {chartData.map((item) => (
                          <div key={item.name} className="rounded-app border border-app-border p-3">
                            <div className="flex items-center justify-between gap-3">
                              <span className="text-sm font-bold">{item.name}</span>
                              <span className="text-sm text-app-muted">{Math.min(100, Math.round((item.studied / item.planned) * 100))}%</span>
                            </div>
                            <div className="mt-2 h-2 rounded-full bg-app-bg">
                              <div
                                className="h-2 rounded-full bg-app-primary"
                                style={{ width: `${Math.min(100, (item.studied / item.planned) * 100)}%` }}
                              />
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  ) : (
                    <div className="rounded-app border border-app-border p-6 text-sm text-app-muted">
                      Gere um ciclo para visualizar a distribuicao das disciplinas.
                    </div>
                  )}
                </div>

                <form onSubmit={saveLog} className="rounded-app border border-app-border bg-app-surface p-5">
                  <div className="mb-4 flex items-center gap-2">
                    <Check className="h-5 w-5 text-app-primary" />
                    <h2 className="text-lg font-black">Registro rápido</h2>
                  </div>
                  <div className="grid gap-3">
                    <div>
                      <Label>Disciplina</Label>
                      <Select value={logDisciplineId} onChange={(event) => {
                        setLogDisciplineId(event.target.value);
                        setLogTopicId("");
                        setLogCalendarEventId("");
                      }}>
                        {selectedPlan.disciplines.map((discipline) => (
                          <option key={discipline.id} value={discipline.id}>{discipline.name}</option>
                        ))}
                      </Select>
                    </div>
                    <div>
                      <Label>Topico</Label>
                      <Select value={logTopicId} onChange={(event) => setLogTopicId(event.target.value)}>
                        <option value="">Sem topico</option>
                        {selectedDiscipline?.topics.map((topic) => (
                          <option key={topic.id} value={topic.id}>{topic.name}</option>
                        ))}
                      </Select>
                    </div>
                    <div className="grid grid-cols-3 gap-2">
                      <div>
                        <Label>Min</Label>
                        <Input type="number" min={1} value={studiedMinutes} onChange={(event) => setStudiedMinutes(Number(event.target.value))} />
                      </div>
                      <div>
                        <Label>Questoes</Label>
                        <Input type="number" min={0} value={questionsTotal} onChange={(event) => setQuestionsTotal(Number(event.target.value))} />
                      </div>
                      <div>
                        <Label>Erros</Label>
                        <Input type="number" min={0} value={errorsTotal} onChange={(event) => setErrorsTotal(Number(event.target.value))} />
                      </div>
                    </div>
                    <div className="rounded-app border border-app-border bg-app-bg p-3">
                      <div className="mb-2 flex items-center justify-between">
                        <span className="text-xs font-semibold uppercase tracking-wide text-app-muted">Cronometro</span>
                        <span className="font-mono text-sm font-bold">{formatTimer(timerSeconds)}</span>
                      </div>
                      <div className="grid grid-cols-3 gap-2">
                        <Button type="button" variant="secondary" onClick={() => setTimerRunning(true)} icon={<Play className="h-4 w-4" />}>
                          Iniciar
                        </Button>
                        <Button type="button" variant="secondary" onClick={applyTimerMinutes} icon={<Square className="h-4 w-4" />}>
                          Usar
                        </Button>
                        <Button type="button" variant="ghost" onClick={() => {
                          setTimerRunning(false);
                          setTimerSeconds(0);
                        }}>
                          Zerar
                        </Button>
                      </div>
                    </div>
                    <div>
                      <Label>Anotacao</Label>
                      <Textarea className="min-h-20" value={quickNote} onChange={(event) => setQuickNote(event.target.value)} />
                    </div>
                    {logCalendarEventId && (
                      <div className="rounded-app border border-app-border bg-app-bg px-3 py-2 text-xs font-semibold text-app-muted">
                        Vinculado ao dia selecionado do cronograma
                      </div>
                    )}
                    <Button loading={saving === "log"} icon={<Save className="h-4 w-4" />}>
                      Salvar estudo
                    </Button>
                  </div>
                </form>
              </section>

              <section className="grid gap-5 lg:grid-cols-2">
                <div className="rounded-app border border-app-border bg-app-surface p-5">
                  <div className="mb-4 flex items-center justify-between gap-3">
                    <h2 className="text-lg font-black">Fila de revisão</h2>
                    <span className="text-sm font-semibold text-app-muted">{reviews.length} itens</span>
                  </div>
                  <div className="grid gap-3">
                    {reviews.slice(0, 6).map((review) => (
                      <article key={review.id} className="rounded-app border border-app-border p-4">
                        <div className="flex items-start justify-between gap-3">
                          <div>
                            <h3 className="font-bold">{review.title}</h3>
                            <p className="text-xs text-app-muted">Vence em {new Date(review.dueDate).toLocaleDateString("pt-BR")}</p>
                          </div>
                          <Button
                            type="button"
                            variant="secondary"
                            loading={saving === `review-${review.id}`}
                            onClick={() => completeReview(review.id)}
                          >
                            Revisado
                          </Button>
                        </div>
                        <div className="mt-3 flex items-center gap-3">
                          <div className="h-2 flex-1 rounded-full bg-app-bg">
                            <div className="h-2 rounded-full bg-app-primary" style={{ width: `${review.proficiency}%` }} />
                          </div>
                          <span className="text-sm font-bold text-app-primary">{Math.round(review.proficiency)}%</span>
                        </div>
                      </article>
                    ))}
                    {reviews.length === 0 && <p className="text-sm text-app-muted">Registre estudos com questoes para gerar revisoes.</p>}
                  </div>
                </div>

	                <div className="rounded-app border border-app-border bg-app-surface p-5">
	                  <div className="mb-4 flex items-center justify-between gap-3">
	                    <h2 className="text-lg font-black">Histórico e dados</h2>
	                    <Button variant="danger" loading={saving === "reset"} onClick={resetMetrics} icon={<Trash2 className="h-4 w-4" />}>
	                      Resetar
	                    </Button>
	                  </div>
	                  <div className="mb-4 grid gap-3 lg:grid-cols-4">
	                    <div>
	                      <Label>De</Label>
	                      <Input type="date" value={metricDateFrom} onChange={(event) => setMetricDateFrom(event.target.value)} />
	                    </div>
	                    <div>
	                      <Label>Até</Label>
	                      <Input type="date" value={metricDateTo} onChange={(event) => setMetricDateTo(event.target.value)} />
	                    </div>
	                    <div>
	                      <Label>Disciplina</Label>
	                      <Select
	                        value={metricDisciplineId}
	                        onChange={(event) => {
	                          setMetricDisciplineId(event.target.value);
	                          setMetricTopicId("");
	                        }}
	                      >
	                        <option value="">Todas</option>
	                        {selectedPlan.disciplines.map((discipline) => (
	                          <option key={discipline.id} value={discipline.id}>{discipline.name}</option>
	                        ))}
	                      </Select>
	                    </div>
	                    <div>
	                      <Label>Tópico</Label>
	                      <Select value={metricTopicId} onChange={(event) => setMetricTopicId(event.target.value)} disabled={!metricDisciplineId}>
	                        <option value="">Todos</option>
	                        {metricTopicOptions.map((topic) => (
	                          <option key={topic.id} value={topic.id}>{topic.name}</option>
	                        ))}
	                      </Select>
	                    </div>
	                  </div>
	                  <div className="mb-4 grid gap-2 md:grid-cols-3">
	                    <div className="rounded-app border border-app-border bg-app-bg p-3">
	                      <div className="text-xs font-semibold uppercase tracking-wide text-app-muted">Horas filtradas</div>
	                      <div className="mt-1 text-lg font-black">{formatHours(filteredMetricSummary.minutes)}</div>
	                    </div>
	                    <div className="rounded-app border border-app-border bg-app-bg p-3">
	                      <div className="text-xs font-semibold uppercase tracking-wide text-app-muted">Questões filtradas</div>
	                      <div className="mt-1 text-lg font-black">{filteredMetricSummary.questions}</div>
	                    </div>
	                    <div className="rounded-app border border-app-border bg-app-bg p-3">
	                      <div className="text-xs font-semibold uppercase tracking-wide text-app-muted">Acerto filtrado</div>
	                      <div className="mt-1 text-lg font-black">{filteredMetricSummary.accuracy === null ? "0%" : `${filteredMetricSummary.accuracy}%`}</div>
	                    </div>
	                  </div>
	                  <div className="grid gap-3">
	                    {filteredLogs.slice(0, 8).map((log) => {
	                      const discipline = selectedPlan.disciplines.find((item) => item.id === log.disciplineId);
	                      return (
                        <div key={log.id} className="rounded-app border border-app-border p-3">
                          <div className="flex items-center justify-between gap-3">
                            <span className="text-sm font-bold">{discipline?.name ?? "Disciplina"}</span>
                            <span className="text-xs text-app-muted">{new Date(log.studiedAt).toLocaleString("pt-BR")}</span>
                          </div>
                          <p className="mt-1 text-sm text-app-muted">
                            {log.studiedMinutes} min · {log.questionsTotal} questoes · {log.errorsTotal} erros
                          </p>
                        </div>
                      );
                    })}
	                    {filteredLogs.length === 0 && <p className="text-sm text-app-muted">Nenhum registro ativo encontrado para os filtros.</p>}
	                  </div>
	                </div>
              </section>
            </>
          )}
        </div>
      </div>
    </main>
  );
}

function MetricCard({ icon, label, value }: { icon: ReactNode; label: string; value: string }) {
  return (
    <article className="rounded-app border border-app-border bg-app-surface p-4">
      <div className="mb-4 inline-flex h-10 w-10 items-center justify-center rounded-app border border-app-border text-app-primary">
        {icon}
      </div>
      <div className="text-2xl font-black">{value}</div>
      <div className="mt-1 text-sm text-app-muted">{label}</div>
    </article>
  );
}

function formatHours(minutes: number) {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours === 0) return `${rest}m`;
  if (rest === 0) return `${hours}h`;
  return `${hours}h${rest}m`;
}

function formatTimer(seconds: number) {
  const minutes = Math.floor(seconds / 60);
  const rest = seconds % 60;
  return `${String(minutes).padStart(2, "0")}:${String(rest).padStart(2, "0")}`;
}

function getDefaultManualMinutes(disciplineCount: number, weeklyMinutes: number, cycleCount: number) {
  const base = weeklyMinutes / Math.max(1, disciplineCount) / Math.max(1, cycleCount);
  return Math.max(15, Math.round(base / 5) * 5);
}
