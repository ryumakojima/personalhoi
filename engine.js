/* 戦史編纂室 — 計算だけ。画面には触れない。Nodeでもそのまま動く（test.js）
   時計は1時間刻み。移動と戦闘は毎時、損害・病気・補充は毎日、国会は毎週。 */
(function (root) {
const D = root.DATA || require('./data.js'), M = root.MAP || require('./map.js');
const HOME = root.HOMEARMY || require('./home.js');
const C = root.COUNCIL || require("./council.js");
const OP = root.OPERATIONS || require('./operations.js');
const CO = root.ROSTER || require('./roster.js'); let CTX = [0, 0];   // CTX=いまの損害が起きた戦いと州（名簿に書く）
const T = D.TYPES, clamp = (x, a, b) => Math.max(a, Math.min(b, x));
let S = null;

/* ======== 地図 ======== */
const MAP_ID = (() => { let h = 2166136261; const t = JSON.stringify([M.prov, M.adj, M.rails, M.states, M.ter, M.sea]); for (let i = 0; i < t.length; i++) h = Math.imul(h ^ t.charCodeAt(i), 16777619); return (h >>> 0).toString(16); })();
const NP = M.prov.length, P = [null], ADJ = [[]], PN = {}, TERN = M.ter;
for (let i = 0; i < NP; i++) {
  const [n, st, t, x, y, c, a, tp, mo, , city] = M.prov[i];
  P.push({ id: i + 1, n, st, t: TERN[t], x, y, c, a, T: tp, M: mo, nat: M.states[st][0], city: city ? { x: city[0], y: city[1], sz: city[2], port: city[3], vp: city[4] } : null }); ADJ.push([]); if (!PN[n]) PN[n] = i + 1;
}
const railSet = new Set(M.rails.map(([a, b]) => a * 10000 + b));
for (const [a, b, rv] of M.adj) { const d = Math.hypot(P[a].x - P[b].x, P[a].y - P[b].y), rail = railSet.has(Math.min(a, b) * 10000 + Math.max(a, b)) ? 1 : 0; ADJ[a].push({ to: b, rv, d, rail }); ADJ[b].push({ to: a, rv, d, rail }); }
const LM = new Int16Array(NP + 1); let nlm = 0;
for (let p = 1; p <= NP; p++) if (!LM[p]) { nlm++; const q = [p]; LM[p] = nlm; while (q.length) for (const e of ADJ[q.pop()]) if (!LM[e.to]) { LM[e.to] = nlm; q.push(e.to); } }
/* 戦区: 大陸は1つなので、プラティニ・ヴェントヘール・フリッシュの3つに分けて旧政権側の兵力を配る。ほかの国は陸地ごと */
const TH = [''].concat(P.slice(1).map(p => p.nat === 'PR' ? M.states[p.st][4] : 'L' + LM[p.id])), THN = { pl: 'プラティニ', vt: 'ヴェントヘール', fr: 'フリッシュ' };
const VPALL = P.slice(1).filter(p => p.nat === 'PR' && p.city), VPTOT = VPALL.reduce((a, p) => a + p.city.vp, 0);
/* 航路: 粗い格子の幅優先探索 */
const SEA = M.sea.map(r => [...r].map(Number)), GW = SEA[0].length, GH = SEA.length, open = new Uint8Array(GW * GH);
{ const q = [0]; open[0] = 1; while (q.length) { const i = q.pop(), x = i % GW, y = i / GW | 0; for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const X = x + a, Y = y + b, j = Y * GW + X; if (X >= 0 && Y >= 0 && X < GW && Y < GH && !open[j] && SEA[Y][X]) { open[j] = 1; q.push(j); } } } }
const dock = p => { const o = P[p]; if (o.dock !== undefined) return o.dock; const [cx, cy] = o.city && o.city.port ? [o.city.x, o.city.y] : [o.x, o.y]; let best = -1, bd = 1e9; for (let i = 0; i < GW * GH; i++) if (open[i]) { const d = Math.hypot((i % GW) * 32 + 16 - cx, (i / GW | 0) * 32 + 16 - cy); if (d < bd) { bd = d; best = i; } } return o.dock = best; };
const seaCache = {};
function seaRoute(a, b) {
  const k = a + '>' + b; if (seaCache[k]) return seaCache[k];
  const s = dock(a), t = dock(b), dist = new Float64Array(GW * GH).fill(1e9), pv = new Int32Array(GW * GH).fill(-1), q = [[0, s]]; dist[s] = 0;
  const push = x => { let i = q.length; q.push(x); while (i) { const p = (i - 1) >> 1; if (q[p][0] <= x[0]) break; q[i] = q[p]; i = p; } q[i] = x; }, pop = () => { const r = q[0], x = q.pop(), n = q.length; if (n) { let i = 0; for (;;) { let c = 2 * i + 1; if (c >= n) break; if (c + 1 < n && q[c + 1][0] < q[c][0]) c++; if (q[c][0] >= x[0]) break; q[i] = q[c]; i = c; } q[i] = x; } return r; };
  while (q.length) { const [d, i] = pop(); if (i === t) break; if (d > dist[i]) continue; const x = i % GW, y = i / GW | 0;
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) { if (!a && !b) continue; const X = x + a, Y = y + b, j = Y * GW + X; if (X < 0 || Y < 0 || X >= GW || Y >= GH || !open[j]) continue; const c = d + Math.hypot(a, b); if (c < dist[j] - 1e-6) { dist[j] = c; pv[j] = i; push([c, j]); } } }
  let pts = [], c = t; while (c >= 0) { pts.push([(c % GW) * 32 + 16, (c / GW | 0) * 32 + 16]); c = pv[c]; } pts.reverse();
  const at = p => P[p].city && P[p].city.port ? [P[p].city.x, P[p].city.y] : [P[p].x, P[p].y]; pts = [at(a), ...pts.slice(1, -1), at(b)];
  for (let r = 0; r < 3; r++) pts = pts.map((p, i) => i && i < pts.length - 1 ? [(pts[i - 1][0] + p[0] * 2 + pts[i + 1][0]) / 4, (pts[i - 1][1] + p[1] * 2 + pts[i + 1][1]) / 4] : p);
  let len = 0; for (let i = 1; i < pts.length; i++) len += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
  return seaCache[k] = { pts, len };
}

/* ======== 乱数 ======== */
function rnd() { S.seed = (S.seed + 0x6D2B79F5) | 0; let t = S.seed; t = Math.imul(t ^ t >>> 15, 1 | t); t ^= t + Math.imul(t ^ t >>> 7, 61 | t); return ((t ^ t >>> 14) >>> 0) / 4294967296; }
const rr = (a, b) => a + rnd() * (b - a), pick = a => a[Math.floor(rnd() * a.length)];
function bin(n, p) {
  n = Math.floor(n); if (n <= 0 || p <= 0) return 0; if (p >= 1) return n; const m = n * p;
  if (m < 10) { const L = Math.exp(-m); let k = 0, q = rnd(); while (q > L && k < n) { k++; q *= rnd(); } return k; }
  const z = Math.sqrt(-2 * Math.log(1 - rnd())) * Math.cos(6.2832 * rnd()); return clamp(Math.round(m + z * Math.sqrt(m * (1 - p))), 0, n);
}
const splitW = (n, w) => { const tot = w.reduce((a, x) => a + x, 0), o = w.map(x => Math.floor(n * x / tot)); let r = n - o.reduce((a, x) => a + x, 0); while (r-- > 0) { let q = rnd() * tot, i = 0; while ((q -= w[i]) > 0 && i < w.length - 1) i++; o[i]++; } return o; };

/* ======== 日付 ======== */
const DAY = 864e5, pd = s => { const [y, m, d] = s.split('-').map(Number); return Date.UTC(y, m - 1, d); }, T0 = pd(D.START);
const dateOf = h => { const d = new Date(T0 + Math.floor(h / 24) * DAY); return [d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate()]; };
const jdate = h => { const [y, m, d] = dateOf(h); return `${y}AIY ${m}月${d}日`; };
const hoursAt = s => Math.round((pd(s) - T0) / DAY) * 24;

/* ======== 国と支配 ======== */
const side = o => D.NATIONS[o].side, foe = (a, b) => a && b && a !== b, ctl = p => S.ctl[p];
const hostile = (sd, p) => foe(sd, side(S.ctl[p])), friendly = (sd, p) => side(S.ctl[p]) === sd;
let AT = [], SUP = [null, null, null], VIS = null, FR = {};
function index() { AT = Array.from({ length: NP + 1 }, () => []); for (const k in S.divs) { const d = S.divs[k]; if (d.p) AT[d.p].push(d); } }
const foesAt = (sd, p) => AT[p].filter(d => foe(sd, side(d.o)) && !d.ret);
function setP(d, p) { if (d.p) { const a = AT[d.p], i = a.indexOf(d); if (i >= 0) a.splice(i, 1); } d.p = p; if (p) { AT[p].push(d); if (d.regs) { const t = d.tr = d.tr || []; if (!t.length || t[t.length - 1][1] !== p) t.push([S.h, p]); } } }

/* ======== 気候 ======== */
const EQ = M.eq, DEG = M.deg;
function temp(p, m) { const o = P[p], north = o.y < EQ, lat = Math.abs(o.y - EQ) * DEG; return o.T + .30 * lat * Math.cos(2 * Math.PI * (m - (north ? 7 : 1)) / 12); }
function climate(p, h) {
  const o = P[p], m = dateOf(h === undefined ? S.h : h)[1], north = o.y < EQ, t = temp(p, m);
  if (o.t === 'desert' || (o.M < .27 && o.T > 14)) return t > 27 ? 'desertSummer' : 'desert';
  if (o.T > 20.5 && o.M > .45) return (north ? m >= 5 && m <= 10 : m >= 11 || m <= 4) ? 'tropicRain' : 'tropicDry';
  if (t < -6) return 'deepwinter'; if (t < 1.5) return 'winter'; if (t < 7 && [3, 4, 5, 10, 11].includes(m)) return 'mud'; return t > 21 ? 'summer' : 'temperate';
}

/* ======== 部隊を作る ======== */
const id = () => 'x' + (S.nid++);
function officer() {
  const lv = S.schools.off ? S.schools.off.lv : 0; let q = rnd(), g = D.NAMES[0]; for (const x of D.NAMES) { if (q < x[0]) { g = x; break; } q -= x[0]; }
  return { n: g[3] ? pick(g[1]) + ' ' + pick(g[2]) : pick(g[2]) + '・' + pick(g[1]), r: pick(D.CMD_RANK), s: clamp(Math.round(rr(1.4, 3.9) + lv * .55), 1, 5), from: S.h, g: lv ? Math.max(1, Math.ceil((S.h - S.schools.off.h) / 4380)) : 0 };
}
const auth = ty => Math.round(D.INF * T[ty].str / 5) * 5;
function mkBn(ty, no, nm, full) {
  const b = { id: id(), no, nm: nm || '', type: ty, auth: auth(ty), str: 0, exp: full ? 46 + Math.round(rr(0, 16)) : 12, mor: 72, cmd: officer(), old: [], hosp: {}, log: [], hon: [], bt: [], raised: S.h, dead: '', away: 0,
    t: { recv: 0, kia: 0, mia: 0, wia: 0, sick: 0, dow: 0, dsick: 0, dis: 0, ret: 0, tin: 0, tout: 0, c: {} } };
  if (full) { b.str = Math.round(b.auth * rr(.95, 1)); b.t.recv = b.str; } S.bns[b.id] = b; return b;
}
const log = (b, x) => { b.log.push({ h: S.h, x }); if (b.log.length > 220) b.log.splice(1, 1); };
function initChronicle() { if (!S.chronicle) { S.chronicle=S.news.slice().reverse(); S.chronicleFrom=S.news.length>=220 ? S.chronicle[0].h : 0; } }
function news(x, k, p, body) { initChronicle(); const event={ h: S.h, x, k: k || '', p: p || 0, b: body || '' }; S.chronicle.push(event); S.news.unshift(event); if (S.news.length > 220) S.news.length = 220; }
function mkDiv(key, p, full) {
  const [name, regs] = typeof key === 'string' ? D.UNITS[key] : key, d = { id: id(), o: 'BL', name, p: 0, path: [], mv: 0, org: 100, dig: 0, sup: 1, regs: [], main: '', repl: 1, army: '', cd: 0 };
  for (const [rn, ty, n] of regs) { const r = { id: id(), name: rn, bns: [] }; if (ty === '*') n.forEach(([t, nm]) => r.bns.push(mkBn(t, 0, nm, full).id)); else for (let i = 1; i <= n; i++) r.bns.push(mkBn(ty, i, '', full).id); d.regs.push(r); }
  d.main = d.regs[0].id; S.divs[d.id] = d; setP(d, p); for (const b of divBns(d)) log(b, full ? `${name}の部隊として記録を開始。人員${b.str}名` : `${name}の新設で編成`); return d;
}
/* 旧政権側は師団単位で計算し、大隊の帳簿は師団が消えた後も残す。
   約500名で1個大隊。旧版からの再開時は、その時点の現員を期首にする。 */
function startBook(d) {
  const count = Math.ceil(d.max / 500);
  const bns = Array.from({ length: count }, (_, i) => {
    const men = Math.floor(d.men / count) + (i < d.men % count ? 1 : 0);
    return { start: men, men, recv: 0, l: 0, cap: 0, other: 0 };
  });
  S.foeBooks[d.id] = { from: S.h, n: d.name, o: d.o, k: d.k, bns };
}

/* 参加時点で写しを取る。推定倍率の乱数は従来どおり初回の損害計算時に引く。 */
function aiPart(rec, d) {
  if (!rec) return null;
  const enemy = side(d.o) === 2, list = enemy ? rec.foe : rec.ally;
  let x = list.find(q => q.id === d.id);
  if (!x) {
    x = { id: d.id, o: d.o, n: d.name, k: d.k, m: d.men, l: 0, e: 0 };
    if (enemy && rec.foeDetail) x.bns = S.foeBooks[d.id].bns.map(b => ({ st: b.men, l: 0, cap: 0 }));
    list.push(x);
  }
  return x;
}

/* 損害は現員、補充は空きに比例配分。累積値を丸めて端数を残さず、
   丸めの起点を毎時ずらす。戦闘用の乱数や師団の増減数には影響しない。 */
function changeAI(d, n, reason, x) {
  const add = reason === 'recv', book = S.foeBooks[d.id];
  if (n && book) {
    const total = add ? d.max - d.men : d.men;
    let carry = (S.h * 7919 + d.men) % total;
    book.bns.forEach((b, i) => {
      const space = Math.floor(d.max / book.bns.length) + (i < d.max % book.bns.length ? 1 : 0) - b.men;
      carry += n * (add ? space : b.men);
      const share = Math.floor(carry / total);
      carry %= total;
      b.men += add ? share : -share;
      b[reason] += share;
      if (x && x.bns) x.bns[i][reason] += share;
    });
    if (reason === 'l' || reason === 'cap') {
      S.foeLoss += n;
      if (reason === 'cap') { S.cap += n; S.foeEst += n; }
      else if (x) S.foeEst += Math.round(n * x.e);
    }
  }
  d.men += add ? n : -n;
  if (reason === 'l') d.lost += n;
  if (x) x[reason] = (x[reason] || 0) + n;
}

