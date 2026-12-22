import type { DatabaseSync } from "node:sqlite";
import type { BookRequest, Engine } from "../../src/contract.ts";
import { createEngine } from "../../src/engine/engine.ts";
import { openDatabase } from "../../src/engine/open.ts";
import { seedShop } from "../../src/engine/seed.ts";
import { instantAt } from "../../src/time.ts";

export const zone = "America/Chicago";
export const today = "2027-03-09"; // a Tuesday

export const at = (minute: number, day = today): number => instantAt(day, minute, zone);

export function newShop(file = ":memory:") {
  const clock = { now: at(480) };
  const db: DatabaseSync = openDatabase(file);
  seedShop(db);
  const engine: Engine = createEngine(db, { now: () => clock.now });
  return { db, engine, clock };
}

export const request = (changes: Partial<BookRequest> = {}): BookRequest => ({
  serviceId: "flat",
  startsAt: at(600),
  customerName: "Dana Whitlock",
  customerEmail: "dana@example.com",
  bike: "Green commuter",
  note: "",
  ...changes,
});

export function mustBook(engine: Engine, changes: Partial<BookRequest> = {}) {
  const result = engine.book(request(changes));
  if (!result.ok) throw new Error(`Refused: ${result.reason}`);
  return result;
}
