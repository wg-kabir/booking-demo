-- One repair stand. Time on it is handed out in quarter-hours, and `held_quarters` has one row for
-- each quarter-hour that is taken. Its primary key is the promise: a quarter-hour can't have two
-- rows, so it can't have two bookings. Triggers fill the table in, so there is no way to write a
-- booking that skips it, from this app or from anything else that opens the file.

CREATE TABLE IF NOT EXISTS shop (
  id                    INTEGER PRIMARY KEY CHECK (id = 1),
  name                  TEXT NOT NULL,
  time_zone             TEXT NOT NULL,
  slot_every_minutes    INTEGER NOT NULL CHECK (slot_every_minutes > 0 AND slot_every_minutes % 15 = 0),
  min_notice_minutes    INTEGER NOT NULL CHECK (min_notice_minutes >= 0),
  horizon_days          INTEGER NOT NULL CHECK (horizon_days > 0),
  cancel_notice_minutes INTEGER NOT NULL CHECK (cancel_notice_minutes >= 0),
  phone                 TEXT NOT NULL,
  address               TEXT NOT NULL
) STRICT;

CREATE TABLE IF NOT EXISTS services (
  id          TEXT PRIMARY KEY,
  name        TEXT NOT NULL,
  blurb       TEXT NOT NULL,
  minutes     INTEGER NOT NULL CHECK (minutes > 0 AND minutes % 15 = 0),
  price_cents INTEGER NOT NULL CHECK (price_cents >= 0),
  part        TEXT NOT NULL CHECK (part IN ('tyre', 'brakes', 'wheel', 'drivetrain', 'whole')),
  position    INTEGER NOT NULL
) STRICT;

-- Wall-clock minutes after midnight. Two rows for a weekday mean a lunch break; none means closed.
CREATE TABLE IF NOT EXISTS opening_hours (
  weekday       INTEGER NOT NULL CHECK (weekday BETWEEN 1 AND 7),
  opens_minute  INTEGER NOT NULL CHECK (opens_minute BETWEEN 0 AND 1425 AND opens_minute % 15 = 0),
  closes_minute INTEGER NOT NULL CHECK (closes_minute BETWEEN 15 AND 1440 AND closes_minute % 15 = 0),
  PRIMARY KEY (weekday, opens_minute),
  CHECK (closes_minute > opens_minute)
) STRICT;

-- 100 quarter-hours is 25 hours, the longest a day gets.
CREATE TABLE IF NOT EXISTS bookings (
  id             INTEGER PRIMARY KEY,
  reference      TEXT NOT NULL UNIQUE,
  token_hash     TEXT NOT NULL UNIQUE,
  service_id     TEXT NOT NULL REFERENCES services (id),
  service_name   TEXT NOT NULL,
  price_cents    INTEGER NOT NULL,
  starts_at      INTEGER NOT NULL CHECK (starts_at % 900 = 0),
  quarters       INTEGER NOT NULL CHECK (quarters BETWEEN 1 AND 100),
  customer_name  TEXT NOT NULL,
  customer_email TEXT NOT NULL,
  bike           TEXT NOT NULL,
  note           TEXT NOT NULL,
  status         TEXT NOT NULL DEFAULT 'booked' CHECK (status IN ('booked', 'cancelled')),
  cancelled_by   TEXT CHECK (cancelled_by IN ('customer', 'owner')),
  created_at     INTEGER NOT NULL,
  CHECK ((status = 'cancelled') = (cancelled_by IS NOT NULL))
) STRICT;
CREATE INDEX IF NOT EXISTS bookings_by_start ON bookings (starts_at);

-- AUTOINCREMENT, so an old "free it" button can't reach a newer block that got the same number.
CREATE TABLE IF NOT EXISTS blocks (
  id        INTEGER PRIMARY KEY AUTOINCREMENT,
  starts_at INTEGER NOT NULL CHECK (starts_at % 900 = 0),
  quarters  INTEGER NOT NULL CHECK (quarters BETWEEN 1 AND 100),
  reason    TEXT NOT NULL
) STRICT;
CREATE INDEX IF NOT EXISTS blocks_by_start ON blocks (starts_at);

CREATE TABLE IF NOT EXISTS held_quarters (
  quarter    INTEGER PRIMARY KEY CHECK (quarter % 900 = 0), -- the instant it starts
  booking_id INTEGER REFERENCES bookings (id),
  block_id   INTEGER REFERENCES blocks (id),
  CHECK ((booking_id IS NULL) <> (block_id IS NULL))
) STRICT;
CREATE INDEX IF NOT EXISTS held_by_booking ON held_quarters (booking_id);
CREATE INDEX IF NOT EXISTS held_by_block ON held_quarters (block_id);

-- 0 to 99. Triggers can't use a recursive query, so the counting is done once, here.
CREATE TABLE IF NOT EXISTS steps (n INTEGER PRIMARY KEY) STRICT;
INSERT OR IGNORE INTO steps
  WITH RECURSIVE counting (n) AS (SELECT 0 UNION ALL SELECT n + 1 FROM counting WHERE n < 99)
  SELECT n FROM counting;