function mkAI(o, k, p, name, f) { const K = D.KIND[k], d = { id: id(), o, k, name, p: 0, path: [], mv: 0, org: 100, dig: 2, sup: 1, max: K.men, men: Math.round(K.men * (f || rr(.85, 1))), q: K.q * rr(.92, 1.08), cd: 0, lost: 0 }; if (side(o) === 2) startBook(d); S.divs[d.id] = d; setP(d, p); return d; }
const divBns = d => d.regs.flatMap(r => r.bns.map(i => S.bns[i])), isBL = d => !!d.regs;
const whereBn = bid => { for (const k in S.divs) { const d = S.divs[k]; if (d.regs) for (const r of d.regs) if (r.bns.includes(bid)) return { d, r }; } return null; };
const bnShort = b => b.nm || `第${b.no}大隊`, bnName = b => { if (b.dead) return b.dead; const w = whereBn(b.id); return b.nm ? b.nm : (w ? w.r.name + ' ' : '') + `第${b.no}大隊`; };
const hospN = b => { let a = 0; for (const c in b.hosp) a += b.hosp[c]; return a; };
const tplCap = k => D.TEMPLATES[k].r.reduce((a, [t, n]) => a + T[t].cap * n, 0) + 3;
/* 派遣枠。本国へ帰った師団（d.home）は数えない */
const atHome = d => d.home && d.p && P[d.p].nat === 'BL';
const capUsed = () => { let a = 0; for (const i in S.bns) { const b = S.bns[i]; if (!b.dead) a += T[b.type].cap; } for (const k in S.divs) { const d = S.divs[k]; if (d.regs && atHome(d)) for (const b of divBns(d)) a -= T[b.type].cap; } return a; };
const capMax = () => D.CAP0 + Math.floor(S.h / 672) * 2 + D.POL.lv[S.pol.lv].cap + (S.cnt.second ? D.SEND.second : 0);
const unitBns = k => D.UNITS[k][1].flatMap(([, t, n]) => t === '*' ? n.map(x => x[0]) : Array(n).fill(t)), unitCap = k => unitBns(k).reduce((a, t) => a + T[t].cap, 0), unitMen = k => unitBns(k).reduce((a, t) => a + auth(t), 0);
const strOf = d => { if (!isBL(d)) return d.men / d.max; let a = 0, b = 0; for (const x of divBns(d)) { a += x.str; b += x.auth; } return b ? a / b : 0; };
const menOf = d => isBL(d) ? divBns(d).reduce((a, b) => a + b.str, 0) : d.men, maxOf = d => isBL(d) ? divBns(d).reduce((a, b) => a + b.auth, 0) : d.max;
const armyOf = d => d.army ? S.armies.find(a => a.id === d.army) : null, genOf = d => { const a = isBL(d) && armyOf(d); return a && a.gen ? D.GENERALS[a.gen] : null; };
const widthOf = d => isBL(d) ? Math.max(1, divBns(d).filter(b => T[b.type].fr && !b.away).length) : D.KIND[d.k].w;
function speedOf(d) { if (!isBL(d)) return D.KIND[d.k].sp; let s = 0, n = 0; for (const b of divBns(d)) if (T[b.type].fr && !b.away) { s += T[b.type].sp; n++; } const g = genOf(d); return (n ? s / n : 1) * (g && g.sp ? 1 + g.sp : 1); }

/* ======== 開始 ======== */
/* 最初から名簿をつける中隊: 名誉ヘルダーラント師団 第7突撃歩兵連隊 第3大隊 第3中隊 */
function firstCo() { const d = Object.values(S.divs).find(d => isBL(d) && d.regs.length > 1 && d.regs[1].bns.length > 2), b = d && S.bns[d.regs[1].bns[2]]; if (b && b.str > 60) CO.start(S, b, 3, rnd); }
const DF = () => D.DIFF[S.dif === undefined ? 1 : S.dif];
function create(seed, dif) {
  S = { v: 3, mapId: MAP_ID, dif: dif === undefined ? 1 : dif, seed: seed | 0, h: 0, nid: 1, ctl: new Array(NP + 1).fill('NA'), divs: {}, bns: {}, armies: [], act: {}, battles: [], hist: [], news: [], ev: 0, pool: D.POOL0, edu: 60, schools: {}, courses: [], over: '', no: 100, cnt: {}, boost: 0, calm: {}, foeBooks: {}, foeLoss: 0, foeEst: 0, cap: 0, wk: null,
    pol: { sup: 62, lv: 0, pub: 'full', hid: 0, lock: -1, royal: -99, cd: {}, votes: [], elect: 104, sch: 0, wel: 0, seats: {} } };
  C.init(S,seed);
  for (const k in D.POL.parties) S.pol.seats[k] = { up: D.POL.parties[k].up.slice(), lo: D.POL.parties[k].lo.slice() };
  for (const k of D.SCHOOL0) S.schools[k] = { lv: 1, h: -4380, cls: k === 'off' ? 0 : 11 };
  S.wk = wk0(); for (let p = 1; p <= NP; p++) S.ctl[p] = P[p].nat === 'PR' ? 'RG' : P[p].nat;
  const cap = P[PN['ピョール']], jal = P[PN['ジャル']];
  for (let p = 1; p <= NP; p++) if (TH[p] === 'pl' && P[p].x > cap.x + 70 && P[p].y < jal.y + 120) S.ctl[p] = 'RV';
  index(); const plat = q => TH[q] === 'pl', fris = q => TH[q] === 'fr';
  /* 市民革命団 */
  const rv = []; for (let p = 1; p <= NP; p++) if (S.ctl[p] === 'RV') rv.push(p); const fr = rv.filter(p => ADJ[p].some(e => S.ctl[e.to] === 'RG'));
  for (let i = 0; i < D.AI.rv0; i++) mkAI('RV', i % 5 === 4 ? 'inf' : 'mil', fr[i % fr.length], `市民革命団 第${i + 1}市民師団`); for (const k in S.divs) S.divs[k].dig = 4; mkAI('RV', 'inf', PN['ロン'], '市民革命団 武器庫連隊団');
  /* 旧政権軍: 都市と前線を中心に置く */
  const rg = []; for (let p = 1; p <= NP; p++) if (S.ctl[p] === 'RG') rg.push(p); let ni = 1, na = 1, nm = 1;
  const put = (k, p) => mkAI('RG', k, p, k === 'arm' ? `第${na++}プリャーリ機甲師団` : k === 'mtn' ? `第${nm++}プリャーリ山岳師団` : k === 'gar' ? `${P[p].n}警備隊` : k === 'eli' ? '政権親衛師団' : `第${ni++}プリャーリ歩兵師団`);
  for (const p of rg) if (P[p].city) { if (P[p].city.sz >= 2) put('inf', p); else if (rnd() < .6) put('gar', p); }
  const f2 = rg.filter(p => ADJ[p].some(e => S.ctl[e.to] === 'RV')); f2.forEach((p, i) => { if (i % 2 === 0 && !P[p].city) put('inf', p); });
  put('eli', PN['ピョール']);
  for (const [cond, a, b, c] of [[plat, ...D.AI.rg0.pl], [fris, ...D.AI.rg0.fr], [q => !plat(q) && !fris(q), ...D.AI.rg0.vt]]) { const l = rg.filter(cond); for (let i = 0; i < a; i++) put('inf', pick(l)); for (let i = 0; i < b; i++) put('arm', pick(l.filter(p => ['plain', 'city'].includes(P[p].t)))); for (let i = 0; i < c; i++) put('mtn', pick(l.filter(p => ['mountain', 'hill'].includes(P[p].t)))); }
  put('eli', PN['グルーギャ']);
  /* 王国軍 */
  S.sent = {}; const ds = D.FIRST.map((k, i) => { const d = mkDiv(k, PN[i === 3 ? 'ジャル' : 'ジャル港'], 1); d.key = k; S.sent[k] = d.id; return d; }); firstCo();
  ops.army(S, ds.slice(0, 3).map(d => d.id), 'carr'); ops.army(S, [ds[3].id], 'whit');
  S.calm.pl = 24 * DF().calm; daily0(); events(); return S;
}
const wk0 = () => ({ kia: 0, wia: 0, mia: 0, sick: 0, dow: 0, dsick: 0, dis: 0, ret: 0, recv: 0, c: {} });

/* ======== 補給と視界（毎日） ======== */
let SUP_PARENT = [null,null,null];
function supplyMap(sd) {
  const parent = new Int16Array(NP+1).fill(-1); SUP_PARENT[sd]=parent;
  const cost = new Float32Array(NP + 1).fill(99), q = [];
  for (let p = 1; p <= NP; p++) if (friendly(sd, p)) { const c = P[p].city; let s = 99; if (c) { if (P[p].nat !== 'PR') s = 0; else if (c.port) s = sd === 1 ? (c.sz >= 2 ? .4 : 1.6) : 2.2; if (c.sz >= 3) s = Math.min(s, sd === 1 ? .8 : 0); else if (c.sz === 2) s = Math.min(s, sd === 1 ? 2.2 : 1.2); } if (sd === 1 && P[p].c && P[p].nat === 'PR') s = Math.min(s, 3.6); if (s < 99) { cost[p] = s; parent[p]=0; q.push(p); } }
  while (q.length) { let m = 0; for (let i = 1; i < q.length; i++) if (cost[q[i]] < cost[q[m]]) m = i; const p = q[m]; q[m] = q[q.length - 1]; q.pop(); if (foesAt(sd, p).length && !AT[p].some(d => side(d.o) === sd)) continue;
    const cl = climate(p), w = cl === 'mud' || cl === 'tropicRain' ? 1.35 : cl === 'deepwinter' ? 1.4 : cl === 'winter' ? 1.15 : 1;
    for (const e of ADJ[p]) if (friendly(sd, e.to)) { const c = cost[p] + (e.rail ? .38 : D.TER[P[e.to].t].mv * .95 * w + (e.rv ? .2 : 0)) * e.d * D.AI.haul; if (c < cost[e.to] - 1e-4) { if (cost[e.to] === 99) q.push(e.to); cost[e.to] = c; parent[e.to]=p; } } }
  for (let p = 1; p <= NP; p++) cost[p] = cost[p] >= 99 ? 0 : clamp(1.06 - cost[p] * .095, .22, 1); return cost;
}
function vision() {
  VIS = new Uint8Array(NP + 1); const q = []; for (let p = 1; p <= NP; p++) if (friendly(1, p)) { VIS[p] = 1; q.push([p, 3]); }
  for (const k in S.divs) { const d = S.divs[k]; if (!isBL(d) || !d.p) continue; const g = genOf(d); q.push([d.p, 3 + (g && g.see ? 1 : 0) + (divBns(d).some(b => b.type === 'sig' && b.str > 40) ? 1 : 0)]); }
  const best = new Int8Array(NP + 1); while (q.length) { const [p, r] = q.shift(); if (r <= best[p]) continue; best[p] = r; VIS[p] = 1; if (r > 1) for (const e of ADJ[p]) q.push([e.to, r - 1]); else for (const e of ADJ[p]) if (friendly(1, p)) VIS[e.to] = 1; }
}
function cacheDaily() { S.daily = { h: S.h, sup: [Array.from(SUP[1]), Array.from(SUP[2])], vis: Array.from(VIS), parent: [Array.from(SUP_PARENT[1]),Array.from(SUP_PARENT[2])] }; }
function daily0() { S.vp1 = vpShare(); SUP[1] = supplyMap(1); SUP[2] = supplyMap(2); vision(); cacheDaily(); }
function restoreDaily() {
  const c = S.daily;
  if (!c || !Array.isArray(c.sup) || c.sup.length !== 2 || ![...c.sup, c.vis].every(a => Array.isArray(a) && a.length === NP + 1)) return daily0();
  SUP = [null, Float32Array.from(c.sup[0]), Float32Array.from(c.sup[1])]; VIS = Uint8Array.from(c.vis); SUP_PARENT = c.parent ? [null,Int16Array.from(c.parent[0]),Int16Array.from(c.parent[1])] : [null,null,null];
}
/* 切り離された部隊には届かない。重なりすぎると減る */
function supTarget(d) { if (!d.p) return Math.max(.4, d.sup); const sd = side(d.o); let s = SUP[sd][d.p] || 0; const n = AT[d.p].filter(x => side(x.o) === sd).length, c = P[d.p].city, lim = P[d.p].nat !== 'PR' ? 99 : c && c.sz >= 2 ? 8 : c ? 6 : 4; if (n > lim) s -= Math.min(s * .5, (n - lim) * .04); if (!isBL(d)) return s;
  let u = 0; for (const b of divBns(d)) if (b.type === 'sup' && !b.away) u += b.str / b.auth; const g = genOf(d); return s > 0 ? Math.min(1, s + Math.min(.14, u * .07) + (g && g.sup ? g.sup : 0)) : 0; }

/* ======== 戦力 ======== */
const cold = cl => cl === 'winter' || cl === 'deepwinter';
function bnPow(b, key, terr, cl, sup, g) {
  const t = T[b.type]; let m = 1 + (t.t[terr] || 0) + (g && g.ter ? g.ter[terr] || 0 : 0); if (cold(cl)) m += (t.t.snow || 0) + (g && g.snow ? g.snow : 0) - (cl === 'deepwinter' ? .12 : .05); if (cl === 'mud') m += (t.t.mud || 0) - .1;
  if (g) { if (g.b && g.b[b.type]) m += g.b[b.type]; if (key === 'def' && g.def) m += g.def; }
  return t[key] * Math.max(.12, m) * Math.min(1.05, b.str / b.auth) * (.55 + b.exp / 110) * (.55 + b.mor / 155) * (.4 + .6 * sup) * (.88 + .04 * b.cmd.s);
}
/* 師団の戦力。o: river 渡河, land 上陸, drop 降下 */
function divPow(d, key, p, o) {
  const terr = o && o.land ? 'beach' : P[p].t, cl = climate(p), og = .55 + .45 * d.org / 100;
  if (!isBL(d)) { const K = D.KIND[d.k]; let m = 1 + (K.t[terr] || 0) - (cold(cl) ? .06 : 0); if (side(d.o) === 2) m *= DF().q * (S.boost > S.h ? 1.12 : 1); return d.men / 900 * d.q * m * (.4 + .6 * d.sup) * og * (o && o.river ? .72 : 1); }
  const g = genOf(d); let L = 0, U = 0; for (const b of divBns(d)) { if (b.away || b.str < 1) continue; let x = bnPow(b, key, terr, cl, d.sup, g); if (o && o.river) x *= .72 * (1 + (T[b.type].t.river || 0)); if (o && o.land) x *= b.type === 'mar' ? .95 : .62; if (o && o.drop && b.type === 'para') x *= g && g.drop ? 1.25 : 1; if (key === 'atk' && d.regs.find(r => r.id === d.main && r.bns.includes(b.id))) x *= 1.18; if (T[b.type].fr) L += x; else U += x; }
  const sig = divBns(d).some(b => b.type === 'sig' && b.str > b.auth * .3 && !b.away) ? 1.06 : 1; return (L + Math.min(U * .7, L * .9)) * og * sig * (o && o.land && g && g.land ? 1.25 : 1);
}
/* 編制画面で見せる師団の力。補給と組織率が満ちているときの値 */
function rate(d, key, terr, cl) { const g = genOf(d); let L = 0, U = 0; for (const b of divBns(d)) { if (b.away || b.str < 1) continue; let x = bnPow(b, key, terr, cl || 'temperate', 1, g); if (terr === 'beach') x *= b.type === 'mar' ? .95 : .62; if (T[b.type].fr) L += x; else U += x; } return L + Math.min(U * .7, L * .9); }
/* 追い詰められた側ほど粘る。残りの勝利点の割合で決まる */
function lastStand(sd) { const v = S.vp1 === undefined ? .1 : S.vp1; return sd === 1 ? D.AI.last1 * DF().last * clamp(1 - v / D.AI.lastv, 0, 1) : D.AI.last2 * clamp((v - .35) / .45, 0, 1); }
function digMul(d, atts) { let k = 1; for (const a of atts) { const g = genOf(a); if (g && g.dig) k = Math.min(k, 1 - g.dig); if (isBL(a)) { const n = divBns(a).filter(b => b.type === 'sof' && b.str > 50).length; if (n) k = Math.min(k, 1 - Math.min(.5, n * .15)); } } return (1 + d.dig * .06 * k) * (1 + lastStand(side(d.o)) * (P[d.p] && P[d.p].nat === 'PR' ? 1 : 0)); }
/* 攻める側と守る側の力の比。画面の「見込み」にも使う */
function odds(p, att, o) {
  const terr = o && o.land ? 'beach' : P[p].t, TT = D.TER[terr], sd = side(att[0].o), df = foesAt(sd, p); const from = new Set(att.map(d => d.p)), W = TT.w * (1 + .5 * Math.max(0, from.size - 1));
  const list = att.map(d => { const e = d.p && ADJ[d.p].find(x => x.to === p); return { d, w: widthOf(d), P: divPow(d, 'atk', p, { river: e && e.rv, land: d.land && d.land.st === 'fight', drop: d.drop && d.drop.st === 'fight' }) }; }).sort((a, b) => b.P / b.w - a.P / a.w);
  let used = 0, A = 0; const front = []; for (const x of list) { const f = clamp((W - used) / x.w, 0, 1); if (f <= .15 && front.length) continue; A += x.P * f; used += x.w * f; front.push(x.d); }
  if (from.size > 1) { A *= 1 + .06 * (from.size - 1); for (const d of front) { const g = genOf(d); if (g && g.flank) { A *= 1 + g.flank; break; } } }
  if (front.some(d => { const g = genOf(d); return g && g.joint; }) && front.some(d => d.o === 'RV')) A *= 1.10;
  let B = 0, wb = 0; const fd = []; for (const d of df.map(d => ({ d, P: divPow(d, 'def', p) * digMul(d, att) * (d.path.length && !d.ret ? .8 : 1) })).sort((a, b) => b.P - a.P)) { const f = clamp((TT.w * 1.25 - wb) / widthOf(d.d), 0, 1); if (f <= .15 && fd.length) continue; B += d.P * f; wb += widthOf(d.d) * f; fd.push(d.d); }
  return { R: A / Math.max(.4, B * TT.d), A, B: B * TT.d, front, fd, W, used, df, dirs: from.size };
}

