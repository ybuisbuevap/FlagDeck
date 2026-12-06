import { Server } from "socket.io";
import { verifySdkKey, verifyToken } from "./auth.js";

let io = null;

// Sockets only ANNOUNCE. They carry a version number and nothing else, and
// clients never send changes through them. The database is the source of truth.
export function initSockets(httpServer, origins) {
  io = new Server(httpServer, { cors: { origin: origins } });

  io.use(async (socket, next) => {
    const { sdkKey, token } = socket.handshake.auth ?? {};
    try {
      if (sdkKey) {
        const row = await verifySdkKey(sdkKey);
        if (!row) return next(new Error("unauthorized"));
        socket.data.rooms = [`sdk:${row.scope}`, `key:${row.id}`];
      } else if (token) {
        const payload = verifyToken(token);
        if (!payload) return next(new Error("unauthorized"));
        socket.data.rooms = ["admin"];
        socket.data.exp = payload.exp;
      } else {
        return next(new Error("unauthorized"));
      }
      next();
    } catch {
      next(new Error("unauthorized"));
    }
  });

  io.on("connection", (socket) => {
    socket.join(socket.data.rooms);
    if (socket.data.exp) {
      // close the socket when the admin's token expires
      const ms = Math.max(socket.data.exp * 1000 - Date.now(), 0);
      const timer = setTimeout(() => socket.disconnect(true), ms);
      socket.on("disconnect", () => clearTimeout(timer));
    }
  });
  return io;
}

// Call only AFTER the transaction has committed.
export function announce(version, scope) {
  io?.to(`sdk:${scope}`).emit("flags:changed", { version });
  io?.to("admin").emit("flags:changed", { version, scope });
}

export function disconnectKey(keyId) {
  io?.in(`key:${keyId}`).disconnectSockets(true);
}
