// WhatsApp worker entry (long-lived host: Render/Railway/VPS).
//
// Main app can stay on Vercel; this worker holds the Baileys WhatsApp Web
// sockets and processes the DB message queue continuously, which
// serverless cannot do between invocations. It shares the same Neon
// Postgres (DATABASE_URL) and ENCRYPTION_KEY as the Vercel app; QR/status
// and the single-owner socket lease live in Postgres, so the Vercel UI
// shows the worker's connection state and never opens a conflicting
// socket. See WHATSAPP-WORKER.md for deploy steps.
import { createServer } from "http";
import { createApp, log } from "./app";

process.env.WHATSAPP_WORKER = "true";

const { app, ready } = createApp();

(async () => {
  await ready; // migrations + routes; queue worker + session resume start in registerRoutes (non-Vercel)
  const server = createServer(app);
  const port = parseInt(process.env.PORT || "5000", 10);
  server.listen({ port, host: "0.0.0.0" }, () => {
    log(`whatsapp worker serving health on port ${port}`);
  });
})().catch((err) => {
  console.error("WhatsApp worker failed to start:", err instanceof Error ? err.message : err);
  process.exit(1);
});