/* ======== 損害 ======== */
const WK = ['gsw', 'shell', 'gren', 'mine', 'melee', 'air'];
const tc = (b, c) => b.t.c[c] || (b.t.c[c] = { n: 0, d: 0, r: 0, x: 0, k: 0 });
function admit(b, cause, n, R) {
  n = Math.min(n, b.str); if (n <= 0) return 0; const st = b.str; b.str -= n; b.hosp[cause] = (b.hosp[cause] || 0) + n; if (b.co) CO.hit(S, b, n, st, 'h', cause, CTX, rnd); tc(b, cause).n += n; const w = D.CAUSES[cause].k === 'w'; b.t[w ? 'wia' : 'sick'] += n; S.wk[w ? 'wia' : 'sick'] += n; S.wk.c[cause] = (S.wk.c[cause] || 0) + n;
  if (R) { R[w ? 'wia' : 'sick'] += n; R.c[cause] = (R.c[cause] || 0) + n; } return n;
}
function killed(b, n, R, cause) { n = Math.min(n, b.str); if (n <= 0) return 0; if (b.co) CO.hit(S, b, n, b.str, 'k', cause, CTX, rnd); b.str -= n; b.t.kia += n; S.wk.kia += n; tc(b, cause).k += n; if (R) { R.kia += n; R.k[cause] = (R.k[cause] || 0) + n; } return n; }
function missing(b, n, R) { n = Math.min(n, b.str); if (n <= 0) return 0; if (b.co) CO.hit(S, b, n, b.str, 'm', '', CTX, rnd); b.str -= n; b.t.mia += n; S.wk.mia += n; if (R) R.mia += n; return n; }
function changeCmd(b, fate) { b.old.push({ n: b.cmd.n, r: b.cmd.r, g: b.cmd.g, from: b.cmd.from, to: S.h, fate }); const o = b.cmd.n; b.cmd = officer(); log(b, `大隊長 ${o} ${fate}。後任は${b.cmd.r} ${b.cmd.n}${b.cmd.g ? `（士官大学校第${b.cmd.g}期）` : ''}`); }
/* 師団に損害を与える。fr=兵力に対する割合 */
function hurt(d, fr, B, retreat) {
  if (fr <= 0) return 0; const rec = B && B.rec ? S.battles.find(r => r.id === B.rec) : null;
  if (!isBL(d)) {
    const n = Math.min(d.men, Math.round(d.men * fr * rr(.8, 1.2))), x = aiPart(rec, d);
    if (x && !x.e) x.e = rr(1.05, 1.8);
    changeAI(d, n, 'l', x);
    return n;
  }
  const terr = B ? (B.land ? 'beach' : P[B.p].t) : P[d.p || 1].t, g = genOf(d), bs = divBns(d), mp = bs.some(x => x.type === 'mp' && !x.away); let tot = 0; CTX = [rec ? rec.id : 0, B ? B.p : d.p || 0];
  for (const b of bs) {
    if (b.away || b.str < 1) continue; const main = d.regs.find(r => r.id === d.main), R = rec ? partOf(rec, d, b) : null, st0 = b.str;
    const n = bin(b.str, clamp(fr * T[b.type].ex * (main.bns.includes(b.id) && !retreat ? 1.35 : 1) * (1.12 - .04 * b.cmd.s) * rr(.6, 1.45), 0, .7)); if (!n) continue; tot += n;
    const mia = bin(n, (retreat ? .22 : .05) * (mp ? .6 : 1) * (g && g.mia ? g.mia : 1)), kia = bin(n - mia, .21), w = (D.WOUND[terr] || D.WOUND.plain), ks = splitW(kia, w), ws = splitW(n - mia - kia, w);
    WK.forEach((c, i) => { killed(b, ks[i], R, c); admit(b, c, ws[i], R); }); missing(b, mia, R); admit(b, 'psy', bin(n - mia - kia, .11 * (mp ? .6 : 1)), R);
    const r = n / st0; b.mor = clamp(b.mor - r * 120, 5, 100); b.exp = clamp(b.exp + .35, 0, 96);
    if (rnd() < r * .8) { const f = rnd() < .45 ? '戦死' : '負傷後送'; if (rec) rec.notes.push({ h: S.h, x: `${bnName(b)} 大隊長 ${b.cmd.r} ${b.cmd.n} ${f}` }); changeCmd(b, f); }
    if (b.str < b.auth * .15 && st0 >= b.auth * .15) { log(b, `${rec ? rec.name + 'で' : ''}壊滅。残存${b.str}名`); if (rec) rec.notes.push({ h: S.h, x: `${bnName(b)}が壊滅（残存${b.str}名）` }); news(`${bnName(b)}が壊滅。残存${b.str}名`, 'bad', d.p); }
  }
  return tot;
}

/* ======== 戦い ======== */
const RES = { peace:'講和', win: '攻略', hold: '撃退', lost: '失陥', stop: '攻撃中止', fail: '上陸失敗' };
function partOf(rec, d, b) { let x = rec.part[b.id]; if (!x) { const r = d.regs.find(r => r.bns.includes(b.id)); x = rec.part[b.id] = { divId: d.id, regId: r.id, bnId: b.id, ...(OP.attribution(S,d) ? {opId:OP.attribution(S,d)} : {}), d: d.name, r: r.name, n: bnShort(b), ty: b.type, st: b.str, kia: 0, wia: 0, mia: 0, sick: 0, c: {}, k: {} }; if (!b.bt.includes(rec.id)) b.bt.push(rec.id); } return x; }
const sumPart = B => Object.values(B.part).reduce((a, p) => { a.st += p.st; a.kia += p.kia; a.wia += p.wia; a.mia += p.mia; a.sick += p.sick; return a; }, { st: B.st0 || 0, kia: 0, wia: 0, mia: 0, sick: 0 });
/* まわりの師団の配置を写し取る [州, 国, 兵種, 師団数] */
function snap(p) { const near = new Set([p]); for (const e of ADJ[p]) { near.add(e.to); for (const f of ADJ[e.to]) near.add(f.to); } const o = []; for (const q of near) { const G = {}; for (const d of AT[q]) { const k = isBL(d) ? 'BL' : d.o, g = G[k] = G[k] || { n: 0, t: {} }, ty = isBL(d) ? mainTy(d) : d.k; g.n++; g.t[ty] = (g.t[ty] || 0) + 1; } for (const k in G) o.push([q, k, Object.keys(G[k].t).sort((a, b) => G[k].t[b] - G[k].t[a])[0], G[k].n]); } return o; }
const mainTy = d => { const c = {}; for (const b of divBns(d)) if (T[b.type].fr) c[b.type] = (c[b.type] || 0) + 1; return Object.keys(c).sort((a, b) => c[b] - c[a])[0] || 'inf'; };
/* 王国軍が加わった戦いだけ、詳報を作る */
function record(B, ds) {
  if (!B.rec) {
    const bl = ds.find(isBL), kind = side(bl.o) === B.side ? 'atk' : 'def', old = S.battles.length && S.battles.slice(-12).find(r => r.p === B.p && r.kind === kind && r.end !== null && S.h - r.end < 120 && r.res === (kind === 'atk' ? 'stop' : 'hold'));
    if (old) { old.end = null; old.res = ''; B.rec = old.id; }
    else { const n = S.battles.filter(r => r.p === B.p).length + 1, r = { id: id(), p: B.p, name: (n > 1 ? `第${n}次` : '') + `${P[B.p].n}の戦い`, terr: B.land ? 'beach' : P[B.p].t, kind, land: B.land ? 1 : 0, cl: climate(B.p), start: S.h, end: null, res: '', part: {}, ally: [], foe: [], foeDetail: true, notes: [], days: [] }; r.sn = snap(B.p); S.battles.push(r); B.rec = r.id; }
  }
  const r = S.battles.find(x => x.id === B.rec);
  for (const d of ds) {
    if (isBL(d)) {
      for (const b of divBns(d)) if (!b.away && b.str > 0) partOf(r, d, b);
    } else if (r.foeDetail && side(d.o) === 2) aiPart(r, d);
  }
  const fr = r.fr = r.fr || []; for (const i of B.att) { const d = S.divs[i]; if (!d) continue; if (d.p && !fr.includes(d.p)) fr.push(d.p); if (d.land) r.lf = d.land.from; if (d.drop) r.dp = 1; } return r;
}
function join(p, d, o) { let B = S.act[p]; if (!B) B = S.act[p] = { p, side: side(d.o), att: [], h0: S.h, land: o && o.land ? 1 : 0, R: 1, rec: '' }; if (B.side !== side(d.o)) return null; if (!B.att.includes(d.id)) B.att.push(d.id); d.dig = 0; return B; }
function battles() {
  for (const k in S.act) {
    const B = S.act[k], p = B.p; B.att = B.att.filter(i => { const d = S.divs[i]; return d && !d.ret && ((d.path[0] === p && d.p) || (d.land && d.land.st === 'fight' && d.land.to === p) || (d.drop && d.drop.st === 'fight' && d.drop.to === p)); }); const att = B.att.map(i => S.divs[i]), df = foesAt(B.side, p);
    if (!df.length) { closeB(B, 'att'); continue; } if (!att.length) { closeB(B, 'def'); continue; }
    if (att.some(isBL) || df.some(isBL)) record(B, att.concat(df));
    const o = odds(p, att), R = B.R = o.R; B.W = o.W; B.fa = o.front.length; B.fd = o.fd.length;
    const push = d => { const a = isBL(d) && armyOf(d); return a && a.mode === 'push' && B.att.includes(d.id) ? 1 : 0; }, og = d => isBL(d) ? divBns(d).reduce((a, b) => T[b.type].fr ? [a[0] + T[b.type].og * (.8 + b.exp / 250), a[1] + 1] : a, [0, 0]).reduce((a, b) => a / Math.max(1, b)) : D.KIND[d.k].og;
    const da = D.AI.org * Math.pow(1 / R, .85), dd = D.AI.org * Math.pow(R, .85);
    for (const d of o.front) { d.org = Math.max(0, d.org - clamp(da, .12, 3.2) / og(d) * rr(.8, 1.2)); d.lf = (d.lf || 0) + D.AI.kill * clamp(.00034 * Math.pow(1 / R, .7), .00012, .0013) * (push(d) ? 1.7 : 1) * (B.land ? 1.7 : 1); }
    for (const d of o.fd) { d.org = Math.max(0, d.org - clamp(dd, .12, 3.4) / og(d) * rr(.8, 1.2) * (o.front.some(push) ? 1.2 : 1)); d.lf = (d.lf || 0) + D.AI.kill * clamp(.00030 * Math.pow(R, .7), .0001, .0013); }
    B.pa = att.reduce((a, d) => a + d.org, 0) / att.length; B.pd = df.reduce((a, d) => a + d.org, 0) / df.length;
    for (const d of att) if (d.org < 16) quit(d, B); for (const d of df) if (d.org < 7) retreat(d, B);
  }
}
/* 攻撃をやめる */
function quit(d, B) { flush(d, B); d.cd = S.h + 60; if (d.land) return landFail(d, B); if (d.drop) return dropFail(d, B); d.path = []; d.mv = 0; }
function flush(d, B, ret) { if (d.lf) { const n = hurt(d, d.lf, B, ret); d.lf = 0; if (B && B.rec && isBL(d)) { const r = S.battles.find(x => x.id === B.rec), day = Math.floor(S.h / 24); let x = r.days[r.days.length - 1]; if (!x || x.d !== day) r.days.push(x = { d: day, l: 0, r: +B.R.toFixed(2) }); x.l += n; x.r = +B.R.toFixed(2); } } }
/* 退却。退路がなければ降伏 */
function retreat(d, B) {
  const sd = side(d.o); flush(d, B); hurt(d, isBL(d) ? .035 : .05, B, true); const from = d.p;
  const c = ADJ[from].filter(e => friendly(sd, e.to) && !foesAt(sd, e.to).length && !(S.act[e.to] && S.act[e.to].side !== sd && AT[e.to].length === 0)).map(e => ({ e, s: (SUP[sd][e.to] || 0) * 3 + AT[e.to].filter(x => side(x.o) === sd).length * .3 - ADJ[e.to].filter(q => hostile(sd, q.to)).length * .35 })).sort((a, b) => b.s - a.s);
  if (!c.length) return surrender(d, B); d.ret = 1; d.path = [c[0].e.to]; d.mv = 0; d.org = Math.max(d.org, 4); d.dig = 0; if (isBL(d)) { news(`${d.name}が${P[from].n}から退却`, 'bad', from); d.man = 0; }
}
/* 退却の道が途中で断たれたら、別の道を探す。なければ包囲されたとみなす */
function reroute(d) {
  const sd = side(d.o); d.path = []; d.mv = 0; if (friendly(sd, d.p) && !(S.act[d.p] && S.act[d.p].side !== sd)) { d.ret = 0; d.man = 0; return; }
  const c = ADJ[d.p].filter(e => friendly(sd, e.to)).sort((a, b) => (SUP[sd][b.to] || 0) - (SUP[sd][a.to] || 0))[0]; if (c) d.path = [c.to]; else surrender(d, null);
}
function surrender(d, B) {
  CTX = [B && B.rec || 0, d.p]; const p = d.p, sd = side(d.o); const near = d.drop ? [] : breakout(d);
  if (near.length && rnd() < (isBL(d) ? .92 : .55)) { const q = near[0], rec = B && B.rec && S.battles.find(r => r.id === B.rec), f = isBL(d) ? rr(.18, .34) : rr(.35, .6); let n = 0;
    if (isBL(d)) { for (const b of divBns(d)) if (!b.away) { const m = missing(b, bin(b.str, f), rec ? partOf(rec, d, b) : null); n += m; log(b, `${P[p].n}の包囲を突破して${P[q].n}へ脱出。${m}名が行方不明`); } news(`${d.name}が${P[p].n}の包囲を突破。${n.toLocaleString()}名が行方不明`, 'big', p); }
    else { n = Math.round(d.men * f); changeAI(d, n, 'cap', sd === 2 ? aiPart(rec, d) : null); }
    setP(d, q); d.org = 4; d.path = []; d.mv = 0; d.ret = 0; d.dig = 0; d.man = 0; d.cd = S.h + 96; return; }
  if (isBL(d) && P[p].c) { const port = ports(1).filter(q => q !== p).sort((a, b) => Math.hypot(P[a].x - P[p].x, P[a].y - P[p].y) - Math.hypot(P[b].x - P[p].x, P[b].y - P[p].y))[0]; if (port) { const rec = B && B.rec && S.battles.find(r => r.id === B.rec); let n = 0; for (const b of divBns(d)) if (!b.away) { const m = missing(b, bin(b.str, .38), rec ? partOf(rec, d, b) : null); n += m; log(b, `${P[p].n}で退路を断たれ、海から脱出。${m}名が行方不明`); } news(`${d.name}が${P[p].n}から海路で脱出。${n.toLocaleString()}名が行方不明`, 'big', p); sail(d, port); d.org = 5; return; } }
  if (isBL(d)) { let n = 0; const rec = B && B.rec && S.battles.find(r => r.id === B.rec); for (const b of divBns(d).slice()) { if (b.away) continue; const m = missing(b, b.str, rec ? partOf(rec, d, b) : null); n += m; log(b, `${P[p].n}で包囲され降伏。${m}名が捕虜・行方不明`); b.dead = bnName(b); b.deadH = S.h; } news(`${d.name}が${P[p].n}で包囲され降伏。${n.toLocaleString()}名が捕虜・行方不明`, 'big', p); polShift(-10); }
  else {
    const n = d.men, rec = B && B.rec && S.battles.find(r => r.id === B.rec);
    fell(d, n);
    changeAI(d, n, 'cap', aiPart(rec, d));
    if (VIS && VIS[p]) news(`${d.name}が${P[p].n}で包囲され降伏。捕虜${n.toLocaleString()}名`, sd === 2 ? 'win' : 'bad', p);
  }
  kill(d);
}
const breakout = d => { const sd = side(d.o), dd = distFrom(d.p, 0, 4), o = []; for (let q = 1; q <= NP; q++) if (dd[q] > 1 && friendly(sd, q) && !foesAt(sd, q).length && (SUP[sd][q] || 0) > .2) o.push(q); return o.sort((a, b) => dd[a] - dd[b]); };
/* 降伏・壊滅した敵師団の記録 [時, 名前, 型, 捕虜, 州, 国, id] */
const fell = (d, cap) => { if (side(d.o) === 2) (S.fallen = S.fallen || []).push([S.h, d.name, d.k, cap, d.p, d.o, d.id]); };
function kill(d) { if (d.regs) (S.gone = S.gone || []).push({ id: d.id, name: d.name, h: S.h, p: d.p, tr: d.tr || [], bns: d.regs.flatMap(r => r.bns), end: 1 }); if (d.p) setP(d, 0); delete S.divs[d.id]; for (const a of S.armies) a.divs = a.divs.filter(i => i !== d.id); }
function closeB(B, w) {
  delete S.act[B.p]; for (const i of B.att) { const d = S.divs[i]; if (d) flush(d, B); } for (const d of AT[B.p]) if (!B.att.includes(d.id)) flush(d, B); if (!B.rec) return;
  const r = S.battles.find(x => x.id === B.rec), atk = r.kind === 'atk'; r.end = S.h; r.res = w === 'peace' ? 'peace' : w === 'att' ? (atk ? 'win' : 'lost') : (atk ? (B.land ? 'fail' : 'stop') : 'hold'); const s = sumPart(r), good = r.res === 'win' || r.res === 'hold';
  for (const i in r.part) { const b = S.bns[i], q = r.part[i]; if (!b || b.dead) continue; log(b, `${r.name}（${RES[r.res]}）。戦死${q.kia}、戦傷${q.wia}、行方不明${q.mia}`); if (good) b.mor = clamp(b.mor + 6, 5, 100); b.exp = clamp(b.exp + 1, 0, 96); }
  if (good) for (const [i, q] of Object.entries(r.part).filter(([i, q]) => S.bns[i] && !S.bns[i].dead && T[q.ty].atk > .5 && q.kia + q.wia >= q.st * .10).sort((a, b) => (b[1].kia + b[1].wia) / b[1].st - (a[1].kia + a[1].wia) / a[1].st).slice(0, 2)) if (rnd() < .5) { const b = S.bns[i]; b.hon.push({ h: S.h, n: D.HONOR, b: r.name }); if (b.co) CO.note(S, b, ['a', r.id]); log(b, `${r.name}の功により${D.HONOR}`); r.notes.push({ h: S.h, x: `${bnName(b)}に${D.HONOR}` }); news(`${bnName(b)}に${D.HONOR}`, 'hon', r.p); }
  if (s.kia + s.wia + s.mia > 60 || r.res === 'lost' || P[r.p].city) news(`${r.name}：${RES[r.res]}。戦死${s.kia}、戦傷${s.wia}、行方不明${s.mia}`, good ? 'win' : 'bad', r.p); for (const i in r.part) { const q = r.part[i]; if (!q.kia && !q.wia && !q.mia && !q.sick) { (r.quiet ||= []).push({ ...q, bnId: i }); r.st0 = (r.st0 || 0) + q.st; delete r.part[i]; } } B.rec = '';
}

