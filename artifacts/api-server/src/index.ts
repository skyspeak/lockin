import app from "./app";
import { logger } from "./lib/logger";
import { migrateSchema } from "./lib/migrate";
import { Cron } from "croner";
import { runDailyDigest } from "./lib/digest";
import { runReminders } from "./lib/reminders";

// Long-running entry point: local dev and any always-on host. It runs the schema
// upgrade, listens, and schedules the digest and reminders in-process.
// Production runs on Vercel instead: src/vercel.ts serves requests, and Supabase
// pg_cron calls /api/cron/* on schedule (see docs/DEPLOY_VERCEL.md).

const rawPort = process.env["PORT"];

if (!rawPort) {
  throw new Error(
    "PORT environment variable is required but was not provided.",
  );
}

const port = Number(rawPort);

if (Number.isNaN(port) || port <= 0) {
  throw new Error(`Invalid PORT value: "${rawPort}"`);
}

migrateSchema()
  .then(() => {
    app.listen(port, (err) => {
      if (err) {
        logger.error({ err }, "Error listening on port");
        process.exit(1);
      }

      logger.info({ port }, "Server listening");
      new Cron("0 21 * * *", { timezone: "America/Los_Angeles", protect: true }, () => {
        void runDailyDigest().catch((digestErr) => {
          logger.error({ err: digestErr instanceof Error ? digestErr.message : "unknown" }, "scheduled digest failed");
        });
      });
      new Cron("*/5 * * * *", { timezone: "America/Los_Angeles", protect: true }, () => {
        void runReminders().catch((reminderErr) => {
          logger.error({ err: reminderErr instanceof Error ? reminderErr.message : "unknown" }, "scheduled reminders failed");
        });
      });
      logger.info("Daily digest scheduled for 21:00 America/Los_Angeles");
      logger.info("Push reminders check every 5 minutes (1pm + 5pm open-task nudges)");
    });
  })
  .catch((err) => {
    logger.error({ err }, "Startup migration failed");
    process.exit(1);
  });
