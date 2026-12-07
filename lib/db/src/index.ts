import { drizzle } from "drizzle-orm/node-postgres";
import pg from "pg";
import * as schema from "./schema";

const { Pool } = pg;

if (!process.env.DATABASE_URL) {
  throw new Error(
    "DATABASE_URL must be set. Did you forget to provision a database?",
  );
}

// On Vercel each function instance keeps a tiny pool and drops idle clients fast;
// Supabase's transaction pooler (port 6543) does the real pooling.
const serverless = Boolean(process.env.VERCEL);

export const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  max: serverless ? 3 : 10,
  idleTimeoutMillis: serverless ? 5_000 : 30_000,
});
export const db = drizzle(pool, { schema });

export * from "./schema";
