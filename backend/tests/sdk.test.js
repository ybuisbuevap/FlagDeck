import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { io } from "socket.io-client";
import { FlagClient } from "@flagdeck/sdk";
import { evaluate } from "@flagdeck/shared";
import { adminToken, boot, gql, resetDb, shutdown, waitFor } from "./helpers.js";
import { createSdkKey } from "../src/auth.js";
import { snapshot } from "../src/flags.js";

let ctx, token, key, keyId;
const clients = [];
const newClient = (opts = {}) => {
  const c = new FlagClient({ url: ctx.base, sdkKey: key, ...opts });
  clients.push(c);
  return c;
};

beforeAll(async () => (ctx = await boot()));
afterAll(async () => {
  clients.forEach((c) => c.close());
  await shutdown(ctx.server).catch(() => {});
});
beforeEach(async () => {
  await resetDb();
  token = await adminToken(ctx.base);
  ({ key, id: keyId } = await createSdkKey("test"));
});

const create = (k) => gql(ctx.base, `mutation { createFlag(key: "${k}") { version } }`, {}, token);
const update = (k, input, v) =>
  gql(ctx.base, `mutation($i: UpdateFlagInput!) { updateFlag(key: "${k}", input: $i, expectedVersion: ${v}) { version } }`, { i: input }, token);

describe("SDK", () => {
  it("a change reaches the SDK within a second through the socket", async () => {
    const c = await newClient().init();
    expect(c.isEnabled("promo", "u1")).toBe(false);
    await create("promo");
    await update("promo", { enabled: true, rolloutPercent: 100 }, 1);
    expect(await waitFor(() => c.isEnabled("promo", "u1"), 1000)).toBe(true);
  });

  it("with the socket off, polling still delivers the change", async () => {
    const c = await newClient({ realtime: false, pollIntervalMs: 150 }).init();
    await create("promo");
    await update("promo", { enabled: true, rolloutPercent: 100 }, 1);
    expect(await waitFor(() => c.isEnabled("promo", "u1"), 1500)).toBe(true);
  });

  it("a deleted flag disappears and falls back to the default", async () => {
    await create("promo");
    await update("promo", { enabled: true, rolloutPercent: 100 }, 1);
    const c = await newClient().init();
    expect(c.isEnabled("promo", "u1")).toBe(true);
    await gql(ctx.base, `mutation { deleteFlag(key: "promo", expectedVersion: 2) }`, {}, token);
    expect(await waitFor(() => !c.isEnabled("promo", "u1"), 1000)).toBe(true);
    expect(c.isEnabled("promo", "u1", true)).toBe(true); // default applies
  });

  it("gives the same answers as evaluate() on the stored flag", async () => {
    await create("rollout");
    await update("rollout", { enabled: true, rolloutPercent: 37, allowlist: ["vip"] }, 1);
    const c = await newClient().init();
    const flag = (await snapshot()).flags[0];
    for (let i = 0; i < 300; i++) expect(c.isEnabled("rollout", `user${i}`)).toBe(evaluate(flag, `user${i}`));
    expect(c.isEnabled("rollout", "vip")).toBe(true);
  });

  it("an unchanged poll gets a 304", async () => {
    await create("a");
    const first = await fetch(`${ctx.base}/sdk/flags`, { headers: { Authorization: `Bearer ${key}` } });
    const etag = first.headers.get("etag");
    const again = await fetch(`${ctx.base}/sdk/flags`, { headers: { Authorization: `Bearer ${key}`, "If-None-Match": etag } });
    expect(again.status).toBe(304);
  });

  it("keeps answering from the last snapshot when the server stops, and uses defaults on a cold start", async () => {
    await create("promo");
    await update("promo", { enabled: true, rolloutPercent: 100 }, 1);
    const c = await newClient({ timeoutMs: 500, pollIntervalMs: 100 }).init();
    expect(c.isEnabled("promo", "u1")).toBe(true);
    const url = ctx.base;
    await ctx.server.close();
    await new Promise((r) => setTimeout(r, 400)); // a few failed polls
    expect(c.isEnabled("promo", "u1")).toBe(true); // last known snapshot
    const cold = new FlagClient({ url, sdkKey: key, timeoutMs: 500, realtime: false });
    clients.push(cold);
    cold.on("sync-error", () => {});
    await cold.init();
    expect(cold.isEnabled("promo", "u1")).toBe(false); // default
    expect(cold.isEnabled("checkout", "u1", true)).toBe(true);
    ctx = await boot(); // bring it back for the remaining tests
    expect(ctx.server.port).toBeGreaterThan(0);
  });
});

describe("SDK keys", () => {
  it("refuses a bad key on REST and on the socket", async () => {
    const rest = await fetch(`${ctx.base}/sdk/flags`, { headers: { Authorization: "Bearer fd_nope" } });
    expect(rest.status).toBe(401);
    const socket = io(ctx.base, { auth: { sdkKey: "fd_nope" }, reconnection: false });
    const err = await new Promise((resolve) => socket.on("connect_error", resolve));
    expect(err.message).toBe("unauthorized");
    socket.close();
  });

  it("revoking a key refuses it and disconnects its live sockets", async () => {
    const socket = io(ctx.base, { auth: { sdkKey: key }, reconnection: false });
    await new Promise((resolve) => socket.on("connect", resolve));
    const dropped = new Promise((resolve) => socket.on("disconnect", resolve));
    const res = await gql(ctx.base, `mutation { revokeSdkKey(id: "${keyId}") }`, {}, token);
    expect(res.data.revokeSdkKey).toBe(true);
    await dropped;
    const rest = await fetch(`${ctx.base}/sdk/flags`, { headers: { Authorization: `Bearer ${key}` } });
    expect(rest.status).toBe(401);
  });
});
