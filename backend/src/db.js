import pg from "pg";
import { config } from "./config.js";

pg.types.setTypeParser(20, (v) => Number(v)); // bigint comes back as a number

export const pool = new pg.Pool({ connectionString: config.databaseUrl, max: 10 });
export const query = (text, params) => pool.query(text, params);
