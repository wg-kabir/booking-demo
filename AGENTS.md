# Rules for agents working in this repo

This is a booking page for an invented bike repair shop, Quarter Turn. Read this file, then
[docs/definition-of-done.md](docs/definition-of-done.md), then the brief you were given.

## The promise

**A quarter-hour on the repair stand can be held once.** The database enforces it. Code may explain
a refusal nicely; code is never the reason the refusal happens. If your change would let a double
booking through when every `if` in the app is deleted, the change is wrong.

## Who owns what

One writer per folder. If you need a change in a folder you don't own, say so in your report and
carry on with what you have. Don't edit it.

| Part | Folder | Tests |
|---|---|---|
| Shared contract, time, layout, base styles | `src/contract.ts`, `src/time.ts`, `src/ui/` | `test/shared/` |
| Booking engine and database | `src/engine/` | `test/engine/` |
| Customer pages | `src/customer/` | `test/customer/` |
| Owner pages | `src/owner/` | `test/owner/` |
| Wiring, scripts, race page | `src/app.tsx`, `src/server.ts`, `src/config.ts`, `src/proof/`, `scripts/` | `test/app/` |

`src/contract.ts` is the agreement between the parts. Pages talk to the `Engine` interface and
nothing else: no SQL outside `src/engine/`.

## Time

- Stored time is a whole number of seconds since 1970, UTC. Name it `startsAt` or `endsAt`.
- A calendar day is a `YYYY-MM-DD` string in the shop's time zone.
- Convert between the two only through `src/time.ts`. No `Date` getters, no `toLocaleString`
  without a zone, no "add 86,400 seconds to get tomorrow".
- Never read the clock directly in the engine. It is passed in, so tests can set it.

## Code

- TypeScript, strict. Imports end in `.ts` or `.tsx`. Only syntax Node can strip: no enums, no
  parameter properties, no namespaces.
- Expected refusals are return values (`{ ok: false, reason }`). Throw only for bugs.
- Every page works with JavaScript turned off. Scripts may improve a page, never carry it.
- Every control is a real link, button or form field, reachable by keyboard, with a visible focus ring.
- No new dependency without asking. No network calls, analytics or paid services.
- Comments say why. If a comment says what, rename something instead.

## Working

- Run only the tests you wrote. The full check is run by the lead, one at a time.
- Don't commit. Leave the work in the folder and report.
- Report what you didn't do and what you doubt before what you finished. A known gap is useful. A
  gap found later isn't.
- Sample people are invented, with `example.com` addresses and `555-01xx` numbers.
