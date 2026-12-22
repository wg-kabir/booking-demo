import { type ChildProcess, fork } from "node:child_process";
import { copyFileSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { addDays } from "../../src/time.ts";
import { at, newShop, today } from "./helpers.ts";
import type { Attempt, Job } from "./race-worker.ts";

const PROCESSES = 8;
const ATTEMPTS = 25;
const worker = fileURLToPath(new URL("./race-worker.ts", import.meta.url));
const children = new Set<ChildProcess>();

let folder = "";
let base = "";

beforeAll(() => {
  folder = mkdtempSync(join(tmpdir(), "race-"));
  base = join(folder, "base.db");
  const { db } = newShop(base);
  db.exec("UPDATE shop SET slot_every_minutes = 15");
  db.close();
});
afterEach(() => {
  for (const child of children) child.kill("SIGKILL");
  children.clear();
});
afterAll(() => rmSync(folder, { recursive: true, force: true }));

function freshCopy(name: string): string {
  const file = join(folder, `${name}.db`);
  copyFileSync(base, file);
  return file;
}

const nextMessage = <T>(child: ChildProcess): Promise<T> =>
  new Promise((resolve, reject) => {
    const died = (code: number | null) => reject(new Error(`A racer died with code ${code}`));
    child.once("exit", died);
    child.once("message", (message) => {
      child.off("exit", died);
      resolve(message as T);
    });
  });

/** Starts the processes, waits until all are ready, then releases them at one instant. */
async function race(
  file: string,
  attempts: (process: number, round: number) => Attempt,
  options: { serviceId?: string; openAfterStart?: boolean; beforeStart?: () => void } = {},
): Promise<string[][]> {
  const racers = Array.from({ length: PROCESSES }, (_, process) => {
    const job: Job = {
      file,
      now: at(480),
      serviceId: options.serviceId ?? "flat",
      attempts: Array.from({ length: ATTEMPTS }, (_, round) => attempts(process, round)),
      roundMs: 25,
      openAfterStart: options.openAfterStart ?? false,
    };
    const child = fork(worker, [JSON.stringify(job)], {
      execArgv: ["--disable-warning=ExperimentalWarning"],
    });
    children.add(child);
    return child;
  });
  await Promise.all(racers.map((child) => nextMessage(child)));
  options.beforeStart?.();
  const results = racers.map((child) => nextMessage<string[]>(child));
  // A racer closing the file locks it briefly, so wait for them to be gone before reading it.
  const gone = racers.map((child) => new Promise((resolve) => child.once("exit", resolve)));
  const startAt = Date.now() + 100;
  for (const child of racers) child.send({ startAt });
  const answers = await Promise.all(results);
  await Promise.all(gone);
  return answers;
}

function read<Row>(file: string, sql: string): Row[] {
  const db = new DatabaseSync(file);
  const rows = db.prepare(sql).all() as unknown as Row[];
  db.close();
  return rows;
}

const slot = (day: string, fromMinute: number, kind: Attempt["kind"] = "book"): Attempt => ({
  kind,
  day,
  fromMinute,
  startsAt: at(fromMinute, day),
});

const count = (results: string[][], wanted: string) =>
  results.flat().filter((result) => result === wanted).length;

const heldTwice = "SELECT quarter FROM held_quarters GROUP BY quarter HAVING COUNT(*) > 1";

describe("many processes at once", () => {
  it("lets exactly one of them have a slot", async () => {
    const file = freshCopy("same");
    const results = await race(file, () => slot(today, 600));

    expect(count(results, "won")).toBe(1);
    expect(count(results, "taken")).toBe(PROCESSES * ATTEMPTS - 1);
    expect(read(file, "SELECT id FROM bookings")).toHaveLength(1);
    expect(read(file, "SELECT quarter FROM held_quarters ORDER BY quarter")).toEqual([
      { quarter: at(600) },
      { quarter: at(615) },
    ]);
    console.log(`same slot: 1 won, ${count(results, "taken")} taken`);
  });

  it("never holds a quarter twice for slots that overlap", async () => {
    const file = freshCopy("overlap");
    // 90 minute jobs starting 10:00 to 11:45: every one of them covers some of 11:00 to 12:00.
    const results = await race(
      file,
      (process, round) => slot(today, 600 + ((process + round) % 8) * 15),
      {
        serviceId: "tune-up",
      },
    );

    const winners = read<{ starts_at: number; quarters: number }>(
      file,
      "SELECT starts_at, quarters FROM bookings ORDER BY starts_at",
    );
    expect(winners.length).toBeGreaterThan(0);
    expect(count(results, "won")).toBe(winners.length);
    expect(count(results, "won") + count(results, "taken")).toBe(PROCESSES * ATTEMPTS);
    for (const [index, next] of winners.slice(1).entries()) {
      const before = winners[index];
      expect(next.starts_at).toBeGreaterThanOrEqual(
        (before?.starts_at ?? 0) + (before?.quarters ?? 0) * 900,
      );
    }
    expect(read(file, "SELECT quarter FROM held_quarters")).toHaveLength(winners.length * 6);
    console.log(`overlapping: ${winners.length} won, ${count(results, "taken")} taken`);
  });

  it("gives each time to a booking or to the owner's block, never both", async () => {
    const file = freshCopy("block");
    // A different half hour each round, half the processes booking it and half blocking it.
    // Blocking takes longer to reach the database, so in every other round the bookings are
    // held back a moment. Otherwise the block rarely gets the chance to win.
    const results = await race(file, (process, round) => {
      const day = addDays(today, 1 + Math.floor(round / 16));
      const kind = process % 2 ? "block" : "book";
      const lateMs = kind === "book" && round % 2 ? 3 : 0;
      return { ...slot(day, 540 + (round % 16) * 30, kind), lateMs };
    });

    for (let round = 0; round < ATTEMPTS; round++) {
      expect(results.filter((mine) => mine[round] === "won")).toHaveLength(1);
      expect(results.filter((mine) => mine[round] === "taken")).toHaveLength(PROCESSES - 1);
    }
    const booked = read(file, "SELECT id FROM bookings").length;
    const blocked = read(file, "SELECT id FROM blocks").length;
    expect(booked + blocked).toBe(ATTEMPTS);
    expect(Math.min(booked, blocked)).toBeGreaterThan(0);
    expect(read(file, "SELECT quarter FROM held_quarters")).toHaveLength(ATTEMPTS * 2);
    console.log(`against blocks: ${booked} rounds went to a booking, ${blocked} to a block`);
  });

  it("control: without the database rule, the same race double-books", async () => {
    const file = freshCopy("control");
    const results = await race(file, () => slot(today, 600), {
      // After the racers have opened the file, since opening would put the trigger back.
      beforeStart: () => {
        const db = new DatabaseSync(file);
        db.exec(`
          DROP TRIGGER held_time_is_not_taken_over;
          DROP TABLE held_quarters;
          CREATE TABLE held_quarters (quarter INTEGER, booking_id INTEGER, block_id INTEGER) STRICT;
        `);
        db.close();
      },
    });

    const booked = read(file, "SELECT id FROM bookings").length;
    expect(booked).toBeGreaterThan(1);
    expect(count(results, "won")).toBe(booked);
    expect(read(file, heldTwice).length).toBeGreaterThan(0);
    // Shows the processes really were taking turns, not running one after another.
    const order = read<{ customer_name: string }>(
      file,
      "SELECT customer_name FROM bookings ORDER BY id",
    );
    const handovers = order.filter(
      (row, index) => index > 0 && row.customer_name !== order[index - 1]?.customer_name,
    ).length;
    expect(handovers).toBeGreaterThan(PROCESSES);
    console.log(
      `control: ${booked} bookings of one slot, ${handovers} handovers between processes`,
    );
  });

  it("can all open a new file at the same moment", async () => {
    const file = join(folder, "new.db");
    // No shop yet, so there is nothing to book: opening is the whole test.
    const results = await race(file, () => slot(today, 600), {
      serviceId: "none",
      openAfterStart: true,
    });
    expect(count(results, "unknown_service")).toBe(PROCESSES * ATTEMPTS);
  });
});
