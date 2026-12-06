// Runs before `next build` on Vercel: applies migrations in ./drizzle if a database is attached.
import { execSync } from "node:child_process";

if (!process.env.DATABASE_URL) {
  console.log("[migrate] DATABASE_URL not set; skipping migrations");
} else {
  console.log("[migrate] applying migrations…");
  execSync("npx drizzle-kit migrate", { stdio: "inherit" });
}
