import crypto from "node:crypto";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { config } from "./config.js";
import { query } from "./db.js";
import { DEFAULT_SCOPE } from "./projects.js";
import { AppError } from "./errors.js";

const DUMMY_HASH = bcrypt.hashSync("not-a-real-password", 10); // keeps timing similar for unknown names
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const hashKey = (key) => crypto.createHash("sha256").update(key).digest("hex");

export async function login(name, password) {
  const { rows } = await query("SELECT id, name, password_hash FROM users WHERE name = $1", [String(name)]);
  const user = rows[0];
  const ok = await bcrypt.compare(String(password), user?.password_hash ?? DUMMY_HASH);
  if (!user || !ok) throw new AppError("UNAUTHENTICATED", "Wrong name or password");
  const token = jwt.sign({ sub: user.id, name: user.name }, config.jwtSecret, { expiresIn: "8h" });
  return { token, user: { id: user.id, name: user.name } };
}

export function verifyToken(token) {
  try {
    return jwt.verify(token, config.jwtSecret);
  } catch {
    return null;
  }
}

export function userFromHeader(header) {
  const m = /^Bearer (.+)$/.exec(header || "");
  return m ? verifyToken(m[1]) : null;
}

// SDK keys: random, shown once, stored only as a hash.
export async function createSdkKey(label, scope = DEFAULT_SCOPE) {
  if (typeof label !== "string" || !label.trim() || label.length > 60) {
    throw new AppError("BAD_INPUT", "Give the key a label of up to 60 characters");
  }
  const key = "fd_" + crypto.randomBytes(24).toString("base64url");
  const { rows } = await query("INSERT INTO sdk_keys (label, key_hash, scope) VALUES ($1, $2, $3) RETURNING id", [
    label.trim(),
    hashKey(key),
    scope,
  ]);
  return { id: rows[0].id, label: label.trim(), key };
}

export async function listSdkKeys(scope = DEFAULT_SCOPE) {
  const { rows } = await query("SELECT id, label, created_at, revoked_at FROM sdk_keys WHERE scope = $1 ORDER BY created_at DESC", [scope]);
  return rows.map((r) => ({
    id: r.id,
    label: r.label,
    createdAt: r.created_at.toISOString(),
    revokedAt: r.revoked_at ? r.revoked_at.toISOString() : null,
  }));
}

export async function revokeSdkKey(id, scope = DEFAULT_SCOPE) {
  if (!UUID_RE.test(String(id))) throw new AppError("BAD_INPUT", "Not a valid key id");
  const { rowCount } = await query("UPDATE sdk_keys SET revoked_at = now() WHERE id = $1 AND revoked_at IS NULL AND scope = $2", [id, scope]);
  if (!rowCount) throw new AppError("NOT_FOUND", "Key not found or already revoked");
}

export async function verifySdkKey(key) {
  if (typeof key !== "string" || key.length > 200) return null;
  const { rows } = await query("SELECT id, scope FROM sdk_keys WHERE key_hash = $1 AND revoked_at IS NULL", [hashKey(key)]);
  return rows[0] ?? null;
}
