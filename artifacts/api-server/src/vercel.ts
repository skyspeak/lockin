// Vercel serverless entry: the Express app with no listen() and no in-process
// timers. Schedules come from Supabase pg_cron hitting /api/cron/*; schema
// upgrades run at deploy time (dist/migrate.mjs).
import app from "./app";

export default app;
