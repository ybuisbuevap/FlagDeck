import { createHash } from "node:crypto";

// A user always lands in the same bucket (0 to 99) for a given flag.
// The bucket does not depend on the rollout percentage, so raising the
// percentage only ever adds users. The flag key is part of the hash, so
// different flags pick different groups of users.
export function bucket(flagKey, userId) {
  const digest = createHash("sha256").update(`${flagKey}:${userId}`).digest();
  return digest.readUInt32BE(0) % 100;
}

// Rules, in order:
// 1. flag missing: the default
// 2. flag switched off: false (the kill switch beats everything)
// 3. user is on the allowlist: true
// 4. user's bucket is below the rollout percentage: true
// 5. otherwise false
export function evaluate(flag, userId, defaultValue = false) {
  if (!flag) return defaultValue;
  if (!flag.enabled) return false;
  if (flag.allowlist?.includes(userId)) return true;
  return bucket(flag.key, userId) < flag.rolloutPercent;
}
