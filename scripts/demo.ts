// Builds the app, fills it with sample bookings around today, and starts it.
import { rm } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { buildAll } from "./build.ts";

const data = fileURLToPath(new URL("../data", import.meta.url));
if (process.argv.includes("--reset")) await rm(data, { recursive: true, force: true });

await buildAll();
process.env.DEMO = "1";
const server: string = "../dist/server.js";
await import(server);
