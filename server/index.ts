import express, { type Request, Response, NextFunction } from "express";
import { registerRoutes } from "./routes";
import { setupVite, serveStatic, log } from "./vite";

const app = express();
app.set("trust proxy", 1);
// Increase payload limits for image uploads (OCR functionality)
app.use(express.json({
  limit: '50mb',
  // Capture the raw body for Razorpay webhook HMAC verification.
  verify: (req: any, _res, buf) => { req.rawBody = buf; },
}));
app.use(express.urlencoded({ extended: false, limit: '50mb' }));

// No download routes: source/SQL dumps are never served over HTTP.
app.use("/download", (_req, res) => res.status(404).json({ error: "Not found" }));

app.use((req, res, next) => {
  const start = Date.now();
  const path = req.path;
  res.on("finish", () => {
    if (path.startsWith("/api")) {
      log(`${req.method} ${path} ${res.statusCode} in ${Date.now() - start}ms`);
    }
  });

  next();
});

(async () => {
  const { runMigrations } = await import("./db");
  await runMigrations();
  const server = await registerRoutes(app);

  // Plan + platform-admin seeding happen in registerRoutes (env-driven).
  // Businesses self-serve via /api/signup; no demo tenant unless
  // SEED_DEMO_TENANT=true.

  app.use((err: any, _req: Request, res: Response, _next: NextFunction) => {
    const status = err.status || err.statusCode || 500;
    const message = err.message || "Internal Server Error";

    if (!res.headersSent) res.status(status).json({ message });
    if (status >= 500) console.error("Unhandled error:", err?.message || err);
  });

  // importantly only setup vite in development and after
  // setting up all the other routes so the catch-all route
  // doesn't interfere with the other routes
  if (app.get("env") === "development") {
    await setupVite(app, server);
  } else {
    serveStatic(app);
  }

  // ALWAYS serve the app on the port specified in the environment variable PORT
  // Other ports are firewalled. Default to 5000 if not specified.
  // this serves both the API and the client.
  // It is the only port that is not firewalled.
  const port = parseInt(process.env.PORT || '5000', 10);
  server.listen({
    port,
    host: "0.0.0.0",
    reusePort: true,
  }, () => {
    log(`serving on port ${port}`);
  });
})();
