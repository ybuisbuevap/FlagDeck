import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { io } from "socket.io-client";
import { FlagClient } from "@flagdeck/sdk";
import { adminToken, boot, gql, resetDb, shutdown, waitFor } from "./helpers.js";

let ctx, token;
beforeAll(async () => { ctx = await boot(); });
afterAll(async () => { await shutdown(ctx.server); });
beforeEach(async () => { await resetDb(); token = await adminToken(ctx.base); });
const call = (q, variables = {}, auth = token) => gql(ctx.base, q, variables, auth);
const ok = async (q, variables) => {
  const r = await call(q, variables);
  expect(r.errors).toBeUndefined();
  return r.data;
};
const project = (id = "shop") => ok(`mutation($id: ID!) { createProject(id: $id, name: "Shop") { id name } }`, { id });
const create = (s) => ok(`mutation($s: String!) { createFlag(scope: $s, key: "checkout") { key version } }`, { s });
const update = (s, v = 1) => call(`mutation($s: String!, $v: Int!) { updateFlag(scope: $s, key: "checkout", expectedVersion: $v, input: { enabled: true, rolloutPercent: 100 }) { version } }`, { s, v });
const key = async (s) => (await ok(`mutation($s: String!) { createSdkKey(scope: $s, label: "test") { id key } }`, { s })).createSdkKey;
const snap = (k, etag) => fetch(`${ctx.base}/sdk/flags`, { headers: { Authorization: `Bearer ${k}`, ...(etag ? { "If-None-Match": etag } : {}) } });
const flags = async s => (await ok(`query($s: String!) { flags(scope: $s) { key enabled version } }`, { s })).flags;
const audit = async s => (await ok(`query($s: String!) { auditLogs(scope: $s) { id action actor flagKey before { enabled version } after { enabled version } } }`, { s })).auditLogs;

describe("projects and environments", () => {
  it("creates, lists and renames projects; automatically creates all three environments", async () => {
    expect((await project()).createProject).toEqual({ id: "shop", name: "Shop" });
    const duplicate = await call(`mutation { createProject(id: "shop", name: "Duplicate") { id } }`);
    expect(duplicate.errors[0].extensions.code).toBe("CONFLICT");
    const invalid = await call(`mutation { createProject(id: "Bad ID", name: "Invalid") { id } }`);
    expect(invalid.errors[0].extensions.code).toBe("BAD_INPUT");
    for (const e of ["development", "staging", "production"]) expect(await flags(`shop:${e}`)).toEqual([]);
    const renamed = await ok(`mutation { renameProject(id: "shop", name: "Store") { id name } }`);
    expect(renamed.renameProject.name).toBe("Store");
    expect((await ok(`{ projects { id name } }`)).projects).toContainEqual({ id: "shop", name: "Store" });
    const unknown = await call(`{ flags(scope: "shop:unknown") { key } }`);
    expect(unknown.errors[0].extensions.code).toBe("NOT_FOUND");
    expect((await call(`{ projects { id } }`, {}, null)).errors[0].extensions.code).toBe("UNAUTHENTICATED");
    expect((await call(`{ auditLogs { id } }`, {}, null)).errors[0].extensions.code).toBe("UNAUTHENTICATED");
  });

  it("isolates flags, SDK snapshots, versions, ETags and key revocation by scope", async () => {
    await project();
    await project("other");
    const dev = "shop:development", prod = "shop:production", other = "other:development";
    await create(dev); await create(prod); await create(other);
    const a = await key(dev), b = await key(prod), c = await key(other);
    const initial = await snap(b.key), tag = initial.headers.get("etag");
    expect((await initial.json()).version).toBe(2);
    // A tag from a different scope never produces a false 304.
    expect((await snap(a.key, tag)).status).toBe(200);
    expect((await update(dev)).errors).toBeUndefined();
    expect(await flags(dev)).toEqual([{ key: "checkout", enabled: true, version: 2 }]);
    expect(await flags(prod)).toEqual([{ key: "checkout", enabled: false, version: 1 }]);
    expect(await flags(other)).toEqual([{ key: "checkout", enabled: false, version: 1 }]);
    expect((await snap(b.key, tag)).status).toBe(304);
    expect((await (await snap(a.key)).json()).flags[0].enabled).toBe(true);
    expect((await (await snap(c.key)).json()).flags[0].enabled).toBe(false);
    const mismatch = await call(`mutation($id: ID!, $s: String!) { revokeSdkKey(id: $id, scope: $s) }`, { id: a.id, s: prod });
    expect(mismatch.errors[0].extensions.code).toBe("NOT_FOUND");
    expect((await snap(a.key)).status).toBe(200);
    expect((await ok(`query($s: String!) { sdkKeys(scope: $s) { id } }`, { s: prod })).sdkKeys).toEqual([{ id: b.id }]);
  });

  it("logs create/update/delete with actor and before/after values, but not failed writes", async () => {
    await project(); const s = "shop:staging";
    await create(s);
    expect((await update(s)).errors).toBeUndefined();
    expect((await update(s, 1)).errors[0].extensions.code).toBe("CONFLICT");
    await ok(`mutation($s: String!) { deleteFlag(scope: $s, key: "checkout", expectedVersion: 2) }`, { s });
    const rows = await audit(s);
    expect(rows.map(r => r.action)).toEqual(["DELETE", "UPDATE", "CREATE"]);
    expect(rows.every(r => r.actor === "admin" && r.flagKey === "checkout")).toBe(true);
    expect(rows[2].before).toBeNull();
    expect(rows[2].after.enabled).toBe(false);
    expect(rows[1].before.enabled).toBe(false);
    expect(rows[1].after.enabled).toBe(true);
    expect(rows[0].before.version).toBe(2);
    expect(rows[0].after).toBeNull();
    expect(await audit("shop:production")).toEqual([]);
    const page = await ok(`query($s: String!, $id: ID!) { auditLogs(scope: $s, beforeId: $id, limit: 1) { id } }`, { s, id: rows[0].id });
    expect(page.auditLogs).toEqual([{ id: rows[1].id }]);
  });

  it("pushes changes only to SDKs in the changed environment", async () => {
    await project(); const dev = "shop:development", prod = "shop:production";
    await create(dev); await create(prod);
    const a = await key(dev), b = await key(prod);
    const client = new FlagClient({ url: ctx.base, sdkKey: a.key });
    const socket = io(ctx.base, { auth: { sdkKey: b.key }, reconnection: false });
    let events = 0;
    socket.on("flags:changed", () => events++);
    try {
      await new Promise((resolve, reject) => { socket.on("connect", resolve); socket.on("connect_error", reject); });
      await client.init();
      expect((await update(dev)).errors).toBeUndefined();
      expect(await waitFor(() => client.isEnabled("checkout", "u1"))).toBe(true);
      // Same connection must receive its own environment's event, not dev's.
      expect(events).toBe(0);
      expect((await update(prod)).errors).toBeUndefined();
      expect(await waitFor(() => events === 1)).toBe(true);
    } finally { client.close(); socket.close(); }
  });
});
