import { createHash, randomBytes, randomInt } from "node:crypto";
import type { DatabaseSync, SQLInputValue } from "node:sqlite";
import type { Block, Booking, Instant } from "../contract.ts";
import { QUARTER_SECONDS } from "../time.ts";

export const all = <Row>(db: DatabaseSync, sql: string, ...values: SQLInputValue[]): Row[] =>
  db.prepare(sql).all(...values) as unknown as Row[];

export const get = <Row>(
  db: DatabaseSync,
  sql: string,
  ...values: SQLInputValue[]
): Row | undefined => db.prepare(sql).get(...values) as unknown as Row | undefined;

export const run = (db: DatabaseSync, sql: string, ...values: SQLInputValue[]) =>
  db.prepare(sql).run(...values);

/** IMMEDIATE takes the write lock up front, so nothing changes between a check and its write. */
export function transaction<T>(db: DatabaseSync, work: () => T): T {
  db.exec("BEGIN IMMEDIATE");
  try {
    const result = work();
    db.exec("COMMIT");
    return result;
  } catch (error) {
    if (db.isTransaction) db.exec("ROLLBACK");
    throw error;
  }
}

const failedOn = (error: unknown, column: string): boolean =>
  error instanceof Error && error.message.includes(column);

/** Both the primary key and its guard trigger name this column. No other refusal does. */
export const isHeld = (error: unknown): boolean => failedOn(error, "held_quarters.quarter");

export const newToken = (): string => randomBytes(32).toString("base64url");

/** Only the hash is stored, so a copy of the database opens nobody's booking. */
export const hashToken = (token: string): string =>
  createHash("sha256").update(token).digest("hex");

// No 0, O, 1, I or L: these get read aloud over the phone.
const LETTERS = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";
const newReference = (): string =>
  `QT-${Array.from({ length: 4 }, () => LETTERS[randomInt(LETTERS.length)]).join("")}`;

export type NewBooking = Pick<
  Booking,
  | "serviceId"
  | "serviceName"
  | "priceCents"
  | "minutes"
  | "startsAt"
  | "customerName"
  | "customerEmail"
  | "bike"
  | "note"
  | "createdAt"
>;

/** Just inserts. A clash comes back as an error from the database: see `isHeld`. */
export function insertBooking(db: DatabaseSync, booking: NewBooking) {
  const token = newToken();
  for (let attempt = 1; ; attempt++) {
    try {
      const { lastInsertRowid } = run(
        db,
        `INSERT INTO bookings (reference, token_hash, service_id, service_name, price_cents,
           starts_at, quarters, customer_name, customer_email, bike, note, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        newReference(),
        hashToken(token),
        booking.serviceId,
        booking.serviceName,
        booking.priceCents,
        booking.startsAt,
        (booking.minutes * 60) / QUARTER_SECONDS,
        booking.customerName,
        booking.customerEmail,
        booking.bike,
        booking.note,
        booking.createdAt,
      );
      return { id: Number(lastInsertRowid), token };
    } catch (error) {
      if (attempt < 10 && failedOn(error, "bookings.reference")) continue;
      throw error;
    }
  }
}

export function insertBlock(db: DatabaseSync, startsAt: Instant, endsAt: Instant, reason: string) {
  const { lastInsertRowid } = run(
    db,
    "INSERT INTO blocks (starts_at, quarters, reason) VALUES (?, ?, ?)",
    startsAt,
    (endsAt - startsAt) / QUARTER_SECONDS,
    reason,
  );
  return Number(lastInsertRowid);
}

export const BOOKING_COLUMNS = `id, reference, service_id AS serviceId, service_name AS serviceName,
  quarters * 15 AS minutes, price_cents AS priceCents, customer_name AS customerName,
  customer_email AS customerEmail, bike, note, status, cancelled_by AS cancelledBy,
  created_at AS createdAt, starts_at AS startsAt, starts_at + quarters * 900 AS endsAt`;

export const BLOCK_COLUMNS =
  "id, reason, starts_at AS startsAt, starts_at + quarters * 900 AS endsAt";

export const findBooking = (
  db: DatabaseSync,
  where: "id" | "token_hash",
  value: number | string,
): Booking | undefined => {
  const row = get<Booking>(db, `SELECT ${BOOKING_COLUMNS} FROM bookings WHERE ${where} = ?`, value);
  return row && { ...row };
};

/** Active bookings and blocks that touch a stretch of time. */
export const inTheWay = (db: DatabaseSync, startsAt: Instant, endsAt: Instant) => ({
  bookings: all<Booking>(
    db,
    `SELECT ${BOOKING_COLUMNS} FROM bookings
     WHERE status = 'booked' AND starts_at < ? AND starts_at + quarters * 900 > ?
     ORDER BY starts_at`,
    endsAt,
    startsAt,
  ).map((row) => ({ ...row })),
  blocks: all<Block>(
    db,
    `SELECT ${BLOCK_COLUMNS} FROM blocks
     WHERE starts_at < ? AND starts_at + quarters * 900 > ? ORDER BY starts_at`,
    endsAt,
    startsAt,
  ).map((row) => ({ ...row })),
});
