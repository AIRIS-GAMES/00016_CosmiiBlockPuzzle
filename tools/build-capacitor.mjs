import { cp, mkdir, rm, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outDir = path.join(root, 'www');
// Asset/ はアプリで実際に読む物だけ入れる。
// 1024px の元画像（Asset/*.png, Asset/cosmii/）とiOS用の素材（Asset/ios/）は
// 書き出し用なので、アプリには入れない（入れると約12MB重くなる）。
const entries = [
  'index.html', 'css', 'js', 'vendor', 'fonts',
  'Asset/opt', 'Asset/games', 'Asset/icons', 'Asset/BGM.mp3',
];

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
  await mkdir(path.dirname(to), { recursive: true });
  await cp(from, to, { recursive: true });
}

console.log(`Capacitor web assets copied to ${path.relative(root, outDir)}`);
