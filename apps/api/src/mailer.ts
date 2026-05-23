import nodemailer from "nodemailer";

const isProduction = process.env.NODE_ENV === "production";

function getAppUrl() {
  return (process.env.APP_URL ?? process.env.WEB_ORIGIN?.split(",")[0] ?? "http://localhost:3000").replace(/\/$/, "");
}

function getTransporter() {
  const host = process.env.SMTP_HOST;
  const port = Number(process.env.SMTP_PORT ?? 587);
  const user = process.env.SMTP_USER;
  const pass = process.env.SMTP_PASS;

  if (!host || !user || !pass) {
    if (isProduction) {
      throw new Error("SMTP_HOST, SMTP_USER e SMTP_PASS precisam estar configurados em producao.");
    }
    return null;
  }

  return nodemailer.createTransport({
    host,
    port,
    secure: process.env.SMTP_SECURE === "true" || port === 465,
    auth: { user, pass }
  });
}

export async function sendVerificationEmail(email: string, token: string) {
  const verifyUrl = `${getAppUrl()}/auth?verifyToken=${encodeURIComponent(token)}`;
  await sendMail({
    to: email,
    subject: "Verifique seu e-mail no Sistema de Estudos",
    text: `Use este link para verificar seu e-mail: ${verifyUrl}\n\nToken: ${token}`
  });
}

export async function sendPasswordResetEmail(email: string, token: string) {
  const resetUrl = `${getAppUrl()}/auth?resetToken=${encodeURIComponent(token)}`;
  await sendMail({
    to: email,
    subject: "Recuperacao de senha do Sistema de Estudos",
    text: `Use este link para redefinir sua senha: ${resetUrl}\n\nToken: ${token}`
  });
}

async function sendMail({ to, subject, text }: { to: string; subject: string; text: string }) {
  const transporter = getTransporter();
  if (!transporter) {
    console.info(`[mail-dev] ${subject} -> ${to}\n${text}`);
    return;
  }

  await transporter.sendMail({
    from: process.env.EMAIL_FROM ?? process.env.SMTP_USER,
    to,
    subject,
    text
  });
}
