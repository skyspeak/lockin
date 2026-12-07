// Schema upgrade, run by the Vercel build on production deploys only, so preview
// builds never touch the production database. Force elsewhere with MIGRATE=1.
// Needs DATABASE_URL and API_SECRET (legacy rows are backfilled with the user id
// derived from it), which Vercel exposes to the build.
const env = process.env.VERCEL_ENV;
if (env && env !== "production" && process.env.MIGRATE !== "1") {
  console.log(`skip schema migrate on VERCEL_ENV=${env}`);
  process.exit(0);
}

// Imported only after the check: both modules throw at load without their env vars.
const { pool } = await import("@workspace/db");
const { migrateSchema } = await import("./lib/migrate");

try {
  await migrateSchema();
  console.log("schema migrate ok");
} catch (err) {
  console.error("schema migrate failed", err);
  process.exitCode = 1;
} finally {
  await pool.end().catch(() => {});
}
