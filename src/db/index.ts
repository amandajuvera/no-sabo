import { drizzle, type PostgresJsDatabase } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";

type DB = PostgresJsDatabase<typeof schema>;

// Reuse one connection pool across hot reloads in dev
const g = globalThis as unknown as { db?: DB };

// Connect lazily, on first query, so the app can build before a database is attached
function getDb(): DB {
  if (g.db) return g.db;
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set (see .env.example)");
  g.db = drizzle(postgres(url, { max: 5 }), { schema, casing: "snake_case" });
  return g.db;
}

export const db = new Proxy({} as DB, {
  get: (_t, prop) => Reflect.get(getDb(), prop),
});

export * from "./schema";
