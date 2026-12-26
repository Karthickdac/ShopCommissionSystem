import postgres from 'postgres';
import { drizzle } from 'drizzle-orm/postgres-js';
import * as schema from "@shared/schema";

if (!process.env.DATABASE_URL) {
  throw new Error(
    "DATABASE_URL must be set. Did you forget to provision a database?",
  );
}

// Create postgres connection
export const pool = postgres(process.env.DATABASE_URL, {
  // Serverless (Vercel): one connection per function instance; use a
  // pooled DATABASE_URL (Neon pooler). Long-lived server: small pool.
  max: process.env.VERCEL ? 1 : 10,
  // Neon/pgbouncer transaction pooling does not support prepared stmts.
  prepare: false,
  idle_timeout: 30,
  connect_timeout: 10,
  // Managed Postgres (Neon/Render/Railway) usually needs TLS; enable with
  // DATABASE_SSL=true or an sslmode=require in the URL.
  ssl:
    process.env.DATABASE_SSL === "true" || /sslmode=require/.test(process.env.DATABASE_URL)
      ? "require"
      : undefined,
});

export const db = drizzle(pool, { schema });

/** Apply pending Drizzle migrations on boot (single-instance deploy).
 *  Makes Render/Railway/Docker deploys one-step: no manual db:migrate.
 *  Set SKIP_MIGRATIONS=true to manage migrations externally instead. */
export async function runMigrations(): Promise<void> {
  if (process.env.SKIP_MIGRATIONS === "true") return;
  const { migrate } = await import("drizzle-orm/postgres-js/migrator");
  const { existsSync } = await import("node:fs");
  const { join } = await import("node:path");
  const candidates = [
    process.env.MIGRATIONS_DIR,
    join(process.cwd(), "migrations"),
    join(process.cwd(), "..", "migrations"),
  ].filter(Boolean) as string[];
  const folder = candidates.find((c) => existsSync(join(c, "meta", "_journal.json")));
  if (!folder) {
    console.warn("[db] migrations folder not found; skipping auto-migrate");
    return;
  }
  await migrate(db, { migrationsFolder: folder });
  console.log("[db] migrations applied");
}

// Graceful shutdown
process.on('SIGINT', async () => {
  
  await pool.end();
  process.exit(0);
});

process.on('SIGTERM', async () => {
  
  await pool.end();
  process.exit(0);
});