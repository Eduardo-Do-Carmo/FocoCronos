import type { NextFunction, Response } from "express";
import jwt from "jsonwebtoken";
import type { SignOptions } from "jsonwebtoken";
import { loadState } from "./store.js";
import type { AuthenticatedRequest } from "./types.js";

const jwtSecret = process.env.JWT_SECRET ?? "dev-secret-change-me";
const jwtExpiresIn = (process.env.JWT_EXPIRES_IN ?? "2h") as SignOptions["expiresIn"];

if (process.env.NODE_ENV === "production" && jwtSecret === "dev-secret-change-me") {
  throw new Error("JWT_SECRET precisa ser configurado em producao.");
}

export function signAccessToken(userId: string) {
  return jwt.sign({ sub: userId }, jwtSecret, { expiresIn: jwtExpiresIn });
}

export async function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  const header = req.headers.authorization;
  const token = header?.startsWith("Bearer ") ? header.slice(7) : getCookie(req.headers.cookie, "accessToken");

  if (!token) {
    res.status(401).json({ message: "Sessao expirada. Faca login novamente." });
    return;
  }

  try {
    const payload = jwt.verify(token, jwtSecret) as { sub?: string };
    const state = await loadState();
    const user = state.users.find((item) => item.id === payload.sub);

    if (!user) {
      res.status(401).json({ message: "Usuario nao encontrado." });
      return;
    }

    req.userId = user.id;
    next();
  } catch {
    res.status(401).json({ message: "Sessao invalida. Faca login novamente." });
  }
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
