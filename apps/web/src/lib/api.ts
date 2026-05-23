const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000";

export interface ApiError {
  message: string;
  issues?: unknown[];
}

export function getToken() {
  return null;
}

export function setSession(_accessToken?: string, _refreshToken?: string) {
  // A API define cookies httpOnly; esta funcao preserva a assinatura usada pelas telas.
}

export function clearSession() {
  document.cookie = "accessToken=; Path=/; Max-Age=0; SameSite=Lax";
  document.cookie = "refreshToken=; Path=/; Max-Age=0; SameSite=Lax";
}

export async function apiFetch<T>(path: string, options: RequestInit = {}): Promise<T> {
  const token = getToken();
  const headers = new Headers(options.headers);
  headers.set("Content-Type", "application/json");
  if (token) headers.set("Authorization", `Bearer ${token}`);

  const response = await fetch(`${API_URL}${path}`, {
    ...options,
    headers,
    credentials: "include"
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    if (Array.isArray((data as ApiError).issues) && (data as ApiError).issues?.[0]) {
      const firstIssue = (data as { issues: Array<{ message?: string }> }).issues[0];
      throw { ...data, message: firstIssue.message ?? (data as ApiError).message };
    }
    throw (data as ApiError);
  }

  return data as T;
}
