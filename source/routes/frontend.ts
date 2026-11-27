import { Hono } from "hono";
import type { CommandRow, DeviceRow, Env } from "../types";
import { requireFrontendKey } from "../middleware/auth";

export const frontendRoutes = new Hono<{ Bindings: Env }>();

frontendRoutes.use("*", requireFrontendKey);

// GET /api/frontend/devices
frontendRoutes.get("/devices", async (c) => {
  const result = await c.env.DB.prepare(
    `SELECT * FROM devices ORDER BY last_seen_at DESC`
  ).all<DeviceRow>();

  return c.json({
    devices: (result.results ?? []).map((d) => ({
      id: d.id,
      deviceModel: d.device_model,
      appVersion: d.app_version,
      registeredAt: d.registered_at,
      lastSeenAt: d.last_seen_at,
    })),
  });
});

// POST /api/frontend/devices/:deviceId/commands
// Body: { type: "AUDIO"|"VIDEO"|"PHOTO", durationSeconds?: number, camera?: "FRONT"|"BACK" }
frontendRoutes.post("/devices/:deviceId/commands", async (c) => {
  const deviceId = c.req.param("deviceId");
  const body = await c.req.json<{
    type: "AUDIO" | "VIDEO" | "PHOTO";
    durationSeconds?: number;
    camera?: "FRONT" | "BACK";
  }>();

  if (!["AUDIO", "VIDEO", "PHOTO"].includes(body.type)) {
    return c.json({ error: "type deve ser AUDIO, VIDEO ou PHOTO" }, 400);
  }

  const device = await c.env.DB.prepare(`SELECT id FROM devices WHERE id = ?1`)
    .bind(deviceId)
    .first();
  if (!device) {
    return c.json({ error: "dispositivo não encontrado" }, 404);
  }

  const id = crypto.randomUUID();
  const now = Date.now();
  await c.env.DB.prepare(
    `INSERT INTO commands (id, device_id, type, duration_seconds, camera, status, created_at)
     VALUES (?1, ?2, ?3, ?4, ?5, 'pending', ?6)`
  )
    .bind(
      id,
      deviceId,
      body.type,
      body.type === "PHOTO" ? 0 : body.durationSeconds ?? 10,
      body.camera ?? "BACK",
      now
    )
    .run();

  return c.json({ id, status: "pending" }, 201);
});

// GET /api/frontend/devices/:deviceId/commands?limit=50
frontendRoutes.get("/devices/:deviceId/commands", async (c) => {
  const deviceId = c.req.param("deviceId");
  const limit = Math.min(parseInt(c.req.query("limit") ?? "50", 10), 200);

  const result = await c.env.DB.prepare(
    `SELECT * FROM commands WHERE device_id = ?1 ORDER BY created_at DESC LIMIT ?2`
  )
    .bind(deviceId, limit)
    .all<CommandRow>();

  return c.json({
    commands: (result.results ?? []).map(serializeCommand),
  });
});

// GET /api/frontend/commands/:commandId/file
// Faz streaming do arquivo gravado (áudio/vídeo/foto) armazenado no R2.
frontendRoutes.get("/commands/:commandId/file", async (c) => {
  const commandId = c.req.param("commandId");

  const command = await c.env.DB.prepare(
    `SELECT * FROM commands WHERE id = ?1`
  )
    .bind(commandId)
    .first<CommandRow>();

  if (!command || command.status !== "completed" || !command.file_key) {
    return c.json({ error: "gravação não encontrada ou ainda não concluída" }, 404);
  }

  const object = await c.env.RECORDINGS.get(command.file_key);
  if (!object) {
    return c.json({ error: "arquivo não encontrado no armazenamento" }, 404);
  }

  return new Response(object.body, {
    headers: {
      "Content-Type": command.mime_type ?? "application/octet-stream",
      "Content-Disposition": `inline; filename="${command.file_key.split("/").pop()}"`,
      "Cache-Control": "private, max-age=3600",
    },
  });
});

function serializeCommand(cmd: CommandRow) {
  return {
    id: cmd.id,
    deviceId: cmd.device_id,
    type: cmd.type,
    durationSeconds: cmd.duration_seconds,
    camera: cmd.camera,
    status: cmd.status,
    message: cmd.message,
    mimeType: cmd.mime_type,
    createdAt: cmd.created_at,
    dispatchedAt: cmd.dispatched_at,
    startedAt: cmd.started_at,
    completedAt: cmd.completed_at,
    hasFile: Boolean(cmd.file_key),
  };
}
