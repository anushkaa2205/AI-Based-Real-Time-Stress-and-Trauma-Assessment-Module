/**
 * Runs a command against the TEST databases (supervisor portal, 3 Dec 2026), on any OS:
 *   node scripts/with-test-db.mjs <command> [args...]
 * Sets MONGODB_DB=nhaa_assess_test and MONGODB_PII_DB=nhaa_pii_test for that command only, so test data never
 * reaches the shared database. Same cluster and credentials (free). Used by npm run dev:test and e2e:test.
 */
import { spawn } from "node:child_process";

const [cmd, ...args] = process.argv.slice(2);
if (!cmd) {
  console.error("usage: node scripts/with-test-db.mjs <command> [args...]");
  process.exit(2);
}
const env = { ...process.env, MONGODB_DB: "nhaa_assess_test", MONGODB_PII_DB: "nhaa_pii_test" };
console.log("[test-db] using nhaa_assess_test and nhaa_pii_test");
const child = spawn(cmd, args, { env, stdio: "inherit", shell: process.platform === "win32" });
child.on("exit", (code) => process.exit(code ?? 1));
