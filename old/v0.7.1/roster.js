/* 戦史編纂室 — 1個中隊130名の名簿
   大隊の損害、入院、補充のうち、この中隊にあたる分を一人ずつに割り当てる。人数の計算は engine.js が正で、ここでは増減させない。
   b.co = { no, from, seat[130]=men の番号か -1, men:[{ n名前 o出身地 y生年 w前職 x性別 r階級 s状態 c病名 j入隊(時) e終わり(時) l:[[時, 記号, …]] }] } */
(function (root) {
const D = root.DATA || require('./data.js'), R = D.ROSTER;
/* 席の並び: 本部2名 + 2個遣隊 × 2個小隊集団 × 2個小隊 × 2個分隊 × 8名（資料「部隊の単位」「軍の階級」） */
const SEAT = [{ r: 0, t: '中隊長' }, { r: 1, t: '中隊副長' }], BASE = [[8, '分隊長'], [9, '分隊副長'], [10, '班長'], [12, '組長'], [11, '班長'], [12, '組長'], [13, ''], [14, '']];
for (let i = 0; i < 128; i++) {
  const k = i & 7, sq = i >> 3, a = !(sq & 1), first = !((i >> 4) & 1); let [r, t] = BASE[k];
  if (k === 6) [r, t] = a ? [6, '小隊長'] : [7, '小隊副長']; if (k === 7 && a) [r, t] = first ? [4, '小隊集団長'] : [5, '小隊集団副長']; if (k === 7 && !a && first && !((i >> 5) & 1)) [r, t] = [3, '遣隊長'];
  SEAT.push({ r, t });
}
const near = (i, j) => { if (i < 2 || j < 2) return 6; i -= 2; j -= 2; for (let n = 1; n <= 6; n++) if (i >> n === j >> n) return n - 1; return 6; };
const unit = i => { if (i < 2) return '中隊本部'; i -= 2; return `第${(i >> 6) + 1}遣隊 第${(i >> 5) + 1}小隊集団 第${(i >> 4) + 1}小隊 第${(i >> 3) + 1}分隊`; };

/* 一人を作る。出身地の比と民族の比は、資料の国勢調査（621AIY）による */
function person(rnd, h, r, veteran) {
  const pick = a => a[Math.floor(rnd() * a.length)]; let q = rnd() * R.home.reduce((a, x) => a + x[1] + x[2] + x[3], 0), o = 0; while (o < R.home.length - 1 && q >= R.home[o][1] + R.home[o][2] + R.home[o][3]) { q -= R.home[o][1] + R.home[o][2] + R.home[o][3]; o++; }
  const w = R.home[o]; let g = q < w[1] ? 0 : q < w[1] + w[2] ? 1 : 2; if (g === 2 && w[0] !== 'ルトフ') g = rnd() < .62 ? 0 : 1; if (w[0] === 'エジェン5Z1' && rnd() < .12) g = 2;
  const N = R.names[g], x = rnd() < .22 ? 1 : 0, giv = pick(x ? N[2] : N[1]), A = R.age[r], age = A[0] + Math.floor(rnd() * (A[1] - A[0] + 1)), yr = 602 + Math.floor(h / 8766), j = veteran ? h - Math.round((r >= 14 ? rnd() * 330 : r === 13 ? 370 + rnd() * 350 : r === 12 ? 1100 + rnd() * 400 : (age - 19 + rnd()) * 330) * 24) : h;
  return { n: g === 2 ? pick(N[0]) + ' ' + giv : giv + '・' + pick(N[0]), o, y: yr - age, w: r <= 8 ? R.work.length - 1 : Math.floor(rnd() * (R.work.length - 1)), x, r, s: 0, c: '', j, e: 0, l: [], f: Math.floor(rnd() * 1e6) };
}
function start(S, b, no, rnd) {
  const co = b.co = { no, from: S.h, seat: [], men: [] }, H = Object.entries(b.hosp), hn = H.reduce((a, x) => a + x[1], 0), pr = Math.min(1, b.str / b.auth), ph = Math.min(1 - pr, hn / b.auth);
  SEAT.forEach((s, i) => { const q = rnd(); if (q > pr + ph && s.r > 6) { co.seat.push(-1); return; } const m = person(rnd, S.h, s.r, true); m.l.push([S.h, 'b', i]); if (q > pr && hn) { let z = rnd() * hn, c = H[0][0]; for (const [k, v] of H) { if (z < v) { c = k; break; } z -= v; } m.s = 1; m.c = c; m.l.push([S.h, 'h', c, 0, 0]); } co.seat.push(co.men.length); co.men.push(m); });
}
const here = co => { const l = []; co.seat.forEach((m, i) => { if (m >= 0 && co.men[m].s === 0) l.push([m, i]); }); return l; };
/* 大隊 st 名のうち n 名が抜けるとき、中隊 m 名からは何名か */
function share(rnd, n, st, m) { if (n >= st) return m; let k = 0; for (let i = 0; i < n && m > 0; i++) if (rnd() * (st - i) < m) { k++; m--; } return k; }
/* 上の階級の席が空いたら、近い部隊の下の階級から昇進して埋める */
function succeed(S, co, i) {
  const need = SEAT[i].r; let bj = -1, bv = 1e9; if (need >= 13 || i === 1) return;
  if (i === 0) { const m = co.seat[1]; if (m >= 0 && co.men[m].s === 0) bj = 1; } if (bj < 0) for (const [m, j] of here(co)) { const r = SEAT[j].r; if (j < 2 || r <= need || (i === 0 && r > 3)) continue; const v = (r - need) * 2 + near(i, j) * 1.4 + (S.h - co.men[m].j < 2200 ? 3 : 0); if (v < bv) { bv = v; bj = j; } }
  if (bj < 0) return; const m = co.seat[bj], x = co.men[m], up = x.r > need; if (up) x.r = need; co.seat[i] = m; co.seat[bj] = -1; x.l.push([S.h, 'p', up ? need : -1, i]); succeed(S, co, bj);
}
function gone(S, co, i) { co.seat[i] = -1; succeed(S, co, i); }

root.ROSTER = {
  SEAT, unit, start, here,
  /* kind: h入院 k戦死 m行方不明 o転出 */
  hit(S, b, n, st, kind, cause, ctx, rnd) {
    const co = b.co, l = here(co); let k = share(rnd, n, st, l.length); while (k-- > 0 && l.length) { const [m, i] = l.splice(Math.floor(rnd() * l.length), 1)[0], x = co.men[m]; x.l.push([S.h, kind, cause, ctx[0], ctx[1]]); if (kind === 'h') { x.s = 1; x.c = cause; continue; } x.s = kind === 'k' ? 2 : kind === 'm' ? 5 : 7; x.e = S.h; co.seat[i] = -1; }
    if (kind !== 'h') for (let i = 0; i < 130; i++) if (co.seat[i] < 0) succeed(S, co, i);
  },
  /* 病院での行方。n=その原因で入院していた大隊の人数 */
  ward(S, b, c, n, die, ret, dis, rnd) {
    const co = b.co, l = []; co.seat.forEach((m, i) => { if (m >= 0 && co.men[m].s === 1 && co.men[m].c === c) { const x = co.men[m]; let h = 0; for (const e of x.l) if (e[1] === 'h') h = e[0]; l.push([m, i, S.h - h]); } }); if (!l.length) return; l.sort((a, b) => b[2] - a[2]);
    const w = D.CAUSES[c].k === 'w', min = (w ? 12 : c === 'mal' ? 6 : c === 'heat' || c === 'bite' ? 1 : 3) * 24, all = n - die - dis - ret <= 0, out = (s, t) => ([m, i]) => { const x = co.men[m]; x.s = s; x.e = S.h; x.l.push([S.h, t, c]); gone(S, co, i); }, back = ([m, i]) => { const x = co.men[m]; if (b.dead) { x.s = 7; x.e = S.h; x.l.push([S.h, 'o']); co.seat[i] = -1; } else { x.s = 0; x.c = ''; x.l.push([S.h, 'r']); } };
    /* 亡くなる人は入院して日の浅い人から、退院と除隊は長く入院している人から選ぶ */
    let k = share(rnd, die, n, l.length); while (k-- > 0 && l.length) out(w ? 3 : 4, 'd')(l.splice(l.length - 1 - Math.floor(rnd() * Math.min(3, l.length)), 1)[0]);
    k = share(rnd, dis, n - die, l.length); while (k-- > 0 && l.length && l[0][2] >= min * 1.5) out(6, 'x')(l.shift());
    k = all ? l.length : share(rnd, ret, n - die - dis, l.length); while (k-- > 0 && l.length && (all || l[0][2] >= min)) back(l.shift());
  },
  /* 大隊に n 名の補充。st=補充前の現員 */
  join(S, b, n, st, rnd) {
    const co = b.co, v = []; co.seat.forEach((m, i) => { if (m < 0) v.push(i); }); if (!v.length) return; let k = share(rnd, n, Math.max(b.auth - st, v.length, n), v.length); v.sort((x, y) => (y === 1 ? 99 : SEAT[y].r) - (x === 1 ? 99 : SEAT[x].r));
    while (k-- > 0 && v.length) { const i = v.shift(), t = SEAT[i].r, r = i === 1 ? 2 : t >= 12 ? (rnd() < .78 ? 14 : 13) : t, x = person(rnd, S.h, r, false); x.l.push([S.h, 'j', i]); co.seat[i] = co.men.length; co.men.push(x); }
  },
  /* 統合で名簿ごと別の大隊へ移る。入院中の人は原隊を離れる */
  move(S, y, x) { const co = y.co; co.seat.forEach((m, i) => { if (m >= 0 && co.men[m].s === 1) { const q = co.men[m]; q.s = 7; q.e = S.h; q.l.push([S.h, 'o']); co.seat[i] = -1; } }); x.co = co; delete y.co; for (let i = 0; i < 130; i++) if (co.seat[i] < 0) succeed(S, co, i); this.note(S, x, ['t']); },
  note(S, b, e) { for (const [m] of here(b.co)) b.co.men[m].l.push([S.h, ...e]); },
  /* 年ごとの自動進級（資料: 上級兵は2年目、二等兵は3年目） */
  day(S, b) { for (const m of b.co.seat) if (m >= 0) { const x = b.co.men[m], y = S.h - x.j; if (x.r === 14 && y >= 8766) { x.r = 13; x.l.push([S.h, 'g', 13]); } else if (x.r === 13 && y >= 26298) { x.r = 12; x.l.push([S.h, 'g', 12]); } } }
};
if (typeof module !== 'undefined') module.exports = root.ROSTER;
})(typeof window !== 'undefined' ? window : globalThis);
