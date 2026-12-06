import http from "node:http";
import express from "express";
import cors from "cors";
import helmet from "helmet";
import rateLimit from "express-rate-limit";
import { ApolloServer } from "@apollo/server";
import { expressMiddleware } from "@as-integrations/express4";
import { config } from "./config.js";
import { AppError } from "./errors.js";
import { typeDefs } from "./schema.js";
import { resolvers } from "./resolvers.js";
import { sdkRouter } from "./sdkRoutes.js";
import { initSockets } from "./sockets.js";
import { userFromHeader } from "./auth.js";
import { pool } from "./db.js";

export async function startServer({ port = config.port } = {}) {
  const app = express();
  app.disable("x-powered-by");
  app.set("trust proxy", config.trustProxy);
  app.use(helmet());
  app.use(cors({ origin: config.corsOrigins }));

  app.get("/health", async (_req, res) => {
    try {
      await pool.query("SELECT 1");
      res.json({ ok: true });
    } catch {
      res.status(503).json({ ok: false });
    }
  });

  app.use("/sdk", rateLimit({ windowMs: 60_000, limit: 600 }));
  app.use(sdkRouter);

  const apollo = new ApolloServer({
    typeDefs,
    resolvers,
    introspection: !config.isProd,
    formatError: (formatted, error) => {
      const original = error?.originalError;
      if (original instanceof AppError) {
        return { message: original.message, extensions: { code: original.code } };
      }
      if (formatted.extensions?.code === "INTERNAL_SERVER_ERROR") {
        console.error(error);
        return { message: "Something went wrong on the server", extensions: { code: "INTERNAL" } };
      }
      return formatted;
    },
  });
  await apollo.start();

  app.use(
    "/graphql",
    rateLimit({ windowMs: 60_000, limit: 300 }),
    express.json({ limit: "100kb" }),
    expressMiddleware(apollo, {
      context: async ({ req }) => ({ user: userFromHeader(req.get("authorization")) }),
    })
  );

  app.use((err, _req, res, _next) => {
    console.error(err);
    res.status(500).json({ error: "Something went wrong on the server" });
  });

  const server = http.createServer(app);
  const io = initSockets(server, config.corsOrigins);
  await new Promise((resolve) => server.listen(port, resolve));

  return {
    port: server.address().port,
    async close() {
      await new Promise((resolve) => io.close(resolve)); // also closes the HTTP server
      await apollo.stop();
    },
  };
}
