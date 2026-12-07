import { Router } from "express";
import { requireAuth } from "../middlewares/auth";
import {
  googleAuthUrl,
  googleConfigured,
  googleStatus,
  isDigestOperator,
  publicOrigin,
  saveGoogleTokens,
  verifyGoogleState,
} from "../lib/google";

const router = Router();

router.get("/status", requireAuth, async (req, res) => {
  const canConnect = await isDigestOperator(req.userId);
  if (!canConnect) {
    res.json({ connected: false, email: null, configured: false, canConnect: false });
    return;
  }
  const status = await googleStatus();
  res.json({ ...status, canConnect: true });
});

router.get("/connect", requireAuth, async (req, res) => {
  if (!(await isDigestOperator(req.userId))) {
    res.status(403).json({ error: "Gmail connect is only available for the Lock In operator account." });
    return;
  }
  if (!googleConfigured()) {
    res.status(503).json({
      error: "Google is not configured. Set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in the server environment (Vercel project settings).",
    });
    return;
  }
  res.json({ url: googleAuthUrl() });
});

router.get("/callback", async (req, res) => {
  const origin = publicOrigin();
  const error = typeof req.query.error === "string" ? req.query.error : "";
  if (error) {
    res.redirect(`${origin}/?gmail=denied`);
    return;
  }
  const code = typeof req.query.code === "string" ? req.query.code : "";
  const state = typeof req.query.state === "string" ? req.query.state : "";
  if (!code || !verifyGoogleState(state)) {
    res.redirect(`${origin}/?gmail=invalid`);
    return;
  }
  try {
    await saveGoogleTokens(code);
    res.redirect(`${origin}/?gmail=connected`);
  } catch (err) {
    req.log?.error({ err: err instanceof Error ? err.message : "unknown" }, "google oauth callback failed");
    res.redirect(`${origin}/?gmail=failed`);
  }
});

export default router;
