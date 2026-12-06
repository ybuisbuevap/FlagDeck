import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { adminToken, boot, gql, resetDb, shutdown } from "./helpers.js";

let ctx;
beforeAll(async () => (ctx = await boot()));
afterAll(() => shutdown(ctx.server));
beforeEach(resetDb);

describe("admin API", () => {
  it("rejects a wrong password and unauthenticated calls", async () => {
    await adminToken(ctx.base);
    const bad = await gql(ctx.base, `mutation { login(name: "admin", password: "nope") { token } }`);
    expect(bad.errors[0].extensions.code).toBe("UNAUTHENTICATED");
    const anon = await gql(ctx.base, `{ flags { key } }`);
    expect(anon.errors[0].extensions.code).toBe("UNAUTHENTICATED");
  });

  it("creates, updates, conflicts, evaluates and deletes", async () => {
    const t = await adminToken(ctx.base);
    const created = await gql(ctx.base, `mutation { createFlag(key: "promo", description: "x") { key version } }`, {}, t);
    expect(created.data.createFlag).toEqual({ key: "promo", version: 1 });

    const upd = `mutation($v: Int!, $i: UpdateFlagInput!) { updateFlag(key: "promo", input: $i, expectedVersion: $v) { version rolloutPercent } }`;
    const ok = await gql(ctx.base, upd, { v: 1, i: { enabled: true, rolloutPercent: 100 } }, t);
    expect(ok.data.updateFlag).toEqual({ version: 2, rolloutPercent: 100 });

    const stale = await gql(ctx.base, upd, { v: 1, i: { rolloutPercent: 5 } }, t);
    expect(stale.errors[0].extensions.code).toBe("CONFLICT");

    const ev = await gql(ctx.base, `{ evaluate(key: "promo", entityKey: "user1") }`, {}, t);
    expect(ev.data.evaluate).toBe(true);

    const del = await gql(ctx.base, `mutation { deleteFlag(key: "promo", expectedVersion: 2) }`, {}, t);
    expect(del.data.deleteFlag).toBe(true);
  });
});