CREATE TRIGGER IF NOT EXISTS booking_holds_its_time AFTER INSERT ON bookings
WHEN NEW.status = 'booked' BEGIN
  INSERT INTO held_quarters (quarter, booking_id)
    SELECT NEW.starts_at + n * 900, NEW.id FROM steps WHERE n < NEW.quarters;
  SELECT RAISE(ABORT, 'a booking must hold all of its time')
    WHERE (SELECT count(*) FROM held_quarters WHERE booking_id = NEW.id) <> NEW.quarters;
END;

CREATE TRIGGER IF NOT EXISTS block_holds_its_time AFTER INSERT ON blocks BEGIN
  INSERT INTO held_quarters (quarter, block_id)
    SELECT NEW.starts_at + n * 900, NEW.id FROM steps WHERE n < NEW.quarters;
  SELECT RAISE(ABORT, 'a block must hold all of its time')
    WHERE (SELECT count(*) FROM held_quarters WHERE block_id = NEW.id) <> NEW.quarters;
END;

CREATE TRIGGER IF NOT EXISTS cancelling_frees_the_time AFTER UPDATE OF status ON bookings
WHEN NEW.status = 'cancelled' BEGIN
  DELETE FROM held_quarters WHERE booking_id = NEW.id;
END;

CREATE TRIGGER IF NOT EXISTS unblocking_frees_the_time AFTER DELETE ON blocks BEGIN
  DELETE FROM held_quarters WHERE block_id = OLD.id;
END;

-- The ways around the promise, closed.
-- `INSERT OR REPLACE` and `INSERT OR IGNORE` pass their "or" down into triggers, where it would
-- quietly win over the primary key. An abort raised here can't be talked out of it.
CREATE TRIGGER IF NOT EXISTS held_time_is_not_taken_over BEFORE INSERT ON held_quarters
WHEN EXISTS (SELECT 1 FROM held_quarters WHERE quarter = NEW.quarter) BEGIN
  SELECT RAISE(ABORT, 'held_quarters.quarter is already held');
END;
CREATE TRIGGER IF NOT EXISTS bookings_are_not_replaced BEFORE INSERT ON bookings BEGIN
  SELECT RAISE(ABORT, 'bookings.reference is already used')
    WHERE EXISTS (SELECT 1 FROM bookings WHERE reference = NEW.reference);
  SELECT RAISE(ABORT, 'that booking already exists')
    WHERE EXISTS (SELECT 1 FROM bookings WHERE id = NEW.id OR token_hash = NEW.token_hash);
END;
CREATE TRIGGER IF NOT EXISTS blocks_are_not_replaced BEFORE INSERT ON blocks
WHEN EXISTS (SELECT 1 FROM blocks WHERE id = NEW.id) BEGIN
  SELECT RAISE(ABORT, 'that block already exists');
END;
CREATE TRIGGER IF NOT EXISTS bookings_do_not_move
BEFORE UPDATE OF id, reference, token_hash, starts_at, quarters ON bookings BEGIN
  SELECT RAISE(ABORT, 'a booking cannot move: cancel it and book again');
END;
CREATE TRIGGER IF NOT EXISTS bookings_stay_cancelled BEFORE UPDATE OF status ON bookings
WHEN OLD.status = 'cancelled' AND NEW.status <> 'cancelled' BEGIN
  SELECT RAISE(ABORT, 'a cancelled booking cannot come back: its time may be gone');
END;
CREATE TRIGGER IF NOT EXISTS bookings_are_kept BEFORE DELETE ON bookings BEGIN
  SELECT RAISE(ABORT, 'bookings are cancelled, never deleted');
END;
CREATE TRIGGER IF NOT EXISTS blocks_do_not_move BEFORE UPDATE ON blocks BEGIN
  SELECT RAISE(ABORT, 'a block cannot move: remove it and add another');
END;
CREATE TRIGGER IF NOT EXISTS held_time_does_not_move BEFORE UPDATE ON held_quarters BEGIN
  SELECT RAISE(ABORT, 'held time cannot be edited');
END;
CREATE TRIGGER IF NOT EXISTS booked_time_is_not_freed BEFORE DELETE ON held_quarters
WHEN EXISTS (SELECT 1 FROM bookings WHERE id = OLD.booking_id AND status = 'booked') BEGIN
  SELECT RAISE(ABORT, 'this time belongs to a booking: cancel the booking instead');
END;
CREATE TRIGGER IF NOT EXISTS blocked_time_is_not_freed BEFORE DELETE ON held_quarters
WHEN EXISTS (SELECT 1 FROM blocks WHERE id = OLD.block_id) BEGIN
  SELECT RAISE(ABORT, 'this time belongs to a block: remove the block instead');
END;

-- Stands in for an email provider. Nothing is sent.
CREATE TABLE IF NOT EXISTS outbox (
  id         INTEGER PRIMARY KEY,
  recipient  TEXT NOT NULL,
  subject    TEXT NOT NULL,
  body       TEXT NOT NULL,
  created_at INTEGER NOT NULL
) STRICT;

CREATE TABLE IF NOT EXISTS owner_sessions (
  token_hash TEXT PRIMARY KEY,
  expires_at INTEGER NOT NULL
) STRICT;
