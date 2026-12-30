// 물품 이동 명세서 양식(A4 한 장에 8장) 만들기 → web/public/move-slip.pdf
// 양식을 고친 뒤 `node tools/move-slip.mjs` 로 다시 만들어요(Playwright 필요).
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const { chromium } = createRequire(import.meta.url)('playwright');
const font = (w) =>
  'data:font/otf;base64,' +
  readFileSync(path.join(root, 'node_modules/pretendard/dist/public/static/Pretendard-' + w + '.otf')).toString(
    'base64',
  );
const ROWS = 6;
const slip =
  '<section><header><h1>물품 이동 명세서</h1><p><b>목적지</b><i></i></p></header><table><colgroup><col class="br"><col><col class="q"></colgroup><tr><th>브랜드명</th><th>상품명</th><th>수량</th></tr>' +
  '<tr><td></td><td></td><td></td></tr>'.repeat(ROWS) +
  '</table></section>';
const html = `<!doctype html><html lang="ko"><meta charset="utf-8"><title>물품 이동 명세서</title><style>
@font-face{font-family:P;src:url("${font('Regular')}");font-weight:400}
@font-face{font-family:P;src:url("${font('SemiBold')}");font-weight:600}
@font-face{font-family:P;src:url("${font('Bold')}");font-weight:700}
@page{size:210mm 297mm;margin:0}
*{box-sizing:border-box;margin:0;padding:0}
body{font-family:P;color:#111;width:210mm;height:297mm;display:grid;grid-template:repeat(4,74.25mm)/repeat(2,105mm);overflow:hidden}
section{padding:6mm 6.5mm 5mm;border:0 dashed #aaa;border-width:0 .2mm .2mm 0}
section:nth-child(2n){border-right:0}
section:nth-child(n+7){border-bottom:0}
header{display:flex;align-items:flex-end;gap:5mm;height:9mm;margin-bottom:2.6mm}
h1{font-size:12.5pt;font-weight:700;letter-spacing:-.02em;line-height:1;white-space:nowrap;padding-bottom:1.2mm}
header p{flex:1;display:flex;align-items:flex-end;gap:2mm;border-bottom:.3mm solid #111;height:100%;padding-bottom:1.2mm;line-height:1}
header b{font-size:8.5pt;font-weight:600}
table{width:100%;border-collapse:collapse;table-layout:fixed}
.br{width:27mm}.q{width:14mm}
th,td{border:.2mm solid #555}
th{height:6mm;font-size:8.5pt;font-weight:600;background:#f0f0f0}
td{height:7.4mm}
</style><body>${slip.repeat(8)}</body></html>`;
const b = await chromium.launch();
const p = await b.newPage();
await p.setContent(html);
await p.evaluate(() => document.fonts.ready);
await p.pdf({ path: path.join(root, 'web/public/move-slip.pdf'), preferCSSPageSize: true, printBackground: true });
await b.close();
console.log('만들었어요: web/public/move-slip.pdf');