/* ======== 移動 ======== */
function hopHours(d, e, retr) { const t = D.TER[P[e.to].t], cl = climate(e.to); let h = e.d * D.HOP * t.mv * (cl === 'mud' || cl === 'tropicRain' ? 1.35 : cl === 'deepwinter' ? 1.35 : cl === 'winter' ? 1.15 : 1) * (e.rv ? 1.2 : 1); let v = speedOf(d); if (v > 1.2 && t.mv > 1.5) v = 1.05; if (e.rail && friendly(side(d.o), e.to)) h *= .45; return h / v / (retr ? 1.7 : 1); }
function moves() {
  for (const k in S.divs) {
    const d = S.divs[k]; if (!d) continue; if (d.wait) d.wait = 0; if (d.sea) { voyage(d); continue; } if (d.land) { landing(d); continue; } if (d.drop) { dropping(d); continue; } if (d.ret && d.p && (!d.path.length || hostile(side(d.o), d.path[0]))) { reroute(d); continue; } if (!d.path.length || !d.p) continue;
    const nx = d.path[0], sd = side(d.o); if (nx < 0) { const port = ports(sd); if (!port.includes(d.p)) { d.path = []; continue; } if (!friendly(sd, -nx)) { d.path = []; if (isBL(d)) news(`${d.name}：行き先の港が敵に取られた`, 'bad', d.p); continue; } d.path.shift(); sail(d, -nx); continue; }
    const e = ADJ[d.p].find(q => q.to === nx); if (!e || side(ctl(nx)) === 0) { d.path = []; continue; }
    if (!d.ret && foesAt(sd, nx).length) { if (d.cd > S.h) continue; if (d.org < 22) { d.path = []; d.mv = 0; continue; } if (d.grp && d.path.length === 1 && S.h - d.grp[1] < 480 && !(S.act[nx] && S.act[nx].side === sd) && Object.values(S.divs).some(x => x.grp && x.grp[0] === d.grp[0] && x.path.length > 1 && x.path[x.path.length - 1] === nx)) { d.wait = 1; continue; } const B = join(nx, d); if (!B) { continue; } d.mv = Math.min(d.mv + 1, hopHours(d, e) * .8); continue; }
    if (S.act[d.p] && S.act[d.p].side !== sd && !d.ret && friendly(sd, nx)) { d.path = []; d.mv = 0; continue; }   // 守っている最中は動けない
    d.mv++; d.dig = 0; if (d.mv >= hopHours(d, e, d.ret)) arrive(d, nx);
  }
}
function arrive(d, p) {
  const sd = side(d.o), was = ctl(p); setP(d, p); d.path.shift(); d.mv = 0; d.ret = 0; if (hostile(sd, p)) { take(p, d.o, was); d.org = Math.max(8, d.org - D.AI.tire); } if (!d.path.length) d.man = 0;
}
/* 支配の移り変わりを残す。[時, 州, 前の支配, 後の支配] */
function turned(p, was) { if (was !== S.ctl[p]) (S.tl = S.tl || []).push([S.h, p, was, S.ctl[p]]); }
function take(p, o, was) {
  const own = P[p].nat, was0 = S.ctl[p]; S.ctl[p] = own === 'PR' ? (side(o) === 1 ? 'RV' : 'RG') : side(own) === side(o) ? own : o; /* 解放した土地は革命側に渡す */ turned(p, was0); if (o === 'BL') { const l = S.lib = S.lib || [0, 0]; l[0]++; if (P[p].city) l[1]++; } const c = P[p].city, sd = side(o); FR = {}; D1.clear();
  if (c && c.vp >= 4) { const big = c.vp >= 8; news(sd === 1 ? `${D.NATIONS[o].n}が${P[p].n}を解放` : `旧政権軍が${P[p].n}を奪った`, sd === 1 ? (big ? 'big' : 'win') : (big ? 'big' : 'bad'), p); if (o === 'BL') { polShift(c.vp >= 20 ? 7 : big ? 3 : 1.2); } else if (sd === 2) polShift(-(c.vp >= 20 ? 6 : big ? 2.5 : 1)); else polShift(big ? 1 : .3); if (o === 'BL') { for (const a of S.armies) if (a.gen && D.GENERALS[a.gen].vp && a.divs.some(i => S.divs[i] && S.divs[i].p === p)) polShift(1); } }
}
/* 海 */
const ports = sd => { const o = []; for (let p = 1; p <= NP; p++) if (P[p].city && P[p].city.port && friendly(sd, p)) o.push(p); return o; };
/* 近海は速く、外洋は遅い */
const seaHours = l => Math.max(24, l > 900 ? 100 + (l - 900) / D.SEND.sea : l / 9);
function sail(d, to, land) { const r = seaRoute(d.p, to); d.sea = { a: d.p, b: to, t: 0, need: seaHours(r.len) + (d.conv ? D.SEND.load : 0), sunk: rnd() < (land ? .10 : .045) ? rr(.2, .9) : 0, land: land ? 1 : 0 }; setP(d, 0); d.dig = 0; if (isBL(d)) for (const b of divBns(d)) if (!b.away) log(b, `${P[d.sea.a].n}から${P[to].n}へ出航`); }
function voyage(d) {
  const s = d.sea; s.t++; if (s.sunk && s.t / s.need > s.sunk) { s.sunk = 0; CTX = [0, 0]; if (isBL(d)) { const b = pick(divBns(d).filter(b => !b.away && b.str > 40)); if (b) { const k = killed(b, bin(b.str, rr(.1, .45)), null, 'sea'), h = admit(b, 'sea', bin(b.str, .15), null); log(b, `輸送船が沈没。海没${k}名、救助後入院${h}名`); news(`${bnName(b)}を乗せた輸送船が沈没。海没${k}名`, 'bad'); } } else changeAI(d, d.men - Math.round(d.men * .85), 'other'); }
  if (s.t < s.need) return; const to = s.b, sd = side(d.o); d.sea = null; d.conv = 0;
  if (s.land) { d.land.st = 'fight'; d.land.t = 0; d.p = 0; return; }
  if (hostile(sd, to)) { const q = ports(sd).sort((a, b) => Math.hypot(P[a].x - P[to].x, P[a].y - P[to].y) - Math.hypot(P[b].x - P[to].x, P[b].y - P[to].y))[0]; if (!q) return kill(d); d.sea = { a: to, b: q, t: 0, need: seaHours(seaRoute(to, q).len), sunk: 0 }; d.path = []; return; }
  setP(d, to); d.org = Math.min(d.org, 70); if (!d.path.length) d.man = 0; if (isBL(d)) { news(atHome(d) ? `${d.name}が本国へ帰還` : `${d.name}が${P[to].n}に到着`, '', to); for (const b of divBns(d)) if (!b.away) log(b, `${P[to].n}に上陸、到着`); }
}
/* 上陸や降下で、前線とつながらない土地に入ったら、そこを軍の前線にする */
function footing(d) { const a = armyOf(d); if (a && !(a.front && friendly(1, a.front) && distFrom(d.p, 1)[a.front] >= 0)) { a.front = d.p; a.goal = 0; a.exec = 0; a.stuck = 0; } }
/* 上陸作戦: 準備 → 航海 → 海岸の戦い */
function landing(d) {
  const L = d.land; if (L.st === 'prep') { if (d.path.length) { d.land = null; moves1(d); d.land = L; return; } if (d.p !== L.from) { d.land = null; return; } L.t++; const G = Object.values(S.divs).filter(x => x.land && x.land.g === L.g && x.land.st === 'prep'), rdy = G.every(x => x.p === x.land.from && !x.path.length && x.land.t >= x.land.need); if (L.t >= L.need && (rdy || L.t > L.need + 960)) for (const x of rdy ? G : [d]) { x.land.st = 'sail'; sail(x, L.to, 1); } return; }
  if (L.st !== 'fight') return; const df = foesAt(1, L.to); if (df.length) { join(L.to, d, { land: 1 }); return; }
  setP(d, L.to); d.land = null; d.org = Math.max(12, d.org - 12); if (hostile(1, d.p)) take(d.p, 'BL'); footing(d); news(`${d.name}が${P[d.p].n}に上陸`, 'big', d.p); for (const b of divBns(d)) if (!b.away) log(b, `${P[d.p].n}に上陸`);
}
function moves1(d) { const nx = d.path[0], e = ADJ[d.p].find(q => q.to === nx); if (!e || !friendly(1, nx)) { d.path = []; return; } d.mv++; if (d.mv >= hopHours(d, e)) arrive(d, nx); }
function landFail(d, B) { const L = d.land; d.land = null; hurt(d, .16, B, true); for (const b of divBns(d)) if (!b.away) log(b, `${P[L.to].n}への上陸に失敗し、撤収`); news(`${d.name}の上陸が失敗。${P[L.from].n}へ引き返す`, 'big', L.to); const q = friendly(1, L.from) ? L.from : ports(1)[0]; d.sea = { a: L.to, b: q, t: 0, need: seaHours(seaRoute(L.to, q).len), sunk: 0 }; }
/* 空挺降下 */
function dropping(d) {
  const L = d.drop; if (L.st === 'prep') { if (++L.t < L.need) return; if (!hostile(1, L.to)) { d.drop = null; return; } L.st = 'fight'; setP(d, 0); CTX = [0, L.to]; for (const b of divBns(d)) if (!b.away) { const n = admit(b, 'drop', bin(b.str, .035)); log(b, `${P[L.to].n}に降下。降下時の負傷${n}名`); } d.org = Math.min(d.org, 72); news(`${d.name}が${P[L.to].n}に降下`, 'big', L.to); return; }
  if (foesAt(1, L.to).length) { join(L.to, d, {}); return; } setP(d, L.to); d.drop = null; d.sup = .6; if (hostile(1, d.p)) take(d.p, 'BL'); footing(d);
}
function dropFail(d, B) { const p = d.drop.to; d.drop = null; setP(d, p); surrender(d, B); }

