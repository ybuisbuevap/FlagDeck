import { useState } from "react";
import { gql, setToken } from "../api.js";

export default function Login({ onDone }) {
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const d = await gql(`mutation($n: String!, $p: String!) { login(name: $n, password: $p) { token } }`, { n: name, p: password });
      setToken(d.login.token);
      onDone();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="login">
      <form onSubmit={submit}>
        <h1>FlagDeck</h1>
        <p className="muted">Sign in to manage your flags.</p>
        <label>Name<input value={name} onChange={(e) => setName(e.target.value)} autoFocus autoComplete="username" /></label>
        <label>Password<input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" /></label>
        {error && <p className="error" role="alert">{error}</p>}
        <button className="primary" disabled={busy || !name || !password}>{busy ? "Signing in" : "Sign in"}</button>
      </form>
    </div>
  );
}
