import { createHash, timingSafeEqual } from "node:crypto";
import type { Instant } from "../contract.ts";

const TRIES = 5;
const LOCK_SECONDS = 60;

const hash = (text: string) => createHash("sha256").update(text).digest();

/** Checks the owner's password, and stops listening for a while after a run of wrong ones. */
export function passwordGuard(password: string | null, now: () => Instant) {
  let wrong = 0;
  let lockedUntil = 0;
  return (given: string): "ok" | "wrong" | "locked" => {
    if (now() < lockedUntil) return "locked";
    // Hashing first gives equal lengths, which timingSafeEqual needs, and hides the real length.
    if (password !== null && timingSafeEqual(hash(given), hash(password))) {
      wrong = 0;
      return "ok";
    }
    wrong += 1;
    if (wrong < TRIES) return "wrong";
    wrong = 0;
    lockedUntil = now() + LOCK_SECONDS;
    return "locked";
  };
}
