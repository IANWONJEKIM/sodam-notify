/* 화면 검사용 앱: 배포할 때와 똑같이 빌드하되 에뮬레이터에 붙게(--mode emu) → 작은 서버로 열어요
   주소도 배포와 같은 모양: /app/ = 앱 · /config.js = 저장소 맨 위 파일 */
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { createHash } from 'node:crypto';
import { build } from 'vite';

const ROOT = path.resolve(import.meta.dirname, '../..'),
  OUT = path.join(ROOT, 'dist/ui'),
  TYPES = { js: 'text/javascript', css: 'text/css', html: 'text/html', json: 'application/json', svg: 'image/svg+xml' };
/* 관리자 PIN 은 해시만 저장소에 있어요 → 검사용 앱에서만 0000 으로 바꿔 끼워요 */
export const PIN = '0000';

export async function makeSite() {
  await build({ mode: 'emu', logLevel: 'error', build: { outDir: OUT, emptyOutDir: true, minify: false } });
  const src = fs.readFileSync(path.join(ROOT, 'web/src/admintab.js'), 'utf8'),
    real = src.match(/PIN_H = '([0-9a-f]{64})'/)[1],
    fake = createHash('sha256')
      .update('sodam-admin:' + PIN)
      .digest('hex');
  let n = 0;
  for (const f of fs.readdirSync(OUT + '/assets').filter((x) => x.endsWith('.js'))) {
    const p = path.join(OUT, 'assets', f),
      t = fs.readFileSync(p, 'utf8');
    if (!t.includes(real)) continue;
    fs.writeFileSync(p, t.replaceAll(real, fake));
    n++;
  }
  if (!n) throw new Error('관리자 PIN 자리를 찾지 못했어요 (admintab.js PIN_H)');
}
export function serve(port) {
  const s = http.createServer((q, r) => {
    const u = decodeURIComponent(q.url.split('?')[0]),
      f =
        u === '/config.js'
          ? path.join(ROOT, 'config.js')
          : path.join(OUT, u.replace(/^\/app/, '').replace(/\/$/, '/index.html'));
    if ((!f.startsWith(OUT + path.sep) && u !== '/config.js') || !fs.existsSync(f)) return r.writeHead(404).end();
    r.writeHead(200, { 'Content-Type': TYPES[f.split('.').pop()] || 'application/octet-stream' });
    fs.createReadStream(f).pipe(r);
  });
  return new Promise((ok, no) => s.on('error', no).listen(port, '127.0.0.1', () => ok(s)));
}
