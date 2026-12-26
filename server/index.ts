// Long-lived server entry (Render/Railway/VPS/local). The Vercel
// serverless entry is api/index.js; both share server/app.ts.
import { createServer } from "http";
import { createApp, log } from "./app";
import { setupVite, serveStatic } from "./vite";

const { app, ready } = createApp();

(async () => {
  await ready;
  const server = createServer(app);

  // importantly only setup vite in development and after
  // setting up all the other routes so the catch-all route
  // doesn't interfere with the other routes
  if (app.get("env") === "development") {
    await setupVite(app, server);
  } else {
    serveStatic(app);
  }

  const port = parseInt(process.env.PORT || "5000", 10);
  server.listen(
    {
      port,
      host: "0.0.0.0",
      reusePort: true,
    },
    () => {
      log(`serving on port ${port}`);
    },
  );
})().catch((err) => {
  console.error("Failed to start:", err instanceof Error ? err.message : err);
  process.exit(1);
});
