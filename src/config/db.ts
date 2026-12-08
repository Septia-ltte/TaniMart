
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import dotenv from "dotenv";
import * as schema from "./schema";
import fs from "fs";

dotenv.config();

const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    ssl: {
        ca: fs.readFileSync("certs/ca (3).pem", "utf8"),
        rejectUnauthorized: true,
    },
});

export const db = drizzle(pool, { schema });
