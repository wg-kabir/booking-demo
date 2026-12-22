// One process in a race. Run by race.test.ts with plain Node.
import { createEngine } from "../../src/engine/engine.ts";
import { openDatabase } from "../../src/engine/open.ts";

export interface Attempt {
  kind: "book" | "block";
  startsAt: number;
  day: string;
  fromMinute: number;
  /** Holds this attempt back a moment, to give the others a head start. */
  lateMs?: number;
}

export interface Job {
  file: string;
  now: number;
  serviceId: string;
  attempts: Attempt[];
  /** Attempt number i waits for startAt + i * roundMs, so the processes meet on every one. */
  roundMs: number;
  openAfterStart: boolean;
}

const job = JSON.parse(process.argv[2] ?? "") as Job;
const connect = () => {
  const engine = createEngine(openDatabase(job.file), { now: () => job.now });
  // The first date sums in a process are slow enough to make it miss the early rounds.
  if (!job.openAfterStart) engine.freeSlots(job.serviceId, job.attempts[0]?.day ?? "");
  return engine;
};
let engine = job.openAfterStart ? undefined : connect();

process.once("message", ({ startAt }: { startAt: number }) => {
  const waitUntil = (time: number) => {
    while (Date.now() < time);
  };
  waitUntil(startAt);
  engine ??= connect();
  const results: string[] = [];
  for (const [index, attempt] of job.attempts.entries()) {
    waitUntil(startAt + index * job.roundMs + (attempt.lateMs ?? 0));
    if (attempt.kind === "book") {
      const result = engine.book({
        serviceId: job.serviceId,
        startsAt: attempt.startsAt,
        customerName: `Racer ${process.pid}`,
        customerEmail: "racer@example.com",
        bike: "",
        note: "",
      });
      results.push(result.ok ? "won" : result.reason);
    } else {
      const result = engine.block({
        day: attempt.day,
        fromMinute: attempt.fromMinute,
        toMinute: attempt.fromMinute + 30,
        reason: "Parts delivery",
      });
      results.push(result.ok ? "won" : result.reason === "in_use" ? "taken" : result.reason);
    }
  }
  process.send?.(results, () => process.disconnect());
});

process.send?.("ready");