/* ======== 毎日 ======== */
const medLevel = d => clamp(.74 + (d ? Math.min(.28, divBns(d).filter(b => b.type === 'med').reduce((a, b) => a + .14 * b.str / b.auth, 0)) : 0) + (S.schools.mdc ? S.schools.mdc.lv * .08 : 0) + S.pol.wel * .05, .1, 1.25);
function health() {
  for (const k in S.divs) {
    const d = S.divs[k]; if (!isBL(d)) continue; const p = d.p, med = medLevel(d), cl = p ? climate(p) : 'temperate', g = genOf(d), home = p && P[p].nat === 'BL', act = p && (S.act[p] || (d.path[0] && S.act[d.path[0]] && S.act[d.path[0]].att.includes(d.id))), rec = act && act.rec ? S.battles.find(r => r.id === act.rec) : p && S.act[d.path[0]] && S.act[d.path[0]].rec ? S.battles.find(r => r.id === S.act[d.path[0]].rec) : null;
    CTX = [rec ? rec.id : 0, p || 0];
    for (const b of divBns(d)) {
      if (b.away || b.str < 1) continue; const R = rec && rec.part[b.id], m = clamp(1.65 - med, .45, 1.6) * (1 + (1 - d.sup) * 1.3) * (home ? .25 : act ? 1.25 : d.path.length ? 1.05 : .75) / 7;
      for (const c in D.SICK[cl]) { let r = D.SICK[cl][c] / 1000 * m; if (b.type === 'jgl' && ['mal', 'dys', 'skin', 'bite', 'inj'].includes(c)) r *= .62; if (b.type === 'des' && (c === 'heat' || c === 'dys')) r *= .5; if (c === 'fro' || c === 'foot') r *= (b.type === 'ski' ? .35 : b.type === 'mtn' ? .65 : 1) * (g && g.snow ? .6 : 1); admit(b, c, bin(b.str, r), R); }
      if (d.sup < .45) admit(b, 'mnt', bin(b.str, (.45 - d.sup) * .009), R); b.mor = clamp(b.mor + (act ? 0 : d.path.length ? .4 : 1.1) - (d.sup < .4 ? 1 : 0), 5, 100);
    }
  }
}
function hospitals() {
  const loc = {}; for (const k in S.divs) { const d = S.divs[k]; if (isBL(d)) { const m = medLevel(d); for (const r of d.regs) for (const i of r.bns) loc[i] = [m, d.sup]; } } const m0 = medLevel(null);
  for (const i in S.bns) { const b = S.bns[i], [med, sup] = loc[i] || [m0, .8];
    for (const c in b.hosp) { const C = D.CAUSES[c], n = b.hosp[c], x = tc(b, c), die = bin(n, C.die / 7 * clamp(2.1 - 1.4 * med, .3, 1.9) * (1 + Math.max(0, .6 - sup) * 2.5)), ret = bin(n - die, C.ret / 7 * (.65 + med * .45) * (.6 + .4 * sup)), dis = bin(n - die - ret, C.dis / 7), k = C.k === 'w' ? 'dow' : 'dsick'; if (b.co) CO.ward(S, b, c, n, die, ret, dis, rnd);
      b.hosp[c] -= die + ret + dis; if (!b.hosp[c]) delete b.hosp[c]; x.d += die; x.r += ret; x.x += dis; b.t[k] += die; b.t.dis += dis; b.t.ret += ret; S.wk[k] += die; S.wk.dis += dis; S.wk.ret += ret; if (b.dead) { S.pool += ret; b.t.tout += ret; } else b.str += ret; } }
}
function replacements() {
  const L = D.POL.lv[S.pol.lv]; if (S.pool < L.pool * 14) S.pool += Math.round(L.pool / 7 * rr(.8, 1.2)); const q0 = L.q + (S.council.seats[0]===1?3:0) + (S.schools.inf ? S.schools.inf.lv * 9 : 0); const ds = Object.values(S.divs).filter(d => isBL(d) && d.p && d.repl).map(d => { const g = genOf(d); return [d, d.repl + (g && g.org ? .5 : 0)]; }).sort((a, b) => b[1] - a[1]);
  for (const [d] of ds) { const g = genOf(d), bs = divBns(d), q = q0 + (bs.some(b => b.type === 'edu' && !b.away) ? 8 : 0) + (g && g.q ? g.q : 0), act = S.act[d.p]; if (d.sup < .15) continue;
    for (const b of bs.filter(b => b.str < b.auth).sort((a, b) => a.str / a.auth - b.str / b.auth)) { const n = Math.floor(Math.min(b.auth * (b.away || P[d.p].nat === 'BL' ? .05 : act ? .008 : .022) * (.3 + .7 * d.sup) + rnd(), b.auth - b.str, S.pool)); if (n <= 0) continue; b.exp = (b.exp * b.str + q * n) / (b.str + n); if (b.co) CO.join(S, b, n, b.str, rnd); b.str += n; S.pool -= n; b.t.recv += n; S.wk.recv += n; } }
}
function recover() {
  for (const k in S.divs) { const d = S.divs[k], t = supTarget(d); d.sup += clamp(t - d.sup, -.10, .16); const inB = d.p && (S.act[d.p] || (d.path[0] > 0 && S.act[d.path[0]] && S.act[d.path[0]].att.includes(d.id)));
    if (!inB && !d.ret) { const g = genOf(d), st = strOf(d); d.org = Math.min(100 * clamp(.45 + st * .62, .3, 1), d.org + D.AI.rec * (isBL(d) && S.council.seats[0]===2 ? 1.06 : 1) * (.25 + .75 * d.sup) * (d.path.length ? .45 : 1) * (g && g.org ? 1 + g.org : 1)); if (!d.path.length && d.p) { const e = isBL(d) ? divBns(d).filter(b => b.type === 'eng' && b.str > 60).length : 0; d.dig = Math.min(5, d.dig + .4 + e * .12); } }
    if (d.sup < .1) { d.org = Math.max(0, d.org - 4); if (!isBL(d)) changeAI(d, d.men - Math.round(d.men * .985), 'other'); }
    if (!isBL(d)) { if (!inB && d.men < d.max && d.sup > .3) changeAI(d, Math.min(d.max - d.men, Math.round(d.max * D.AI.ref * d.sup * (side(d.o) === 2 ? DF().ref : 1))), 'recv'); if (d.men < d.max * .12) { fell(d, 0); kill(d); } } }
  for (const k in S.act) { const B = S.act[k]; for (const i of B.att) if (S.divs[i]) flush(S.divs[i], B); for (const d of AT[B.p].slice()) if (!B.att.includes(d.id)) flush(d, B); }
}
function schoolDay() {
  for (const c of S.courses.slice()) { if (--c.left > 0) continue; const b = S.bns[c.bn]; S.courses.splice(S.courses.indexOf(c), 1); if (!b || b.dead) continue;
    const sc = S.schools[c.school], cl = ++sc.cls, out = Math.round(b.str * (T[c.to].drop || .06) * rr(.8, 1.2)), from = T[b.type].n; if (b.co && out) CO.hit(S, b, out, b.str, 'o', '', [0, 0], rnd); b.str -= out; b.t.tout += out; S.pool += out; b.away = 0; b.type = c.to; b.auth = auth(c.to); if (b.str > b.auth) { const x = b.str - b.auth; if (b.co) CO.hit(S, b, x, b.str, 'o', '', [0, 0], rnd); b.str -= x; b.t.tout += x; S.pool += x; } b.exp = clamp(b.exp + 12 + sc.lv * 5, 0, 96); b.mor = clamp(b.mor + 12, 0, 100); if (b.co) CO.note(S, b, ['s', c.school, cl, c.to]);
    log(b, `${D.SCHOOLS[c.school].n}第${cl}期を修了。${from}から${T[c.to].n}へ転科（不合格・余剰${out}名は補充隊へ）`); news(`${bnName(b)}が${D.SCHOOLS[c.school].n}第${cl}期を修了し、${T[c.to].n}になった`, 'win'); }
}

/* ======== 政治（毎週） ======== */
const week = () => Math.floor(S.h / 168), polShift = x => { S.pol.sup = clamp(S.pol.sup + x, 0, 100); };
function politics() {
  const p = S.pol, w = S.wk, dead = w.kia + w.mia + w.dow + w.dsick, f = D.POL.pub[p.pub].f; polShift(-dead * f + (56 - p.sup) * .012 + .10 - D.POL.lv[p.lv].dr); if (p.pub !== 'full') p.hid += Math.round(dead * (p.pub === 'hide' ? .9 : .4)); C.settle(S);
  if (p.hid > 600 && rnd() < Math.min(.12, p.hid / 180000)) { const hit = Math.min(26, 5 + p.hid * .0011); polShift(-hit); p.pub = 'full'; p.lock = week() + 26; news(`国務監査委員会が、公表していなかった死者・行方不明${p.hid.toLocaleString()}名を報告`, 'big', 0, `国防委員会の調査で明らかになった。支持率が${hit.toFixed(0)}下がり、26週間は全部公表になる。`); p.hid = 0; }
  if (week() >= p.elect) election();
  if (p.sup < 12) { S.council.seats.fill(0); S.council.since.fill(0); p.sup = 38; p.lv = Math.max(0, p.lv - 1); S.edu *= .5; news('閣僚長が辞任し、内閣は総辞職した', 'big', 0, '動員レベルは1段下がり、予算は半分になった。'); }
  S.hist.push(Object.assign({ w: week(), v: Math.round(vpShare() * 1000) / 10 }, w)); S.wk = wk0();
}
function election() {
  const p = S.pol, Q = p.seats; p.elect = week() + 104; const old = Q.f.lo[0], tgt = clamp(Math.round(old + (p.sup - 52) * 4.5 + rr(-18, 18)), 150, 520), rest = 606 - tgt, w = { k: 14, m: 3 + (52 - Math.min(52, p.sup)) * .12, r: 2.5, z: 1.5, i: .8 }, tot = Object.values(w).reduce((a, x) => a + x, 0); let used = 0; Q.f.lo[0] = tgt; for (const k of ['m', 'r', 'z', 'i']) { Q[k].lo[0] = Math.round(rest * w[k] / tot); used += Q[k].lo[0]; } Q.k.lo[0] = rest - used;
  for (const h of ['up', 'lo']) { const n = h === 'up' ? 50 : 100, al = Object.keys(Q).filter(k => D.POL.parties[k][h][1] > 0), o = splitW(n, al.map(k => D.POL.parties[k][h][1] * rr(.6, 1.4))); al.forEach((k, i) => Q[k][h][1] = o[i]); }
  news(`下院選挙。第一政党は${old}議席から${tgt}議席へ`, 'big', 0, '上下院の抽選議員150人も入れ替わった。');
}
function voteOn(k,bonus=0) {
  const p = S.pol, B = D.POL.bills[k], mod = B.mod + bonus - (k === 'mob' ? p.lv * .035 : 0) + (p.sup - 55) / 130, L = D.POL.lv[p.lv + 1], out = { h0: S.h, k, n: B.n + (k === 'mob' ? `（${L.k} ${L.n}）` : ''), h: {} };
  for (const h of ['up', 'lo']) { let y = 0, t = 0; const by = {}; for (const q in p.seats) { const [e, l] = p.seats[q][h], st = D.POL.parties[q].st, pe = clamp((st === null ? p.sup / 100 : st) + mod + rr(-.05, .05), .02, .98), pl = clamp((st === null ? p.sup / 100 : (st + p.sup / 100) / 2) + mod, .02, .98), v = bin(e, pe) + bin(l, pl); if (e + l) by[q] = [v, e + l]; y += v; t += e + l; } out.h[h] = { y, t, by }; }
  out.ok = out.h.up.y * 2 > out.h.up.t && out.h.lo.y * 2 > out.h.lo.t; return out;
}
function enact(k) {
  const p = S.pol; if (D.POL.bills[k].cost) S.edu -= D.POL.bills[k].cost;
  if (k === 'mob') { p.lv++; const c = HOME.corps.filter(c => c.lv === p.lv && !c.lock); if (c.length) news(`派遣できる本国軍が増えた：${c.map(c => c.n).join('、')}`, 'win', 0, `${c.reduce((a, c) => a + c.u.length, 0)}個師団を派遣できるようになった。派遣枠と、同時に運べる師団の数も増えた。`); }
  if (k === 'bud') { S.edu += 60; polShift(-2); } if (k === 'sch') p.sch = 1; if (k === 'wel') { polShift(7); p.wel = Math.min(3, p.wel + 1); } if (k === 'mem') { polShift(4); for (const i in S.bns) { const b = S.bns[i]; if (!b.dead) b.mor = clamp(b.mor + 6, 0, 100); } }
}
const billBlock = k => { const p = S.pol, B = D.POL.bills[k]; if (k === 'mob' && p.lv >= D.POL.lv.length - 1) return 'これより上のレベルはない'; if (k === 'sch' && p.sch) return '成立済み'; if ((p.cd[k] || 0) > week()) return `再提出まであと${p.cd[k] - week()}週`; if (B.cost && S.edu < B.cost) return `予算が足りない（必要${B.cost}）`; return ''; };

/* ======== 経路 ======== */
/* 陸の最短経路。敵地は通れるが重い。中立国は通れない */
function landPath(a, b, sd, own) {
  const dist = new Float32Array(NP + 1).fill(1e9), pv = new Int16Array(NP + 1), q = [a]; dist[a] = 0; if (LM[a] !== LM[b]) return null;
  while (q.length) { let m = 0; for (let i = 1; i < q.length; i++) if (dist[q[i]] < dist[q[m]]) m = i; const p = q[m]; q[m] = q[q.length - 1]; q.pop(); if (p === b) break; for (const e of ADJ[p]) { const s = side(S.ctl[e.to]); if (s === 0 || (own && s !== sd && e.to !== b)) continue; const c = dist[p] + e.d * D.TER[P[e.to].t].mv * (e.rail && s === sd ? .5 : 1) * (s !== sd ? 2.2 : 1); if (c < dist[e.to]) { if (dist[e.to] === 1e9) q.push(e.to); dist[e.to] = c; pv[e.to] = p; } } }
  if (dist[b] === 1e9) return null; const o = []; let c = b; while (c !== a) { o.push(c); c = pv[c]; } o.reverse(); o.cost = dist[b]; return o;
}
/* 味方の土地だけで行けるなら歩く。敵に隔てられた味方の土地や海の向こうへは、港から船で行く */
function route(p, to, sd) {
  if (p === to) return []; const same = LM[p] === LM[to]; if (same) { const r = landPath(p, to, sd, true); if (r) return r; if (!friendly(sd, to)) return landPath(p, to, sd, false); }
  const ps = ports(sd), from = distFrom(p, sd), at = friendly(sd, to) ? distFrom(to, sd) : null, A = ps.filter(q => from[q] >= 0); let B = ps.filter(q => at ? at[q] >= 0 : LM[q] === LM[to]), best = null; if (!B.length && sd === 1 && at) B = P.filter(q => q && q.c && at[q.id] >= 0).map(q => q.id);
  for (const b of B.sort((x, y) => Math.hypot(P[x].x - P[to].x, P[x].y - P[to].y) - Math.hypot(P[y].x - P[to].x, P[y].y - P[to].y)).slice(0, 3)) { const r2 = b === to ? Object.assign([], { cost: 0 }) : landPath(b, to, sd, false); if (!r2) continue; for (const a of A.sort((x, y) => Math.hypot(P[x].x - P[p].x, P[x].y - P[p].y) - Math.hypot(P[y].x - P[p].x, P[y].y - P[p].y)).slice(0, 3)) { const r1 = a === p ? Object.assign([], { cost: 0 }) : landPath(p, a, sd, true); if (!r1) continue; const c = r1.cost + r2.cost + seaRoute(a, b).len * .35; if (!best || c < best.c) best = { c, r: [...r1, -b, ...r2] }; } }
  return best ? best.r : same ? landPath(p, to, sd, false) : null;
}
/* 州の数で測った距離。戻り値は使い回すので書き換えない。陣営を問わない距離は変わらないので取っておき、味方の土地だけの距離は同じ時刻のあいだだけ取っておく */
const DQ = new Int16Array(NP + 1), D0 = new Map(); let D1 = new Map(), D1k = '';
function distFrom(p, sd, lim) {
  const k = p * 100 + (sd || 0) * 10 + (lim || 0); if (sd || lim) { const t = S.h + ':' + S.seed; if (D1k !== t || D1.s !== S.ctl) { D1.clear(); D1k = t; D1.s = S.ctl; } } const C = sd || lim ? D1 : D0, had = C.get(k); if (had) return had;
  const o = new Int16Array(NP + 1).fill(-1), ok = new Uint8Array(NP + 1), c = S.ctl; for (let i = 1; i <= NP; i++) { const s = side(c[i]); ok[i] = sd ? s === sd : s !== 0; } let n = 1; DQ[0] = p; o[p] = 0;
  for (let i = 0; i < n; i++) { const u = DQ[i], x = o[u] + 1; if (lim && x > lim) continue; for (const e of ADJ[u]) { const t = e.to; if (o[t] < 0 && ok[t]) { o[t] = x; DQ[n++] = t; } } }
  if (!(sd || lim) && C.size > 700) C.clear(); C.set(k, o); return o;
}

