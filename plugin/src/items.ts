/* 포스 상품 목록 → 소담 서버로 보낼 짧은 모양 (서버 functions/stockrules.js 의 cleanPush 가 받는 모양)
   한 상품 = {i 상품ID, n 이름, b 바코드, c 카테고리, q 현재 재고|null, p 판매가, m 재고 관리(1|0), t 마지막 변경 시각, s 상태, r 제조사(1.0.9)} */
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
  provenance?: { displayProvenance?: string | null } | null;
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
  r: string;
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
        r: String((x.provenance && x.provenance.displayProvenance) || '').trim(),
      };
    });
}
/* 같은 재고면 다시 안 보내려고 만드는 짧은 지문 (재고·이름·가격·제조사) */
export function sig(items: PushItem[]): string {
  let h = 0;
  const s = items.map((x) => x.i + ':' + x.q + ':' + x.p + ':' + x.m + ':' + x.n + ':' + x.r).join('|');
  for (let i = 0; i < s.length; i++) h = (Math.imul(31, h) + s.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36) + ':' + items.length;
}
