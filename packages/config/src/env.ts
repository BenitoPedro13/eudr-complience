import { z } from "zod";

/**
 * Environment parsing for every process in the monorepo (§3.9 assigns this to
 * `packages/config`; §3.1 requires Zod validation at every boundary, naming
 * environment variables specifically).
 *
 * Two rules this file exists to enforce:
 *
 * 1. **Types are inferred, never declared alongside** (§3.1). There is exactly
 *    one definition of what an env var is, and it is the schema.
 * 2. **Invalid config stops the process at boot, not mid-run.** A worker that
 *    dies partway through an analysis run leaves partial state behind, and this
 *    system's output is legal evidence.
 *
 * Variables are added here only when a reader exists — no speculative config.
 * Every variable added must also be added to `.env.example` in the same commit
 * (CLAUDE.md §3.1: "they travel together, never separately").
 */

const portSchema = z.coerce
  .number()
  .int()
  .min(1)
  .max(65535)
  .describe("TCP port for the HTTP listener");

export const envSchema = z.object({
  NODE_ENV: z
    .enum(["development", "test", "production"])
    .default("development"),

  /** apps/api HTTP listener. */
  PORT: portSchema.default(3000),

  /** pino level (§3.8 structured logging). */
  LOG_LEVEL: z
    .enum(["fatal", "error", "warn", "info", "debug", "trace"])
    .default("info"),

  /**
   * PostgreSQL + PostGIS connection string.
   *
   * Optional until `packages/db` exists and something actually opens a
   * connection. It is declared now so `.env.example`, docker-compose and Turbo's
   * task `env` agree from the start; make it required in the same commit that
   * introduces the first real DB client, so a missing URL fails at boot.
   */
  DATABASE_URL: z.string().url().optional(),
});

/** The single source of truth for the shape of this system's configuration. */
export type Env = z.infer<typeof envSchema>;

/**
 * Parse and validate the environment, throwing a readable aggregated error
 * naming every offending variable.
 *
 * Call this BEFORE `NestFactory.create*` so a bad value fails before a port is
 * bound or a connection pool is opened.
 */
export function parseEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const result = envSchema.safeParse(source);

  if (!result.success) {
    const details = result.error.issues
      .map((issue) => `  - ${issue.path.join(".") || "(root)"}: ${issue.message}`)
      .join("\n");

    throw new Error(
      `Invalid environment configuration:\n${details}\n\n` +
        `See .env.example for every variable this system reads.`,
    );
  }

  return result.data;
}