/* ======== 前線の割り振りと攻撃（AIと、前線を任せた王国軍で共用） ======== */
function frontProv(sd, lm) { const k = sd + ':' + lm; if (FR[k] && FR[k].h === S.h) return FR[k].f; const f = []; for (let p = 1; p <= NP; p++) if (LM[p] === lm && friendly(sd, p) && ADJ[p].some(e => hostile(sd, e.to))) f.push(p); FR[k] = { h: S.h, f }; return f; }
const rough = d => isBL(d) ? menOf(d) / 520 : d.men / 900 * d.q, busy = d => d.path.length || d.ret || d.sea || d.land || d.drop || (S.act[d.p] && S.act[d.p].side !== side(d.o));
function spread(sd, ds, F, goalD) {
  if (!F.length || !ds.length) return; const mine = new Set(ds.map(d => d.id)), want = {}, have = {}; let tot = 0;
  for (const f of F) { let t = .55 + (P[f].city ? .25 + P[f].city.vp * .02 : 0); for (const e of ADJ[f]) if (hostile(sd, e.to)) { const n = AT[e.to].filter(d => foe(sd, side(d.o))).reduce((a, d) => a + rough(d), 0); t += n * .05; } for (const d of AT[f]) if (side(d.o) === sd && !mine.has(d.id)) t -= rough(d) * .045; if (goalD) t *= 1.5 - .5 * Math.min(1, (goalD[f] - F.minD) / 6); want[f] = Math.max(.2, t); tot += want[f]; have[f] = 0; }
  const n = ds.length, free = []; for (const f of F) want[f] = want[f] / tot * n;
  for (const d of ds) { const at = d.path.length && d.path[d.path.length - 1] > 0 ? d.path[d.path.length - 1] : d.p; if (busy(d)) { if (have[at] !== undefined) have[at]++; else if (have[d.p] !== undefined) have[d.p]++; continue; } if (have[d.p] !== undefined && have[d.p] < Math.max(1, Math.ceil(want[d.p] - .35))) { have[d.p]++; continue; } free.push(d); }
  let g = 0; while (free.length && g++ < 160) { let f = 0, b = -1e9; for (const x of F) { const v = want[x] - have[x] + (have[x] ? 0 : .6); if (v > b) { b = v; f = x; } } if (b < -1.2) break; const dd = distFrom(f, sd); let k = -1, bd = 1e9; free.forEach((d, i) => { const q = dd[d.p]; if (q >= 0 && q < bd) { bd = q; k = i; } }); have[f]++; if (k < 0) { want[f] = 0; continue; } const d = free.splice(k, 1)[0]; if (d.p !== f) { const r = landPath(d.p, f, sd, true); if (r) { d.path = r; d.mv = 0; } } }
}
/* 取ったあとに孤立しそうな州か。まわりの味方の州が少なく、敵が多いほど危ない */
const press = (sd, p) => { let a = 0; for (const e of ADJ[p]) if (hostile(sd, e.to)) for (const d of foesAt(sd, e.to)) a += rough(d) * (.45 + d.org / 180); return a; };
/* 退路の太さ。味方の土地だけを後ろへたどり、いちばん細いところに州がいくつあるか。D.CMD.neck 以下なら突出している。足場が小さい上陸地では見ない */
function neck(p, plus) { const seen = new Set([p]); let cur = [p], n = 99; for (let i = 1; i <= 10 && cur.length; i++) { const nx = []; for (const q of cur) for (const e of ADJ[q]) if (!seen.has(e.to) && (friendly(1, e.to) || e.to === plus)) { seen.add(e.to); nx.push(e.to); } if (i >= 3 && nx.length < n && nx.some(q => ADJ[q].some(e => hostile(1, e.to)))) n = nx.length; cur = nx; } return seen.size < 18 ? 9 : n; }
function risky(q, c, k) { if (neck(q) <= D.CMD.neck) return true;  let link = 0; for (const e of ADJ[q]) if (friendly(1, e.to) && (SUP[1][e.to] || 0) > .3) link++; const w = d => rough(d) * (.45 + d.org / 180), f = c.reduce((a, d) => a + w(d), 0) + ADJ[q].reduce((a, e) => a + (friendly(1, e.to) ? AT[e.to].reduce((x, d) => x + (side(d.o) === 1 && !d.ret && !c.includes(d) ? w(d) * .7 : 0), 0) : 0), 0); return press(1, q) * k > f * (link <= 1 ? .5 : link === 2 ? 1.2 : 2.2); }
function strike(sd, ds, thr, ok, max, opt) {
  const ready = ds.filter(d => d.p && !busy(d) && d.org > (opt ? opt.org : 58) && strOf(d) > .45 && d.sup > .28 && d.cd <= S.h), tg = {}; for (const d of ready) for (const e of ADJ[d.p]) if (hostile(sd, e.to) && (!ok || ok(e.to, d.p))) (tg[e.to] = tg[e.to] || []).push(d);
  const list = []; for (const k in tg) { const q = +k, B = S.act[q]; if (B && B.side !== sd) continue; const c = tg[k], df = foesAt(sd, q); if (opt && opt.safe && risky(q, c, opt.safe)) continue; if (!df.length) { list.push({ q, c, v: 6 + (P[q].city ? P[q].city.vp : 0) * .3, e: 1 }); continue; } const o = odds(q, c); let thr2 = (thr === 'joint' ? (ADJ[q].some(e => AT[e.to].some(isBL)) ? D.AI.thrJ : D.AI.thr1) : thr) * (SUP[3 - sd] && SUP[3 - sd][q] < .05 ? .8 : 1); if (B) thr2 *= .8; if (o.R > thr2) list.push({ q, c, v: o.R + (P[q].city ? P[q].city.vp * .06 : 0) + ADJ[q].filter(e => friendly(sd, e.to)).length * .12, o }); }
  list.sort((a, b) => b.v - a.v); const used = new Set(); let n = 0;
  for (const x of list) { if (n >= (max || 99)) break; const c = x.c.filter(d => !used.has(d.id)); if (!c.length) continue; if (x.e) { const d = c.sort((a, b) => speedOf(b) - speedOf(a) + (AT[b.p].length - AT[a.p].length) * .5)[0]; if (AT[d.p].filter(z => side(z.o) === sd).length < 2 && ADJ[d.p].some(e => e.to !== x.q && foesAt(sd, e.to).length > 1)) continue; used.add(d.id); d.path = [x.q]; d.mv = 0; n++; continue; }
    if (c.length < x.c.length && odds(x.q, c).R < (thr === 'joint' ? 1.5 : thr)) continue; for (const d of c.slice(0, 7)) { used.add(d.id); d.path = [x.q]; d.mv = 0; } n++; }
}
/* 革命側は陸地ごと、旧政権側は戦区ごとに部隊を配る */
function aiTurn(sd) {
  const zone = sd === 2 ? TH : LM, all = Object.values(S.divs).filter(d => side(d.o) === sd && !isBL(d) && d.p), by = {}; for (const d of all) (by[zone[d.p]] = by[zone[d.p]] || []).push(d);
  for (const z in by) { const lm = LM[by[z][0].p], F = frontProv(sd, lm).filter(p => String(zone[p]) === z), ds = by[z].filter(d => d.k !== 'gar' || F.includes(d.p)); if (!F.length) { idle(sd, by[z], z); continue; } spread(sd, ds, F); let thr = sd === 2 ? D.AI.thr2 : 'joint'; if (sd === 2 && S.boost > S.h) thr = D.AI.thrB; if (sd === 2 && (S.calm[z] || 0) > S.h) { strike(2, ds, 3, null, 1); continue; } if(sd===2){
      const profile=C.profiles[S.council.profile];
      strike(sd,ds,thr*profile.ratio,null,profile.limit+(S.boost>S.h?3:0));
    } else strike(sd,ds,thr,null,5); }
}
/* 前線のない戦区の部隊を、押されている戦区へ送る。陸続きなら歩き、海の向こうなら船 */
const zoneVP = z => VPALL.reduce((a, p) => a + (TH[p.id] === z && friendly(2, p.id) ? p.city.vp : 0), 0);
function weigh(sd) { const L = {}; for (const k in S.divs) { const d = S.divs[k]; if (!d.p || P[d.p].nat !== 'PR') continue; const l = L[TH[d.p]] = L[TH[d.p]] || [0, 0]; l[side(d.o) === sd ? 0 : 1] += rough(d); } return L; }
/* その戦区の前線の少し後ろにある、味方の町 */
function rear(sd, z) { const F = []; for (let p = 1; p <= NP; p++) if (TH[p] === z && P[p].nat === 'PR' && friendly(sd, p) && ADJ[p].some(e => hostile(sd, e.to))) F.push(p); if (!F.length) return 0; const f = pick(F), dd = distFrom(f, sd), c = VPALL.filter(p => TH[p.id] === z && friendly(sd, p.id) && dd[p.id] >= 0).sort((a, b) => dd[a.id] - dd[b.id])[0]; return c ? c.id : f; }
function idle(sd, ds, z) {
  if (Math.floor(S.h / 12) % 10) return; const cand = ds.filter(d => !busy(d) && d.k !== 'gar'), keep = sd === 1 ? 0 : Math.ceil(zoneVP(z) * D.AI.keep); if (cand.length <= keep) return;
  const L = weigh(sd), to = ['pl', 'vt', 'fr'].filter(t => t !== z && L[t] && L[t][1] > 0).sort((a, b) => L[b][1] / (L[b][0] + 5) - L[a][1] / (L[a][0] + 5)); for (const t of to) { const q = rear(sd, t); if (!q) continue; for (const d of cand.slice(0, 3)) { const r = route(d.p, q, sd); if (r) { d.path = r; d.mv = 0; } } return; }
}
/* 旧政権は戦区のあいだで少しずつ兵力を動かす */
function shift2() {
  const L = weigh(2), ls = Object.keys(L).filter(l => L[l][0] > 0); if (ls.length < 2) return; ls.sort((a, b) => L[a][1] / L[a][0] - L[b][1] / L[b][0]); const a = ls[0], b = ls[ls.length - 1], f = l => L[l][1] / L[l][0]; if (f(b) < f(a) + .35 || f(b) > 2.2) return;
  const all = Object.values(S.divs).filter(d => side(d.o) === 2 && d.p && TH[d.p] === a), fr = all.filter(d => !busy(d) && ['inf', 'mot'].includes(d.k) && !ADJ[d.p].some(e => hostile(2, e.to))); if (fr.length < 4 || all.length <= Math.ceil(zoneVP(a) * D.AI.keep)) return; const q = rear(2, b); if (q) for (const d of fr.slice(0, 3)) { const r = route(d.p, q, 2); if (r) { d.path = r; d.mv = 0; } }
}
/* 旧政権と革命側の新しい師団 */
function recruit() {
  const vp = { 1: 0, 2: 0 }; for (const p of VPALL) vp[side(S.ctl[p.id])] += p.city.vp; const n = { 1: 0, 2: 0 }; for (const k in S.divs) { const d = S.divs[k]; if (!isBL(d) && d.k !== 'gar') n[side(d.o)]++; }
  const cap2 = (D.AI.cap2[0] + vp[2] * D.AI.cap2[1]) * DF().cap, cap1 = D.AI.cap1[0] + vp[1] * D.AI.cap1[1]; for (let i = 0; i < 4; i++) if (n[2] < cap2 && rnd() < .85) { const c = VPALL.filter(p => S.ctl[p.id] === 'RG' && p.city.sz >= 2 && !foesAt(2, p.id).length && SUP[2][p.id] > .3); if (!c.length) break; const p = pick(c), k = rnd() < .16 ? 'arm' : rnd() < .15 ? 'mtn' : 'inf'; S.no++; const d = mkAI('RG', k, p.id, `第${S.no}プリャーリ${D.KIND[k].n}師団`, .55); d.org = 45; n[2]++; }
  for (let i = 0; i < 6; i++) if (n[1] < cap1 && rnd() < .85) { const c = VPALL.filter(p => friendly(1, p.id) && !foesAt(1, p.id).length && SUP[1][p.id] > .3); if (!c.length) break; const p = pick(c); S.cnt.rv = (S.cnt.rv || D.AI.rv0) + 1; const d = mkAI('RV', rnd() < .3 + S.h / 90000 ? 'inf' : 'mil', p.id, `市民革命団 第${S.cnt.rv}師団`, .55); d.org = 45; n[1]++; }
}
/* 軍: 前線を割り当てられた師団を並べ、実行中なら目標へ攻める */
function segment(a) {
  if (!a.front) return []; const lm = LM[a.front], F = frontProv(1, lm); if (!F.length) return []; const ds = a.divs.map(i => S.divs[i]).filter(d => d && d.p && LM[d.p] === lm), k = clamp(Math.ceil(ds.length * 1.0), 1, F.length); const goal = a.exec && a.goal && LM[a.goal] === lm ? a.goal : 0, dA = distFrom(a.front, 0), dG = goal ? distFrom(goal, 0) : null;
  const score = f => (dG ? dG[f] * 1.6 : 0) + dA[f] * (dG ? .5 : 1); const seg = [F.slice().sort((x, y) => score(x) - score(y))[0]], left = new Set(F), nb = new Set(ADJ[seg[0]].map(e => e.to)), sc = {}; for (const f of F) sc[f] = score(f); left.delete(seg[0]);
  while (seg.length < k && left.size) { let b = 0, bs = 1e9; for (const f of left) { const v = sc[f] + (nb.has(f) ? 0 : 6); if (v < bs) { bs = v; b = f; } } if (bs > 60) break; seg.push(b); left.delete(b); for (const e of ADJ[b]) nb.add(e.to); } a.seg = seg; return seg;
}
/* 孤立しそうな師団、補給の切れた師団を、つながりのよい隣の州へ下げる */
function pullBack(a, ds) {
  const k = a.mode === 'care' ? D.CMD.care[4] : D.CMD.norm[4]; for (const d of ds) { if (busy(d)) continue; const p = d.p, E = press(1, p); if (!E) continue; const L = ADJ[p].filter(e => friendly(1, e.to)).map(e => e.to), good = L.filter(q => (SUP[1][q] || 0) > .25), M = AT[p].reduce((x, y) => x + (side(y.o) === 1 && !y.ret ? rough(y) * (.45 + y.org / 180) : 0), 0) * D.TER[P[p].t].d;
    const thin = neck(p) <= D.CMD.neck && E > M * .35; if (!good.length || !(thin || (good.length === 1 && E > M * k) || (d.sup < .2) || (d.org < 26 && E > M * .9))) continue; const v = q => ADJ[q].filter(e => friendly(1, e.to)).length - press(1, q) * .12 + (SUP[1][q] || 0) * 2 + Math.min(4, neck(q)) * (thin ? 1.5 : .3), q = good.sort((x, y) => v(y) - v(x))[0]; if (!thin && v(q) <= good.length - E * .12) continue; d.path = [q]; d.mv = 0; d.rest = S.h + 72; }
}
/* 包囲された師団は、組織率が残っているうちに、いちばん近い味方の土地へそろって突破する。突破に出た師団を返す */
function sally(ds) {
  const out = new Set(); for (const d of ds) { if ((SUP[1][d.p] || 0) > 0 || d.ret || d.land || d.drop || d.sea) continue;
    const cost = new Float32Array(NP + 1).fill(1e9), pv = new Int16Array(NP + 1), q = [d.p]; cost[d.p] = 0; let to = 0; while (q.length) { let m = 0; for (let i = 1; i < q.length; i++) if (cost[q[i]] < cost[q[m]]) m = i; const p = q[m]; q[m] = q[q.length - 1]; q.pop(); if (p !== d.p && friendly(1, p) && (SUP[1][p] || 0) > .2) { to = p; break; } if (cost[p] > 60) break; for (const e of ADJ[p]) { if (side(S.ctl[e.to]) === 0) continue; const c = cost[p] + e.d / 62 * D.TER[P[e.to].t].mv + (hostile(1, e.to) ? press1(e.to) : 0); if (c < cost[e.to]) { if (cost[e.to] === 1e9) q.push(e.to); cost[e.to] = c; pv[e.to] = p; } } }
    if (!to) continue; out.add(d); if (d.org < 14 || d.cd > S.h || (d.path.length && S.act[d.path[0]])) continue; const r = []; let c = to; while (c !== d.p) { r.push(c); c = pv[c]; } r.reverse(); const k = r.findIndex(p => hostile(1, p)); d.path = k < 0 ? r : r.slice(0, k + 1); d.mv = 0; d.man = 0; }
  return out;
}
const press1 = p => foesAt(1, p).reduce((a, d) => a + rough(d) * (.3 + d.org / 150), 0) * .5;
function armyTurn(a) {
  const had = a.divs.length; a.divs = a.divs.filter(i => S.divs[i]); if (!a.divs.length) { if (had || a.exec) a.gone = 1; a.exec = 0; return; } a.stuck = 0; const out = sally(a.divs.map(i => S.divs[i]).filter(d => d.p)); if (!a.front) return; const lm = LM[a.front]; if (a.goal && friendly(1, a.goal)) { if (a.exec) news(`${a.name}が目標の${P[a.goal].n}に到達`, 'win', a.goal); a.front = a.goal; a.goal = 0; a.exec = 0; }
  const seg = segment(a); if (!seg.length) { a.exec = 0; a.seg = []; const away = d => d.land || d.drop || d.sea; a.stuck = a.divs.some(i => S.divs[i].p) && !a.divs.some(i => away(S.divs[i])) ? 2 : 0; return; }   // 2=この大陸にもう前線がない if (a.exec) { const c = seg[0]; a.front = c; }
  const reach = distFrom(friendly(1, a.front) ? a.front : seg[0], 1), dA0 = distFrom(a.front, 0);
  for (const i of a.divs) { const d = S.divs[i]; if (d.man && !d.path.length && d.p) d.man = 0;   // 海の向こうにいる師団は、7割そろったら前線に近い港へ船で送る
    if (d.p && reach[d.p] < 0 && !out.has(d) && !d.path.length && !d.land && !d.drop && !d.home && !S.act[d.p] && d.org > 50 && strOf(d) > .7) { const q = ports(1).filter(p => reach[p] >= 0).sort((x, y) => dA0[x] - dA0[y])[0], r = q && route(d.p, q, 1); if (r && r.some(x => x < 0)) { d.path = r; d.mv = 0; } else if (LM[d.p] !== lm) a.stuck = 1; } }
  const ds = a.divs.map(i => S.divs[i]).filter(d => d.p && LM[d.p] === lm && !d.man && !d.land && !d.drop && !d.sea && !out.has(d)); let gd = null; if (a.exec && a.goal && LM[a.goal] === lm) { gd = distFrom(a.goal, 0); seg.minD = Math.min(...seg.map(f => gd[f])); }
  /* 疲れたら攻勢を休み、立て直してから再開する（総攻撃は休まない） */
  const push = a.mode === 'push', mean = ds.length ? ds.reduce((x, d) => x + d.org * Math.min(1, strOf(d) + .15), 0) / ds.length : 0; a.hold = push ? 0 : a.hold ? (mean < (a.mode === 'care' ? D.CMD.care[1] : D.CMD.norm[1]) ? 1 : 0) : (mean < (a.mode === 'care' ? D.CMD.care[0] : D.CMD.norm[0]) ? 1 : 0); if (!push) pullBack(a, ds);
  spread(1, ds.filter(d => !(d.rest > S.h)), seg, gd); if (a.exec && !a.hold) {
    /* 攻められない日が続いたら、少しずつ大胆になる（30日で最大） */
    const at = ds.some(d => d.path[0] > 0 && hostile(1, d.path[0])); a.idle = at ? 0 : Math.min(120, (a.idle || 0) + 1); const bold = 1 - a.idle / 120 * .85; const thr = (a.mode === 'care' ? 1.55 : a.mode === 'push' ? .85 : 1.15) * (.82 + .18 * bold), lim = gd ? seg.minD + 2 : 99; strike(1, ds, thr, (q, f) => !gd || gd[q] < gd[f] || (gd[q] <= gd[f] && gd[q] <= lim) || SUP[2][q] < .05, a.mode === 'push' ? 6 : 4, { org: push ? 45 : (a.mode === 'care' ? D.CMD.care : D.CMD.norm)[2], safe: push ? 0 : (a.mode === 'care' ? D.CMD.care : D.CMD.norm)[3] * bold }); }
}

