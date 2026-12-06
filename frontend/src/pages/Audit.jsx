import { useEffect, useState } from "react";
import { gql } from "../api.js";
import { useGuard } from "../hooks/useGuard.js";
import { when } from "../format.js";

const PAGE = 25;
const FIELDS = "key description enabled rolloutPercent allowlist version";
const QUERY = `query($s: String!, $limit: Int!, $before: ID) {
  auditLogs(scope: $s, limit: $limit, beforeId: $before) {
    id flagKey action actor createdAt before { ${FIELDS} } after { ${FIELDS} }
  }
}`;
const read = (scope, before = null) => gql(QUERY, { s: scope, limit: PAGE, before });

function Changes({ before, after }) {
  const fields = [["description", "Description"], ["enabled", "Enabled"], ["rolloutPercent", "Rollout %"], ["allowlist", "Allowlist"]];
  const changed = fields.filter(([key]) => JSON.stringify(before?.[key]) !== JSON.stringify(after?.[key]));
  const display = value => value == null ? "—" : Array.isArray(value) ? value.join(", ") || "(empty)" : String(value) || "(empty)";
  return changed.length ? <dl className="audit-changes">{changed.map(([key, label]) =>
    <div key={key}><dt>{label}</dt><dd>{display(before?.[key])} → {display(after?.[key])}</dd></div>)}</dl> : <p className="muted small">No rule values changed.</p>;
}

export default function AuditView({ scope, tick, onAuthLost }) {
  const [rows, setRows] = useState(null);
  const [error, setError] = useState("");
  const [page, setPage] = useState(0);
  const [cursors, setCursors] = useState([null]);
  const [refresh, setRefresh] = useState(0);
  const guard = useGuard(onAuthLost);
  const cursor = cursors[page];
  useEffect(() => {
    let active = true;
    setRows(null); setError("");
    read(scope, cursor).then(d => { if (active) setRows(d.auditLogs); }).catch(err => { if (active) setError(guard(err)); });
    return () => { active = false; };
  }, [scope, tick, cursor, refresh, guard]);
  function older() {
    setCursors(old => [...old.slice(0, page + 1), rows.at(-1).id]);
    setPage(page + 1);
  }
  return <section>
    <div className="audit-heading"><h2>Audit logs</h2><button className="secondary" onClick={() => { setPage(0); setCursors([null]); setRefresh(n => n + 1); }}>Refresh latest</button></div>
    <p className="muted">Flag changes in this project and environment. Successful changes are recorded with the actor, time and previous/new values.</p>
    {error ? <p className="error" role="alert">{error}</p> : rows === null ? <p className="muted">Loading history…</p> : rows.length === 0 ? <p className="empty">No changes on this page.</p> :
      <ul className="flags">{rows.map(r => <li key={r.id} className="audit-row">
        <div className="audit-meta"><strong>{r.action}</strong><code className="mono">{r.flagKey}</code><span className="muted">{r.actor} · {when(r.createdAt)}</span></div>
        <details><summary>View changes</summary><Changes before={r.before} after={r.after} /></details>
      </li>)}</ul>}
    <div className="actions"><button disabled={page === 0} onClick={() => setPage(p => p - 1)}>Newer</button><span className="muted">Page {page + 1}</span><button disabled={!rows || rows.length < PAGE} onClick={older}>Older</button></div>
  </section>;
}
