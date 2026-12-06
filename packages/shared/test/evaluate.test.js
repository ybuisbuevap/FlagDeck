import { describe, it, expect } from "vitest";
import { bucket, evaluate } from "../src/evaluate.js";

const flag = (o = {}) => ({
  key: "new-buy-button",
  enabled: true,
  rolloutPercent: 0,
  allowlist: [],
  ...o,
});

describe("evaluate", () => {
  it("gives the same answer every time for the same inputs", () => {
    const f = flag({ rolloutPercent: 50 });
    for (let i = 0; i < 200; i++) {
      const first = evaluate(f, `user${i}`);
      for (let n = 0; n < 5; n++) expect(evaluate(f, `user${i}`)).toBe(first);
    }
    expect(bucket("a", "u1")).toBe(bucket("a", "u1"));
  });

  it("splits 100,000 users evenly at 30%", () => {
    const f = flag({ rolloutPercent: 30 });
    let on = 0;
    for (let i = 0; i < 100_000; i++) if (evaluate(f, `user${i}`)) on++;
    const share = on / 100_000;
    expect(share).toBeGreaterThan(0.29);
    expect(share).toBeLessThan(0.31);
  });

  it("raising the rollout only adds users, never removes them", () => {
    const at20 = flag({ rolloutPercent: 20 });
    const at30 = flag({ rolloutPercent: 30 });
    let added = 0;
    for (let i = 0; i < 20_000; i++) {
      const id = `user${i}`;
      if (evaluate(at20, id)) expect(evaluate(at30, id)).toBe(true);
      else if (evaluate(at30, id)) added++;
    }
    expect(added).toBeGreaterThan(0);
  });

  it("the kill switch beats the allowlist and the rollout", () => {
    const f = flag({ enabled: false, rolloutPercent: 100, allowlist: ["vip"] });
    expect(evaluate(f, "vip")).toBe(false);
    expect(evaluate(f, "anyone")).toBe(false);
  });

  it("allowlisted users get the flag even at 0%", () => {
    const f = flag({ rolloutPercent: 0, allowlist: ["vip"] });
    expect(evaluate(f, "vip")).toBe(true);
    expect(evaluate(f, "someone")).toBe(false);
  });

  it("returns the default for a missing flag", () => {
    expect(evaluate(undefined, "u1")).toBe(false);
    expect(evaluate(undefined, "u1", true)).toBe(true);
  });

  it("different flags pick different groups of users", () => {
    const a = flag({ key: "flag-a", rolloutPercent: 30 });
    const b = flag({ key: "flag-b", rolloutPercent: 30 });
    let same = 0;
    for (let i = 0; i < 5000; i++) if (evaluate(a, `u${i}`) === evaluate(b, `u${i}`)) same++;
    expect(same / 5000).toBeLessThan(0.75);
  });
});