/* ======== 年表 ======== */
/* 港のまわりで蜂起が起き、一帯が革命側になる */
function uprise(p, r, ok, n, nm, calm) {
  const dd = distFrom(p, 0, r), l = []; for (let q = 1; q <= NP; q++) if (dd[q] >= 0 && P[q].nat === 'PR' && ok(q)) l.push(q); S.calm[TH[p]] = S.h + 24 * calm;
  for (const q of l) { for (const d of AT[q].slice()) if (side(d.o) === 2) { const e = ADJ[q].map(e => e.to).filter(z => !l.includes(z) && P[z].nat === 'PR'); if (e.length) { setP(d, pick(e)); d.path = []; d.mv = 0; d.org = 40; } else kill(d); } if (side(S.ctl[q]) === 2) { const w = S.ctl[q]; S.ctl[q] = 'RV'; turned(q, w); } }
  FR = {}; D1.clear(); const F = l.filter(q => ADJ[q].some(e => hostile(1, e.to))); for (let i = 0; i < n; i++) { const d = mkAI('RV', i % 3 ? 'mil' : 'inf', F.length ? F[i % F.length] : p, nm.replace('%', i + 1)); d.dig = 4; }
}
function events() {
  while (S.ev < D.EVENTS.length && hoursAt(D.EVENTS[S.ev][0]) <= S.h) { const [, k, x, b] = D.EVENTS[S.ev++]; let p = 0;
    if (k === 'start') p = PN['ジャル港'];
    if (k === 'vent') { const v = VPALL.filter(q => TH[q.id] === 'vt' && q.city.port).sort((a, b) => b.x - a.x)[0]; p = v.id; uprise(v.id, 8, q => TH[q] === 'vt' && P[q].x > v.x - 460, 26, 'ヴェントヘール市民団 第%師団', 210); }
    if (k === 'second') { p = PN['ジャル港']; S.cnt.second = 1; const l = ports(1).filter(q => P[q].nat === 'PR'), L = weigh(1), hot = ['pl', 'vt', 'fr'].filter(z => L[z] && L[z][1] > 0), f = l.filter(q => hot.includes(TH[q])), at = f.length ? f : l; [['HK', 'inf', 'ハクシブルク派遣第%師団', 3], ['HK', 'arm', 'ハクシブルク派遣機甲師団', 1], ['KS', 'mtn', 'クシャール特治区 第%山岳隊', 2], ['DX', 'inf', 'デクスト王国 第%歩兵師団', 2], ['DX', 'arm', 'デクスト王国 機甲師団', 1]].forEach(([o, t, nm, n]) => { for (let i = 1; i <= n; i++) if (at.length) mkAI(o, t, at[(i + n) % at.length], nm.replace('%', i), 1); }); S.pool += 6000; S.edu += 40; polShift(4);
      /* ウリスの海岸に足場を作る。すでに味方の土地があれば何もしない */
      const w = P[PN['ウリス港']]; if (!P.some(q => q && TH[q.id] === 'fr' && q.y > w.y - 400 && friendly(1, q.id))) { p = w.id; uprise(w.id, 5, q => TH[q] === 'fr' && q !== PN['ウリス'], 16, 'ウリス解放軍 第%師団', 150); [['HK', 'inf', 'ハクシブルク派遣第%師団', 4], ['DX', 'inf', 'デクスト王国 第%歩兵師団', 3]].forEach(([o, t, nm, n]) => { for (let i = n; i < n + 2; i++) mkAI(o, t, w.id, nm.replace('%', i), 1); }); } }
    if (k === 'counter') { S.boost = S.h + 24 * 300; const c = VPALL.filter(q => S.ctl[q.id] === 'RG' && TH[q.id] === 'fr'); if (c.length) { p = c[0].id; for (let i = 1; i <= 12; i++) mkAI('GG', i % 4 ? 'inf' : 'arm', pick(c).id, `ギャガ義勇第${i}師団`, 1); } const v = VPALL.filter(q => S.ctl[q.id] === 'RG' && q.city.port); for (let i = 1; i <= 8 && v.length; i++) mkAI('AS', 'inf', pick(v).id, `キュラビン自由軍 第${i}旅団`, 1); }
    news(x, k.startsWith('take') ? 'hon' : 'big', p, b); }
  const cap = PN['グルーギャ'], v2 = VPALL.reduce((a, p) => a + (side(S.ctl[p.id]) === 2 ? p.city.vp : 0), 0);
  if (!S.over && friendly(1, cap) && v2 < VPTOT * .16) { S.over = 'won'; news('シュテルゲン＝ピョール＝フリッチが降伏。内戦は終わった', 'big', cap, 'プリューラ民主主義共和国が生まれ、ユルゲン＝フィルスマイアーが初代大統領になる。'); }
  if (!S.over && !VPALL.some(p => friendly(1, p.id))) { S.over = 'lost'; news('革命側はすべての都市を失った', 'big'); }
  if (!S.over && S.h >= hoursAt(D.END)) { S.over = 'end'; news('国会が派遣の終了を決めた。王立軍は帰還する', 'big'); }
  if (S.over) for (const k in S.act) closeB(S.act[k], 'def');
}

/* ======== 1時間進める ======== */
function tick(st) {
  S = st; if (S.over) return S; if (!AT.length || AT.s !== S) { index(); AT.s = S; if (S.h === 0) daily0(); else restoreDaily(); }
  S.h++; moves(); battles();
  if (S.h % 6 === 0) { for (const a of S.armies) armyTurn(a); for (const a of S.armies.filter(a => a.gone)) news(`${a.name}は、すべての師団を失った`, 'bad'); S.armies = S.armies.filter(a => !a.gone); }
  if (S.h % 12 === 3) aiTurn(2); if (S.h % 12 === 9) aiTurn(1);
  if (S.h % 24 === 0) { SUP[1] = supplyMap(1); SUP[2] = supplyMap(2); recover(); health(); hospitals(); replacements(); for (const i in S.bns) if (S.bns[i].co && !S.bns[i].dead) CO.day(S, S.bns[i]); schoolDay(); vision(); S.vp1 = vpShare(); cacheDaily(); events(); if (S.h % 480 === 0) shift2(); if (S.h % 720 === 0) recruit(); if (S.h % 168 === 0) politics(); }
  if(S.council.offer && (S.over || S.h>=S.council.offer.due)){
    C.resolve(S,vpShare(),news);
    if(S.over==='peace') for(const k in S.act)closeB(S.act[k],'peace');
  }
  OP.sync(S,P,LM,side,S.h % 6 === 0);
  return S;
}

/* ======== プレイヤーの操作。文字列を返したら失敗の理由 ======== */
const dv = i => S.divs[i], blk = d => !d ? '師団がない' : d.sea ? '航海中' : d.ret ? '退却中' : d.land && d.land.st !== 'prep' ? '上陸中' : d.drop && d.drop.st !== 'prep' ? '降下中' : '';
/* 同じ判定をプレビューと実行で使用する。判定は兵力・乱数・IDを変更しない。 */
function planOrder(st, kind, ids, p) {
  S = st;
  return [...new Set(ids)].map(i => {
    const d = dv(i), no = er => ({ i, er });
    if (!P[p]) return no('州を選ぶ');
    if (kind === 'invade' && !P[p].c) return no('海に面した州を選ぶ');
    if (kind !== 'move' && !hostile(1, p)) return no('敵が支配する州を選ぶ');
    const b = blk(d); if (b) return no(b);
    if (!isBL(d) || !d.p) return no('移動できる王立軍師団を選ぶ');
    if (kind === 'move') {
      if (side(S.ctl[p]) === 0) return no('中立国には入れない');
      const r = route(d.p, p, 1); return r ? { i, r } : no('道がない。味方の港がなければ上陸作戦を使う');
    }
    if (kind === 'drop') { const er = dropBlock(d, p); return er ? no(er) : { i }; }
    const own = distFrom(d.p, 1), ps = ports(1).filter(q => own[q] >= 0).sort((a, b) => seaRoute(a, p).len - seaRoute(b, p).len);
    if (!ps.length) return no('同じ陸地に味方の港がない');
    for (const q of ps.slice(0, 8)) { const r = d.p === q ? [] : landPath(d.p, q, 1, true); if (r) return { i, r, from: q }; }
    return no('港までの道がない');
  });
}
function executeOrder(st, kind, ids, p) {
  const plans = planOrder(st, kind, ids, p), ok = plans.filter(x => !x.er);
  if (!ok.length) return plans.at(-1)?.er || '師団を選ぶ';
  const gid = kind === 'invade' ? id() : null;
  for (const { i, r, from } of ok) {
    const d = dv(i), g = genOf(d); d.man = 1;
    if (kind === 'move') { d.land = d.drop = null; d.path = r; d.mv = 0; d.grp = hostile(1, p) && ids.length > 1 ? [ids[0] + ':' + S.h, S.h] : 0; }
    else if (kind === 'drop') { d.land = null; d.path = []; d.drop = { to: p, st: 'prep', t: 0, need: g && g.drop ? 36 : 72 }; }
    else { const l = divBns(d).filter(b => T[b.type].fr), m = l.filter(b => b.type === 'mar').length / Math.max(1, l.length); d.drop = null; d.path = [...r]; d.mv = 0; d.land = { to: p, from, g: gid, st: 'prep', t: 0, need: Math.round(24 * 14 * (g && g.land ? .5 : 1) * (1 - .35 * m)) }; }
  }
}
/* ======== 本国軍 ========
   派遣していない師団は S.divs に作らず、home.js の一覧だけで持つ。S.sent[key]=師団id（派遣ずみ） */
