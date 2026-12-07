
import {
  useCallback,
  useEffect,
  useState
} from "react";

import { gql } from "../api.js";
import { useGuard } from "../hooks/useGuard.js";
import { Strip } from "../components/Strip.jsx";
import { Switch } from "../components/Switch.jsx";
import FlagEditor from "../components/FlagEditor.jsx";

const FLAG_FIELDS =
  "key description enabled rolloutPercent allowlist version updatedAt";

export default function FlagsView({
  tick,
  onAuthLost,
  scope,
  headerAction
}) {

  const [flags, setFlags] = useState(null);
  const [error, setError] = useState("");
  const [open, setOpen] = useState(null);
  const [newKey, setNewKey] = useState("");
  const [newDesc, setNewDesc] = useState("");

  const guard = useGuard(onAuthLost);


  // ================= LOAD FLAGS =================

  const load = useCallback(async () => {
    try {

      const data = await gql(
        `
          query($s: String!) {
            flags(scope: $s) {
              ${FLAG_FIELDS}
            }
          }
        `,
        { s: scope }
      );

      setFlags(data.flags);

    } catch (err) {
      setError(guard(err));
    }
  }, [guard, scope]);

  useEffect(() => {
    load();
  }, [load, tick]);


  // ================= CREATE FLAG =================

  async function create(e) {
    e.preventDefault();
    setError("");

    try {

      await gql(
        `
          mutation($s: String!, $k: String!, $d: String) {
            createFlag(
              scope: $s,
              key: $k,
              description: $d
            ) {
              key
            }
          }
        `,
        {
          s: scope,
          k: newKey.trim(),
          d: newDesc.trim()
        }
      );

      setNewKey("");
      setNewDesc("");
      setOpen(newKey.trim());

      load();

    } catch (err) {
      setError(guard(err));
    }
  }


  // ================= QUICK TOGGLE =================

  async function quickToggle(flag, enabled) {

    setError("");

    try {

      await gql(
        `
          mutation(
            $s: String!,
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
              key
            }
          }
        `,
        {
          s: scope,
          k: flag.key,
          v: flag.version,
          i: { enabled }
        }
      );

      load();

    } catch (err) {

      setError(guard(err));
      load();

    }
  }


  // ================= UI =================

  return (
    <section>

      {/* FLAGS HEADER */}

      <div className="flags-heading">

        <h2>Flags</h2>

        {headerAction}

      </div>


      {/* CREATE FLAG */}

      <form
        className="create"
        onSubmit={create}
      >

        <input
          value={newKey}
          onChange={e => setNewKey(e.target.value)}
          placeholder="new-flag-key"
          aria-label="Flag key"
          className="mono"
        />

        <input
          value={newDesc}
          onChange={e => setNewDesc(e.target.value)}
          placeholder="What does it control?"
          aria-label="Description"
        />

        <button
          className="primary"
          disabled={!newKey.trim()}
        >
          Create flag
        </button>

      </form>


      {/* ERROR */}

      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}


      {/* FLAG LIST */}

      {flags === null ? (

        <p className="muted">
          Loading flags
        </p>

      ) : flags.length === 0 ? (

        <p className="empty">
          No flags yet. Create the first one above,
          then switch it on.
        </p>

      ) : (

        <ul className="flags">

          {flags.map(f => (

            <li
              key={f.key}
              className={
                open === f.key
                  ? "row open"
                  : "row"
              }
            >

              <div className="summary">

                <Switch
                  checked={f.enabled}
                  label={`Switch ${f.key}`}
                  onChange={v => quickToggle(f, v)}
                />

                <button
                  className="name"
                  onClick={() => {
                    setOpen(
                      open === f.key
                        ? null
                        : f.key
                    );
                  }}
                  aria-expanded={open === f.key}
                >

                  <span className="key mono">
                    {f.key}
                  </span>

                  <span className="desc">
                    {f.description || "No description"}
                  </span>

                </button>

                <div className="rollout">

                  <Strip
                    percent={f.rolloutPercent}
                    active={f.enabled}
                  />

                  <span className="pct">
                    {f.enabled
                      ? `${f.rolloutPercent}% of users`
                      : "Off for everyone"}
                  </span>

                </div>

                <span className="meta">
                  {f.allowlist.length
                    ? `${f.allowlist.length} allowed`
                    : ""}
                </span>

              </div>


              {/* EXPANDED FLAG EDITOR */}

              {open === f.key && (

                <FlagEditor
                  scope={scope}
                  flag={f}
                  onSaved={load}
                  onDeleted={() => {
                    setOpen(null);
                    load();
                  }}
                  guard={guard}
                />

              )}

            </li>

          ))}

        </ul>

      )}

    </section>
  );
}
