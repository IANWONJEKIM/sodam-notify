/* 대화 제목: # 채널 · DM 이름 (layout.js 에서 옮김 — 대화 화면·스레드·가운데 창이 같이 써요) */
import { zzBadge } from './notify.js';
import { esc, mdS } from '../util.js';
import { nameOf, dmOther, dmName, chan, dm, roleOf, S } from '../state.js';

function convTitle(v) {
  if (!v) return '';
  if (v.k === 'c') {
    var c = chan(v.id);
    return (
      '<span class="muted">' +
      (c && c.kind === 'proj' ? '▦' : c && c.priv ? '🔒' : '#') +
      '</span> ' +
      esc(c ? c.name : '') +
      (c && c.kind === 'proj' && (c.start || c.end)
        ? '<small>' + mdS(c.start) + ' ~ ' + mdS(c.end) + (c.done ? ' · 완료' : '') + '</small>'
        : '') +
      (c && c.topic ? '<small>' + esc(c.topic) + '</small>' : '')
    );
  }
  var d = dm(v.id);
  if (d && d.g) return esc(dmName(d)) + '<small>그룹 DM · ' + (d.m || []).length + '명</small>';
  return d
    ? esc(nameOf(dmOther(d))) +
        zzBadge(dmOther(d)) +
        (dmOther(d) === S.u.uid
          ? ' <small>나에게 메모</small>'
          : roleOf(dmOther(d))
            ? '<small>' + esc(roleOf(dmOther(d))) + '</small>'
            : '')
    : 'DM';
}

export { convTitle };
