import { cp, mkdir, rm, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outDir = path.join(root, 'www');
const entries = ['index.html', 'css', 'js', 'Asset', 'vendor', 'fonts'];

async function ensureExists(relativePath) {
  const absolutePath = path.join(root, relativePath);
  await stat(absolutePath);
  return absolutePath;
}

await rm(outDir, { recursive: true, force: true });
await mkdir(outDir, { recursive: true });

for (const entry of entries) {
  const from = await ensureExists(entry);
  const to = path.join(outDir, entry);
  await cp(from, to, { recursive: true });
}

console.log(`Capacitor web assets copied to ${path.relative(root, outDir)}`);
