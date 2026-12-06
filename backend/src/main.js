import { startServer } from "./index.js";
import { config } from "./config.js";

const { port } = await startServer();
console.log(`FlagDeck server listening on http://localhost:${port} (GraphQL at /graphql)`);
if (config.jwtSecret === "dev-only-change-me") console.warn("Using the development JWT secret. Set JWT_SECRET.");
