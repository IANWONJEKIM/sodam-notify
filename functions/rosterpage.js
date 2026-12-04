/* 📋 보고용 근무자 명단 페이지 (원제님 2026-12-04) — 로그인 없이 비밀 주소로 보는 읽기 전용 화면
   d = {days:{날짜:[{n 이름, r 직급 0·1·2}]}, from, to, today, closed[요일], hol[날짜], at(ms)} → HTML 한 장 (밖의 파일·글꼴 안 씀)
   이름 말고는 아무것도 담지 않아요. 계산은 calrules.rosterDays (앱 캘린더와 같은 곳) · 다른 모듈을 불러오지 않아요 */

/* <script> 안에 넣어도 안전한 JSON (</script> 끊기·줄 바꿈 문자 막기) */
function safeJson(o) {
  return JSON.stringify(o)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(new RegExp(String.fromCharCode(0x2028), 'g'), '\\u2028')
    .replace(new RegExp(String.fromCharCode(0x2029), 'g'), '\\u2029');
}

const CSS = `
:root{--bg:#f6f7f9;--card:#fff;--line:#e3e6ea;--text:#16181d;--sub:#6b7280;--accent:#1E3A8A;--accent-bg:#e8edf8;--sun:#c62828;--sat:#1E5FD0;--r0:#1e3a8a;--r0i:#fff;--r1:#2f6fe0;--r1i:#fff;--r2:#dbeafe;--r2i:#1e3a8a}
@media (prefers-color-scheme:dark){:root{--bg:#111318;--card:#1a1d24;--line:#2b2f38;--text:#eceef2;--sub:#9aa1ad;--accent:#3B5FD0;--accent-bg:#1f2840;--sun:#ef6b6b;--sat:#7da2ff;--r0:#3550b8;--r1:#3f86f0;--r2:#20365c;--r2i:#d6e6ff}}
*{box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--text);font:15px/1.45 Pretendard,"Apple SD Gothic Neo","Malgun Gothic",system-ui,sans-serif;-webkit-text-size-adjust:100%}
.wrap{max-width:1080px;margin:0 auto;padding:16px}
header{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:12px}
h1{font-size:17px;margin:0 8px 0 0;font-weight:800}
.nav{display:flex;align-items:center;gap:4px}
.nav b{font-size:17px;min-width:118px;text-align:center}
.sp{flex:1}
button{font:inherit;color:inherit;cursor:pointer}
.ib,.tb{min-width:44px;min-height:44px;border:1px solid var(--line);background:var(--card);border-radius:10px}
.tb{padding:0 14px;font-weight:600}
.ib:disabled{opacity:.35;cursor:default}
.day{background:var(--card);border:1px solid var(--line);border-radius:14px;padding:16px 18px;margin-bottom:14px}
.day h2{margin:0 0 10px;font-size:20px;font-weight:800;display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.day h2 small{font-size:13px;font-weight:600;color:var(--sub)}
.tag{font-size:12px;font-weight:700;padding:2px 8px;border-radius:99px;background:var(--accent-bg);color:var(--accent)}
.tag.off{background:var(--line);color:var(--sub)}
.names{display:flex;flex-wrap:wrap;gap:8px}
.t{font-style:normal;display:inline-block;padding:0 5px;border-radius:4px;font-weight:600;line-height:1.5;white-space:nowrap}
.r0{background:var(--r0);color:var(--r0i)}.r1{background:var(--r1);color:var(--r1i)}.r2{background:var(--r2);color:var(--r2i)}
.names .t{font-size:19px;font-weight:700;padding:6px 14px;border-radius:10px}
.none{color:var(--sub)}
.grid{display:grid;grid-template-columns:repeat(7,1fr);gap:4px}
.wd{text-align:center;font-size:12px;font-weight:700;color:var(--sub);padding:4px 0}
.c{min-height:96px;text-align:left;vertical-align:top;background:var(--card);border:1px solid var(--line);border-radius:10px;padding:6px 7px;display:flex;flex-direction:column;gap:2px}
.c .n{font-weight:700;font-size:13px;display:flex;gap:6px;align-items:center}
.c .p{font-size:12.5px;display:flex;flex-wrap:wrap;gap:2px}
.c.out{opacity:.35}
.c.cl{background:transparent}
.c.cl .p,.c.cl .n b{opacity:.55}
.c.today{border:2px solid var(--accent)}
.c.today .n b{color:var(--accent)}
.c[aria-pressed="true"]{background:var(--accent-bg);border-color:var(--accent)}
.sun{color:var(--sun)}.sat{color:var(--sat)}
.list{display:none}
.row{display:flex;gap:10px;align-items:center;width:100%;min-height:48px;padding:8px 12px;border:0;border-bottom:1px solid var(--line);background:var(--card);text-align:left}
.list{border:1px solid var(--line);border-radius:12px;overflow:hidden}
.row:last-child{border-bottom:0}
.row .d{flex:0 0 62px;font-weight:700}
.row .p{flex:1;font-size:14px;display:flex;flex-wrap:wrap;gap:4px;align-items:center}
.row.cl{background:transparent}.row.cl .p,.row.cl .d{opacity:.55}
.row.today .d{color:var(--accent)}
.row[aria-pressed="true"]{background:var(--accent-bg)}
.ft{margin-top:12px;font-size:12px;color:var(--sub)}
@media (max-width:640px){.wrap{padding:12px}.grid{display:none}.list{display:block}h1{width:100%}.nav b{min-width:104px}.day h2{font-size:18px}.names .t{font-size:17px}}
`;

