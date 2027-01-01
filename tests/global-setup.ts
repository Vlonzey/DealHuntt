import { execFileSync } from "node:child_process";
import { existsSync, rmSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const TEST_DATABASE_URL = "file:./test.db";
const DB_FILES = ["test.db", "test.db-journal", "test.db-wal", "test.db-shm"];

function removeTestDbFiles() {
  for (const file of DB_FILES) {
    rmSync(path.join(ROOT, "prisma", file), { force: true });
  }
}

/** Create a fresh SQLite schema for the test run, and remove it afterwards. */
export default function setup() {
  const prismaCli = path.join(ROOT, "node_modules", "prisma", "build", "index.js");
  if (!existsSync(prismaCli)) {
    throw new Error("Prisma CLI not found. Run `npm install` before running tests.");
  }
  removeTestDbFiles();
  execFileSync(process.execPath, [prismaCli, "db", "push", "--force-reset", "--skip-generate"], {
    cwd: ROOT,
    env: {
      ...process.env,
      DATABASE_URL: TEST_DATABASE_URL,
      PRISMA_HIDE_UPDATE_MESSAGE: "1",
      CHECKPOINT_DISABLE: "1",
    },
    stdio: "pipe",
  });

  return () => {
    removeTestDbFiles();
  };
}
