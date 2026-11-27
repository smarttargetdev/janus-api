import { Hono } from "hono";
import { cors } from "hono/cors";
import type { Env } from "./types";
import { agentRoutes } from "./routes/agent";
import { frontendRoutes } from "./routes/frontend";

const app = new Hono<{ Bindings: Env }>();

// Ajuste origin para o domínio real do frontend (Cloudflare Pages) em produção.
app.use(
  "/api/frontend/*",
  cors({
    origin: "*",
    allowHeaders: ["Authorization", "Content-Type"],
    allowMethods: ["GET", "POST", "OPTIONS"],
  })
);

app.get("/health", (c) => c.json({ ok: true }));

app.route("/api", agentRoutes);
app.route("/api/frontend", frontendRoutes);

app.notFound((c) => c.json({ error: "not found" }, 404));
app.onError((err, c) => {
  console.error(err);
  return c.json({ error: "internal error" }, 500);
});

export default app;
