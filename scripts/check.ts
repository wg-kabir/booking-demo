// The one command that decides whether the work is done. Stops at the first failure.
import { spawnSync } from "node:child_process";

// The clock tests run again as if this machine were on the far side of the date line, because the
// shop's times must not depend on where the computer is.
const clock = ["test", "--", "test/shared", "test/engine/slots.test.ts"];
const steps: [name: string, npmArgs: string[], env?: Record<string, string>][] = [
  ["types", ["types"]],
  ["lint", ["lint"]],
  ["test", ["test"]],
  ["test, from another time zone", clock, { TZ: "Pacific/Auckland" }],
  ["build", ["build"]],
];

for (const [step, npmArgs, env] of steps) {
  const started = performance.now();
  console.log(`\n── ${step}`);
  const { status } = spawnSync("npm", ["run", "--silent", ...npmArgs], {
    stdio: "inherit",
    env: { ...process.env, ...env },
  });
  if (status !== 0) {
    console.error(`\n✗ ${step} failed. Later steps were not run.`);
    process.exit(1);
  }
  console.log(`✓ ${step} (${((performance.now() - started) / 1000).toFixed(1)}s)`);
}
console.log("\n✓ All checks passed.");
