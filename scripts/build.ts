import { copyFile, mkdir, rm } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const root = fileURLToPath(new URL("..", import.meta.url));

export async function buildAll(): Promise<void> {
  await rm(`${root}dist`, { recursive: true, force: true });
  await mkdir(`${root}dist`, { recursive: true });
  await Promise.all([
    build({
      absWorkingDir: root,
      entryPoints: ["src/server.ts"],
      outfile: "dist/server.js",
      bundle: true,
      platform: "node",
      format: "esm",
      target: "node22",
      packages: "external",
      jsx: "automatic",
      jsxImportSource: "hono/jsx",
      logLevel: "warning",
    }),
    build({
      absWorkingDir: root,
      entryPoints: {
        site: "src/ui/site.css",
        customer: "src/customer/customer.client.ts",
        owner: "src/owner/owner.client.ts",
        proof: "src/proof/proof.client.ts",
      },
      outdir: "dist/assets",
      bundle: true,
      minify: true,
      platform: "browser",
      format: "esm",
      target: "es2022",
      loader: { ".woff2": "file" },
      assetNames: "[name]",
      logLevel: "warning",
    }),
    copyFile(`${root}src/engine/schema.sql`, `${root}dist/schema.sql`),
    mkdir(`${root}dist/assets`, { recursive: true }).then(() =>
      copyFile(`${root}src/ui/icon.svg`, `${root}dist/assets/icon.svg`),
    ),
  ]);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await buildAll();
