# Quarter Turn

A booking page for a small repair shop. Customers pick a job, see the times that are really free, and
book one without an account. The owner sees the day, blocks out time and sets the hours. The shop is
invented; the app works.

**The promise: a slot can't be booked twice.** Not by two people tapping at the same second, not by
two copies of the app, not by a script that skips the app and writes to the database.

![The front page: a bike in a repair stand beside a list of repairs and prices](docs/images/home.png)

## Try it

You need [Node](https://nodejs.org) 22.18 or newer. There are no keys, accounts or paid services.

```bash
npm install && npm run demo
```

Then open:

- <http://localhost:4321>, the customer side
- <http://localhost:4321/owner>, the owner side, open without a password in the demo
- <http://localhost:4321/proof>, a button that sends fifty bookings at one slot

It comes with a few weeks of sample bookings around today's date. `npm run demo:reset` puts them back.
Email isn't sent: it's written to a page on the owner side so you can read it.

| Times | Someone else got it first | The owner's day |
|---|---|---|
| ![Free times for a day](docs/images/times-phone.png) | ![The page offers other times](docs/images/taken-phone.png) | ![The day as a ruler](docs/images/owner-day-phone.png) |

## How a slot stays booked once

Most double bookings come from the same mistake: look for a free slot, then book it. Two people can
look at the same moment, and both see it free.

Here the repair stand's time is stored in quarter-hours, one row for each quarter-hour that is taken,
and the start of the quarter-hour is the primary key. A 45-minute job is three rows. A second booking
that needs any of those three is refused by the database, whole. The app doesn't check first. It asks,
and explains a "no" kindly: it keeps what you typed and offers the nearest times.

The rows are written by triggers in [`schema.sql`](src/engine/schema.sql), so there's no way to save a
booking and forget to hold its time. Time the owner blocks goes in the same table, so a booking and a block
can't overlap either.

### The test

```bash
npm run race
```

Eight separate programs open the same database, wait for one signal, and try 25 times each. One run printed:

| Race | Result |
|---|---|
| 200 tries at one slot | 1 booked, 199 told it was taken |
| 200 tries at slots that overlap each other | 2 booked, side by side; 198 told it was taken |
| Customers against the owner blocking the same times | Every time went to one side, never both |
| **Control:** the first race, with the database rule removed | 200 bookings of the same slot |

The control matters most. It shows that the race is real, and that the rule is what stops it.
[Another test](test/engine/promise.test.ts) attacks the database directly, with every way we found to slip a booking past it.

![The race page: fifty riders asked for one slot, and one got it](docs/images/race.png)

## Clock changes

Twice a year a day is 23 or 25 hours long. Opening hours are kept as what the clock on the shop's wall says,
bookings as exact moments, and one small file, [`time.ts`](src/time.ts), converts between them. The tests cover both
changes, a shop open through the skipped hour, and the hour that happens twice. They also
run a second time as if the computer were on the other side of the world.

## How it was built

By several AI agents working at the same time, with one leading. The order was the method:

1. [Rules for agents](AGENTS.md) and a [definition of done](docs/definition-of-done.md), before any code.
2. The parts everything meets at: the [contract](src/contract.ts), the database schema, the time module,
   the look, and a stand-in engine so nobody had to wait.
3. Three builders in parallel, each with its own folder and a [written brief](docs/briefs): booking engine,
   customer side, owner side.
4. The lead agent reviewed the parts, joined them, ran every check, and used the app at phone and desktop width.

The briefs said to report a fault in the shared parts, not work around it. That paid off: the engine builder
found three ways to get past the first version of the database rule. Each one is closed, and has a test.

`npm run check` decides whether it's done: types, lint, tests, clock tests again from another time zone, build.

## Running it for a real shop

```bash
npm run build && OWNER_PASSWORD='choose a long one' npm start
```

Without a password it refuses to start. `PORT`, `HOST` and `DATABASE_FILE` can be set too. Everything is in one
SQLite file, so a backup is a copy made with `sqlite3 data/shop.db ".backup copy.db"`.

What it doesn't do yet, and a real shop would want:

- **Send email.** Messages go to a local page. A provider would plug in where the outbox is written.
- **Slow down strangers.** The owner's sign-in locks after five wrong tries, but nothing limits how many bookings
  one person can make.
- **Take payment**, or have more than one stand or mechanic.
- **Edit services and prices on screen.** They're in the database, set by [`seed.ts`](src/engine/seed.ts).
- **HTTPS.** Put it behind something that provides it.

## Built with

TypeScript, [Hono](https://hono.dev), SQLite as it comes with Node, and plain CSS. Pages are made on the server and work with
JavaScript off. The typeface is [Archivo](https://github.com/Omnibus-Type/Archivo), under the Open Font License.

[MIT license](LICENSE)
