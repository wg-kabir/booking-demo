# Definition of done

Written before the first line of code. A part is done when every line that applies to it is true,
and "it looks right" doesn't count as evidence for any of them.

## The promise
- [ ] Many separate processes booking one slot at the same moment: exactly one succeeds.
- [ ] The same is true for overlapping slots that start at different times.
- [ ] The same is true over HTTP, against the running app.
- [ ] A row written straight into the database, bypassing the app, is refused too.
- [ ] A control test removes the database rule and shows the same race then double-books. A test
      that can't fail proves nothing.

## Time
- [ ] The day clocks go forward, the day they go back, and an ordinary day all give the right slots.
- [ ] A 9:00 opening is 9:00 on the wall on both sides of a clock change.
- [ ] A repeated hour shows which one it is.
- [ ] Results don't depend on the time zone of the machine.

## Customer side
- [ ] Choose a service, see free times, book, see a confirmation, cancel from the private link.
- [ ] If someone else takes the slot first, the page says so, keeps what was typed, and offers other times.
- [ ] The private link can't be guessed, and the database doesn't store it.

## Owner side
- [ ] See a day and a week, block time, set opening hours, cancel a booking.
- [ ] Nothing the owner does removes a customer's booking without saying so first.
- [ ] Outside demo mode, the app won't start without an owner password.

## Every page
- [ ] Usable at 375 px and 1280 px with no sideways scrolling.
- [ ] Usable by keyboard alone, in an order that makes sense.
- [ ] Usable with JavaScript off.
- [ ] Text contrast is at least 4.5 to 1.
- [ ] Empty, full, closed and error states are designed, not left over.

## The whole
- [ ] `npm run check` passes: types, lint, tests, build.
- [ ] A fresh clone runs with one command, with no keys and no accounts.
- [ ] The README says what the app doesn't do.
