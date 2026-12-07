# Deploying Lock In on Vercel + Supabase

Replaces the Railway service (`zealous-cat`) and its Postgres. One Vercel project serves the
web app (static, from `artifacts/clarity-web/dist/public`) and the API (`api/index.mjs`, which
re-exports the bundled Express app). Supabase holds the database and runs the schedules.

```
browser / iPhone ──► Vercel ── static web app, /privacy, /terms, /support
                         └──── /api/*  ──► api/index.mjs (Express, no listen, no timers)
Supabase pg_cron ──every 5 min──► POST /api/cron/reminders
                 ──04:00 + 05:00 UTC──► POST /api/cron/digest?localHour=21  (only 9pm Pacific sends)
```

## What changed from Railway

| Railway | Now |
|---|---|
| `railway.toml`, Railpack, always-on Node process | `vercel.json`; one serverless function |
| `croner` timers inside the process | Supabase `pg_cron` + `pg_net` calling the existing `/api/cron/*` routes |
| Schema upgrade on every boot | `dist/migrate.mjs`, run by the build on **production** deploys only |
| Railway Postgres | Supabase Postgres (transaction pooler for the app) |
| `*.up.railway.app` | `https://lockin-api-server.vercel.app` |

`src/index.ts` still works as a long-running server for local dev (`pnpm --filter @workspace/api-server run dev`).

## 1. Supabase project

1. Create a project (Free is enough), region near you (us-west-1 or us-east-1).
2. **Connect → Connection string → URI**, copy two strings:
   - **Transaction pooler** (`aws-0-<region>.pooler.supabase.com:6543`), for `DATABASE_URL` on Vercel.
   - **Session pooler** (same host, port `5432`), for the data copy below.
3. Append `?sslmode=no-verify` to the **transaction pooler** string only (the app's `DATABASE_URL`).
   node-postgres 8.20 treats `sslmode=require` as full certificate verification, and Supabase's
   certificate chain fails that check. Leave the session pooler string as Supabase gives it:
   `psql`/`pg_restore` don't accept `no-verify`.
4. **Database → Extensions**: enable `pg_cron` and `pg_net`.

## 2. Copy the data from Railway

Needs `pg_dump`/`pg_restore` 17 (`brew install libpq && brew link --force libpq`).

```bash
cd ~/Documents/Cursor/lockin
OLD=$(railway variables --service Postgres --kv | sed -n 's/^DATABASE_PUBLIC_URL=//p')   # or copy it from Railway → Postgres → Connect
NEW='postgresql://postgres.<ref>:<password>@aws-0-<region>.pooler.supabase.com:5432/postgres'

pg_dump "$OLD" --format=custom --no-owner --no-privileges --schema=public -f lockin.dump
pg_restore --no-owner --no-privileges --dbname "$NEW" lockin.dump
psql "$NEW" -c "select count(*) from users; select count(*) from actions; select count(*) from push_tokens;"
```

Compare the counts with the same query against `$OLD`. Delete `lockin.dump` afterwards (it holds
users' tasks and OAuth refresh tokens).

## 3. Vercel project

The existing project `lockin-api-server` was set up for `artifacts/api-server` with the Express
preset and never served anything. Reuse it:

- **Settings → Build & Deployment**: Root Directory = *(empty, repo root)*, Framework = **Other**.
  `vercel.json` supplies install, build and output settings.
- **Settings → Git**: connect `skyspeak/lockin`, production branch `main`.
- **Settings → Environment Variables** (Production; Preview only if you want previews to work, with
  a separate database). Copy everything from Railway's API service except `PORT` and anything
  starting with `RAILWAY_`. In particular:
  - `DATABASE_URL` = the transaction pooler URI with `?sslmode=no-verify`
  - `API_SECRET`: **must be the same value as on Railway**. User ids and existing logins are derived from it.
  - `JWT_SECRET`, `CRON_SECRET`, `INVITE_CODES`, `GEMINI_API_KEY`, `OPENROUTER_API_KEY`, `GOOGLE_CLIENT_ID`,
    `GOOGLE_CLIENT_SECRET`, `DIGEST_EMAIL`, `EXPO_ACCESS_TOKEN`, `LOCKIN_*`, `AI_*`
  - `PUBLIC_ORIGIN` = `https://lockin-api-server.vercel.app` (or your custom domain)
  - `NODE_ENV` = `production`
  - `ENABLE_EXPERIMENTAL_COREPACK` = `1`, so Vercel uses the `pnpm@11` pinned in `package.json`
- **Settings → Domains**: confirm `lockin-api-server.vercel.app` is assigned to production. If you
  pick another domain, change it in `artifacts/clarity-mobile/eas.json`,
  `artifacts/clarity-mobile/constants/api.ts`, `PUBLIC_ORIGIN`, and the docs.

Deploy `main`. Check `https://lockin-api-server.vercel.app/api/healthz` → 200, sign in on the web
app, and see your tasks.

## 4. Schedules (Supabase SQL editor)

```sql
-- Store the secret once; the jobs read it at run time.
select vault.create_secret('<CRON_SECRET value>', 'lockin_cron_secret');

select cron.schedule('lockin-reminders', '*/5 * * * *', $$
  select net.http_post(
    url := 'https://lockin-api-server.vercel.app/api/cron/reminders',
    headers := jsonb_build_object(
      'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'lockin_cron_secret'),
      'Content-Type', 'application/json'),
    body := '{}'::jsonb,
    timeout_milliseconds := 60000)
$$);

-- 9pm Pacific is 04:00 UTC in summer and 05:00 UTC in winter. Both calls go out;
-- the route sends only when it is 21:00 in America/Los_Angeles.
select cron.schedule('lockin-digest', '0 4,5 * * *', $$
  select net.http_post(
    url := 'https://lockin-api-server.vercel.app/api/cron/digest?localHour=21',
    headers := jsonb_build_object(
      'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'lockin_cron_secret'),
      'Content-Type', 'application/json'),
    body := '{}'::jsonb,
    timeout_milliseconds := 120000)
$$);
```

Check: `select * from cron.job_run_details order by start_time desc limit 10;` and
`select status_code, content from net._http_response order by created desc limit 5;`.

The 5-minute job also keeps the Free project from pausing for inactivity.

## 5. Google sign-in and the iPhone app

- Google Cloud Console → the OAuth client → add the redirect URI
  `https://lockin-api-server.vercel.app/api/google/callback`. Keep the Railway one until cutover is done, then remove it.
- Reconnect Gmail once from the web app if the digest says Google isn't connected.
- `eas.json` production already points at the Vercel URL. Build 42 and earlier point at Railway:
  rebuild, bump the build number, and submit that build. Don't ship a build made before this change.

## 6. Turn off Railway

Only after a day of clean runs (reminders and one 9pm digest) on Vercel:

1. Take one last `pg_dump` if you want a cold backup.
2. Railway → `zealous-cat` → delete the API service, then the Postgres service.
3. `railway unlink` in this folder.

## Limits worth knowing

- **Request body: 4.5 MB on Vercel.** `/api/capture` accepts up to 12 MB of JSON locally. A base64
  voice note over ~3 MB of audio will get a 413 from Vercel. Long recordings would need a direct
  upload to Supabase Storage first.
- **Duration:** the function is capped at 120 s (`vercel.json`). Capture → transcribe → extract
  normally takes a few seconds.
- **Rate limiter** is in-memory, so it's per function instance, not global. Good enough at this traffic.
