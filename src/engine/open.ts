import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { transaction } from "./store.ts";

export function openDatabase(file: string): DatabaseSync {
  const db = new DatabaseSync(file);
  // Without recursive_triggers, INSERT OR REPLACE removes a row without running delete triggers.
  db.exec(`
    PRAGMA busy_timeout = 5000;
    PRAGMA foreign_keys = ON;
    PRAGMA recursive_triggers = ON;
  `);
  useWriteAheadLog(db);
  db.exec("PRAGMA synchronous = NORMAL");
  const schema = readFileSync(new URL("./schema.sql", import.meta.url), "utf8");
  transaction(db, () => db.exec(schema));
  return db;
}

/**
 * Switching a new file to WAL can fail as busy at once, without waiting out the busy timeout,
 * when several processes try together. So the waiting is done here.
 */
function useWriteAheadLog(db: DatabaseSync): void {
  const giveUp = Date.now() + 5000;
  const pause = new Int32Array(new SharedArrayBuffer(4));
  for (;;) {
    try {
      db.exec("PRAGMA journal_mode = WAL");
      return;
    } catch (error) {
      const busy = error instanceof Error && error.message.includes("locked");
      if (!busy || Date.now() > giveUp) throw error;
      Atomics.wait(pause, 0, 0, 10);
    }
  }
}
