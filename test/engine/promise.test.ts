import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { beforeEach, describe, expect, it } from "vitest";
import { at, mustBook, newShop, today } from "./helpers.ts";

// Everything here goes around the engine, straight at the database.
let db: DatabaseSync;
let id = 0;
let cancelledId = 0;

beforeEach(() => {
  const shop = newShop();
  db = shop.db;
  id = mustBook(shop.engine).booking.id;
  const gone = mustBook(shop.engine, { startsAt: at(720) });
  cancelledId = gone.booking.id;
  shop.engine.cancelByToken(gone.token);
  shop.engine.block({ day: today, fromMinute: 840, toMinute: 900, reason: "Parts delivery" });
});

const everything = () =>
  ["bookings", "blocks", "held_quarters"].map((table) =>
    db.prepare(`SELECT * FROM ${table} ORDER BY 1`).all(),
  );

function refuses(sql: string, why: RegExp): void {
  const before = everything();
  expect(() => db.exec(sql)).toThrow(why);
  expect(everything()).toEqual(before);
}

const booking = (verb: string, startsAt: number, extra: Record<string, string | number> = {}) => {
  const row = {
    reference: "'QT-RAWW'",
    token_hash: "'raw'",
    service_id: "'flat'",
    service_name: "'Flat fix'",
    price_cents: 0,
    starts_at: startsAt,
    quarters: 2,
    customer_name: "'Raw'",
    customer_email: "'raw@example.com'",
    bike: "''",
    note: "''",
    created_at: 0,
    ...extra,
  };
  return `${verb} INTO bookings (${Object.keys(row)}) VALUES (${Object.values(row)})`;
};

const held = /held_quarters\.quarter/;

describe("raw SQL can't", () => {
  it.each(["INSERT", "INSERT OR REPLACE", "INSERT OR IGNORE"])("double-book with %s", (verb) => {
    refuses(booking(verb, at(600)), held);
    refuses(booking(verb, at(615)), held);
    refuses(booking(verb, at(840)), held);
    refuses(`${verb} INTO blocks (starts_at, quarters, reason) VALUES (${at(585)}, 2, '')`, held);
    refuses(`${verb} INTO held_quarters (quarter, block_id) VALUES (${at(600)}, 1)`, held);
  });

  it("replace a booking with another", () => {
    // Off is how most other programs open a database, and it silences the triggers on delete.
    for (const setting of ["ON", "OFF"]) {
      db.exec(`PRAGMA recursive_triggers = ${setting}; PRAGMA foreign_keys = ${setting}`);
      const [{ reference }] = db.prepare("SELECT reference FROM bookings").all() as [
        { reference: string },
      ];
      refuses(booking("INSERT OR REPLACE", at(660), { id }), /already exists/);
      refuses(booking("INSERT OR REPLACE", at(660), { reference: `'${reference}'` }), /reference/);
      refuses(
        `UPDATE OR REPLACE bookings SET reference = '${reference}' WHERE id = ${cancelledId}`,
        /cannot move/,
      );
    }
  });

  it("save a booking that holds no time", () => {
    db.exec("DELETE FROM steps");
    refuses(booking("INSERT", at(600)), /hold all of its time/);
    refuses(booking("INSERT", at(660)), /hold all of its time/);
    refuses(
      `INSERT INTO blocks (starts_at, quarters, reason) VALUES (${at(660)}, 1, '')`,
      /hold all of its time/,
    );
  });

  it("move a booking, or a block, or held time", () => {
    refuses(`UPDATE bookings SET starts_at = ${at(660)} WHERE id = ${id}`, /cannot move/);
    refuses(`UPDATE bookings SET quarters = 1 WHERE id = ${id}`, /cannot move/);
    refuses(`UPDATE OR REPLACE bookings SET id = 99 WHERE id = ${id}`, /cannot move/);
    refuses(`UPDATE blocks SET starts_at = ${at(960)}`, /cannot move/);
    refuses(`UPDATE held_quarters SET quarter = ${at(960)}`, /cannot be edited/);
  });

  it("bring a cancelled booking back", () => {
    refuses(
      `UPDATE bookings SET status = 'booked', cancelled_by = NULL WHERE id = ${cancelledId}`,
      /cannot come back/,
    );
  });

  it("delete a booking", () => {
    refuses(`DELETE FROM bookings WHERE id = ${id}`, /never deleted/);
    refuses(`DELETE FROM bookings WHERE id = ${cancelledId}`, /never deleted/);
  });

  it("free a booking's time while it stands", () => {
    refuses(`DELETE FROM held_quarters WHERE booking_id = ${id}`, /belongs to a booking/);
  });

  it("free a block's time while it stands", () => {
    refuses("DELETE FROM held_quarters WHERE block_id IS NOT NULL", /belongs to a block/);
  });
});

it("never gives a new block an old one's number", () => {
  const add = `INSERT INTO blocks (starts_at, quarters, reason) VALUES (${at(960)}, 1, '')`;
  const { lastInsertRowid: old } = db.prepare(add).run();
  db.exec(`DELETE FROM blocks WHERE id = ${old}`);
  expect(db.prepare(add).run().lastInsertRowid).toBeGreaterThan(Number(old));
});

it("refuses a double booking from a connection with SQLite's usual settings", () => {
  const folder = mkdtempSync(join(tmpdir(), "promise-"));
  try {
    const file = join(folder, "shop.db");
    const engineSide = newShop(file);
    mustBook(engineSide.engine);
    engineSide.db.close();

    const plain = new DatabaseSync(file, { enableForeignKeyConstraints: false });
    plain.exec("PRAGMA recursive_triggers = OFF");
    expect(() => plain.exec(booking("INSERT OR REPLACE", at(600)))).toThrow(held);
    plain.close();
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
});