const JS = `
var WD=['일','월','화','수','목','금','토'];
function pk(k){var p=k.split('-');return new Date(+p[0],p[1]-1,+p[2]);}
function pad(n){return(n<10?'0':'')+n;}
function dk(d){return d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate());}
function add(k,n){var d=pk(k);d.setDate(d.getDate()+n);return dk(d);}
function ymAdd(ym,n){var p=ym.split('-'),d=new Date(+p[0],p[1]-1+n,1);return d.getFullYear()+'-'+pad(d.getMonth()+1);}
function esc(s){return String(s).replace(/[&<>"']/g,function(c){return{'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];});}
var ym=D.today.slice(0,7),sel=D.today;
function closed(k){return D.closed.indexOf(pk(k).getDay())>=0||D.hol.indexOf(k)>=0;}
function names(k){return D.days[k]||[];}
function tg(x){return '<i class="t r'+(+x.r||0)+'">'+esc(x.n)+'</i>';}
function dcls(k){var w=pk(k).getDay();return w===0?' sun':w===6?' sat':'';}
function dayCard(){
  var k=sel,d=pk(k),L=names(k),cl=closed(k);
  return '<section class="day" aria-live="polite"><h2>'+(d.getMonth()+1)+'월 '+d.getDate()+'일 <span class="'+dcls(k).trim()+'">('+WD[d.getDay()]+')</span>'+
    (k===D.today?'<span class="tag">오늘</span>':'')+(cl?'<span class="tag off">휴무</span>':'')+
    '<small>근무 '+L.length+'명</small></h2>'+
    (L.length?'<div class="names">'+L.map(tg).join('')+'</div>':'<div class="none">'+(cl?'매장 휴무일이에요':'근무자가 없어요')+'</div>')+
    '</section>';
}
function grid(){
  var first=pk(ym+'-01'),start=add(ym+'-01',-first.getDay()),h='<div class="grid" role="grid">';
  WD.forEach(function(w,i){h+='<div class="wd'+(i===0?' sun':i===6?' sat':'')+'">'+w+'</div>';});
  for(var i=0;i<42;i++){
    var k=add(start,i),out=k.slice(0,7)!==ym;
    if(i>=35&&out&&pk(k).getDay()===0)break;
    var L=names(k),cl=closed(k);
    h+='<button class="c'+(out?' out':'')+(cl?' cl':'')+(k===D.today?' today':'')+'" data-k="'+k+'" aria-pressed="'+(k===sel)+'"'+(k<D.from||k>D.to?' disabled':'')+'>'+
      '<span class="n"><b class="'+dcls(k).trim()+'">'+pk(k).getDate()+'</b>'+(cl?'<span class="tag off">휴무</span>':'')+'</span>'+
      (out?'':'<span class="p">'+L.map(tg).join('')+'</span>')+'</button>';
  }
  return h+'</div>';
}
function list(){
  var h='<div class="list">',k=ym+'-01';
  for(;k.slice(0,7)===ym;k=add(k,1)){
    var d=pk(k),L=names(k),cl=closed(k);
    h+='<button class="row'+(cl?' cl':'')+(k===D.today?' today':'')+'" data-k="'+k+'" aria-pressed="'+(k===sel)+'">'+
      '<span class="d">'+d.getDate()+' <span class="'+dcls(k).trim()+'">('+WD[d.getDay()]+')</span></span>'+
      '<span class="p">'+(cl?'<span class="tag off">휴무</span> ':'')+(L.length?L.map(tg).join(''):cl?'':'<span class="none">—</span>')+'</span></button>';
  }
  return h+'</div>';
}
function draw(){
  var p=ym.split('-'),minM=D.from.slice(0,7),maxM=D.to.slice(0,7);
  document.getElementById('app').innerHTML=
    '<header><h1>소담상회 근무표</h1><div class="nav"><button class="ib" data-m="-1" aria-label="이전 달"'+(ym<=minM?' disabled':'')+'>◀</button><b>'+p[0]+'년 '+(+p[1])+'월</b><button class="ib" data-m="1" aria-label="다음 달"'+(ym>=maxM?' disabled':'')+'>▶</button></div><span class="sp"></span><button class="tb" data-t="1">오늘</button></header>'+
    dayCard()+grid()+list()+
    '<p class="ft">'+esc(D.stamp)+' 기준 · 열 때마다 최신 근무표</p>';
}
document.addEventListener('click',function(e){
  var b=e.target.closest('button');if(!b||b.disabled)return;
  if(b.dataset.m){ym=ymAdd(ym,+b.dataset.m);sel=D.today.slice(0,7)===ym?D.today:ym+'-01';}
  else if(b.dataset.t){ym=D.today.slice(0,7);sel=D.today;}
  else if(b.dataset.k){sel=b.dataset.k;if(sel.slice(0,7)!==ym)ym=sel.slice(0,7);
    draw();var t=document.querySelector('.day');if(t&&t.getBoundingClientRect().top<0)t.scrollIntoView({behavior:'smooth'});return;}
  else return;
  draw();
});
draw();
`;

export function rosterHtml(d) {
  const data = {
    days: d.days || {},
    from: d.from,
    to: d.to,
    today: d.today,
    closed: d.closed || [],
    hol: d.hol || [],
    stamp: d.stamp || '',
  };
  return (
    '<!DOCTYPE html><html lang="ko"><head><meta charset="utf-8">' +
    '<meta name="viewport" content="width=device-width,initial-scale=1">' +
    '<meta name="robots" content="noindex,nofollow"><meta name="referrer" content="no-referrer">' +
    '<title>소담상회 근무표</title><style>' +
    CSS +
    '</style></head><body><div class="wrap" id="app"></div><script>var D=' +
    safeJson(data) +
    ';' +
    JS +
    '</script></body></html>'
  );
}
