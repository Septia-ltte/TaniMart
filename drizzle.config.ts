import { defineConfig } from 'drizzle-kit';
import dotenv from 'dotenv';
import fs from 'fs';

dotenv.config();

export default defineConfig({
    schema: "./src/config/schema.ts",
    out: "./drizzle",
    dialect: "postgresql",

    dbCredentials: {
        url: process.env.DATABASE_URL!,
        ssl: {
            ca: fs.readFileSync("certs/ca (3).pem", "utf8"),
        },
    },

    migrations: {
        schema: "drizzle",
        table: "__drizzle_migrations",
    },

    verbose: true,
});