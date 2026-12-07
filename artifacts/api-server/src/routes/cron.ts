import { Router } from "express";
import { timingSafeEqual } from "node:crypto";
import { runDailyDigest } from "../lib/digest";
import { runReminders } from "../lib/reminders";
import { hourInTimeZone } from "../lib/reminderPlan";

const router = Router();

function cronAuthorized(header: string | undefined): boolean {
  const expected = process.env.CRON_SECRET || process.env.API_SECRET || "";
  if (!expected || !header?.startsWith("Bearer ")) return false;
  const token = header.slice(7);
  const a = Buffer.from(token);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

router.post("/digest", async (req, res) => {
  if (!cronAuthorized(req.headers.authorization)) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }
  // Schedulers run in UTC. pg_cron calls this at both 04:00 and 05:00 UTC with
  // ?localHour=21; only the call that lands on 9pm Pacific (PDT or PST) sends.
  const wanted = req.query["localHour"];
  if (typeof wanted === "string" && wanted !== "") {
    const hour = hourInTimeZone(new Date(), process.env.LOCKIN_TIMEZONE || "America/Los_Angeles");
    if (Number(wanted) !== hour) {
      res.json({ sent: false, skipped: true, reason: `local hour is ${hour}, not ${wanted}` });
      return;
    }
  }
  try {
    const result = await runDailyDigest();
    res.json(result);
  } catch (err) {
    req.log?.error({ err: err instanceof Error ? err.message : "unknown" }, "digest failed");
    res.status(500).json({ error: "Digest failed" });
  }
});

router.post("/reminders", async (req, res) => {
  if (!cronAuthorized(req.headers.authorization)) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }
  try {
    const result = await runReminders();
    res.json(result);
  } catch (err) {
    req.log?.error({ err: err instanceof Error ? err.message : "unknown" }, "reminders failed");
    res.status(500).json({ error: "Reminders failed" });
  }
});

export default router;
