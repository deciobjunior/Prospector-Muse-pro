import { createHash, createHmac, scryptSync, timingSafeEqual } from "node:crypto";
import type { NextFunction, Request, Response } from "express";

/**
 * Autenticação de usuário único para uso web (VPS).
 *
 * Variáveis de ambiente:
 * - CRM_PASSWORD_HASH: hash scrypt da senha, formato `scrypt$<saltHex>$<hashHex>`
 *   (gere com `npm run hash-password`). A senha em claro nunca fica no código.
 * - CRM_SESSION_SECRET: segredo para assinar o cookie de sessão
 *   (ex.: `openssl rand -hex 32`). Se ausente, deriva do hash da senha —
 *   trocar a senha invalida as sessões, o que é aceitável, mas definir um
 *   segredo próprio é o recomendado.
 * - CRM_API_TOKEN: token para as rotinas do agente chamarem a API sem login,
 *   via header `x-api-token: <token>` ou `Authorization: Bearer <token>`.
 * - COOKIE_SECURE=true: força o atributo Secure no cookie (atrás de HTTPS).
 *
 * Fail-closed: em produção (NODE_ENV=production) sem CRM_PASSWORD_HASH, os
 * dados NÃO são servidos (503). Em desenvolvimento local sem hash, o acesso
 * é liberado com aviso no console, para não travar o `npm run dev`.
 */

const isProduction = process.env.NODE_ENV === "production";
const passwordHash = process.env.CRM_PASSWORD_HASH?.trim() || "";
const apiToken = process.env.CRM_API_TOKEN?.trim() || "";
const sessionSecret =
  process.env.CRM_SESSION_SECRET?.trim() ||
  (passwordHash ? createHash("sha256").update(`session:${passwordHash}`).digest("hex") : "");

export const authConfigured = passwordHash.length > 0;
export const devOpenAccess = !isProduction && !authConfigured;

const COOKIE_NAME = "crm_session";
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 dias

if (devOpenAccess) {
  console.warn(
    "[auth] AVISO: CRM_PASSWORD_HASH não definido — acesso liberado apenas porque NÃO é produção. " +
      "Defina a senha antes de expor na internet (npm run hash-password).",
  );
}
if (isProduction && !authConfigured) {
  console.error(
    "[auth] ERRO: produção sem CRM_PASSWORD_HASH — dados bloqueados (fail-closed). " +
      "Defina CRM_PASSWORD_HASH, CRM_SESSION_SECRET e CRM_API_TOKEN no ambiente.",
  );
}

/** Compara duas strings em tempo constante (via digest de tamanho fixo). */
function safeEqual(a: string, b: string): boolean {
  const da = createHash("sha256").update(a).digest();
  const db = createHash("sha256").update(b).digest();
  return timingSafeEqual(da, db);
}

/** Verifica a senha contra o hash scrypt `scrypt$saltHex$hashHex`. */
export function verifyPassword(password: string): boolean {
  if (!authConfigured || !password) return false;
  const parts = passwordHash.split("$");
  if (parts.length !== 3 || parts[0] !== "scrypt") return false;
  try {
    const salt = Buffer.from(parts[1]!, "hex");
    const expected = Buffer.from(parts[2]!, "hex");
    if (salt.length === 0 || expected.length === 0) return false;
    const derived = scryptSync(password, salt, expected.length);
    return timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

function sign(payload: string): string {
  return createHmac("sha256", sessionSecret).update(payload).digest("base64url");
}

function makeSessionToken(): string {
  const payload = Buffer.from(
    JSON.stringify({ sub: "decio", exp: Date.now() + SESSION_TTL_MS }),
  ).toString("base64url");
  return `${payload}.${sign(payload)}`;
}

function validSessionToken(token: string | undefined): boolean {
  if (!token || !sessionSecret) return false;
  const [payload, signature] = token.split(".");
  if (!payload || !signature) return false;
  if (!safeEqual(signature, sign(payload))) return false;
  try {
    const data = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as {
      exp?: number;
    };
    return typeof data.exp === "number" && data.exp > Date.now();
  } catch {
    return false;
  }
}

function readCookie(req: Request, name: string): string | undefined {
  const header = req.headers.cookie;
  if (!header) return undefined;
  for (const part of header.split(";")) {
    const [key, ...rest] = part.trim().split("=");
    if (key === name) return decodeURIComponent(rest.join("="));
  }
  return undefined;
}

function cookieSecure(req: Request): boolean {
  if (process.env.COOKIE_SECURE === "true") return true;
  const proto = req.headers["x-forwarded-proto"];
  return proto === "https" || req.protocol === "https";
}

export function setSessionCookie(req: Request, res: Response): void {
  const secure = cookieSecure(req) ? "; Secure" : "";
  res.setHeader(
    "Set-Cookie",
    `${COOKIE_NAME}=${encodeURIComponent(makeSessionToken())}; HttpOnly; Path=/; SameSite=Lax; Max-Age=${SESSION_TTL_MS / 1000}${secure}`,
  );
}

export function clearSessionCookie(req: Request, res: Response): void {
  const secure = cookieSecure(req) ? "; Secure" : "";
  res.setHeader(
    "Set-Cookie",
    `${COOKIE_NAME}=; HttpOnly; Path=/; SameSite=Lax; Max-Age=0${secure}`,
  );
}

/** Autenticado por cookie de sessão (browser) ou token de API (rotinas). */
export function isAuthenticated(req: Request): boolean {
  if (devOpenAccess) return true;
  if (!authConfigured) return false; // fail-closed em produção sem senha
  if (validSessionToken(readCookie(req, COOKIE_NAME))) return true;
  if (apiToken) {
    const headerToken = req.headers["x-api-token"];
    if (typeof headerToken === "string" && safeEqual(headerToken, apiToken)) return true;
    const auth = req.headers.authorization;
    if (auth?.startsWith("Bearer ") && safeEqual(auth.slice(7), apiToken)) return true;
  }
  return false;
}

/** Middleware: bloqueia rotas de dados sem autenticação. */
export function requireAuth(req: Request, res: Response, next: NextFunction): void {
  if (isAuthenticated(req)) {
    next();
    return;
  }
  if (isProduction && !authConfigured) {
    res.status(503).json({
      error: "Servidor sem senha configurada (CRM_PASSWORD_HASH). Dados bloqueados por segurança.",
    });
    return;
  }
  res.status(401).json({ error: "Não autenticado. Faça login para acessar o CRM." });
}

// Limite simples de tentativas de login por IP (memória do processo).
const attempts = new Map<string, { count: number; resetAt: number }>();
export function loginRateLimited(ip: string): boolean {
  const now = Date.now();
  const entry = attempts.get(ip);
  if (!entry || entry.resetAt < now) {
    attempts.set(ip, { count: 1, resetAt: now + 15 * 60 * 1000 });
    return false;
  }
  entry.count += 1;
  return entry.count > 10;
}
export function clearLoginAttempts(ip: string): void {
  attempts.delete(ip);
}
