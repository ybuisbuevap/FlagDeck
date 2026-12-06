
import "dotenv/config";
import path from "node:path";
import { fileURLToPath } from "node:url";
import express from "express";
import { FlagClient } from "@flagdeck/sdk";

// Initialize the FlagDeck SDK.
const flags = new FlagClient({
  url: process.env.FLAGDECK_URL || "http://localhost:4000",
  sdkKey: process.env.FLAGDECK_SDK_KEY || "fd_local_demo_key",
  pollIntervalMs: 15_000,
});

flags.on("sync-error", (err) => {
  console.warn("flag sync:", err.message);
});

await flags.init();

const app = express();

// Prevent browsers from caching flag responses.
app.use((_req, res, next) => {
  res.set("Cache-Control", "no-store");
  next();
});

// Extract the user identifier.
const userOf = (req) =>
  String(req.query.user || "guest").slice(0, 64);

// Evaluate feature flags on the server.
app.get("/api/flags", (req, res) => {
  const user = userOf(req);

  res.json({
    user,
    version: flags.version,
    holidayBanner: flags.isEnabled("holiday-banner", user),
    newBuyButton: flags.isEnabled("new-buy-button", user),

    // Keep checkout available if FlagDeck is unreachable
    // and no configuration has been received.
    checkoutEnabled: flags.isEnabled("checkout-enabled", user, true),
  });
});

// Serve the demo shop frontend.
app.use(
  express.static(
    path.join(
      path.dirname(fileURLToPath(import.meta.url)),
      "public"
    )
  )
);

// Start the shop server.
const port = Number(process.env.PORT || 3000);

app.listen(port, () => {
  console.log(`Demo shop on http://localhost:${port}`);
});
