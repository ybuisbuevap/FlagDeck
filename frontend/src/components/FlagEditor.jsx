
import { useEffect, useState } from "react";
import { gql } from "../api.js";
import { when } from "../format.js";
import { Strip } from "./Strip.jsx";
import { Switch } from "./Switch.jsx";


// ================= HASHING =================

// Same hashing algorithm used by the backend SDK.

async function getBucket(flagKey, userId) {
  const data = new TextEncoder().encode(
    `${flagKey}:${userId}`
  );

  const digest = await crypto.subtle.digest(
    "SHA-256",
    data
  );

  return new DataView(digest).getUint32(0, false) % 100;
}


// ================= ELIGIBILITY =================

function evaluateUser(enabled, percentage, allowlist, user, bucket) {
  if (!enabled) {
    return false;
  }

  if (allowlist.includes(user)) {
    return true;
  }

  return bucket < Number(percentage);
}


// ================= FLAG EDITOR =================

export default function FlagEditor({
  flag,
  onSaved,
  onDeleted,
  guard,
  scope
}) {

  const [base, setBase] = useState(flag.version);
  const [draft, setDraft] = useState(toDraft(flag));

  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);

  const [who, setWho] = useState("");
  const [verdict, setVerdict] = useState(null);
  const [checking, setChecking] = useState(false);

  const [simulation, setSimulation] = useState(null);
  const [simulationError, setSimulationError] = useState("");

  const stale = flag.version !== base;


  // ================= DRAFT =================

  function toDraft(f) {
    return {
      description: f.description,
      enabled: f.enabled,
      rolloutPercent: f.rolloutPercent,
      allowlist: f.allowlist.join("\n")
    };
  }

  function updateDraft(changes) {
    setDraft(previous => ({
      ...previous,
      ...changes
    }));

    setSaved(false);
  }

  function loadLatest() {
    setBase(flag.version);
    setDraft(toDraft(flag));
    setError("");
    setSaved(false);
  }

  function getAllowlist() {
    return draft.allowlist
      .split("\n")
      .map(user => user.trim())
      .filter(Boolean);
  }

  const allowlist = getAllowlist();


  // ================= SIMULATED USERS =================

  useEffect(() => {
    let cancelled = false;

    setSimulation(null);
    setSimulationError("");

    async function generateUsers() {
      try {
        const users = await Promise.all(
          Array.from({ length: 40 }, async (_, index) => {

            const user = `user${index + 1}`;

            const bucket = await getBucket(
              flag.key,
              user
            );

            return {
              user,
              bucket,
              minimumRollout: bucket + 1
            };
          })
        );

        if (!cancelled) {
          setSimulation({
            flagKey: flag.key,
            users
          });
        }

      } catch {
        if (!cancelled) {
          setSimulationError(
            "Unable to generate simulated users."
          );
        }
      }
    }

    generateUsers();

    return () => {
      cancelled = true;
    };

  }, [flag.key]);


  // Evaluate simulated users using unsaved draft values.

  let simulatedUsers = [];

  if (simulation?.flagKey === flag.key) {
    simulatedUsers = simulation.users.map(user => ({
      ...user,

      allowlisted: allowlist.includes(user.user),

      eligible: evaluateUser(
        draft.enabled,
        draft.rolloutPercent,
        allowlist,
        user.user,
        user.bucket
      )
    }));
  }

  const eligibleCount = simulatedUsers.filter(
    user => user.eligible
  ).length;

  const ineligibleCount =
    simulatedUsers.length - eligibleCount;

  const actualPercentage = Math.round(
    (eligibleCount / 40) * 100
  );


  // ================= SAVE FLAG =================

  async function save() {
    setError("");
    setSaved(false);

    try {
      const input = {
        description: draft.description,
        enabled: draft.enabled,
        rolloutPercent: Number(draft.rolloutPercent),
        allowlist: getAllowlist()
      };

      const d = await gql(
        `mutation(
          $s: String,
          $k: String!,
          $v: Int!,
          $i: UpdateFlagInput!
        ) {
          updateFlag(
            scope: $s,
            key: $k,
            input: $i,
            expectedVersion: $v
          ) {
            version
          }
        }`,
        {
          s: scope,
          k: flag.key,
          v: base,
          i: input
        }
      );

      setBase(d.updateFlag.version);
      setSaved(true);

      onSaved();

    } catch (err) {
      setError(guard(err));
    }
  }


  // ================= DELETE FLAG =================

  async function remove() {
    const confirmed = window.confirm(
      `Delete ${flag.key}? Apps will fall back to their default for it.`
    );

    if (!confirmed) return;

    setError("");

    try {
      await gql(
        `mutation(
          $s: String,
          $k: String!,
          $v: Int!
        ) {
          deleteFlag(
            scope: $s,
            key: $k,
            expectedVersion: $v
          )
        }`,
        {
          s: scope,
          k: flag.key,
          v: base
        }
      );

      onDeleted();

    } catch (err) {
      setError(guard(err));
    }
  }


  // ================= CHECK CUSTOM USER =================

  async function check(e) {
    e.preventDefault();

    const user = who.trim();

    if (!user) return;

    setError("");
    setVerdict(null);
    setChecking(true);

    try {
      const bucket = await getBucket(
        flag.key,
        user
      );

      setVerdict({
        user,
        bucket,
        flagKey: flag.key
      });

    } catch {
      setError("Unable to calculate user eligibility.");

    } finally {
      setChecking(false);
    }
  }


  // ================= CHECK SIMULATED USER =================

  function checkSimulatedUser(user) {
    setWho(user.user);

    setVerdict({
      user: user.user,
      bucket: user.bucket,
      flagKey: flag.key
    });
  }


  // ================= USER VERDICT =================

  const validVerdict =
    verdict !== null &&
    verdict.user === who.trim() &&
    verdict.flagKey === flag.key;

  let isEligible = false;
  let isAllowlisted = false;
  let minimumRollout = 0;

  if (validVerdict) {
    isAllowlisted = allowlist.includes(verdict.user);

    minimumRollout = verdict.bucket + 1;

    isEligible = evaluateUser(
      draft.enabled,
      draft.rolloutPercent,
      allowlist,
      verdict.user,
      verdict.bucket
    );
  }

  let eligibilityText = "Not eligible";
  let eligibilityColor = "var(--danger)";

  if (isEligible) {
    eligibilityText = "Eligible";
    eligibilityColor = "var(--green-icon)";
  }

  let eligibilityReason = "";

  if (validVerdict) {
    if (!draft.enabled) {
      eligibilityReason =
        "The flag is disabled for everyone.";

    } else if (isAllowlisted) {
      eligibilityReason =
        "This user is on the allowlist.";

    } else if (isEligible) {
      eligibilityReason =
        "The current rollout is sufficient for this user.";

    } else {
      eligibilityReason =
        `Increase the rollout to at least ${minimumRollout}% to make this user eligible.`;
    }
  }


  // ================= TOOLTIP =================

  function userTooltip(user) {
    let status = "Not eligible";

    if (user.eligible) {
      status = "Eligible";
    }

    let message =
      `${user.user}\n` +
      `Bucket: ${user.bucket}\n` +
      `Minimum rollout by hashing: ${user.minimumRollout}%\n` +
      `Status: ${status}`;

    if (!draft.enabled) {
      message += "\nFlag is disabled.";
    } else if (user.allowlisted) {
      message += "\nUser is on the allowlist.";
    }

    return message;
  }


  // ================= UI =================

  return (
    <div className="editor">

      {stale && (
        <p className="notice" role="status">
          Someone else changed this flag.

          <button
            className="link"
            onClick={loadLatest}
          >
            Load the latest version
          </button>

          before saving.
        </p>
      )}

      <div className="grid">

        {/* ================= FLAG CONFIGURATION ================= */}

        <div>

          <label>
            Description

            <input
              value={draft.description}
              onChange={e =>
                updateDraft({
                  description: e.target.value
                })
              }
              maxLength={200}
            />
          </label>

          <div className="field">

            <span className="label">
              Flag is
            </span>

            <Switch
              checked={draft.enabled}
              label="Flag enabled"
              onChange={value =>
                updateDraft({
                  enabled: value
                })
              }
            />

            <span className="muted">
              {draft.enabled
                ? "on"
                : "off for everyone (kill switch)"}
            </span>

          </div>

          <label>

            Rollout: {draft.rolloutPercent}% of users

            <input
              type="range"
              min="0"
              max="100"
              step="1"
              value={draft.rolloutPercent}
              onChange={e =>
                updateDraft({
                  rolloutPercent: Number(e.target.value)
                })
              }
            />

          </label>

          <Strip
            percent={Number(draft.rolloutPercent)}
            active={draft.enabled}
          />

          <p className="muted small">
            Increasing the percentage adds more users
            without removing previously eligible users,
            provided the other rules stay unchanged.
          </p>

        </div>


        {/* ================= ALLOWLIST ================= */}

        <div>

          <label>

            Always on for these user IDs (one per line)

            <textarea
              rows={5}
              value={draft.allowlist}
              onChange={e =>
                updateDraft({
                  allowlist: e.target.value
                })
              }
              className="mono"
            />

          </label>


          {/* ================= USER CHECKER ================= */}

          <form
            className="check"
            onSubmit={check}
          >

            <input
              value={who}
              onChange={e => {
                setWho(e.target.value);
                setVerdict(null);
              }}
              placeholder="user42"
              aria-label="User ID to check"
              className="mono"
            />

            <button
              type="submit"
              disabled={!who.trim() || checking}
            >
              {checking
                ? "Checking..."
                : "Check this user"}
            </button>

          </form>


          {/* ================= VERDICT ================= */}

          {validVerdict && (
            <div
              className="verdict"
              role="status"
              style={{
                background: "var(--input)",
                border: "1px solid var(--border)",
                borderRadius: "12px",
                padding: "16px",
                marginTop: "12px"
              }}
            >

              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center"
                }}
              >

                <strong>{verdict.user}</strong>

                <span
                  style={{
                    color: eligibilityColor,
                    fontWeight: "600"
                  }}
                >
                  {eligibilityText}
                </span>

              </div>

              <p>
                User bucket:{" "}
                <strong>{verdict.bucket}</strong>
              </p>

              <p>
                Minimum rollout by hashing:{" "}
                <strong>{minimumRollout}%</strong>
              </p>

              <p>
                Current rollout:{" "}
                <strong>{draft.rolloutPercent}%</strong>
              </p>

              <Strip
                percent={Number(draft.rolloutPercent)}
                active={draft.enabled}
              />

              <p
                className="small"
                style={{
                  color: eligibilityColor,
                  marginTop: "12px"
                }}
              >
                {eligibilityReason}
              </p>

              <p className="muted small">
                Allowlisted users bypass the percentage
                requirement when the flag is enabled.
              </p>

              <p className="muted small">
                Preview based on current unsaved changes.
              </p>

            </div>
          )}

        </div>

      </div>


      {/* ================= ROLLOUT VISUALIZATION ================= */}

      <section
        aria-label="Rollout visualization"
        style={{
          background: "var(--card)",
          border: "1px solid var(--line)",
          borderRadius: "14px",
          padding: "20px",
          marginTop: "24px"
        }}
      >

        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            flexWrap: "wrap",
            gap: "12px"
          }}
        >

          <div>

            <h3
              style={{
                margin: 0,
                fontSize: "1rem"
              }}
            >
              Rollout visualization
            </h3>

            <p
              className="muted small"
              style={{ margin: "5px 0" }}
            >
              Preview how this feature flag affects
              40 simulated users.
            </p>

          </div>

          <span
            style={{
              background: "var(--on-soft)",
              color: "var(--on-text)",
              padding: "5px 10px",
              borderRadius: "7px",
              fontSize: "0.75rem",
              fontWeight: "600"
            }}
          >
            Live preview
          </span>

        </div>


        {/* ================= USER STATISTICS ================= */}

        {simulatedUsers.length === 40 && (
          <>

            <div
              style={{
                display: "flex",
                gap: "28px",
                flexWrap: "wrap",
                margin: "20px 0"
              }}
            >

              <div>

                <div
                  style={{
                    color: "var(--green-icon)",
                    fontSize: "1.6rem",
                    fontWeight: "700"
                  }}
                >
                  {eligibleCount}
                </div>

                <span className="muted small">
                  Eligible users
                </span>

              </div>

              <div>

                <div
                  style={{
                    fontSize: "1.6rem",
                    fontWeight: "700"
                  }}
                >
                  {ineligibleCount}
                </div>

                <span className="muted small">
                  Not eligible
                </span>

              </div>

              <div>

                <div
                  style={{
                    fontSize: "1.6rem",
                    fontWeight: "700"
                  }}
                >
                  {actualPercentage}%
                </div>

                <span className="muted small">
                  Sample coverage
                </span>

              </div>

            </div>


            {/* ================= USER SQUARES ================= */}

            <div
              style={{
                display: "grid",
                gridTemplateColumns:
                  "repeat(auto-fill, minmax(30px, 1fr))",
                gap: "6px",
                maxWidth: "720px",
                margin: "16px 0"
              }}
            >

              {simulatedUsers.map(user => {

                let squareColor = "var(--off)";
                let squareBorder = "transparent";

                if (user.eligible) {
                  squareColor = "var(--on)";
                }

                if (user.allowlisted && draft.enabled) {
                  squareBorder = "var(--green-icon)";
                }

                return (
                  <button
                    key={user.user}
                    type="button"
                    title={userTooltip(user)}
                    aria-label={userTooltip(user)}
                    disabled={checking}
                    onClick={() => checkSimulatedUser(user)}
                    style={{
                      background: squareColor,
                      aspectRatio: "1",
                      width: "100%",
                      padding: 0,
                      border: `2px solid ${squareBorder}`,
                      borderRadius: "7px",
                      transition: "background 0.2s ease"
                    }}
                  />
                );
              })}

            </div>


            {/* ================= LEGEND ================= */}

            <div
              style={{
                display: "flex",
                flexWrap: "wrap",
                gap: "18px",
                alignItems: "center",
                marginTop: "16px"
              }}
            >

              <div
                style={{
                  display: "flex",
                  gap: "7px",
                  alignItems: "center"
                }}
              >

                <span
                  style={{
                    width: "12px",
                    height: "12px",
                    borderRadius: "4px",
                    background: "var(--on)"
                  }}
                />

                <span className="muted small">
                  Eligible
                </span>

              </div>

              <div
                style={{
                  display: "flex",
                  gap: "7px",
                  alignItems: "center"
                }}
              >

                <span
                  style={{
                    width: "12px",
                    height: "12px",
                    borderRadius: "4px",
                    background: "var(--off)"
                  }}
                />

                <span className="muted small">
                  Not eligible
                </span>

              </div>

            </div>

            <p
              className="muted small"
              style={{ marginBottom: 0 }}
            >
              Hover over a square to view its details.
              Click a square to check that user.
            </p>

            <p
              className="muted small"
              style={{ marginBottom: 0 }}
            >
              These are simulated users, not actual
              customer analytics. Sample coverage may
              differ from the configured rollout percentage.
            </p>

          </>
        )}

        {!simulation && !simulationError && (
          <p className="muted small">
            Generating simulated users...
          </p>
        )}

        {simulationError && (
          <p className="error" role="alert">
            {simulationError}
          </p>
        )}

      </section>


      {/* ================= ERRORS ================= */}

      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}


      {/* ================= SAVE AND DELETE ================= */}

      <div className="actions">

        <button
          className="primary"
          onClick={save}
          disabled={stale}
        >
          Save changes
        </button>

        {saved && (
          <span className="muted" role="status">
            Saved
          </span>
        )}

        <span className="spacer" />

        <span className="muted small">
          Last changed {when(flag.updatedAt)}
        </span>

        <button
          className="danger"
          onClick={remove}
        >
          Delete flag
        </button>

      </div>

    </div>
  );
}
