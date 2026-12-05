/** 依存なしの静的サーバー:  node tools/serve.js [port] */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = Number(process.argv[2]) || 8765;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.map': 'application/json',
  '.json': 'application/json',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
};

http
  .createServer((req, res) => {
    const url = decodeURIComponent((req.url ?? '/').split('?')[0]);

    /*
     * 以前この番号で別プロジェクトを動かしていると、その Service Worker が
     * 残ってページを横取りすることがある（localhost はポートが同じなら同一オリジン）。
     * このURLを一度開くと、そのオリジンの Service Worker と保存データを消す。
     *
     * Clear-Site-Data は localStorage も消すので、通常のレスポンスには付けない。
     * 消えて困るのはハイスコアと中断データなので、明示的に開いたときだけにする。
     */
    if (url === '/reset-sw') {
      res.writeHead(200, {
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'no-store',
        'Clear-Site-Data': '"storage", "cache"',
      });
      res.end(
        '<!doctype html><meta charset="utf-8">' +
          '<title>リセットしました</title>' +
          '<body style="font-family:sans-serif;padding:24px;line-height:1.8">' +
          '<h1>このオリジンを掃除しました</h1>' +
          '<p>残っていた Service Worker とキャッシュ、保存データを削除しました。</p>' +
          '<p><a href="/">ゲームへ戻る</a></p>',
      );
      return;
    }
    const rel = url === '/' ? 'index.html' : url.replace(/^\/+/, '');
    const file = path.join(ROOT, rel);
    if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('not found');
      return;
    }
    res.writeHead(200, {
      'Content-Type': MIME[path.extname(file).toLowerCase()] ?? 'application/octet-stream',
      // 開発中は一切キャッシュさせない（ESモジュールの古い版が残るのを防ぐ）
      'Cache-Control': 'no-store, no-cache, must-revalidate, max-age=0',
      Pragma: 'no-cache',
      Expires: '0',
    });
    fs.createReadStream(file).pipe(res);
  })
  .listen(PORT, () => console.log(`http://localhost:${PORT}`));
