import "dotenv/config";
import bcrypt from "bcryptjs";
import { pool } from "../src/db.js";
import { hashKey } from "../src/auth.js";
import { createFlag, updateFlag } from "../src/flags.js";

const isProd = process.env.NODE_ENV === "production";
const name = process.env.ADMIN_NAME || "admin";
const password = process.env.ADMIN_PASSWORD || (isProd ? null : "admin12345");
if (!password) throw new Error("Set ADMIN_PASSWORD when seeding in production");

const { rows } = await pool.query(
  `INSERT INTO users (name, password_hash) VALUES ($1, $2)
   ON CONFLICT (name) DO UPDATE SET password_hash = EXCLUDED.password_hash RETURNING id`,
  [name, bcrypt.hashSync(password, 10)]
);
const userId = rows[0].id;
console.log(`Admin user ready: ${name}`);

// Flags used by the demo shop
const demo = [
  { key: "holiday-banner", description: "Show the seasonal banner on the shop page", enabled: false, rolloutPercent: 0 },
  { key: "new-buy-button", description: "Green Buy now button instead of the gray Add to cart", enabled: true, rolloutPercent: 30 },
  { key: "checkout-enabled", description: "Kill switch for checkout", enabled: true, rolloutPercent: 100 },
];
for (const f of demo) {
  try {
    await createFlag({ key: f.key, description: f.description }, userId);
    await updateFlag(f.key, { enabled: f.enabled, rolloutPercent: f.rolloutPercent }, 1, userId);
    console.log(`Created flag ${f.key}`);
  } catch (err) {
    if (err.code !== "CONFLICT") throw err;
    console.log(`Flag ${f.key} already exists`);
  }
}

if (!isProd) {
  const key = process.env.DEMO_SDK_KEY || "fd_local_demo_key";
  await pool.query(
    "INSERT INTO sdk_keys (label, key_hash) VALUES ($1, $2) ON CONFLICT (key_hash) DO NOTHING",
    ["demo shop (local)", hashKey(key)]
  );
  console.log(`Local demo SDK key: ${key}`);
} else {
  console.log("Production seed: create an SDK key from the dashboard.");
}
await pool.end();
