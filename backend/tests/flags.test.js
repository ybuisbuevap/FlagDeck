import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { boot, resetDb, shutdown } from "./helpers.js";
import { createFlag, deleteFlag, snapshot, updateFlag, currentVersion } from "../src/flags.js";

let ctx;
beforeAll(async () => (ctx = await boot()));
afterAll(() => shutdown(ctx.server));
beforeEach(resetDb);

const code = (p) => p.then(() => null, (e) => e.code);

describe("flag writes", () => {
  it("two updates with the same expectedVersion: one wins, one gets a conflict", async () => {
    await createFlag({ key: "checkout" }, null);
    const before = await currentVersion();
    const results = await Promise.allSettled([
      updateFlag("checkout", { rolloutPercent: 10 }, 1, null),
      updateFlag("checkout", { rolloutPercent: 20 }, 1, null),
    ]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    const rejected = results.find((r) => r.status === "rejected");
    expect(rejected.reason.code).toBe("CONFLICT");
    expect(await currentVersion()).toBe(before + 1);
    const snap = await snapshot();
    expect(snap.flags[0].version).toBe(2);
  });

  it("20 concurrent updates, 5 creates and 5 deletes raise the version by exactly 30", async () => {
    for (let i = 0; i < 30; i++) await createFlag({ key: `f${i}` }, null);
    const before = await currentVersion();
    const jobs = [];
    for (let i = 0; i < 20; i++) jobs.push(updateFlag(`f${i}`, { rolloutPercent: i }, 1, null));
    for (let i = 20; i < 25; i++) jobs.push(createFlag({ key: `new${i}` }, null));
    for (let i = 25; i < 30; i++) jobs.push(deleteFlag(`f${i}`, 1));
    const done = await Promise.all(jobs);
    expect(await currentVersion()).toBe(before + 30);
    const versions = done.map((d) => d.version);
    expect(new Set(versions).size).toBe(30); // every write got its own number
  });

  it("a failed write does not move the version", async () => {
    await createFlag({ key: "a" }, null);
    const before = await currentVersion();
    expect(await code(createFlag({ key: "a" }, null))).toBe("CONFLICT");
    expect(await code(updateFlag("a", { rolloutPercent: 5 }, 99, null))).toBe("CONFLICT");
    expect(await code(updateFlag("missing", { rolloutPercent: 5 }, 1, null))).toBe("NOT_FOUND");
    expect(await code(updateFlag("a", { rolloutPercent: 101 }, 1, null))).toBe("BAD_INPUT");
    expect(await code(createFlag({ key: "Bad Key!" }, null))).toBe("BAD_INPUT");
    expect(await code(deleteFlag("a", 99))).toBe("CONFLICT");
    expect(await currentVersion()).toBe(before);
  });

  it("create and delete change the snapshot and bump the version", async () => {
    const v0 = await currentVersion();
    await createFlag({ key: "x" }, null);
    let snap = await snapshot();
    expect(snap.version).toBe(v0 + 1);
    expect(snap.flags.map((f) => f.key)).toEqual(["x"]);
    await deleteFlag("x", 1);
    snap = await snapshot();
    expect(snap.version).toBe(v0 + 2);
    expect(snap.flags).toEqual([]);
  });
});