const inConvoy = () => Object.values(S.divs).filter(d => d.sea && d.conv).length, lift = () => D.SEND.lift[S.pol.lv];
function sendBlock(k) { const c = HOME.of[k]; if (!c) return '本国軍の師団ではない'; if (S.sent[k]) return '派遣ずみ'; if (c.lock) return c.lock; if (c.lv > S.pol.lv) return `${D.POL.lv[c.lv].k}（${D.POL.lv[c.lv].n}）から派遣できる`; return ''; }
/* 船で送れる味方の港。前線を持つ軍なら、その前線に近い順 */
function sendPorts(aid) { const a = S.armies.find(a => a.id === aid), l = ports(1).filter(p => P[p].nat === 'PR'), dd = a && a.front ? distFrom(a.front, 1) : null, f = p => dd && dd[p] >= 0 ? dd[p] : 1e4 + seaRoute(PN['アゼミナ'], p).len; return l.sort((x, y) => f(x) - f(y)); }
const ops = {
  /* 本国の師団を船で派遣する。aid=加える軍、'new'=新しい軍 */
  dispatch(st, keys, port, aid) {
    S = st; if (S.over) return '戦争は終わった'; if (!keys.length) return '師団を選ぶ'; const home = PN['アゼミナ'];
    let need = 0; for (const k of keys) { const e = S.divs[k] ? (atHome(S.divs[k]) ? '' : 'この師団は本国にいない') : sendBlock(k); if (e) return e; need += S.divs[k] ? divBns(S.divs[k]).reduce((a, b) => a + T[b.type].cap, 0) : unitCap(k); }
    if (capUsed() + need > capMax()) return `派遣枠が足りない（必要${need}、残り${Math.max(0, capMax() - capUsed())}）。事態対応レベルを上げると増える`;
    if (inConvoy() + keys.length > lift()) return `輸送船団は同時に${lift()}個師団まで（航海中${inConvoy()}個師団）`;
    if (!port || !P[port] || !friendly(1, port) || !P[port].city || !P[port].city.port || P[port].nat !== 'PR') return '味方の港を選ぶ'; if (aid === 'new' && S.armies.length >= 7) return '軍は7つまで';
    const ids = keys.map(k => { let d = S.divs[k]; if (!d) { const c = HOME.of[k]; d = mkDiv(k, home, 1); d.key = k; S.sent[k] = d.id; if (c.q) for (const b of divBns(d)) b.exp = Math.round(b.exp * c.q); for (const b of divBns(d)) log(b, `${c.n}から派遣`); } d.home = 0; d.conv = 1; d.path = []; d.mv = 0; d.org = Math.max(d.org, 85); sail(d, port); return d.id; });
    polShift(-D.SEND.sup * keys.length); if (aid === 'new') { const e = this.army(S, ids); if (e) return e; } else if (aid) this.assign(S, ids, aid);
    news(ids.length === 1 ? `${S.divs[ids[0]].name}を本国から派遣` : `本国から${ids.length}個師団を派遣`, 'win', port, `アゼミナを出て、${P[port].n}まで約${Math.ceil(S.divs[ids[0]].sea.need / 24)}日。${ids.map(i => S.divs[i].name).join('、')}。`);
  },
  /* 派遣軍から外し、本国で立て直す */
  recall(st, ids) { S = st; const ok = ids.filter(i => S.divs[i] && isBL(S.divs[i])); if (!ok.length) return '師団を選ぶ'; const e = executeOrder(st, 'move', ok, PN['アゼミナ']); if (e) return e; this.assign(S, ok, ''); for (const i of ok) S.divs[i].home = 1; },
  appoint(st,i,k){S=st;return C.appoint(S,i,k,news);},
  allocate(st,share){S=st;return C.vote(S,share,voteOn,news);},
  propose(st,kind){S=st;return C.propose(S,kind,news);},
  planOperation(st, aid, name, delay) { S=st; return OP.plan(S,S.armies.find(a=>a.id===aid),name,delay,P,side); },
  startOperation(st,id) { S=st; const er=OP.canStart(S,id); if(er) return er; return this.exec(S,OP.find(S,id).armyId,1); },
  cancelOperation(st,id) { S=st; return OP.cancel(S,id); },
  renameOperation(st,id,name) { S=st; return OP.rename(S,id,name); },
  move(st, ids, p) { return executeOrder(st, 'move', ids, p); },
  stop(st, ids) { S = st; for (const i of ids) { const d = dv(i); if (d && !blk(d)) { d.path = []; d.mv = 0; d.man = 0; d.land = d.drop = null; } } },
  army(st, ids, gen) { S = st; if (S.armies.length >= 7) return '軍は7つまで'; const ds = ids.map(dv).filter(d => d && isBL(d)); if (!ds.length) return '師団を選ぶ'; const g = gen && !S.armies.some(a => a.gen === gen) ? gen : freeGens()[0] || ''; S.cnt.army = (S.cnt.army || 0) + 1; const col = D.ARMY_COL.findIndex((c, i) => !S.armies.some(a => a.col === i)); const a = { id: id(), name: `第${S.cnt.army}派遣軍`, gen: g, col, divs: [], front: 0, goal: 0, exec: 0, mode: 'norm', seg: [] }; S.armies.push(a); this.assign(S, ids, a.id); },
  assign(st, ids, aid) { S = st; for (const i of ids) { const d = dv(i); if (!d || !isBL(d)) continue; for (const a of S.armies) a.divs = a.divs.filter(x => x !== i); d.army = aid || ''; if (aid) S.armies.find(a => a.id === aid).divs.push(i); } S.armies = S.armies.filter(a => a.divs.length || a.id === aid); OP.sync(S,P,LM,side); },
  disbandArmy(st, aid) { S = st; const a = S.armies.find(x => x.id === aid); for (const i of a.divs) if (dv(i)) dv(i).army = ''; S.armies = S.armies.filter(x => x !== a); OP.sync(S,P,LM,side); },
  general(st, aid, g) { S = st; const a = S.armies.find(x => x.id === aid), o = S.armies.find(x => x.gen === g); if (o && o !== a) o.gen = a.gen; a.gen = g; },
  front(st, aid, p) { S = st; const a = S.armies.find(x => x.id === aid), sd1 = friendly(1, p), q = sd1 && ADJ[p].some(e => hostile(1, e.to)) ? p : (sd1 ? 0 : (ADJ[p].find(e => friendly(1, e.to)) || {}).to) || nearFront(p); if (!q) return 'この陸地には前線がない'; a.front = q; a.goal = 0; a.exec = 0; for (const i of a.divs) if (dv(i)) dv(i).man = 0; const near = distFrom(q, 1), far = a.divs.map(dv).filter(d => d && d.p && near[d.p] < 0); if (far.length) for (const d of far) { const r = route(d.p, q, 1); if (r && !blk(d)) { d.path = r; d.mv = 0; } } armyTurn(a); OP.sync(S,P,LM,side); },
  goal(st, aid, p) { S = st; const a = S.armies.find(x => x.id === aid); if (friendly(1, p) || side(S.ctl[p]) === 0) return '敵が支配する州を選ぶ'; if (!a.front || LM[a.front] !== LM[p]) { const q = nearFront(p); if (!q) return 'この陸地に味方の前線がない。上陸作戦を使う'; a.front = q; } a.goal = p; segment(a); OP.sync(S,P,LM,side); if(a.exec) OP.begin(S,a,P,side); },
  exec(st, aid, on) { S = st; const a = S.armies.find(x => x.id === aid); if (on && !a.front) return '先に前線を割り当てる'; if(on && OP.pending(S,aid)?.planned>S.h)return '開始予定日になってから実行する'; if (on) OP.begin(S,a,P,side); a.exec = on ? 1 : 0; if (!on) for (const i of a.divs) { const d = dv(i); if (d && d.path.length && !d.man && !d.ret && hostile(1, d.path[0])) { d.path = []; d.mv = 0; } } else armyTurn(a); OP.sync(S,P,LM,side,true); },
  mode(st, aid, m) { S = st; S.armies.find(x => x.id === aid).mode = m; },
  clear(st, aid) { S = st; const a = S.armies.find(x => x.id === aid); a.front = a.goal = a.exec = 0; a.seg = []; OP.sync(S,P,LM,side); },
  invade(st, ids, p) { return executeOrder(st, 'invade', ids, p); },
  drop(st, ids, p) { return executeOrder(st, 'drop', ids, p); },
  repl(st, i, v) { S = st; dv(i).repl = v; }, main(st, i, r) { S = st; dv(i).main = r; },
  addBn(st, did, rid, ty) { S = st; if (T[ty].school) return `${T[ty].n}は入校して養成する`; if (capUsed() + T[ty].cap > capMax()) return '編成枠が足りない'; const d = dv(did), r = d.regs.find(x => x.id === rid); if (r.bns.length >= 6) return '1個連隊は6個大隊まで'; const no = Math.max(0, ...r.bns.map(i => S.bns[i].no)) + 1, b = mkBn(ty, no, r.name.endsWith('直轄') ? `${d.name.replace(/^第?\d*名誉/, '').slice(0, 9)}${T[ty].n}大隊${no}` : ''); r.bns.push(b.id); log(b, `${d.name}で新設`); },
  addReg(st, did, ty) { S = st; if (T[ty].school) return `${T[ty].n}は入校して養成する`; if (capUsed() + T[ty].cap > capMax()) return '編成枠が足りない'; const d = dv(did); if (d.regs.length >= 7) return '1個師団は7個連隊まで'; const r = { id: id(), name: `第${++S.no}${T[ty].n.replace('兵', '')}連隊`, bns: [] }; d.regs.splice(d.regs.length - 1, 0, r); const b = mkBn(ty, 1); r.bns.push(b.id); log(b, `${d.name}で新設`); },
  addDiv(st, tpl, name) { S = st; const TP = D.TEMPLATES[tpl], need = tplCap(tpl); if (capUsed() + need > capMax()) return `編成枠が足りない（必要${need}、残り${capMax() - capUsed()}）`; const no = ++S.no, nm = name || `第${no}${TP.n}`, d = mkDiv([nm, [...TP.r.map(([t, n], i) => [t === 'art' ? '師団砲火支援連隊' : `第${no * 3 + i}${T[t].n.replace('兵', '')}連隊`, t, n]), ['師団直轄', '*', [['eng', `第${no}工兵大隊`], ['sup', `第${no}兵站大隊`], ['med', `第${no}医務大隊`]]]]], PN['アゼミナ'], 0); d.org = 20; news(`${d.name}をアゼミナで新設`, 'win', d.p, '補充兵で埋まるまで待ってから、船で送る。'); },
  merge(st, a, b) { S = st; const x = S.bns[a], y = S.bns[b]; if (!x || !y || a === b) return '相手の大隊を選ぶ'; if (x.type !== y.type) return '同じ兵種どうしでないと統合できない'; if (x.away || y.away) return '入校中は統合できない'; const wx = whereBn(a), wy = whereBn(b); if (wx.d !== wy.d) return '同じ師団の大隊どうしで行う'; const nx = bnName(x), ny = bnName(y), n = y.str; x.exp = (x.exp * x.str + y.exp * n) / Math.max(1, x.str + n); if (y.co && !x.co) CO.move(S, y, x); else if (y.co) CO.hit(S, y, n, n, 'o', '', [0, 0], rnd); x.str += n; x.t.tin += n; y.t.tout += n; y.str = 0; const ov = Math.max(0, x.str - x.auth); if (x.co && ov) CO.hit(S, x, ov, x.str, 'o', '', [0, 0], rnd); x.str -= ov; x.t.tout += ov; S.pool += ov; log(x, `${ny}の残存${n}名を編入${ov ? `。定員を超えた${ov}名は補充隊へ` : ''}`); log(y, `${nx}に統合され解隊`); bury(y, ny, wy); news(`${ny}を${nx}に統合`); },
  follow(st, i) { S = st; const b = S.bns[i]; if (!b || b.dead) return '大隊を選ぶ'; if (b.co) return; if (Object.values(S.bns).filter(x => x.co && !x.dead).length >= 4) return '名簿をつけられるのは4個中隊まで'; if (b.str < 60) return '人数が少なすぎて名簿をつけられない'; CO.start(S, b, 3, rnd); log(b, '第3中隊の名簿をつけ始める'); },
  disband(st, a) { S = st; const x = S.bns[a], w = whereBn(a); if (x.away) return '入校中は解隊できない'; const nm = bnName(x); if (x.co) CO.hit(S, x, x.str, x.str, 'o', '', [0, 0], rnd); S.pool += x.str; x.t.tout += x.str; log(x, `解隊。残存${x.str}名は補充隊へ`); x.str = 0; bury(x, nm, w); news(`${nm}を解隊`); },
  transfer(st, a, rid) { S = st; const x = S.bns[a], w = whereBn(a); let D2, R2; for (const k in S.divs) { const d = S.divs[k]; if (d.regs) for (const r of d.regs) if (r.id === rid) { D2 = d; R2 = r; } } if (!R2 || R2 === w.r) return '移す先を選ぶ'; if (D2 !== w.d && (!D2.p || D2.p !== w.d.p)) return '同じ州にいる師団の間でだけ移せる'; const nm = bnName(x); w.r.bns.splice(w.r.bns.indexOf(a), 1); R2.bns.push(a); if (!x.nm) x.no = Math.max(0, ...R2.bns.filter(i => i !== a).map(i => S.bns[i].no)) + 1; tidy(w.d); log(x, `${nm}から${D2.name} ${bnName(x)}へ転属`); },
  build(st, k) { S = st; const c = S.schools[k], lv = c ? c.lv : 0; if (lv >= 3) return '最上級'; const cost = D.SCHOOL_COST[lv]; if (S.edu < cost) return `予算が足りない（必要${cost}）`; S.edu -= cost; if (c) c.lv++; else S.schools[k] = { lv: 1, h: S.h, cls: 0 }; news(`${D.SCHOOLS[k].n}を${c ? c.lv + '級に拡張' : '派遣軍に開放'}`, 'win'); },
  enroll(st, k, bid, to) { S = st; const b = S.bns[bid], sc = S.schools[k]; if (!sc) return '学校がまだ開いていない'; if (!b) return '大隊を選ぶ'; if (b.away) return 'すでに入校中'; const w = whereBn(bid), x = enrollBlock(b, w); if (x) return x; if (S.courses.filter(c => c.school === k).length >= sc.lv * 2) return `定員いっぱい（同時に${sc.lv * 2}個大隊まで）`; if (to === 'htk' ? b.type !== 'tank' : !['inf', 'mot', 'asi'].includes(b.type)) return to === 'htk' ? '重機甲は機甲大隊から転換する' : '歩兵系の大隊だけが入校できる'; if (capUsed() + T[to].cap - T[b.type].cap > capMax()) return '編成枠が足りない'; b.away = 1; const left = D.COURSE_DAYS[sc.lv]; S.courses.push({ school: k, bn: bid, to, left }); log(b, `${D.SCHOOLS[k].n}に入校（${T[to].n}課程、${left}日）`); },
  bill(st, k) { S = st; const e = billBlock(k); if (e) return e; const v = voteOn(k); S.pol.votes.unshift(v); S.pol.votes.length = Math.min(30, S.pol.votes.length); S.pol.cd[k] = week() + (v.ok ? D.POL.bills[k].cd : 6); if (v.ok) enact(k); else polShift(-1); news(`国会：${v.n}は${v.ok ? '可決' : '否決'}（上院${v.h.up.y}/${v.h.up.t}、下院${v.h.lo.y}/${v.h.lo.t}）`, v.ok ? 'win' : 'bad'); },
  royal(st, k) { S = st; const e = billBlock(k), p = S.pol; if (e) return e; if (week() - p.royal < 52) return `次の勅命まであと${52 - week() + p.royal}週`; p.royal = week(); p.cd[k] = week() + D.POL.bills[k].cd; const nm = D.POL.bills[k].n; enact(k); polShift(-9); p.votes.unshift({ h0: S.h, k, n: nm, royal: 1, ok: true }); news(`国王の勅命で${nm}を実施`, 'big', 0, '国会は通していない。支持率が9下がった。'); },
  demob(st) { S = st; if (!S.pol.lv) return 'これより下のレベルはない'; S.pol.lv--; polShift(2); news(`事態対応レベルを${D.POL.lv[S.pol.lv].k}へ引き下げ`); },
  pub(st, k) { S = st; const p = S.pol; if (p.lock > week()) return `監査のため、あと${p.lock - week()}週は変更できない`; if (k === p.pub) return; p.pub = k; news(`戦死者の公表方針を「${D.POL.pub[k].n}」に変更`); },
  rename(st, kind, i, name) { S = st; name = String(name).trim().slice(0, 24); if (!name) return '名前が空'; if (kind === 'army') S.armies.find(a => a.id === i).name = name; if (kind === 'div') dv(i).name = name; if (kind === 'reg') for (const k in S.divs) { const d = S.divs[k]; if (d.regs) for (const r of d.regs) if (r.id === i) r.name = name; } if (kind === 'bn') { const b = S.bns[i], o = bnName(b); b.nm = name; log(b, `${o}から${name}に改称`); } }
};
const nearFront = p => { const F = frontProv(1, LM[p]); if (!F.length) return 0; const d = distFrom(p, 0); return F.slice().sort((a, b) => d[a] - d[b])[0]; };
const freeGens = () => Object.keys(D.GENERALS).filter(g => hoursAt(D.GENERALS[g].from) <= S.h && !S.armies.some(a => a.gen === g));
const enrollBlock = (b, w) => !w || !w.d.p ? '航海中は入校できない' : S.act[w.d.p] || w.d.path.length ? '師団が止まっていて、戦っていないときに入校できる' : SUP[1][w.d.p] < .5 ? '補給の届く所（50%以上）で入校できる' : b.str < b.auth * .5 ? '充足率50%以上が必要' : '';
const dropBlock = (d, p) => { const l = divBns(d).filter(b => T[b.type].fr && !b.away), n = l.filter(b => b.type === 'para').length; if (!n || n / l.length < .6) return '空挺歩兵が戦列大隊の6割以上いる師団だけが降下できる'; if (!P[d.p].city) return '都市（飛行場）から出発する'; if (Math.hypot(P[d.p].x - P[p].x, P[d.p].y - P[p].y) > 460) return '遠すぎる'; return ''; };
function bury(y, nm, w) { y.old.push({ n: y.cmd.n, r: y.cmd.r, g: y.cmd.g, from: y.cmd.from, to: S.h, fate: '解隊により離任' }); y.dead = nm; y.deadH = S.h; w.r.bns.splice(w.r.bns.indexOf(y.id), 1); tidy(w.d); }
function tidy(d) { d.regs = d.regs.filter(r => r.bns.length); if (!d.regs.some(r => r.id === d.main)) d.main = d.regs[0] ? d.regs[0].id : ''; if (!d.regs.length) kill(d); }

/* 人数の収支。0なら矛盾なし */
const balance = b => b.t.recv + b.t.tin - b.t.tout - (b.str + hospN(b) + b.t.kia + b.t.mia + b.t.dow + b.t.dsick + b.t.dis);
const totals = () => Object.values(S.bns).reduce((a, b) => { for (const k of ['recv', 'kia', 'mia', 'wia', 'sick', 'dow', 'dsick', 'dis', 'ret']) a[k] += b.t[k]; a.str += b.str; a.hosp += hospN(b); for (const c in b.t.c) { const x = a.c[c] || (a.c[c] = { n: 0, d: 0, r: 0, x: 0, k: 0 }); for (const k in x) x[k] += b.t.c[c][k]; } return a; }, { recv: 0, kia: 0, mia: 0, wia: 0, sick: 0, dow: 0, dsick: 0, dis: 0, ret: 0, str: 0, hosp: 0, c: {} });
function supplyRoute(p) {
  if(!SUP_PARENT[1] || !P[p] || !friendly(1,p) || !(SUP[1][p]>0)) return [];
  const a=[], seen=new Set(); let q=p;
  while(q>0 && P[q] && !seen.has(q)){a.push(q);seen.add(q);q=SUP_PARENT[1][q];}
  return q===0 ? a.reverse() : [];
}
function use(st) {
  S = st; C.init(S); initChronicle();
  if (!S.foeBooks) {
    S.foeBooks = {};
    if (!S.over) for (const d of Object.values(S.divs)) if (side(d.o) === 2) startBook(d);
  }
  for (let p = 1; p <= NP; p++) if (S.ctl[p] === 'BL' && P[p].nat === 'PR') S.ctl[p] = 'RV'; index(); AT.s = S; FR = {}; if (S.h === 0) daily0(); else restoreDaily(); S.mapId = MAP_ID; for (const b of Object.values(S.bns)) b.bt = [...new Set(b.bt)]; if (!Object.values(S.bns).some(b => b.co)) firstCo(); return S; }
const vpShare = () => VPALL.reduce((a, p) => a + (friendly(1, p.id) ? p.city.vp : 0), 0) / VPTOT;

root.ENGINE = { TH, THN, HOME, sendBlock, sendPorts, unitCap, unitBns, unitMen, inConvoy, lift, atHome, seaHours, create, tick, use, ops, planOrder, supplyRoute, MAP_ID, P, ADJ, LM, NP, PN, side, balance, totals, divBns, isBL, whereBn, bnShort, bnName, hospN, capUsed, capMax, tplCap, climate, temp, jdate, dateOf, hoursAt, sumPart, RES, billBlock, week, strOf, menOf, maxOf, widthOf, speedOf, divPow, rate, odds, armyOf, genOf, freeGens, segment, seaRoute, route, frontProv, foesAt, hopHours, enrollBlock, dropBlock, vpShare, ports, distFrom, medLevel,
  at: p => AT[p] || [], sup: (sd, p) => SUP[sd] ? SUP[sd][p] : 0, vis: p => !VIS || VIS[p], hostile: p => hostile(1, p), friendly: p => friendly(1, p), nation: p => S.ctl[p] };
if (typeof module !== 'undefined') module.exports = root.ENGINE;
})(typeof window !== 'undefined' ? window : globalThis);
