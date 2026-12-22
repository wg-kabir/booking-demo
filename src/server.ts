import { mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { serve } from "@hono/node-server";
import { serveStatic } from "@hono/node-server/serve-static";
import { Hono } from "hono";
import { createApp } from "./app.tsx";
import { createEngine } from "./engine/engine.ts";
import { openDatabase } from "./engine/open.ts";
import { seedDemo, seedShop } from "./engine/seed.ts";

const demo = process.env.DEMO === "1";
const ownerPassword = process.env.OWNER_PASSWORD || null;
if (!demo && !ownerPassword) {
  console.error("Set OWNER_PASSWORD to start the shop, or run `npm run demo` to look around.");
  process.exit(1);
}

const file = process.env.DATABASE_FILE ?? "data/shop.db";
if (!process.env.DATABASE_FILE) mkdirSync("data", { recursive: true });
const db = openDatabase(file);
const engine = createEngine(db);
seedShop(db);
if (demo) seedDemo(db, engine);

const app = new Hono();
app.use(
  "/assets/*",
  serveStatic({
    root: fileURLToPath(new URL(".", import.meta.url)),
    onFound: (_path, c) => c.header("Cache-Control", "no-cache"),
  }),
);
app.route("/", createApp({ engine, demo, ownerPassword }));

const port = Number(process.env.PORT ?? 4321);
serve({ fetch: app.fetch, port, hostname: process.env.HOST ?? "127.0.0.1" }, () => {
  console.log(`\n  Customer side  http://localhost:${port}`);
  console.log(`  Owner side     http://localhost:${port}/owner`);
  if (demo) console.log(`  Double-booking http://localhost:${port}/proof`);
  console.log("");
});
