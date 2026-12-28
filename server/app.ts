// Express app factory shared by the long-lived server (server/index.ts,
// Render/Railway/VPS) and the Vercel serverless function (api/index.js).
// No listen() here. Routes/DB are imported lazily so that, without
// DATABASE_URL, the API answers an honest 503 instead of crashing the
// function (e.g. Vercel deployed before Neon Postgres is connected).
import express, { type Express, type NextFunction, type Request, type Response } from "express";

export function log(message: string, source = "express") {
  const formattedTime = new Date().toLocaleTimeString("en-US", {
    hour: "numeric",
    minute: "2-digit",
    second: "2-digit",
    hour12: true,
  });
  console.info(`${formattedTime} [${source}] ${message}`);
}

export interface CreatedApp {
  app: Express;
  /** Resolves once migrations + routes are registered (or immediately
   *  in no-database mode). Rejects on boot failure. */
  ready: Promise<void>;
  databaseConfigured: boolean;
}

export function createApp(): CreatedApp {
  const app = express();
  app.set("trust proxy", 1);
  app.use(express.json({
    limit: "15mb",
    // Capture the raw body for Razorpay webhook HMAC verification.
    verify: (req: any, _res, buf) => { req.rawBody = buf; },
  }));
  app.use(express.urlencoded({ extended: false, limit: "2mb" }));

  // No download routes: source/SQL dumps are never served over HTTP.
  app.use("/download", (_req, res) => res.status(404).json({ error: "Not found" }));

  app.use((_req, res, next) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("X-Frame-Options", "DENY");
    res.setHeader("Referrer-Policy", "same-origin");
    if (process.env.NODE_ENV === "production")
      res.setHeader("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
    next();
  });
  app.use((req, res, next) => {
    const start = Date.now();
    const path = req.path.replace(/\/api\/pay\/[^/]+/, "/api/pay/:token")
      .replace(/\/api\/files\/[^/]+/, "/api/files/:key");
    res.on("finish", () => {
      if (path.startsWith("/api")) {
        log(`${req.method} ${path} ${res.statusCode} in ${Date.now() - start}ms`);
      }
    });
    next();
  });

  const databaseConfigured = Boolean(process.env.DATABASE_URL);

  if (!databaseConfigured) {
    const body = {
      status: "error",
      database: "not_configured",
      error: "Database not connected yet. Connect a Postgres database (Vercel project -> Storage -> Neon) and redeploy.",
      timestamp: new Date().toISOString(),
    };
    app.get("/api/health", (_req, res) => res.status(503).json(body));
    app.use("/api", (_req, res) => res.status(503).json(body));
    return { app, ready: Promise.resolve(), databaseConfigured };
  }

  let ready: Promise<void> | null = null;
  const init = () => {
    if (!ready) {
      ready = (async () => {
        const { runMigrations } = await import("./db");
        await runMigrations();
        const { registerRoutes } = await import("./routes");
        await registerRoutes(app);
        app.use((err: any, _req: Request, res: Response, _next: NextFunction) => {
          const status = err.status || err.statusCode || 500;
          const message = err.message || "Internal Server Error";
          if (!res.headersSent) res.status(status).json({ message });
          if (status >= 500) console.error("Unhandled error:", err?.message || err);
        });
      })().catch((err) => {
        ready = null; // allow a later request to retry boot
        throw err;
      });
    }
    return ready;
  };

  // Every API request waits for one-time boot (migrations + route
  // registration). On a long-lived server index.ts awaits ready first,
  // so this is a no-op there.
  app.use("/api", async (_req, res, next) => {
    try {
      await init();
      next();
    } catch (err) {
      console.error("Boot failed:", err instanceof Error ? err.message : err);
      res.status(503).json({ status: "error", error: "Service starting or database unavailable" });
    }
  });

  const readyPromise = init();
  // Boot failure must not crash the process as an unhandled rejection
  // before the first request; requests still see the rejection via
  // init() and answer 503, and a later request retries boot.
  void readyPromise.catch(() => undefined);
  return { app, ready: readyPromise, databaseConfigured };
}
