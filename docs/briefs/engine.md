# Brief: booking engine

Read `AGENTS.md`, `docs/definition-of-done.md`, `src/contract.ts`, `src/time.ts` and
`src/engine/schema.sql`. The last three are settled. If one is wrong, report it; don't work around it.

**You own** `src/engine/` (except `schema.sql`) and `test/engine/`.

## Build

`src/engine/open.ts`: `openDatabase(file: string): DatabaseSync` using `node:sqlite`. WAL, foreign
keys on, a busy timeout of at least 5 seconds, `synchronous = NORMAL`, and `recursive_triggers` on
(without it, `INSERT OR REPLACE` could remove a row and skip the delete triggers). Then run
`schema.sql`, found beside the module with `import.meta.url` so it works from `src/` and `dist/`.
Several processes may open a new file at the same moment.

`src/engine/engine.ts`: `createEngine(db, options?: { now?: () => number }): Engine`, where `now`
returns seconds. Every method in the contract.

- `book` validates, checks the slot is one the shop offers (opening hours, slot step, notice,
  horizon), then **just inserts**. Do not look for clashes first. The primary key decides, and its
  refusal becomes `"taken"`. Any other database error is a bug: let it throw. Match the error on
  `held_quarters.quarter`, which both the key and its guard trigger mention, not on "constraint" in general, or a duplicate reference will be
  reported to a customer as a taken slot.
- If a slot isn't offered any more, say `"not_offered"`; if it's offered but held, `"taken"`.
- Writes run in `BEGIN IMMEDIATE` transactions. The check and the insert share one.
- Private tokens: 32 random bytes, base64url. Store only a SHA-256 hash. Sessions the same, 12 hours.
- References: `QT-` and four characters, without 0, O, 1, I or L. Retry on a duplicate.
- Trim input. Name 1 to 80 characters, bike up to 80, note up to 500, email plausible and up to
  254. Refuse line breaks in name, email and bike, since they reach an email.
- A slot must fit whole inside one open span. Step from opening time in real elapsed minutes.
- `block` works inside or outside opening hours. A block over a booking changes nothing and says what
  is in the way. Refuse times that aren't on quarter-hours or that end before they start. On a
  day the clocks change, a block can come out empty: refuse that too.
- `setHours` refuses overlapping spans, and lists upcoming bookings on that weekday now outside.
- Emails (confirmation, both kinds of cancellation) are rows in `outbox`. Plain, short and warm.
  The confirmation includes the private link, `<origin>/b/<token>`.

`src/engine/seed.ts`: `seedShop(db)` writes the shop, services and hours if there are none.
`seedDemo(db, engine)` adds sample bookings if there are none, from yesterday to three weeks
ahead, so that both "today" and next week look like a busy real shop at whatever hour it is run:
some days nearly full, one nearly empty, a couple of blocks ("Parts delivery"), two cancellations.
It must give the same shape each run (no `Math.random`), and insert directly where the engine's
notice rule would refuse. No confirmation emails except for a handful, so the outbox isn't empty.

The shop is Quarter Turn, `America/Chicago`, Unit 3, Canal Row, 555-0142; slot every 30 minutes, 60
minutes' notice, 42 days ahead, cancel up to 120 minutes before. Tuesday to Friday 9:00 to 17:30,
Saturday 10:00 to 15:00, closed Sunday and Monday. Six services, using every `part` at least once,
30 to 120 minutes, $18 to $140; keep ids `flat`, `brakes` and `tune-up` from
`test/fake-engine.ts`. American spelling in anything people read ("tire"), though the `part`
id is `tyre`.

## Prove

- `race.test.ts`, on a real file in a temp folder, with separate **processes** (a worker script
  started by `child_process`, plain Node, no loader). They open the database, report ready, and wait
  for one shared start signal, so they really collide. At least 8 processes, 25 attempts each:
  1. everyone wants the same slot: one success, the rest `"taken"`, one row, the right quarters held;
  2. everyone wants a different start that overlaps the same hour: no quarter held twice, and the
     winners don't overlap;
  3. bookings race the owner blocking the same time: one side wins, never both;
  4. **control**: in a copy of the database whose `held_quarters` has no
     primary key and no `held_time_is_not_taken_over` trigger, race 1 books
     the slot many times over. This shows the race is real.
- `promise.test.ts`: raw SQL can't double-book, move, revive or delete a booking, free its time, or
  get in through `INSERT OR REPLACE` or `INSERT OR IGNORE`.
- `slots.test.ts`: ordinary day, spring and autumn change (including a shop open across 2 AM),
  lunch break, notice, horizon, a job longer than the time left, today's past slots.
- `engine.test.ts`: the rest, including a few thousand seeded pseudo-random bookings, cancels and
  blocks, checking after each batch that held time equals exactly what active bookings and blocks say.
- Total under 20 seconds. Clean up temp files and child processes, also on failure.
