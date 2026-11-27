import { Hono } from "hono";
import type { CommandRow, Env } from "../types";
import { requireAgentKey } from "../middleware/auth";

export const agentRoutes = new Hono<{ Bindings: Env }>();

agentRoutes.use("*", requireAgentKey);

// POST /api/devices/register
agentRoutes.post("/devices/register", async (c) => {
  const body = await c.req.json<{
    deviceId: string;
    deviceModel?: string;
    appVersion?: string;
  }>();

  if (!body.deviceId) {
    return c.json({ error: "deviceId é obrigatório" }, 400);
  }

  const now = Date.now();
  await c.env.DB.prepare(
    `INSERT INTO devices (id, device_model, app_version, registered_at, last_seen_at)
     VALUES (?1, ?2, ?3, ?4, ?4)
     ON CONFLICT(id) DO UPDATE SET
       device_model = excluded.device_model,
       app_version = excluded.app_version,
       last_seen_at = excluded.last_seen_at`
  )
    .bind(body.deviceId, body.deviceModel ?? null, body.appVersion ?? null, now)
    .run();

  const pollIntervalSeconds = parseInt(c.env.DEFAULT_POLL_INTERVAL_SECONDS || "15", 10);
  return c.json({ accepted: true, pollIntervalSeconds });
});

// GET /api/devices/:deviceId/commands
// Retorna comandos pendentes e os marca como "dispatched" para não serem
// reentregues no próximo poll.
agentRoutes.get("/devices/:deviceId/commands", async (c) => {
  const deviceId = c.req.param("deviceId");
  const now = Date.now();

  await c.env.DB.prepare(`UPDATE devices SET last_seen_at = ?1 WHERE id = ?2`)
    .bind(now, deviceId)
    .run();

  const pending = await c.env.DB.prepare(
    `SELECT * FROM commands WHERE device_id = ?1 AND status = 'pending'
     ORDER BY created_at ASC`
  )
    .bind(deviceId)
    .all<CommandRow>();

  const commands = pending.results ?? [];
  if (commands.length > 0) {
    const ids = commands.map((cmd) => cmd.id);
    const placeholders = ids.map(() => "?").join(",");
    await c.env.DB.prepare(
      `UPDATE commands SET status = 'dispatched', dispatched_at = ? WHERE id IN (${placeholders})`
    )
      .bind(now, ...ids)
      .run();
  }

  return c.json({
    commands: commands.map((cmd) => ({
      id: cmd.id,
      type: cmd.type,
      durationSeconds: cmd.duration_seconds,
      camera: cmd.camera,
    })),
  });
});

// POST /api/devices/:deviceId/commands/:commandId/status
agentRoutes.post("/devices/:deviceId/commands/:commandId/status", async (c) => {
  const deviceId = c.req.param("deviceId");
  const commandId = c.req.param("commandId");
  const body = await c.req.json<{ status: "started" | "failed"; message?: string }>();

  const now = Date.now();
  if (body.status === "started") {
    await c.env.DB.prepare(
      `UPDATE commands SET status = 'started', started_at = ?1
       WHERE id = ?2 AND device_id = ?3`
    )
      .bind(now, commandId, deviceId)
      .run();
  } else {
    await c.env.DB.prepare(
      `UPDATE commands SET status = 'failed', message = ?1, completed_at = ?2
       WHERE id = ?3 AND device_id = ?4`
    )
      .bind(body.message ?? null, now, commandId, deviceId)
      .run();
  }

  return c.json({ ok: true });
});

// POST /api/devices/:deviceId/commands/:commandId/upload?mimeType=...
agentRoutes.post("/devices/:deviceId/commands/:commandId/upload", async (c) => {
  const deviceId = c.req.param("deviceId");
  const commandId = c.req.param("commandId");
  const mimeType = c.req.query("mimeType") ?? "application/octet-stream";

  const form = await c.req.formData();
  const file = form.get("file");
  if (!(file instanceof File)) {
    return c.json({ error: "campo 'file' ausente ou inválido" }, 400);
  }

  const key = `${deviceId}/${commandId}/${file.name}`;
  await c.env.RECORDINGS.put(key, await file.arrayBuffer(), {
    httpMetadata: { contentType: mimeType },
  });

  const now = Date.now();
  await c.env.DB.prepare(
    `UPDATE commands SET status = 'completed', file_key = ?1, mime_type = ?2, completed_at = ?3
     WHERE id = ?4 AND device_id = ?5`
  )
    .bind(key, mimeType, now, commandId, deviceId)
    .run();

  return c.json({ ok: true, fileKey: key });
});
