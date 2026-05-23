import Link from "next/link";
import { ArrowRight, BarChart3, CalendarDays, CheckCircle2, ListChecks, ShieldCheck } from "lucide-react";
import { ThemeToggle } from "@/components/ui/theme-toggle";

const benefits = [
  { title: "Planos em massa", text: "Cole editais inteiros e transforme linhas em disciplinas e topicos.", icon: ListChecks },
  { title: "Ciclos e calendario", text: "Distribua horas com peso, importancia e dias de descanso.", icon: CalendarDays },
  { title: "Revisao inteligente", text: "Priorize o que teve menor taxa de acerto.", icon: CheckCircle2 },
  { title: "Metricas desde o dia 1", text: "Acompanhe horas, questoes, erros e evolucao.", icon: BarChart3 }
];

export default function LandingPage() {
  return (
    <main className="min-h-screen bg-app-bg text-app-text">
      <header className="mx-auto flex w-full max-w-7xl items-center justify-between px-5 py-5">
        <div className="text-sm font-bold uppercase tracking-wide text-app-primary">Sistema de Estudos</div>
        <div className="flex items-center gap-3">
          <ThemeToggle />
          <Link
            href="/auth"
            className="focus-ring inline-flex min-h-10 items-center gap-2 rounded-app bg-app-primary px-4 py-2 text-sm font-semibold text-white transition hover:opacity-90"
          >
            Área de Estudos
            <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
      </header>

      <section className="mx-auto grid min-h-[78vh] w-full max-w-7xl items-center gap-10 px-5 pb-12 pt-4 lg:grid-cols-[0.9fr_1.1fr]">
        <div className="max-w-2xl">
          <p className="mb-4 text-sm font-semibold uppercase tracking-wide text-app-primary">SaaS de produtividade para estudos</p>
          <h1 className="text-4xl font-black leading-tight text-app-text md:text-6xl">
            Sistema de Estudos
          </h1>
          <p className="mt-5 max-w-xl text-lg leading-8 text-app-muted">
            Planeje ciclos, registre sessoes, acompanhe desempenho e revise com prioridade baseada nos seus acertos.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link
              href="/auth"
              className="focus-ring inline-flex min-h-11 items-center gap-2 rounded-app bg-app-primary px-5 py-3 text-sm font-bold text-white transition hover:opacity-90"
            >
              Entrar na Área de Estudos
              <ArrowRight className="h-4 w-4" />
            </Link>
            <a
              href="#beneficios"
              className="focus-ring inline-flex min-h-11 items-center rounded-app border border-app-border bg-app-surface px-5 py-3 text-sm font-bold text-app-text transition hover:border-app-primary"
            >
              Ver recursos
            </a>
          </div>
        </div>

        <div className="relative overflow-hidden rounded-app border border-app-border bg-app-surface p-4 shadow-soft">
          <div className="mb-4 flex items-center justify-between border-b border-app-border pb-3">
            <div>
              <div className="text-sm font-bold">Painel semanal</div>
              <div className="text-xs text-app-muted">Ciclo 2 em execucao</div>
            </div>
            <div className="rounded-app bg-app-primary px-3 py-1 text-xs font-bold text-white">78%</div>
          </div>
          <div className="grid gap-3 md:grid-cols-3">
            {["42h", "860", "91%"].map((value, index) => (
              <div key={value} className="rounded-app border border-app-border p-4">
                <div className="text-2xl font-black text-app-text">{value}</div>
                <div className="mt-1 text-xs text-app-muted">{["Horas", "Questoes", "Acertos"][index]}</div>
              </div>
            ))}
          </div>
          <div className="mt-5 grid gap-3">
            {["Direito Constitucional", "Portugues", "Raciocinio Logico", "Informatica"].map((name, index) => (
              <div key={name} className="grid grid-cols-[1fr_auto] items-center gap-4 rounded-app border border-app-border p-3">
                <div>
                  <div className="text-sm font-semibold">{name}</div>
                  <div className="mt-2 h-2 rounded-full bg-app-bg">
                    <div
                      className="h-2 rounded-full bg-app-primary"
                      style={{ width: `${[84, 63, 47, 72][index]}%` }}
                    />
                  </div>
                </div>
                <span className="text-sm font-bold text-app-primary">{[84, 63, 47, 72][index]}%</span>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section id="beneficios" className="border-t border-app-border bg-app-surface/60 px-5 py-10">
        <div className="mx-auto grid max-w-7xl gap-4 md:grid-cols-4">
          {benefits.map((benefit) => {
            const Icon = benefit.icon;
            return (
              <article key={benefit.title} className="rounded-app border border-app-border bg-app-surface p-5">
                <Icon className="mb-4 h-5 w-5 text-app-primary" />
                <h2 className="text-base font-bold">{benefit.title}</h2>
                <p className="mt-2 text-sm leading-6 text-app-muted">{benefit.text}</p>
              </article>
            );
          })}
        </div>
      </section>

      <footer className="border-t border-app-border px-5 py-6 text-center text-sm text-app-muted">
        Arquitetura pronta para Node.js, Next.js e PostgreSQL.
      </footer>
    </main>
  );
}
