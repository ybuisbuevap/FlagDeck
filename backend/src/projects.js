import { pool, query } from "./db.js";
import { AppError } from "./errors.js";

export const DEFAULT_SCOPE = "default:production";
export const ENVIRONMENTS = ["development", "staging", "production"];

export async function requireScope(scope = DEFAULT_SCOPE) {
  scope = scope ?? DEFAULT_SCOPE;
  const { rowCount } = await query("SELECT 1 FROM environments WHERE scope = $1", [scope]);
  if (!rowCount) throw new AppError("NOT_FOUND", "Project environment does not exist");
  return scope;
}

export async function listProjects() {
  const { rows } = await query("SELECT id, name FROM projects ORDER BY name, id");
  return rows;
}

export async function createProject(id, name) {
  id = id.trim();
  name = name.trim();
  if (!/^[a-z0-9][a-z0-9-]{0,39}$/.test(id) || !name || name.length > 80) {
    throw new AppError("BAD_INPUT", "Use a lowercase project ID (1–40 letters, digits or hyphens) and a name of 1–80 characters");
  }
  const c = await pool.connect();
  try {
    await c.query("BEGIN");
    await c.query("INSERT INTO projects (id, name) VALUES ($1, $2)", [id, name]);
    for (const env of ENVIRONMENTS) {
      await c.query("INSERT INTO environments (scope, project_id, name) VALUES ($1, $2, $3)", [`${id}:${env}`, id, env]);
    }
    await c.query("COMMIT");
    return { id, name };
  } catch (err) {
    await c.query("ROLLBACK");
    if (err.code === "23505") throw new AppError("CONFLICT", "Project ID already exists");
    throw err;
  } finally { c.release(); }
}

export async function renameProject(id, name) {
  name = name.trim();
  if (!name || name.length > 80) throw new AppError("BAD_INPUT", "Name must be 1–80 characters");
  const { rows } = await query("UPDATE projects SET name = $2 WHERE id = $1 RETURNING id, name", [id, name]);
  if (!rows.length) throw new AppError("NOT_FOUND", "Project not found");
  return rows[0];
}

export async function recordAudit(c, scope, action, key, userId, before, after) {
  await c.query(`INSERT INTO audit_logs (scope, flag_key, action, actor_id, actor_name, before_value, after_value)
    VALUES ($1, $2, $3, $4, COALESCE((SELECT name FROM users WHERE id = $4), 'System'), $5::jsonb, $6::jsonb)`,
    [scope, key, action, userId, before == null ? null : JSON.stringify(before), after == null ? null : JSON.stringify(after)]);
}

export async function listAudit(scope, limit = 50, beforeId = null) {
  if (!Number.isInteger(limit) || limit < 1 || limit > 100) throw new AppError("BAD_INPUT", "Limit must be 1–100");
  if (beforeId != null && !/^[1-9][0-9]{0,17}$/.test(beforeId)) throw new AppError("BAD_INPUT", "Invalid audit cursor");
  const { rows } = await query(`SELECT id::text, flag_key, action, actor_name, before_value, after_value, created_at
    FROM audit_logs WHERE scope = $1 AND ($3::bigint IS NULL OR id < $3::bigint) ORDER BY id DESC LIMIT $2`, [scope, limit, beforeId]);
  return rows.map(r => ({ id: r.id, flagKey: r.flag_key, action: r.action, actor: r.actor_name,
    before: r.before_value, after: r.after_value, createdAt: r.created_at.toISOString() }));
}
