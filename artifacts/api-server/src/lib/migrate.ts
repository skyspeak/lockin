import { pool } from "@workspace/db";
import { DERIVED_USER_ID } from "../middlewares/auth";
import { logger } from "./logger";

// Idempotent schema upgrades. On Vercel these run once per production deploy
// (dist/migrate.mjs from the build command), not on every cold start.
async function tableExists(name: string): Promise<boolean> {
  const result = await pool.query<{ exists: boolean }>(
    "SELECT to_regclass($1) IS NOT NULL AS exists",
    [`public.${name}`],
  );
  return Boolean(result.rows[0]?.exists);
}

export async function migrateSchema(): Promise<void> {
  const type = await pool.query("SELECT 1 FROM pg_type WHERE typname = 'category'");
  if (type.rowCount) {
    await pool.query("ALTER TYPE category ADD VALUE IF NOT EXISTS 'hobbies'");
    await pool.query("ALTER TYPE category ADD VALUE IF NOT EXISTS 'extracurriculars'");

    if (await tableExists("actions")) {
      await pool.query(`
        UPDATE actions
        SET category = 'hobbies'
        WHERE category::text IN ('side-projects', 'personal')
      `);
      await pool.query(`
        UPDATE actions
        SET category = 'other'
        WHERE category::text IN ('finance', 'health')
      `);
    }

    if (await tableExists("thoughts")) {
      await pool.query(`
        UPDATE thoughts
        SET category = 'hobbies'
        WHERE category::text IN ('side-projects', 'personal')
      `);
      await pool.query(`
        UPDATE thoughts
        SET category = 'other'
        WHERE category::text IN ('finance', 'health')
      `);
    }
  }

  if (await tableExists("thoughts")) {
    await pool.query(
      "ALTER TABLE thoughts ADD COLUMN IF NOT EXISTS user_id TEXT NOT NULL DEFAULT ''",
    );
    const thoughts = await pool.query(
      "UPDATE thoughts SET user_id = $1 WHERE user_id = '' RETURNING id",
      [DERIVED_USER_ID],
    );
    if (thoughts.rowCount && thoughts.rowCount > 0) {
      logger.info({ count: thoughts.rowCount }, "Backfilled legacy thoughts with derived userId");
    }
  }

  if (await tableExists("actions")) {
    await pool.query(
      "ALTER TABLE actions ADD COLUMN IF NOT EXISTS next_steps JSONB NOT NULL DEFAULT '[]'::jsonb",
    );
    const actions = await pool.query(
      "UPDATE actions SET user_id = $1 WHERE user_id = '' RETURNING id",
      [DERIVED_USER_ID],
    );
    if (actions.rowCount && actions.rowCount > 0) {
      logger.info({ count: actions.rowCount }, "Backfilled legacy actions with derived userId");
    }
  }

  await pool.query(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      created_at TIMESTAMP NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMP NOT NULL DEFAULT NOW()
    )
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS google_oauth (
      id TEXT PRIMARY KEY,
      email TEXT,
      refresh_token TEXT NOT NULL,
      created_at TIMESTAMP NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMP NOT NULL DEFAULT NOW()
    )
  `);

  if (await tableExists("actions")) {
    await pool.query(
      "ALTER TABLE actions ADD COLUMN IF NOT EXISTS snooze_reminded_until TIMESTAMP",
    );
  }

  await pool.query(`
    CREATE TABLE IF NOT EXISTS push_tokens (
      token TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      platform TEXT NOT NULL DEFAULT 'ios',
      updated_at TIMESTAMP NOT NULL DEFAULT NOW()
    )
  `);
  await pool.query("CREATE INDEX IF NOT EXISTS push_tokens_user_id_idx ON push_tokens (user_id)");
  await pool.query(`
    CREATE TABLE IF NOT EXISTS push_reminders (
      user_id TEXT NOT NULL,
      kind TEXT NOT NULL,
      sent_on TEXT NOT NULL,
      PRIMARY KEY (user_id, kind, sent_on)
    )
  `);
}

