import { copyFile, mkdir } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const outDir = join(root, "public");

await mkdir(outDir, { recursive: true });
await copyFile(join(root, "index.html"), join(outDir, "index.html"));
