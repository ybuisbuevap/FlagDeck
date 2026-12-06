import { EventEmitter } from "node:events";
import { io } from "socket.io-client";
import { evaluate } from "@flagdeck/shared";

// Server side SDK. It keeps a snapshot of all flags in memory and evaluates
// locally, so isEnabled() never touches the network.
//
// Staying fresh:
//   1. The service pushes "flags:changed {version}" over Socket.IO.
//   2. A poll every pollIntervalMs repairs any missed push (cheap: ETag + 304).
//   3. A refetch on every (re)connect.
//
// Failure behaviour: if the service is down, the last known snapshot keeps
// answering. If it was never reachable, every flag returns its default.
export class FlagClient extends EventEmitter {
  #opts;
  #flags = new Map();
  #version = 0;
  #etag = null;
  #socket = null;
  #timer = null;
  #inflight = null;
  #again = false;
  #closed = false;

  constructor({ url, sdkKey, pollIntervalMs = 30_000, timeoutMs = 5_000, realtime = true }) {
    super();
    if (!url || !sdkKey) throw new Error("url and sdkKey are required");
    this.#opts = { url: url.replace(/\/+$/, ""), sdkKey, pollIntervalMs, timeoutMs, realtime };
  }

  get version() {
    return this.#version;
  }

  isEnabled(key, userId, defaultValue = false) {
    return evaluate(this.#flags.get(key), String(userId), defaultValue);
  }

  async init() {
    await this.refresh();
    if (this.#opts.realtime) this.#connect();
    this.#timer = setInterval(() => this.refresh(), this.#opts.pollIntervalMs);
    this.#timer.unref?.();
    return this;
  }

  // Never throws. Errors are reported through the "sync-error" event.
  refresh() {
    if (this.#inflight) {
      this.#again = true; // a change arrived mid fetch, so fetch once more
      return this.#inflight;
    }
    this.#inflight = (async () => {
      do {
        this.#again = false;
        try {
          await this.#fetchSnapshot();
        } catch (err) {
          this.emit("sync-error", err);
        }
      } while (this.#again && !this.#closed);
    })().finally(() => {
      this.#inflight = null;
    });
    return this.#inflight;
  }

  async #fetchSnapshot() {
    const headers = { Authorization: `Bearer ${this.#opts.sdkKey}` };
    if (this.#etag) headers["If-None-Match"] = this.#etag;
    const res = await fetch(`${this.#opts.url}/sdk/flags`, {
      headers,
      signal: AbortSignal.timeout(this.#opts.timeoutMs),
    });
    if (res.status === 304) return;
    if (!res.ok) throw new Error(`Flag service answered ${res.status}`);
    const snap = await res.json();
    if (snap.version < this.#version) return;
    this.#flags = new Map(snap.flags.map((f) => [f.key, f]));
    this.#version = snap.version;
    this.#etag = res.headers.get("etag");
    this.emit("change", { version: snap.version });
  }

  #connect() {
    this.#socket = io(this.#opts.url, { auth: { sdkKey: this.#opts.sdkKey }, reconnection: true });
    this.#socket.on("flags:changed", ({ version }) => {
      if (version > this.#version) this.refresh();
    });
    this.#socket.on("connect", () => this.refresh());
    this.#socket.on("connect_error", (err) => this.emit("sync-error", err));
  }

  close() {
    this.#closed = true;
    clearInterval(this.#timer);
    this.#socket?.close();
  }
}
