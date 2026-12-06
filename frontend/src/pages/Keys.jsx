import { useCallback, useEffect, useState } from "react";
import { gql } from "../api.js";
import { when } from "../format.js";
import { useGuard } from "../hooks/useGuard.js";

export default function KeysView({ onAuthLost, scope }) {
  const [keys, setKeys] = useState(null);
  const [label, setLabel] = useState("");
  const [fresh, setFresh] = useState(null);
  const [error, setError] = useState("");
  const guard = useGuard(onAuthLost);

  const load = useCallback(async () => {
    try {
      setKeys((await gql(`query($s: String!) { sdkKeys(scope: $s) { id label createdAt revokedAt } }`, { s: scope })).sdkKeys);
    } catch (err) {
      setError(guard(err));
    }
  }, [guard, scope]);

  useEffect(() => {
    load();
  }, [load]);

  async function create(e) {
    e.preventDefault();
    setError("");
    try {
      const d = await gql(`mutation($s: String!, $l: String!) { createSdkKey(scope: $s, label: $l) { id label key } }`, { s: scope, l: label });
      setFresh(d.createSdkKey);
      setLabel("");
      load();
    } catch (err) {
      setError(guard(err));
    }
  }

  async function revoke(k) {
    if (!window.confirm(`Revoke "${k.label}"? Apps using it stop receiving updates.`)) return;
    try {
      await gql(`mutation($s: String!, $id: ID!) { revokeSdkKey(scope: $s, id: $id) }`, { s: scope, id: k.id });
      load();
    } catch (err) {
      setError(guard(err));
    }
  }

  return (
    <section>
      <h2>SDK keys</h2>
      <p className="muted">Each key can read flags only in the selected project and environment. Keys are shown once and stored only as a hash.</p>
      <form className="create" onSubmit={create}>
        <input value={label} onChange={(e) => setLabel(e.target.value)} placeholder="Name this key, for example checkout service" aria-label="Key label" />
        <button className="primary" disabled={!label.trim()}>Create key</button>
      </form>
      {fresh && (
        <div className="notice" role="status">
          <p>Copy the key for <b>{fresh.label}</b> now. You will not see it again.</p>
          <code className="mono keybox">{fresh.key}</code>
          <button onClick={() => navigator.clipboard?.writeText(fresh.key)}>Copy key</button>
          <button className="link" onClick={() => setFresh(null)}>Done</button>
        </div>
      )}
      {error && <p className="error" role="alert">{error}</p>}
      {keys === null ? (
        <p className="muted">Loading keys</p>
      ) : keys.length === 0 ? (
        <p className="empty">No keys yet. Create one to connect an app.</p>
      ) : (
        <ul className="flags">
          {keys.map((k) => (
            <li key={k.id} className="row">
              <div className="summary keyrow">
                <span className="key">{k.label}</span>
                <span className="muted">Created {when(k.createdAt)}</span>
                {k.revokedAt ? <span className="muted">Revoked {when(k.revokedAt)}</span> : <button className="danger" onClick={() => revoke(k)}>Revoke</button>}
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
