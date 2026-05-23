"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, KeyRound, LogIn, ShieldCheck, UserPlus } from "lucide-react";
import { FormEvent, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/field";
import { ThemeToggle } from "@/components/ui/theme-toggle";
import { apiFetch, setSession } from "@/lib/api";
import { applyTheme, getInitialTheme } from "@/lib/theme";

type AuthMode = "login" | "register" | "recover";

export default function AuthPage() {
  const router = useRouter();
  const [mode, setMode] = useState<AuthMode>("login");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");
  const [verificationToken, setVerificationToken] = useState<string | null>(null);
  const [resetToken, setResetToken] = useState("");
  const [newPassword, setNewPassword] = useState("");

  useEffect(() => {
    applyTheme(getInitialTheme());
    const params = new URLSearchParams(window.location.search);
    const verifyToken = params.get("verifyToken");
    const passwordToken = params.get("resetToken");
    if (verifyToken) {
      setVerificationToken(verifyToken);
      setMessage("Token de verificacao carregado. Confirme para entrar.");
    }
    if (passwordToken) {
      setMode("recover");
      setResetToken(passwordToken);
      setMessage("Token de recuperacao carregado. Informe a nova senha.");
    }
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLoading(true);
    setMessage("");

    try {
      const path = mode === "login" ? "/auth/login" : "/auth/register";
      const payload = mode === "login" ? { email, password } : { name, email, password };
      const data = await apiFetch<{
        accessToken?: string;
        refreshToken?: string;
        verificationTokenDev?: string;
      }>(path, {
        method: "POST",
        body: JSON.stringify(payload)
      });

      if (data.accessToken) {
        setSession(data.accessToken, data.refreshToken);
      }
      if (data.verificationTokenDev) {
        setVerificationToken(data.verificationTokenDev);
        setMessage("Conta criada. Verifique seu e-mail para liberar o acesso.");
      } else {
        if (data.accessToken) router.push("/dashboard");
        else setMessage("Conta criada. Verifique seu e-mail para liberar o acesso.");
      }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : (error as { message?: string }).message ?? "Nao foi possivel autenticar.");
    } finally {
      setLoading(false);
    }
  }

  async function verifyEmail() {
    if (!verificationToken) return;
    setLoading(true);
    setMessage("");

    try {
      const data = await apiFetch<{ accessToken: string; refreshToken: string }>("/auth/verify-email", {
        method: "POST",
        body: JSON.stringify({ token: verificationToken })
      });
      setSession(data.accessToken, data.refreshToken);
      router.push("/dashboard");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : (error as { message?: string }).message ?? "Token invalido.");
    } finally {
      setLoading(false);
    }
  }

  async function requestPasswordReset() {
    setLoading(true);
    setMessage("");

    try {
      const data = await apiFetch<{ message: string; resetTokenDev?: string | null }>("/auth/request-password-reset", {
        method: "POST",
        body: JSON.stringify({ email })
      });
      if (data.resetTokenDev) setResetToken(data.resetTokenDev);
      setMessage(data.message);
    } catch (error) {
      setMessage((error as { message?: string }).message ?? "Nao foi possivel solicitar recuperacao.");
    } finally {
      setLoading(false);
    }
  }

  async function confirmPasswordReset() {
    setLoading(true);
    setMessage("");

    try {
      const data = await apiFetch<{ message: string }>("/auth/confirm-password-reset", {
        method: "POST",
        body: JSON.stringify({ token: resetToken, password: newPassword })
      });
      setMode("login");
      setPassword(newPassword);
      setMessage(data.message);
    } catch (error) {
      setMessage((error as { message?: string }).message ?? "Nao foi possivel redefinir a senha.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="min-h-screen bg-app-bg px-5 py-5 text-app-text">
      <header className="mx-auto flex max-w-6xl items-center justify-between">
        <Link href="/" className="focus-ring inline-flex items-center gap-2 rounded-app px-2 py-2 text-sm font-semibold text-app-muted hover:text-app-text">
          <ArrowLeft className="h-4 w-4" />
          Voltar
        </Link>
        <ThemeToggle />
      </header>

      <section className="mx-auto grid min-h-[calc(100vh-90px)] max-w-6xl items-center gap-8 py-10 lg:grid-cols-[0.9fr_1.1fr]">
        <div>
          <p className="text-sm font-semibold uppercase tracking-wide text-app-primary">Área de Estudos</p>
          <h1 className="mt-3 text-4xl font-black leading-tight md:text-5xl">
            Entre, planeje e comece a registrar progresso hoje.
          </h1>
          <p className="mt-5 max-w-xl text-lg leading-8 text-app-muted">
            O dashboard combina planejamento, execucao, metricas e revisao em uma rotina simples de manter.
          </p>
          <div className="mt-8 flex max-w-xl items-start gap-3 rounded-app border border-app-border bg-app-surface p-4">
            <ShieldCheck className="mt-1 h-5 w-5 shrink-0 text-app-primary" />
            <p className="text-sm leading-6 text-app-muted">
              Senhas sao hasheadas com bcrypt e a API exige JWT nas rotas autenticadas.
            </p>
          </div>
        </div>

        <form onSubmit={submit} className="rounded-app border border-app-border bg-app-surface p-6 shadow-soft">
          <div className="mb-6 flex rounded-app border border-app-border p-1">
            {(["login", "register", "recover"] as const).map((item) => (
              <button
                key={item}
                type="button"
                onClick={() => setMode(item)}
                className={`focus-ring flex-1 rounded-app px-3 py-2 text-sm font-bold ${mode === item ? "bg-app-primary text-white" : "text-app-muted"}`}
              >
                {item === "login" ? "Login" : item === "register" ? "Registro" : "Senha"}
              </button>
            ))}
          </div>

          {mode === "recover" ? (
            <div className="grid gap-4">
              <div>
                <Label>E-mail</Label>
                <Input value={email} onChange={(event) => setEmail(event.target.value)} type="email" placeholder="voce@email.com" />
              </div>
              <div>
                <Label>Token de recuperacao</Label>
                <Input value={resetToken} onChange={(event) => setResetToken(event.target.value)} placeholder="Token recebido por e-mail" />
              </div>
              <div>
                <Label>Nova senha</Label>
                <Input value={newPassword} onChange={(event) => setNewPassword(event.target.value)} type="password" placeholder="Minimo 8 caracteres" />
              </div>
            </div>
          ) : (
            <div className="grid gap-4">
              {mode === "register" && (
                <div>
                  <Label>Nome</Label>
                  <Input value={name} onChange={(event) => setName(event.target.value)} placeholder="Seu nome" />
                </div>
              )}
              <div>
                <Label>E-mail</Label>
                <Input value={email} onChange={(event) => setEmail(event.target.value)} type="email" placeholder="voce@email.com" />
              </div>
              <div>
                <Label>Senha</Label>
                <Input value={password} onChange={(event) => setPassword(event.target.value)} type="password" placeholder="Minimo 8 caracteres" />
              </div>
            </div>
          )}

          {message && (
            <div className="mt-4 rounded-app border border-app-border bg-app-bg px-3 py-2 text-sm text-app-muted">
              {message}
            </div>
          )}

          {mode === "recover" ? (
            <div className="mt-5 grid gap-2">
              <Button type="button" variant="secondary" onClick={requestPasswordReset} loading={loading} icon={<KeyRound className="h-4 w-4" />}>
                Solicitar token
              </Button>
              <Button type="button" onClick={confirmPasswordReset} loading={loading} icon={<ShieldCheck className="h-4 w-4" />}>
                Redefinir senha
              </Button>
            </div>
          ) : verificationToken ? (
            <Button type="button" onClick={verifyEmail} loading={loading} icon={<ShieldCheck className="h-4 w-4" />} className="mt-5 w-full">
              Verificar e-mail e entrar
            </Button>
          ) : (
            <Button type="submit" loading={loading} icon={mode === "login" ? <LogIn className="h-4 w-4" /> : <UserPlus className="h-4 w-4" />} className="mt-5 w-full">
              {mode === "login" ? "Entrar" : "Criar conta"}
            </Button>
          )}
        </form>
      </section>
    </main>
  );
}
