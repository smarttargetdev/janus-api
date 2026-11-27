import type { Context, Next } from "hono";
import type { Env } from "../types";

/**
 * Autenticação simples por chave compartilhada. O app Android deve enviar
 * o header `X-Agent-Key`; o frontend React deve enviar
 * `Authorization: Bearer <FRONTEND_API_KEY>`.
 *
 * Isso é deliberadamente simples (chave única, sem rotação ou escopo por
 * dispositivo) — suficiente para um MVP, mas vale evoluir para tokens por
 * dispositivo/usuário antes de expor a API publicamente por muito tempo.
 */
export async function requireAgentKey(c: Context<{ Bindings: Env }>, next: Next) {
  const key = c.req.header("X-Agent-Key");
  if (!key || key !== c.env.AGENT_SHARED_KEY) {
    return c.json({ error: "unauthorized" }, 401);
  }
  await next();
}

export async function requireFrontendKey(c: Context<{ Bindings: Env }>, next: Next) {
  const auth = c.req.header("Authorization");
  const expected = `Bearer ${c.env.FRONTEND_API_KEY}`;
  if (!auth || auth !== expected) {
    return c.json({ error: "unauthorized" }, 401);
  }
  await next();
}
