import { defineConfig } from "drizzle-kit";

// Drizzle Kit configuration.
// - `npm run db:generate` writes SQL migrations to ./migrations (commit them).
// - `npm run db:migrate` applies those migrations (production-safe path).
// - `npm run db:push` pushes the schema directly — throwaway dev DBs only.
if (!process.env.DATABASE_URL) {
  throw new Error(
    "DATABASE_URL is not set. Copy .env.example to .env and set it, " +
      "or export DATABASE_URL before running drizzle-kit.",
  );
}

export default defineConfig({
  out: "./migrations",
  schema: "./shared/schema.ts",
  dialect: "postgresql",
  dbCredentials: {
    url: process.env.DATABASE_URL,
  },
  // Fail loudly instead of silently guessing on destructive changes.
  strict: true,
  verbose: true,
});
