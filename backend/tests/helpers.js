import bcrypt from "bcryptjs";
import { startServer } from "../src/index.js";
import { migrate } from "../src/migrate.js";
import { pool } from "../src/db.js";

export async function boot() {
  await migrate();
  const server = await startServer({ port: 0 });
  return { server, base: `http://localhost:${server.port}` };
}

export async function shutdown(server) {
  await server.close();
  await pool.end();
}

export async function resetDb() {
  await pool.query("TRUNCATE flags, sdk_keys, audit_logs, users RESTART IDENTITY CASCADE");
  await pool.query("DELETE FROM environments WHERE project_id <> 'default'");
  await pool.query("DELETE FROM projects WHERE id <> 'default'");
  await pool.query("UPDATE environments SET version = 1");
}

export async function gql(base, query, variables = {}, token = null) {
  const res = await fetch(`${base}/graphql`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify({ query, variables }),
  });
  return res.json();
}

export async function adminToken(base) {
  await pool.query("INSERT INTO users (name, password_hash) VALUES ('admin', $1)", [bcrypt.hashSync("secret-pass", 4)]);
  const body = await gql(base, `mutation { login(name: "admin", password: "secret-pass") { token } }`);
  return body.data.login.token;
}

export async function waitFor(check, ms = 2000, step = 25) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (await check()) return true;
    await new Promise((r) => setTimeout(r, step));
  }
  return false;
}
