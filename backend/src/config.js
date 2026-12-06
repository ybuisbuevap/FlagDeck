import "dotenv/config";

const list = (v) => (v || "").split(",").map((s) => s.trim()).filter(Boolean);

export const config = {
  port: Number(process.env.PORT || 4000),
  databaseUrl: process.env.DATABASE_URL || "postgres://postgres:postgres@localhost:5433/flagdeck",
  jwtSecret: process.env.JWT_SECRET || "dev-only-change-me",
  corsOrigins: list(process.env.CORS_ORIGINS || "http://localhost:5173"),
  trustProxy: Number(process.env.TRUST_PROXY || 0),
  isProd: process.env.NODE_ENV === "production",
};

if (config.isProd && config.jwtSecret === "dev-only-change-me") {
  throw new Error("Set JWT_SECRET before running in production");
}
