import { pool, query } from "./db.js";
import { AppError } from "./errors.js";
import { DEFAULT_SCOPE, recordAudit } from "./projects.js";

const KEY_RE = /^[a-z0-9][a-z0-9_.:-]{0,63}$/;

export function toFlag(r) {
  return {
    key: r.key,
    description: r.description,
    enabled: r.enabled,
    rolloutPercent: r.rollout_percent,
    allowlist: r.allowlist,
    version: r.version,
    createdAt: r.created_at.toISOString(),
    updatedAt: r.updated_at.toISOString(),
  };
}

// Every write that changes the set of flags goes through here.
// Inside one transaction it (1) runs the change, then (2) bumps the environment
// version counter. The flag row is always locked before the counter row, so
// concurrent writers can never deadlock. If anything throws, both roll back,
// the counter does not move, and nothing is announced.
export async function writeFlags(fn, scope = DEFAULT_SCOPE) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const result = await fn(client);
    const { rows } = await client.query(
      "UPDATE environments SET version = version + 1 WHERE scope = $1 RETURNING version", [scope]
    );
    await client.query("COMMIT");
    return { result, version: rows[0].version };
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

async function explainMiss(c, key, scope) {
  const { rowCount } = await c.query("SELECT 1 FROM flags WHERE key = $1 AND scope = $2", [key, scope]);
  if (rowCount) throw new AppError("CONFLICT", "This flag was changed by someone else. Reload it and try again.");
  throw new AppError("NOT_FOUND", `Flag "${key}" does not exist`);
}

function checkKey(key) {
  if (typeof key !== "string" || !KEY_RE.test(key)) {
    throw new AppError("BAD_INPUT", "A flag key is 1 to 64 characters: lowercase letters, digits, and _ . : -");
  }
}

function checkDescription(d) {
  if (typeof d !== "string" || d.length > 200) throw new AppError("BAD_INPUT", "Description can be up to 200 characters");
}

export async function createFlag({ key, description = "" }, userId, scope = DEFAULT_SCOPE) {
  checkKey(key);
  checkDescription(description);
  try {
    return await writeFlags(async (c) => {
      const { rows } = await c.query(
        "INSERT INTO flags (key, description, updated_by, scope) VALUES ($1, $2, $3, $4) RETURNING *",
        [key, description, userId, scope]
      );
      const flag = toFlag(rows[0]);
      await recordAudit(c, scope, "CREATE", key, userId, null, flag);
      return flag;
    }, scope);
  } catch (err) {
    if (err.code === "23505") throw new AppError("CONFLICT", `Flag "${key}" already exists`);
    throw err;
  }
}

export async function updateFlag(key, patch, expectedVersion, userId, scope = DEFAULT_SCOPE) {
  checkKey(key);
  if (!Number.isInteger(expectedVersion)) throw new AppError("BAD_INPUT", "expectedVersion is required");
  const sets = [];
  const vals = [key, expectedVersion, userId, scope];
  const add = (col, val) => {
    vals.push(val);
    sets.push(`${col} = $${vals.length}`);
  };
  if (patch.description != null) {
    checkDescription(patch.description);
    add("description", patch.description);
  }
  if (patch.enabled != null) add("enabled", patch.enabled);
  if (patch.rolloutPercent != null) {
    if (!Number.isInteger(patch.rolloutPercent) || patch.rolloutPercent < 0 || patch.rolloutPercent > 100) {
      throw new AppError("BAD_INPUT", "Rollout must be a whole number from 0 to 100");
    }
    add("rollout_percent", patch.rolloutPercent);
  }
  if (patch.allowlist != null) {
    const list = [...new Set(patch.allowlist.map((s) => String(s).trim()).filter(Boolean))];
    if (list.length > 1000 || list.some((s) => s.length > 64)) {
      throw new AppError("BAD_INPUT", "Allowlist holds up to 1000 ids of up to 64 characters each");
    }
    add("allowlist", list);
  }
  const setSql = [...sets, "version = version + 1", "updated_by = $3", "updated_at = now()"].join(", ");
  return writeFlags(async (c) => {
    const previous = await c.query("SELECT * FROM flags WHERE key = $1 AND scope = $2 FOR UPDATE", [key, scope]);
    if (!previous.rows.length) throw new AppError("NOT_FOUND", `Flag "${key}" does not exist`);
    const { rows } = await c.query(
      `UPDATE flags SET ${setSql} WHERE key = $1 AND version = $2 AND scope = $4 RETURNING *`,
      vals
    );
    if (rows.length === 0) await explainMiss(c, key, scope);
    const flag = toFlag(rows[0]);
    await recordAudit(c, scope, "UPDATE", key, userId, previous.rows[0] ? toFlag(previous.rows[0]) : null, flag);
    return flag;
  }, scope);
}

export async function deleteFlag(key, expectedVersion, userId = null, scope = DEFAULT_SCOPE) {
  checkKey(key);
  if (!Number.isInteger(expectedVersion)) throw new AppError("BAD_INPUT", "expectedVersion is required");
  return writeFlags(async (c) => {
    const { rows } = await c.query("DELETE FROM flags WHERE key = $1 AND version = $2 AND scope = $3 RETURNING *", [key, expectedVersion, scope]);
    if (rows.length === 0) await explainMiss(c, key, scope);
    await recordAudit(c, scope, "DELETE", key, userId, toFlag(rows[0]), null);
    return true;
  }, scope);
}

export async function listFlags(scope = DEFAULT_SCOPE) {
  const { rows } = await query("SELECT * FROM flags WHERE scope = $1 ORDER BY key", [scope]);
  return rows.map(toFlag);
}

export async function getFlag(key, scope = DEFAULT_SCOPE) {
  const { rows } = await query("SELECT * FROM flags WHERE key = $1 AND scope = $2", [key, scope]);
  return rows[0] ? toFlag(rows[0]) : null;
}

export async function currentVersion(scope = DEFAULT_SCOPE) {
  const { rows } = await query("SELECT version FROM environments WHERE scope = $1", [scope]);
  return rows[0].version;
}

// One statement, so the version and the flags always come from the same snapshot.
export async function snapshot(scope = DEFAULT_SCOPE) {
  const { rows } = await query(`
    SELECT (SELECT version FROM environments WHERE scope = $1) AS version,
           COALESCE(json_agg(json_build_object(
             'key', key, 'enabled', enabled, 'rolloutPercent', rollout_percent,
             'allowlist', allowlist, 'version', version) ORDER BY key), '[]'::json) AS flags
    FROM flags WHERE scope = $1`, [scope]);
  return rows[0];
}
