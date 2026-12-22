// The one command that decides whether the work is done. Stops at the first failure.
import { spawnSync } from "node:child_process";

for (const step of ["types", "lint", "test", "build"]) {
  const started = performance.now();
  console.log(`\n── ${step}`);
  const { status } = spawnSync("npm", ["run", "--silent", step], { stdio: "inherit" });
  if (status !== 0) {
    console.error(`\n✗ ${step} failed. Later steps were not run.`);
    process.exit(1);
  }
  console.log(`✓ ${step} (${((performance.now() - started) / 1000).toFixed(1)}s)`);
}
console.log("\n✓ All checks passed.");
