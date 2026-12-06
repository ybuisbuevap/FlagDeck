import { Router } from "express";
import { verifySdkKey } from "./auth.js";
import { currentVersion, snapshot } from "./flags.js";

export const sdkRouter = Router();

// The ETag is the environment version, so an unchanged poll costs one tiny query.
sdkRouter.get("/sdk/flags", async (req, res, next) => {
  try {
    const m = /^Bearer (.+)$/.exec(req.get("authorization") || "");
    const key = m && (await verifySdkKey(m[1]));
    if (!key) return res.status(401).json({ error: "Invalid or revoked SDK key" });

    const tag = (v) => `"${key.scope}:${v}"`;
    if (req.get("if-none-match") === tag(await currentVersion(key.scope))) return res.status(304).end();

    const snap = await snapshot(key.scope);
    res.set("ETag", tag(snap.version)).set("Cache-Control", "no-cache").json(snap);
  } catch (err) {
    next(err);
  }
});
