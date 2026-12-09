/* 포스 상품 목록 → 소담 서버로 보낼 짧은 모양 (서버 functions/stockrules.js 의 cleanPush 가 받는 모양)
   한 상품 = {i 상품ID, n 이름, b 바코드, c 카테고리, q 현재 재고|null, p 판매가, m 재고 관리(1|0), t 마지막 변경 시각, s 상태} */
export interface CatalogLike {
  id: number;
  title: string;
  state: string;
  category?: { title?: string } | null;
  price?: {
    barcode?: string | null;
    priceValue?: number;
    isStockable?: boolean;
    stockQuantity?: { remainQuantity: number; lastChangeDateTime: string } | null;
  } | null;
}
export interface PushItem {
  i: number;
  n: string;
  b: string;
  c: string;
  q: number | null;
  p: number;
  m: 0 | 1;
  t: string;
  s: string;
}
export function toItems(list: CatalogLike[]): PushItem[] {
  return (list || [])
    .filter((x) => x && typeof x.id === 'number' && x.state !== 'DELETED')
    .map((x) => {
      const pr = x.price || {};
      const sq = pr.stockQuantity || null;
      return {
        i: x.id,
        n: String(x.title || ''),
        b: String(pr.barcode || ''),
        c: String((x.category && x.category.title) || ''),
        q: pr.isStockable && sq ? Number(sq.remainQuantity) : null,
        p: Number(pr.priceValue || 0),
        m: pr.isStockable ? 1 : 0,
        t: sq ? String(sq.lastChangeDateTime || '') : '',
        s: String(x.state || ''),
      };
    });
}
/* 같은 재고면 다시 안 보내려고 만드는 짧은 지문 (재고·이름·가격만) */
export function sig(items: PushItem[]): string {
  let h = 0;
  const s = items.map((x) => x.i + ':' + x.q + ':' + x.p + ':' + x.m + ':' + x.n).join('|');
  for (let i = 0; i < s.length; i++) h = (Math.imul(31, h) + s.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36) + ':' + items.length;
}

/* 🔍 상품 칸 살펴보기 (원제님 2026-12-09: 포스에 '제조사'가 들어 있는지 확인 → 상품 DB 시트 줄이기)
   모든 상품의 칸 이름(깊이 4까지, 목록은 [])을 모으고, 이미 아는 칸이 아닌 것은 값 예시를 하나씩 → 500자 안 글 */
const KNOWN = new Set([
  'id',
  'title',
  'state',
  'category',
  'category.id',
  'category.title',
  'price',
  'price.barcode',
  'price.priceValue',
  'price.isStockable',
  'price.stockQuantity',
  'price.stockQuantity.remainQuantity',
  'price.stockQuantity.lastChangeDateTime',
]);
export function shapeOf(list: unknown[], max = 490): string {
  const seen: Record<string, number> = {};
  const ex: Record<string, string> = {};
  const walk = (v: unknown, p: string, d: number) => {
    if (v == null || d > 4) return;
    if (Array.isArray(v)) {
      v.slice(0, 5).forEach((x) => walk(x, p + '[]', d + 1));
      return;
    }
    if (typeof v === 'object') {
      Object.keys(v as object).forEach((k) => {
        const q = p ? p + '.' + k : k;
        const x = (v as Record<string, unknown>)[k];
        if (x != null && x !== '' && !(Array.isArray(x) && !x.length)) seen[q] = (seen[q] || 0) + 1;
        else if (!(q in seen)) seen[q] = 0;
        walk(x, q, d + 1);
      });
      return;
    }
    if (p && !KNOWN.has(p) && !(p in ex) && String(v).trim()) ex[p] = String(v).trim().slice(0, 16);
  };
  (list || []).forEach((x) => walk(x, '', 0));
  const n = (list || []).length;
  const keys = Object.keys(seen).filter((k) => !KNOWN.has(k));
  let s = 'n' + n + ' | ' + keys.map((k) => k + ':' + seen[k] + (ex[k] ? '=' + ex[k] : '')).join(', ');
  if (s.length > max) s = s.slice(0, max - 1) + '…';
  return s;
}
