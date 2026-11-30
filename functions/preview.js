/* 링크 미리보기: 페이지의 제목·설명·대표 사진 읽기
   - 안전: http(s)만, 내부망·로컬·클라우드 메타데이터 주소는 막아요(주소를 IP로 바꿔서 확인, 넘겨주기도 매번 확인)
   - 4초 안에, 페이지 정보(<head>)까지만(최대 2MB) 읽어요. 한국 사이트의 EUC-KR도 읽어요.
   parseMeta는 다른 파일을 부르지 않아서 테스트에서 바로 써요. */

const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', '#39': "'" };
function decodeEnt(s) {
  return String(s || '')
    .replace(/&(#x[0-9a-f]+|#\d+|[a-z]+\d*);/gi, (m, e) => {
      if (e[0] === '#') {
        const n = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
        return n > 0 && n < 0x110000 ? String.fromCodePoint(n) : m;
      }
      return ENT[e.toLowerCase()] ?? m;
    })
    .replace(/\s+/g, ' ')
    .trim();
}
function attrs(tag) {
  const o = {};
  tag.replace(/([a-zA-Z_:-]+)\s*=\s*("([^"]*)"|'([^']*)'|([^\s>]+))/g, (m, k, v, a, b, c) => {
    o[k.toLowerCase()] = a ?? b ?? c ?? '';
    return m;
  });
  return o;
}
function abs(u, base) {
  if (!u || !String(u).trim()) return '';
  try {
    const x = new URL(decodeEnt(u), base);
    return x.protocol === 'https:' || x.protocol === 'http:' ? x.href : '';
  } catch {
    return '';
  }
}
/* HTML에서 미리보기 정보 뽑기 → {u, t 제목, d 설명, i 사진, s 사이트} 또는 null */
export function parseMeta(html, url) {
  const all = String(html || ''),
    end = all.search(/<\/head>/i),
    head = end > 0 ? all.slice(0, end) : all.slice(0, 2000000);
  const m = {};
  for (const tag of head.match(/<meta\b[^>]*>/gi) || []) {
    const a = attrs(tag);
    const k = (a.property || a.name || a.itemprop || '').toLowerCase();
    if (k && a.content != null && !(k in m)) m[k] = a.content;
  }
  const title = decodeEnt(
    m['og:title'] || m['twitter:title'] || ((/<title[^>]*>([\s\S]*?)<\/title>/i.exec(head) || [])[1] ?? ''),
  );
  if (!title) return null;
  const desc = decodeEnt(m['og:description'] || m['twitter:description'] || m.description || '');
  const img = abs(m['og:image:secure_url'] || m['og:image'] || m['twitter:image'] || m['twitter:image:src'] || '', url);
  let site = decodeEnt(m['og:site_name'] || '');
  if (!site)
    try {
      site = new URL(url).hostname.replace(/^www\./, '');
    } catch {
      site = '';
    }
  return {
    u: url,
    t: title.slice(0, 140),
    d: desc.slice(0, 240),
    i: img && img.startsWith('https:') ? img.slice(0, 1000) : '',
    s: site.slice(0, 60),
  };
}
/* 메시지 글에서 링크 찾기 (앱의 링크 표시와 같은 규칙) */
export function findUrls(text, n = 2) {
  const out = [];
  String(text || '').replace(/(https?:\/\/[^\s<]+[^\s<.,;:!?)\]'"])/g, (u) => {
    if (out.length < n && out.indexOf(u) < 0) out.push(u);
    return u;
  });
  return out;
}

/* ── 서버에서 실제로 가져오기 ── */
function privateIp(ip) {
  if (/^(::ffff:)?(\d+)\.(\d+)\.(\d+)\.(\d+)$/.test(ip)) {
    const [a, b] = ip
      .replace(/^::ffff:/, '')
      .split('.')
      .map(Number);
    return (
      a === 10 ||
      a === 127 ||
      a === 0 ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 100 && b >= 64 && b <= 127) ||
      a >= 224
    );
  }
  const x = ip.toLowerCase();
  return x === '::1' || x === '::' || x.startsWith('fc') || x.startsWith('fd') || x.startsWith('fe80');
}
async function safeHost(u) {
  const { lookup } = await import('node:dns/promises');
  const h = u.hostname.replace(/^\[|\]$/g, '');
  if (!h || /^(localhost|metadata(\.google\.internal)?)$/i.test(h) || h.endsWith('.internal') || h.endsWith('.local'))
    return false;
  const list = await lookup(h, { all: true });
  return list.length > 0 && list.every((r) => !privateIp(r.address));
}
export async function fetchPreview(url) {
  let u;
  try {
    u = new URL(url);
  } catch {
    return null;
  }
  for (let hop = 0; hop < 4; hop++) {
    if (!/^https?:$/.test(u.protocol) || (u.port && !['80', '443'].includes(u.port))) return null;
    if (!(await safeHost(u))) return null;
    const ac = new AbortController();
    const timer = setTimeout(() => ac.abort(), 4000);
    let res;
    try {
      res = await fetch(u.href, {
        redirect: 'manual',
        signal: ac.signal,
        headers: {
          'user-agent': 'Mozilla/5.0 (compatible; SodamLinkPreview/1.0; +https://ianwonjekim.github.io/sodam-notify/)',
          accept: 'text/html,application/xhtml+xml',
          'accept-language': 'ko,en;q=0.8',
        },
      });
    } catch {
      clearTimeout(timer);
      return null;
    }
    if (res.status >= 300 && res.status < 400 && res.headers.get('location')) {
      clearTimeout(timer);
      try {
        u = new URL(res.headers.get('location'), u);
      } catch {
        return null;
      }
      continue;
    }
    const ct = res.headers.get('content-type') || '';
    if (!res.ok || !/html/i.test(ct)) {
      clearTimeout(timer);
      return null;
    }
    /* 앞부분만 읽어요 */
    const chunks = [];
    let size = 0;
    try {
      for await (const c of res.body) {
        chunks.push(c);
        size += c.length;
        /* 페이지 정보(<head>)가 끝나면 그만 읽어요 (유튜브처럼 정보가 뒤쪽에 있는 곳도 있어서 최대 2MB) */
        if (size > 2000000 || /<\/head>/i.test(c.toString('latin1'))) break;
      }
    } catch {
      /* 끊겨도 읽은 데까지 */
    }
    clearTimeout(timer);
    try {
      ac.abort();
    } catch {
      /* 이미 끝남 */
    }
    const buf = Buffer.concat(chunks);
    let cs = (/charset=([\w-]+)/i.exec(ct) || [])[1];
    if (!cs) cs = (/<meta[^>]+charset=["']?([\w-]+)/i.exec(buf.subarray(0, 4000).toString('latin1')) || [])[1];
    let html;
    try {
      html = new TextDecoder((cs || 'utf-8').toLowerCase()).decode(buf);
    } catch {
      html = buf.toString('utf8');
    }
    return parseMeta(html, u.href);
  }
  return null;
}
