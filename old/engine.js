/* 戦史編纂室 — 計算部分。画面には触れない。Nodeでもそのまま動く（test.js） */
(function (root) {
const D = root.DATA || require('./data.js');
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const T = D.TYPES;
let S = null; // 計算中の状態

/* ---- 乱数（状態に種を持つので再現できる） ---- */
function rnd() { S.seed = (S.seed + 0x6D2B79F5) | 0; let t = S.seed; t = Math.imul(t ^ t >>> 15, 1 | t); t ^= t + Math.imul(t ^ t >>> 7, 61 | t); return ((t ^ t >>> 14) >>> 0) / 4294967296; }
const rr = (a, b) => a + rnd() * (b - a);
const pick = a => a[Math.floor(rnd() * a.length)];
/* n人がそれぞれ確率pで該当する人数 */
function bin(n, p) {
  n = Math.floor(n); if (n <= 0 || p <= 0) return 0; if (p >= 1) return n;
  if (n < 40) { let k = 0; for (let i = 0; i < n; i++) if (rnd() < p) k++; return k; }
  const m = n * p;
  if (m < 12) { const L = Math.exp(-m); let k = 0, q = rnd(); while (q > L && k < n) { k++; q *= rnd(); } return k; }
  const z = Math.sqrt(-2 * Math.log(1 - rnd())) * Math.cos(6.2832 * rnd());
  return clamp(Math.round(m + z * Math.sqrt(m * (1 - p))), 0, n);
}

/* ---- 日付 ---- */
const DAY = 864e5;
const parse = s => { const [y, m, d] = s.split('-').map(Number); return Date.UTC(y, m - 1, d); };
const schoolsOf = st => D.NATIONS[st.nation].schools || D.SCHOOLS;
const typeName = (st, k) => (D.NATIONS[st.nation].tn || {})[k] || T[k].n;
const iso = t => { const d = new Date(t); return d.getUTCFullYear() + '-' + String(d.getUTCMonth() + 1).padStart(2, '0') + '-' + String(d.getUTCDate()).padStart(2, '0'); };
const dateOf = (st, w) => iso(parse(D.NATIONS[st.nation].start) + w * 7 * DAY);
const jdate = s => { const [y, m, d] = s.split('-').map(Number); return y < 1000 ? `${y}AIY ${m}月${d}日` : `${y}年${m}月${d}日`; };
const today = st => dateOf(st, st.week);

/* ---- 作成 ---- */
const id = () => 'x' + (S.nid++);
function officer(rankIx) {
  const N = D.NATIONS[S.nation], lv = S.schools.off ? S.schools.off.lv : 0;
  let nm;
  if (N.names) { let q = rnd(), g = N.names[0]; for (const x of N.names) { if (q < x[0]) { g = x; break; } q -= x[0]; } nm = g[3] ? pick(g[1]) + ' ' + pick(g[2]) : pick(g[2]) + '・' + pick(g[1]); }
  else nm = S.nation === 'jp' ? pick(N.sn) + ' ' + pick(N.gn) : pick(N.gn) + '・' + pick(N.sn);
  const c = { n: nm, r: N.cmd[rankIx === undefined ? Math.floor(rnd() * 3) : rankIx], s: clamp(Math.round(rr(1.6, 4.0) + lv * .55), 1, 5), from: S.week, g: 0 };
  if (lv) c.g = Math.max(1, Math.ceil((S.week - S.schools.off.w) / 26));
  return c;
}
const auth = ty => Math.round(D.NATIONS[S.nation].inf * T[ty].str / 10) * 10;
function mkBn(ty, no, nm, full) {
  const b = { id: id(), no, nm: nm || '', type: ty, auth: auth(ty), str: 0, exp: full ? 48 + Math.round(rr(0, 14)) : 12, mor: 72, cmd: officer(), old: [], hosp: {}, log: [], hon: [], bt: [], raised: S.week, dead: '', away: 0,
    t: { recv: 0, kia: 0, mia: 0, wia: 0, sick: 0, dow: 0, dsick: 0, dis: 0, ret: 0, tin: 0, tout: 0, c: {} } };
  if (full) { b.str = Math.round(b.auth * rr(.93, 1)); b.t.recv = b.str; }
  S.bns[b.id] = b; return b;
}
function log(b, x) { b.log.push({ w: S.week, x }); }
function news(x, k) { S.news.unshift({ w: S.week, x, k: k || '' }); if (S.news.length > 160) S.news.length = 160; }

function create(nation, seed) {
  const N = D.NATIONS[nation];
  S = { v: 1, seed: seed | 0, nation, week: 0, nid: 1, pool: 2600, edu: 60, divs: [], bns: {}, fronts: {}, battles: [], hist: [], news: [], schools: {}, courses: [], over: '', lastDiv: 100 };
  for (const k of N.has || []) S.schools[k] = { lv: 1, w: -26, cls: k === 'off' ? 0 : 11 };
  if (N.pol) { S.pol = { sup: 62, lv: 0, pub: 'full', hid: 0, lock: -1, royal: -99, cd: {}, votes: [], elect: 104, sch: 0, wel: 0, seats: {} }; for (const k in D.POL.parties) S.pol.seats[k] = { up: D.POL.parties[k].up.slice(), lo: D.POL.parties[k].lo.slice() }; }
  for (const [name, th, regs] of N.divs) {
    const d = { id: id(), name, th, order: 'def', main: '', repl: 1, transit: 0, dug: 0, raised: 0, regs: [] };
    for (const [rn, ty, n] of regs) {
      const r = { id: id(), name: rn, bns: [] };
      if (ty === '*') n.forEach(([t2, nm]) => r.bns.push(mkBn(t2, 0, nm, 1).id));
      else for (let i = 1; i <= n; i++) r.bns.push(mkBn(ty, i, '', 1).id);
      d.regs.push(r);
    }
    d.main = d.regs[0].id; S.divs.push(d);
  }
  for (const d of S.divs) for (const b of divBns(S, d)) log(b, `${d.name}の部隊として記録を開始。人員${b.str}名`);
  openFronts();
  news(`${jdate(today(S))}、${N.n}軍の記録を開始`, 'big');
  return S;
}
/* ---- 参照 ---- */
const path = (st, th) => { const p = D.THEATERS[th].path; return D.NATIONS[st.nation].side === 'ax' ? p : p.slice().reverse(); };
const divBns = (st, d) => d.regs.flatMap(r => r.bns.map(i => st.bns[i]));
const whereBn = (st, bid) => { for (const d of st.divs) for (const r of d.regs) if (r.bns.includes(bid)) return { d, r }; return null; };
const bnShort = b => b.nm || `第${b.no}大隊`;
const bnName = (st, b) => { if (b.dead) return b.dead; const w = whereBn(st, b.id); return b.nm ? b.nm : (w ? w.r.name + ' ' : '') + `第${b.no}大隊`; };
const hospN = b => Object.values(b.hosp).reduce((a, x) => a + x, 0);
const capUsed = st => Object.values(st.bns).reduce((a, b) => a + (b.dead ? 0 : T[b.type].cap), 0);
const capMax = st => (D.NATIONS[st.nation].cap || 78) + Math.floor(st.week / 4) * 2 + (st.pol ? D.POL.lv[st.pol.lv].cap : 0);

function climate(th, date) {
  const m = +date.slice(5, 7);
  switch (D.THEATERS[th].cl) {
    case 'monsoon': return m >= 5 && m <= 10 ? 'tropicRain' : 'tropicDry';
    case 'tropic': return m >= 11 || m <= 4 ? 'tropicRain' : 'tropicDry';
    case 'desert': return m >= 6 && m <= 9 ? 'desertSummer' : 'desert';
    case 'russia': return m === 12 || m <= 2 ? 'deepwinter' : m === 11 || m === 3 ? 'winter' : m === 10 || m === 4 ? 'mud' : 'temperate';
    case 'med': return m >= 6 && m <= 9 ? 'medSummer' : m === 12 || m <= 2 ? 'winter' : m >= 10 && m !== 12 ? 'mud' : 'temperate';
    default: return m === 12 || m <= 2 ? 'winter' : m >= 10 ? 'mud' : 'temperate';
  }
}
function openFronts() {
  const N = D.NATIONS[S.nation], now = today(S);
  for (const th of N.th) {
    const H = D.THEATERS[th];
    if (S.fronts[th] || (H.open > now && !(N.pol && S.week && Object.values(S.fronts).every(f => f.status !== 'open')))) continue;
    const ax = S.nation === 'uk' && H.axUK ? H.axUK : H.ax;
    const idx = N.side === 'ax' ? ax : H.path.length - 2 - ax;
    const [men, q] = H.foe[N.side];
    S.fronts[th] = { idx, start: idx, prog: 0, men: men, q, dug: 1, battle: '', quiet: 0, status: 'open', opened: S.week, lossEst: 0, lossTrue: 0, sup: 1 };
    if (S.week) news(`${H.n}が開かれた。師団がいない間は友軍が守るが、少しずつ押される`, 'big');
  }
}
function supply(st, th) {
  const H = D.THEATERS[th], F = st.fronts[th]; if (!F) return 1;
  const ds = st.divs.filter(d => d.th === th && !d.transit), cl = climate(th, today(st));
  const sups = ds.flatMap(d => divBns(st, d)).filter(b => b.type === 'sup' && !b.away).reduce((a, b) => a + b.str / b.auth, 0);
  const adv = Math.max(0, F.idx - F.start);
  let s = H.sup - adv * .055 - Math.max(0, ds.length - 2) * .07 + Math.min(.2, sups * .035);
  if (cl === 'tropicRain') s -= .10; if (cl === 'mud') s -= .10; if (cl === 'deepwinter') s -= .12;
  const y = +today(st).slice(0, 4);
  if (st.nation === 'jp' && y >= 1943) s -= .09 * (y - 1942); if (st.nation === 'de' && y >= 1944) s -= .08 * (y - 1943);
  if (['us', 'uk', 'su'].includes(st.nation) && y >= 1943) s += .05 * (y - 1942);
  return clamp(s, .15, 1);
}
const medLevel = (st, d) => {
  const N = D.NATIONS[st.nation], y = +today(st).slice(0, 4);
  const m = d ? divBns(st, d).filter(b => b.type === 'med').reduce((a, b) => a + .14 * b.str / b.auth, 0) : 0;
  return clamp(N.med + Math.min(.28, m) + (st.schools.mdc ? st.schools.mdc.lv * .08 : 0) + (st.pol ? st.pol.wel * .05 : 0) + (st.nation === 'us' ? (y - 1942) * .04 : 0), .1, 1.25);
};
/* 大隊の戦力 */
function power(st, b, key, terr, cl, sup) {
  const t = T[b.type]; let m = 1 + (t.t[terr] || 0);
  if (cl === 'winter' || cl === 'deepwinter') m += (t.t.snow || 0) - (cl === 'deepwinter' ? .1 : .04);
  if (cl === 'mud') m += (t.t.mud || 0) - .1;
  return t[key] * Math.max(.15, m) * Math.min(1.05, b.str / b.auth) * (.55 + b.exp / 110) * (.55 + b.mor / 155) * (.45 + .55 * sup) * (.88 + .04 * b.cmd.s);
}
function force(ds, key, terr, cl, sup, w) {
  let line = [], supP = 0;
  for (const d of ds) for (const b of divBns(S, d)) {
    if (b.away || b.str < 1) continue;
    let p = power(S, b, key, terr, cl, sup); const r = d.regs.find(r => r.bns.includes(b.id));
    if (key === 'atk' && r.id === d.main) p *= 1.25;
    if (key === 'atk' && (d.order === 'land' || terr === 'beach')) p *= b.type === 'mar' ? (d.order === 'land' ? 1.25 : 1) : T[b.type].fr && d.order === 'land' ? .85 : 1;
    if (d.order === 'para' && b.type === 'para') p *= 1.7;
    (T[b.type].fr ? line.push({ b, d, p }) : supP += p * (d.w || 1));
  }
  line.sort((a, b) => b.p - a.p);
  const front = line.slice(0, w), sig = ds.flatMap(d => divBns(S, d)).filter(b => b.type === 'sig').length;
  const L = front.reduce((a, x) => a + x.p, 0);
  return { P: (L + Math.min(supP * .7, L * .9)) * (1 + Math.min(.12, sig * .04)), front: new Set(front.map(x => x.b.id)) };
}

/* ---- 戦い ---- */
const RES = { win: '攻略', hold: '撃退', lost: '失陥', stop: '攻撃中止', stale: '膠着' };
function openBattle(th, place, kind) {
  const F = S.fronts[th];
  if (F.battle) { const B = S.battles.find(b => b.id === F.battle); if (B.place === place[0]) { F.quiet = 0; return B; } closeBattle(th, B.kind === 'atk' ? 'stop' : 'hold'); }
  const n = S.battles.filter(b => b.th === th && b.place === place[0]).length + 1;
  const B = { id: id(), th, place: place[0], terr: place[1], kind, n, start: S.week, end: null, res: '', part: {}, foeEst: 0, foeTrue: 0, foeMen: Math.round(F.men * rr(.75, 1.3) / 100) * 100, notes: [], wk: [] };
  B.name = (n > 1 ? `第${n}次` : '') + `${place[0]}の戦い`;
  S.battles.push(B); F.battle = B.id; F.quiet = 0;
  news(`${B.name}が始まった（${D.THEATERS[th].n}）`);
  return B;
}
function partOf(B, b) {
  if (!B.part[b.id]) {
    const w = whereBn(S, b.id);
    B.part[b.id] = { d: w.d.name, r: w.r.name, n: bnShort(b), ty: b.type, st: b.str, kia: 0, wia: 0, mia: 0, sick: 0, c: {}, k: {} };
    b.bt.push(B.id);
  }
  return B.part[b.id];
}
const sumPart = B => Object.values(B.part).reduce((a, p) => { a.st += p.st; a.kia += p.kia; a.wia += p.wia; a.mia += p.mia; a.sick += p.sick; return a; }, { st: 0, kia: 0, wia: 0, mia: 0, sick: 0 });
function closeBattle(th, res) {
  const F = S.fronts[th], B = S.battles.find(b => b.id === F.battle); if (!B) return;
  B.end = S.week; B.res = res; F.battle = ''; F.quiet = 0;
  const N = D.NATIONS[S.nation], ps = Object.entries(B.part).filter(([i]) => S.bns[i] && !S.bns[i].dead);
  for (const [i, p] of ps) log(S.bns[i], `${B.name}（${RES[res]}）。戦死${p.kia}、戦傷${p.wia}、行方不明${p.mia}、戦病${p.sick}`);
  if (res === 'win' || res === 'hold') {
    const top = ps.filter(([, p]) => T[p.ty].atk > .5 && p.kia + p.wia >= p.st * .10).sort((a, b) => (b[1].kia + b[1].wia) / b[1].st - (a[1].kia + a[1].wia) / a[1].st).slice(0, 2);
    for (const [i] of top) if (rnd() < .6) { const b = S.bns[i]; b.hon.push({ w: S.week, n: N.hon, b: B.name }); log(b, `${B.name}の功により${N.hon}`); B.notes.push({ w: S.week, x: `${bnName(S, b)}に${N.hon}` }); news(`${bnName(S, b)}に${N.hon}（${B.name}）`, 'hon'); }
    for (const [i] of ps) S.bns[i].mor = clamp(S.bns[i].mor + 8, 5, 100);
  }
  const s = sumPart(B);
  news(`${B.name}が終わった：${RES[res]}。戦死${s.kia}、戦傷${s.wia}、行方不明${s.mia}`, res === 'win' || res === 'hold' ? 'win' : 'bad');
}
/* 原因つきで入院させる */
function admit(b, cause, n, P) {
  if (n <= 0) return 0; n = Math.min(n, b.str); b.str -= n; b.hosp[cause] = (b.hosp[cause] || 0) + n;
  const c = b.t.c[cause] || (b.t.c[cause] = { n: 0, d: 0, r: 0, x: 0, k: 0 }); c.n += n;
  const w = D.CAUSES[cause].k === 'w'; if (w) b.t.wia += n; else b.t.sick += n;
  S.wk[w ? 'wia' : 'sick'] += n; S.wk.c[cause] = (S.wk.c[cause] || 0) + n;
  if (P) { P[w ? 'wia' : 'sick'] += n; P.c[cause] = (P.c[cause] || 0) + n; }
  return n;
}
function killed(b, n, P, cause) {
  n = Math.min(n, b.str); b.str -= n; b.t.kia += n; S.wk.kia += n;
  const c = b.t.c[cause] || (b.t.c[cause] = { n: 0, d: 0, r: 0, x: 0, k: 0 }); c.k += n;
  if (P) { P.kia += n; P.k[cause] = (P.k[cause] || 0) + n; }
}
function changeCmd(b, fate) {
  b.old.push({ n: b.cmd.n, r: b.cmd.r, g: b.cmd.g, from: b.cmd.from, to: S.week, fate });
  const o = b.cmd.n; b.cmd = officer(); log(b, `大隊長 ${o} ${fate}。後任は${b.cmd.r} ${b.cmd.n}${b.cmd.g ? `（士官学校第${b.cmd.g}期）` : ''}`);
}
const splitW = (n, w) => { const tot = w.reduce((a, x) => a + x, 0); const o = w.map(x => Math.floor(n * x / tot)); let r = n - o.reduce((a, x) => a + x, 0); while (r-- > 0) { let q = rnd() * tot, i = 0; while ((q -= w[i]) > 0 && i < w.length - 1) i++; o[i]++; } return o; };
const WK = ['gsw', 'shell', 'gren', 'mine', 'melee', 'air'];
function combatLoss(b, rate, B, retreat, order, aa) {
  const N = D.NATIONS[S.nation], P = partOf(B, b), st0 = b.str;
  const mp = divBns(S, whereBn(S, b.id).d).some(x => x.type === 'mp' && !x.away);
  const n = bin(b.str, clamp(rate * rr(.65, 1.4), 0, .6)); if (!n) return 0;
  const mia = bin(n, N.mia * (retreat ? 3.2 : 1) * (mp ? .6 : 1)), kia = bin(n - mia, N.kia), wia = n - mia - kia;
  const w = D.WOUND[B.terr].slice(); w[5] *= Math.max(.25, 1 - aa * .25);
  const ks = splitW(kia, w), ws = splitW(wia, w);
  WK.forEach((c, i) => { if (ks[i]) killed(b, ks[i], P, c); admit(b, c, ws[i], P); });
  const m = Math.min(mia, b.str); b.str -= m; b.t.mia += m; P.mia += m; S.wk.mia += m;
  admit(b, 'psy', bin(wia, { bl: .11, us: .16, uk: .12, de: .05, su: .04, jp: .03 }[S.nation] * (mp ? .6 : 1)), P);
  const r = n / st0; b.mor = clamp(b.mor - r * 170, 5, 100); b.exp = clamp(b.exp + 1.4, 0, 96);
  if (rnd() < r * 1.1) { const f = rnd() < .45 ? '戦死' : '負傷後送'; B.notes.push({ w: S.week, x: `${bnName(S, b)} 大隊長 ${b.cmd.r} ${b.cmd.n} ${f}` }); changeCmd(b, f); }
  if (b.str < b.auth * .12 && st0 >= b.auth * .12) { log(b, `${B.name}で壊滅。残存${b.str}名`); B.notes.push({ w: S.week, x: `${bnName(S, b)}が壊滅（残存${b.str}名）` }); news(`${bnName(S, b)}が壊滅。残存${b.str}名`, 'bad'); }
  return n;
}

function theater(th) {
  const F = S.fronts[th], H = D.THEATERS[th], N = D.NATIONS[S.nation], P = path(S, th), now = today(S), cl = climate(th, now);
  const y = (parse(now) - parse(H.open)) / (365 * DAY);
  const [fm, , g] = H.foe[N.side]; const target = fm * Math.max(.45, 1 + g * y);
  F.men += (target - F.men) * .085 + target * .004;
  const ds = S.divs.filter(d => d.th === th && !d.transit), sup = F.sup = supply(S, th);
  if (F.status !== 'open') { sickness(ds, cl, sup, null, th); return; }
  if (!ds.length) { F.prog -= rr(0, 3.4); F.men = Math.min(target * 1.1, F.men); if (F.battle) closeBattle(th, 'stale'); moveFront(th, P, ds); return; }
  const isA = d => ['atk', 'assault', 'para', 'land'].includes(d.order);
  const A = ds.filter(isA), next = P[F.idx + 1], here = P[F.idx];
  let B = null;
  if (A.length) {
    B = openBattle(th, next, 'atk');
    const TT = D.TERRAIN[B.terr], f = force(A, 'atk', B.terr, cl, sup, TT.w);
    const bnsA = A.flatMap(d => divBns(S, d)).filter(b => !b.away), nsof = bnsA.filter(b => b.type === 'sof').length, neng = bnsA.filter(b => ['eng', 'seng'].includes(b.type)).length;
    const asl = A.some(d => d.order === 'assault') ? A.filter(d => d.order === 'assault').length / A.length : 0;
    const dug = Math.max(0, F.dug - nsof * .8);
    const terr = 1 + (TT.d - 1) * (B.terr === 'river' || B.terr === 'city' ? Math.max(.4, 1 - neng * .12) : 1);
    const Dp = Math.min(F.men / 950, TT.w * 1.15) * F.q * terr * (1 + dug * .07) * (cl === 'mud' ? 1.1 : 1);
    const R = f.P * (1 + asl * .32) / Math.max(.5, Dp);
    const adv = clamp(17 * Math.log(R) + rr(-5, 7), -5, 30); F.prog += adv;
    if (F.dug < 6) F.dug += .15; if (R > 1) F.dug = Math.max(0, F.dug - .5);
    let tot = 0; const aa = bnsA.filter(b => b.type === 'aa').length;
    for (const d of A) for (const b of divBns(S, d)) {
      if (b.away) continue; const p = partOf(B, b), main = d.regs.find(r => r.bns.includes(b.id)).id === d.main;
      const lead = T[b.type].fr ? (f.front.has(b.id) ? 1 : .25) : 1;
      const o = d.order === 'assault' ? 2.1 : d.order === 'land' ? 1.6 : d.order === 'para' ? 1.25 : 1;
      if (d.order === 'para' && b.type === 'para' && B.start === S.week) { admit(b, 'drop', bin(b.str, .035), p); }
      if (d.order === 'land' && B.start === S.week) { const k = bin(b.str, b.type === 'mar' ? .004 : .009); killed(b, k, p, 'sea'); admit(b, 'sea', bin(b.str, .006), p); }
      tot += combatLoss(b, .029 * o * T[b.type].ex * lead * (main ? 1.45 : 1) * clamp(Math.pow(1 / R, .8), .45, 2.4) * (1.12 - .04 * b.cmd.s), B, false, d.order, aa);
    }
    const fl = Math.round(F.men * clamp(.022 * Math.pow(R, .7), .006, .06) * (1 + asl * .5)); foeLoss(F, B, fl);
    B.wk.push({ w: S.week, a: Math.round(F.prog), l: tot });
  } else {
    /* 敵の攻勢 */
    const TT = D.TERRAIN[here[1]], hold = force(ds.filter(d => d.order !== 'rest'), 'def', here[1], cl, sup, TT.w * 1.2);
    const rest = force(ds.filter(d => d.order === 'rest'), 'def', here[1], cl, sup, TT.w).P * .45;
    const digs = ds.filter(d => d.order === 'dig').length, neng = ds.flatMap(d => divBns(S, d)).filter(b => b.type === 'eng').length;
    F.my = clamp((F.my || 0) + (digs ? .6 + neng * .1 : .12), 0, 6);
    const Dp = Math.max(.6, (hold.P + rest) * (1 + (TT.d - 1) * .8) * (1 + F.my * .07)), Ap = Math.min(F.men / 950, TT.w * 1.2) * F.q * .95;
    const R = Ap / Dp, ongoing = F.battle && S.battles.find(b => b.id === F.battle).kind === 'def';
    if (rnd() < clamp((ongoing ? .5 : .1) + (R - .75) * .45, .02, .9)) {
      B = openBattle(th, here, 'def'); const push = clamp(24 * Math.log(R) + rr(-6, 8), -4, 32); F.prog -= push;
      let tot = 0; const aa = ds.flatMap(d => divBns(S, d)).filter(b => b.type === 'aa').length;
      for (const d of ds) for (const b of divBns(S, d)) { if (b.away) continue; const lead = d.order === 'rest' ? .3 : T[b.type].fr ? (hold.front.has(b.id) ? 1 : .3) : 1; if (d.order === 'rest' && R < 1) continue;
        tot += combatLoss(b, .019 * T[b.type].ex * lead * clamp(Math.pow(R, .9), .4, 2.6) * (d.order === 'dig' ? .8 : 1) * (1.12 - .04 * b.cmd.s), B, F.prog < -80, d.order, aa); }
      foeLoss(F, B, Math.round(F.men * clamp(.026 * Math.pow(1 / R, .7), .008, .06))); B.wk.push({ w: S.week, a: Math.round(F.prog), l: tot });
    } else { F.prog += F.prog < 0 ? 2 : 0; if (F.battle && ++F.quiet >= 2) closeBattle(th, S.battles.find(b => b.id === F.battle).kind === 'def' ? 'hold' : 'stop'); if (F.dug < 6) F.dug += .3; }
  }
  sickness(ds, cl, sup, B, th);
  moveFront(th, P, ds);
}
function foeLoss(F, B, n) { const e = Math.round(n * rr(1.05, 1.9) / 10) * 10; F.men = Math.max(1500, F.men - n); B.foeTrue += n; B.foeEst += e; F.lossTrue += n; F.lossEst += e; }
function moveFront(th, P, ds) {
  const F = S.fronts[th], H = D.THEATERS[th];
  if (F.prog >= 100) {
    F.idx++; F.prog = 0; F.my = 0; F.dug = 1; F.men *= .9; const p = P[F.idx][0]; closeBattle(th, 'win'); S.stop = 1;
    if (S.pol) polShift(5);
    if (F.idx >= P.length - 1) { F.status = 'won'; F.men = 0; news(`${p}を攻略し、${H.n}を制圧した`, 'big'); } else news(`${p}を攻略。前線が前進した`, 'win');
  } else if (F.prog <= -100) {
    const lost = P[F.idx][0]; if (S.pol) polShift(-7); F.idx--; F.prog = 0; F.my = 0; F.dug = 0; closeBattle(th, 'lost'); S.stop = 1;
    if (F.idx < 0) {
      F.status = 'lost'; news(`${H.n}を失った`, 'big');
      const to = Object.keys(S.fronts).find(k => S.fronts[k].status === 'open');
      for (const d of ds) { for (const b of divBns(S, d)) { if (b.away) continue; const m = bin(b.str, .35); b.str -= m; b.t.mia += m; S.wk.mia += m; log(b, `${H.n}の崩壊で${m}名が行方不明`); } if (to) { d.th = to; d.transit = 6; d.order = 'rest'; } }
      if (!to) S.over = 'lost';
    } else news(`${lost}を失い、${P[F.idx][0]}へ後退した`, 'bad');
  }
}
function sickness(ds, cl, sup, B, th) {
  for (const d of ds) {
    const med = medLevel(S, d), fight = B && d.order !== 'rest';
    for (const b of divBns(S, d)) {
      if (b.away || b.str < 1) continue; const P = B && B.part[b.id];
      const m = clamp(1.65 - med, .45, 1.6) * (1 + (1 - sup) * 1.3) * (d.order === 'rest' ? .6 : fight ? 1.3 : 1);
      for (const c in D.SICK[cl]) {
        let r = D.SICK[cl][c] / 1000 * m;
        if (b.type === 'jgl' && ['mal', 'dys', 'skin', 'bite', 'inj'].includes(c)) r *= .62;
        if (b.type === 'des' && ['heat', 'dys'].includes(c)) r *= .5;
        if (['ski', 'mtn'].includes(b.type) && ['fro', 'foot'].includes(c)) r *= b.type === 'ski' ? .35 : .65;
        admit(b, c, bin(b.str, r), P);
      }
      if (sup < .5) admit(b, 'mnt', bin(b.str, (.5 - sup) * .05), P);
      b.mor = clamp(b.mor + (d.order === 'rest' ? 7 : fight ? 0 : 3) - (sup < .5 ? 4 : 0), 5, 100);
    }
  }
}
function hospitals() {
  for (const b of Object.values(S.bns)) {
    const w = !b.dead && whereBn(S, b.id), med = medLevel(S, w ? w.d : null), sup = w && S.fronts[w.d.th] ? S.fronts[w.d.th].sup : .8;
    for (const c in b.hosp) {
      const C = D.CAUSES[c], n = b.hosp[c], tc = b.t.c[c];
      const die = bin(n, C.die * clamp(2.1 - 1.4 * med, .3, 1.9) * (1 + Math.max(0, .6 - sup) * 2.5)), ret = bin(n - die, C.ret * (.65 + med * .45) * (.6 + .4 * sup)), dis = bin(n - die - ret, C.dis);
      b.hosp[c] -= die + ret + dis; if (!b.hosp[c]) delete b.hosp[c];
      tc.d += die; tc.r += ret; tc.x += dis; b.t[C.k === 'w' ? 'dow' : 'dsick'] += die; b.t.dis += dis; b.t.ret += ret;
      S.wk[C.k === 'w' ? 'dow' : 'dsick'] += die; S.wk.dis += dis; S.wk.ret += ret;
      if (b.dead) { S.pool += ret; b.t.tout += ret; } else b.str += ret;
    }
  }
}
function replacements() {
  const N = D.NATIONS[S.nation], L = S.pol && D.POL.lv[S.pol.lv]; S.pool += Math.round((L ? L.pool : N.pool) * rr(.85, 1.15)); S.edu += S.pol ? 1.5 + S.pol.sup / 35 + S.pol.sch * 1.5 : 3;
  const q0 = (L ? L.q : 14) + (S.schools.inf ? S.schools.inf.lv * 9 : 0);
  for (const pr of [2, 1]) for (const d of S.divs) {
    if (d.repl !== pr || d.transit) continue; const sup = S.fronts[d.th] ? S.fronts[d.th].sup : 1, q = q0 + (divBns(S, d).some(b => b.type === 'edu' && !b.away) ? 8 : 0);
    const bs = divBns(S, d).filter(b => b.str + (b.away ? 0 : 0) < b.auth).sort((a, b) => a.str / a.auth - b.str / b.auth);
    for (const b of bs) {
      const max = b.auth * (d.order === 'rest' || b.away ? .20 : .06) * (.5 + .5 * sup), n = Math.floor(Math.min(max, b.auth - b.str, S.pool)); if (n <= 0) continue;
      const old = b.str; S.pool -= n; b.exp = (b.exp * old + q * n) / (old + n); b.str += n; b.t.recv += n; S.wk.recv += n;
    }
  }
}
function schools() {
  for (const c of S.courses.slice()) {
    if (--c.left > 0) continue; const b = S.bns[c.bn]; S.courses.splice(S.courses.indexOf(c), 1); if (!b || b.dead) continue;
    const sc = S.schools[c.school], cl = ++sc.cls, drop = T[c.to].drop || .06, out = Math.round(b.str * drop * rr(.8, 1.2));
    b.str -= out; b.t.tout += out; S.pool += out; b.away = 0;
    const from = typeName(S, b.type); b.type = c.to; b.auth = auth(c.to); if (b.str > b.auth) { const x = b.str - b.auth; b.str -= x; b.t.tout += x; S.pool += x; }
    b.exp = clamp(b.exp + 12 + sc.lv * 5, 0, 96); b.mor = clamp(b.mor + 12, 0, 100);
    log(b, `${schoolsOf(S)[c.school].n}第${cl}期を修了。${from}から${typeName(S, c.to)}へ転科（不合格・余剰${out}名は補充隊へ）`);
    news(`${bnName(S, b)}が${schoolsOf(S)[c.school].n}第${cl}期を修了し、${typeName(S, c.to)}になった`, 'win');
  }
}
function transit() {
  for (const d of S.divs) if (d.transit) {
    const N = S.nation, y = +today(S).slice(0, 4), sea = D.THEATERS[d.th].sea;
    const p = !sea ? 0 : N === 'jp' ? [.02, .06, .11, .14][clamp(y - 1942, 0, 3)] : N === 'de' ? .05 : .015;
    if (rnd() < p) {
      const bs = divBns(S, d).filter(b => !b.away && b.str > 50), b = pick(bs);
      if (b) { const k = bin(b.str, rr(.12, .5)); killed(b, k, null, 'sea'); const h = admit(b, 'sea', bin(b.str, .15), null); log(b, `輸送船が沈没。海没${k}名、救助後入院${h}名`); news(`${bnName(S, b)}を乗せた輸送船が沈没。海没${k}名`, 'bad'); }
    }
    if (!--d.transit) { d.order = 'def'; news(`${d.name}が${D.THEATERS[d.th].n}に到着`); for (const b of divBns(S, d)) log(b, `${D.THEATERS[d.th].n}に到着`); }
  }
}

/* ---- 1週進める ---- */
function step(st) {
  S = st; if (S.over) return S;
  S.stop = 0; S.week++; S.wk = { kia: 0, wia: 0, mia: 0, sick: 0, dow: 0, dsick: 0, dis: 0, ret: 0, recv: 0, c: {} };
  openFronts(); transit();
  for (const th in S.fronts) theater(th);
  hospitals(); schools(); replacements(); if (S.pol) politics();
  for (const d of S.divs) { const i = path(S, d.th)[(S.fronts[d.th] || { idx: 0 }).idx + 1]; if ((d.order === 'land' && (!i || i[1] !== 'beach')) || (d.order === 'para' && !canPara(S, d)) || (S.fronts[d.th] && S.fronts[d.th].status !== 'open' && !d.transit)) d.order = d.order === 'rest' ? 'rest' : 'def'; }
  S.hist.push(Object.assign({ w: S.week }, S.wk)); delete S.wk;
  if (today(S) >= D.NATIONS[S.nation].end && !S.over) S.over = 'end';
  if (Object.values(S.fronts).every(f => f.status === 'won') && D.NATIONS[S.nation].th.every(t => S.fronts[t])) S.over = 'won';
  if (S.over) { for (const th in S.fronts) if (S.fronts[th].battle) closeBattle(th, 'stale'); news('戦争が終わった。記録は確定した', 'big'); }
  return S;
}

/* ---- 政治 ---- */
const polShift = x => { if (S && S.pol) S.pol.sup = clamp(S.pol.sup + x, 0, 100); };
function politics() {
  const p = S.pol, dead = S.wk.kia + S.wk.mia + S.wk.dow + S.wk.dsick, f = D.POL.pub[p.pub].f;
  polShift(-dead * f + (56 - p.sup) * .010 + .12 - D.POL.lv[p.lv].dr);
  if (p.pub !== 'full') p.hid += Math.round(dead * (p.pub === 'hide' ? .9 : .4));
  if (p.hid > 300 && rnd() < Math.min(.12, p.hid / 90000)) {
    const hit = Math.min(26, 5 + p.hid * .0022); polShift(-hit); p.pub = 'full'; p.lock = S.week + 26;
    news(`国務監査委員会の国防委員会が、公表していなかった死者・行方不明${p.hid.toLocaleString()}名を報告した。支持率−${hit.toFixed(0)}。26週間は全部公表になる`, 'big'); p.hid = 0; S.stop = 1;
  }
  if (S.week >= p.elect) election();
  if (p.sup < 12) { news('閣僚長が辞任し、内閣は総辞職した。動員レベルは1段下がり、予算は半減した', 'big'); p.sup = 38; p.lv = Math.max(0, p.lv - 1); S.edu *= .5; S.stop = 1; }
}
function election() {
  const p = S.pol, P = p.seats, ks = ['f', 'k', 'm', 'r', 'z', 'i']; p.elect = S.week + 104;
  const old = P.f.lo[0], tgt = clamp(Math.round(old + (p.sup - 52) * 4.5 + rr(-18, 18)), 150, 520), rest = 606 - tgt, w = { k: 14, m: 3 + (52 - Math.min(52, p.sup)) * .12, r: 2.5, z: 1.5, i: .8 };
  const tot = Object.values(w).reduce((a, x) => a + x, 0); let used = 0; P.f.lo[0] = tgt; for (const k of ['m', 'r', 'z', 'i']) { P[k].lo[0] = Math.round(rest * w[k] / tot); used += P[k].lo[0]; } P.k.lo[0] = rest - used;
  for (const h of ['up', 'lo']) { const n = h === 'up' ? 50 : 100, al = Object.keys(P).filter(k => D.POL.parties[k][h][1] > 0), ws = al.map(k => D.POL.parties[k][h][1] * rr(.6, 1.4)); const o = splitW(n, ws); al.forEach((k, i) => P[k][h][1] = o[i]); }
  news(`下院選挙。第一政党は${old}議席から${tgt}議席へ。上下院の抽選議員150人も入れ替わった`, 'big'); S.stop = 1;
}
function voteOn(k) {
  const p = S.pol, B = D.POL.bills[k], mod = B.mod - (k === 'mob' ? p.lv * .035 : 0) + (p.sup - 55) / 130, out = { w: S.week, k, n: B.n + (k === 'mob' ? `（${D.POL.lv[p.lv + 1].k} ${D.POL.lv[p.lv + 1].n}）` : ''), h: {} };
  for (const h of ['up', 'lo']) { let y = 0, t = 0; const by = {}; for (const q in p.seats) { const [e, l] = p.seats[q][h], st = D.POL.parties[q].st, pe = clamp((st === null ? p.sup / 100 : st) + mod + rr(-.05, .05), .02, .98), pl = clamp((st === null ? p.sup / 100 : (st + p.sup / 100) / 2) + mod, .02, .98), v = bin(e, pe) + bin(l, pl); if (e + l) by[q] = [v, e + l]; y += v; t += e + l; } out.h[h] = { y, t, by }; }
  out.ok = out.h.up.y * 2 > out.h.up.t && out.h.lo.y * 2 > out.h.lo.t; return out;
}
function enact(k) {
  const p = S.pol; if (D.POL.bills[k].cost) S.edu -= D.POL.bills[k].cost;
  if (k === 'mob') p.lv++; if (k === 'bud') { S.edu += 60; polShift(-2); } if (k === 'sch') p.sch = 1; if (k === 'wel') { polShift(7); p.wel = Math.min(3, p.wel + 1); }
  if (k === 'mem') { polShift(4); for (const b of Object.values(S.bns)) if (!b.dead) b.mor = clamp(b.mor + 6, 0, 100); }
}
const billBlock = (st, k) => { const p = st.pol, B = D.POL.bills[k]; if (k === 'mob' && p.lv >= D.POL.lv.length - 1) return 'これより上のレベルはない'; if (k === 'sch' && p.sch) return '成立済み'; if ((p.cd[k] || 0) > st.week) return `再提出まであと${p.cd[k] - st.week}週`; if (B.cost && st.edu < B.cost) return `予算が足りない（必要${B.cost}）`; return ''; };

/* ---- 編制の操作。戻り値が文字列なら失敗の理由 ---- */
const canPara = (st, d) => divBns(st, d).filter(b => b.type === 'para' && !b.away && b.str > b.auth * .3).length >= 2;
const ops = {
  bill(st, k) { S = st; const e = billBlock(S, k); if (e) return e; const v = voteOn(k); S.pol.votes.unshift(v); S.pol.votes.length = Math.min(30, S.pol.votes.length); S.pol.cd[k] = S.week + (v.ok ? D.POL.bills[k].cd : 6); if (v.ok) enact(k); else polShift(-1); news(`国会：${v.n}は${v.ok ? '可決' : '否決'}（上院${v.h.up.y}/${v.h.up.t}、下院${v.h.lo.y}/${v.h.lo.t}）`, v.ok ? 'win' : 'bad'); },
  royal(st, k) { S = st; const e = billBlock(S, k), p = S.pol; if (e) return e; if (S.week - p.royal < 52) return `次の勅命まであと${52 - S.week + p.royal}週`; const nm = D.POL.bills[k].n; p.royal = S.week; p.cd[k] = S.week + D.POL.bills[k].cd; enact(k); polShift(-9); p.votes.unshift({ w: S.week, k, n: nm, royal: 1, ok: true }); news(`国王の勅命で${nm}を実施。国会は通していない。支持率−9`, 'big'); },
  demob(st) { S = st; if (!S.pol.lv) return 'これより下のレベルはない'; S.pol.lv--; polShift(2); news(`事態対応レベルを${D.POL.lv[S.pol.lv].k}へ引き下げ`); },
  pub(st, k) { S = st; const p = S.pol; if (p.lock > S.week) return `監査のため、あと${p.lock - S.week}週は変更できない`; if (k === p.pub) return; p.pub = k; news(`戦死者の公表方針を「${D.POL.pub[k].n}」に変更`); },
  order(st, did, o) { S = st; const d = S.divs.find(x => x.id === did); if (o === 'para' && !canPara(S, d)) return '空挺大隊が2個以上必要'; const n = path(S, d.th)[S.fronts[d.th].idx + 1]; if (o === 'land' && (!n || n[1] !== 'beach')) return '次の地点が海岸・島のときだけ使える'; d.order = o; },
  move(st, did, th) { S = st; const d = S.divs.find(x => x.id === did); if (d.th === th) return; if (!S.fronts[th] || S.fronts[th].status !== 'open') return 'その戦線には送れない'; d.th = th; d.transit = D.THEATERS[th].sea ? 5 : 3; d.order = 'rest'; for (const b of divBns(S, d)) log(b, `${D.THEATERS[th].n}へ移動を開始`); news(`${d.name}が${D.THEATERS[th].n}へ移動を開始`); },
  addBn(st, did, rid, ty) { S = st; if (T[ty].school) return `${typeName(S, ty)}は入校して養成する`; if (capUsed(S) + T[ty].cap > capMax(S)) return '編成枠が足りない'; const d = S.divs.find(x => x.id === did), r = d.regs.find(x => x.id === rid); const no = Math.max(0, ...r.bns.map(i => S.bns[i].no)) + 1; const b = mkBn(ty, no); r.bns.push(b.id); log(b, `${d.name}で新設`); },
  addReg(st, did, name, ty, n) { S = st; if (T[ty].school) return `${typeName(S, ty)}は入校して養成する`; if (capUsed(S) + T[ty].cap * n > capMax(S)) return '編成枠が足りない'; const d = S.divs.find(x => x.id === did), r = { id: id(), name: name || `第${++S.lastDiv}連隊`, bns: [] }; d.regs.push(r); for (let i = 1; i <= n; i++) { const b = mkBn(ty, i); r.bns.push(b.id); log(b, `${d.name}で新設`); } },
  addDiv(st, name, th, tpl) {
    S = st; const TP = { inf: [['inf', 3], ['inf', 3], ['inf', 3], ['art', 3]], brig: [['inf', 3], ['art', 1]], arm: [['tank', 2], ['mot', 3], ['art', 2]], mot: [['mot', 3], ['mot', 3], ['art', 2]] }[tpl].map(([t, n]) => [t, n === 3 && D.NATIONS[S.nation].rn ? 4 : n]);
    const need = TP.reduce((a, [t, n]) => a + T[t].cap * n, 0) + 3; if (capUsed(S) + need > capMax(S)) return `編成枠が足りない（必要${need}、残り${capMax(S) - capUsed(S)}）`;
    const no = ++S.lastDiv, d = { id: id(), name: name || `第${no}師団`, th, order: 'rest', main: '', repl: 1, transit: 0, dug: 0, raised: S.week, regs: [] };
    TP.forEach(([t, n], i) => { const r = { id: id(), name: t === 'art' ? `砲兵第${no}連隊` : t === 'tank' ? `戦車第${no}連隊` : D.NATIONS[S.nation].reg.replace('{n}', no * 3 + i), bns: [] }; for (let k = 1; k <= n; k++) r.bns.push(mkBn(t, k).id); d.regs.push(r); });
    const r = { id: id(), name: '師団直轄', bns: [] }; [['eng', '工兵隊'], ['sup', '補給隊'], ['med', '衛生隊']].forEach(([t, n]) => r.bns.push(mkBn(t, 0, `${d.name}${n}`).id)); d.regs.push(r);
    d.main = d.regs[0].id; S.divs.push(d); for (const b of divBns(S, d)) log(b, `${d.name}の新設で編成`); news(`${d.name}を新設。補充兵が入るまで戦えない`, 'win');
  },
  merge(st, a, b) {
    S = st; const x = S.bns[a], y = S.bns[b]; if (!x || !y || a === b) return '相手の大隊を選ぶ'; if (x.type !== y.type) return '同じ兵種どうしでないと統合できない'; if (x.away || y.away) return '入校中は統合できない';
    const wx = whereBn(S, a), wy = whereBn(S, b); if (wx.d !== wy.d) return '同じ師団の大隊どうしで行う';
    const nx = bnName(S, x), ny = bnName(S, y), n = y.str; x.exp = (x.exp * x.str + y.exp * n) / Math.max(1, x.str + n); x.str += n; x.t.tin += n; y.t.tout += n; y.str = 0;
    const ov = Math.max(0, x.str - x.auth); x.str -= ov; x.t.tout += ov; S.pool += ov; log(x, `${ny}の残存${n}名を編入${ov ? `。定員を超えた${ov}名は補充隊へ` : ''}`); log(y, `${nx}に統合され解隊`); y.old.push({ n: y.cmd.n, r: y.cmd.r, g: y.cmd.g, from: y.cmd.from, to: S.week, fate: '解隊により離任' }); y.dead = ny; y.deadW = S.week; wy.r.bns.splice(wy.r.bns.indexOf(b), 1); tidy(wy.d); news(`${ny}を${nx}に統合`);
  },
  disband(st, a) { S = st; const x = S.bns[a], w = whereBn(S, a); if (x.away) return '入校中は解隊できない'; const nm = bnName(S, x); S.pool += x.str; x.t.tout += x.str; log(x, `解隊。残存${x.str}名は補充隊へ`); x.str = 0; x.dead = nm; x.deadW = S.week; x.old.push({ n: x.cmd.n, r: x.cmd.r, g: x.cmd.g, from: x.cmd.from, to: S.week, fate: '解隊により離任' }); w.r.bns.splice(w.r.bns.indexOf(a), 1); tidy(w.d); news(`${nm}を解隊`); },
  transfer(st, a, rid) { S = st; const x = S.bns[a], w = whereBn(S, a); let D2, R2; for (const d of S.divs) for (const r of d.regs) if (r.id === rid) { D2 = d; R2 = r; } if (!R2 || R2 === w.r) return '移す先を選ぶ'; if (D2.th !== w.d.th || D2.transit || w.d.transit) return '同じ戦線にいる師団の間でだけ移せる'; const nm = bnName(S, x); w.r.bns.splice(w.r.bns.indexOf(a), 1); R2.bns.push(a); if (!x.nm) x.no = Math.max(0, ...R2.bns.filter(i => i !== a).map(i => S.bns[i].no)) + 1; tidy(w.d); log(x, `${nm}から${D2.name} ${bnName(S, x)}へ転属`); },
  build(st, k) { S = st; if (!schoolsOf(S)[k]) return 'その学校はない'; const c = S.schools[k], lv = c ? c.lv : 0; if (lv >= 3) return '最上級'; const cost = D.SCHOOL_COST[lv]; if (S.edu < cost) return `教育予算が足りない（必要${cost}）`; S.edu -= cost; if (c) c.lv++; else S.schools[k] = { lv: 1, w: S.week, cls: 0 }; news(`${schoolsOf(S)[k].n}を${c ? c.lv + '級に拡張' : '設立'}`, 'win'); },
  enroll(st, k, bid, to) {
    S = st; const b = S.bns[bid], sc = S.schools[k]; if (!sc) return '学校がまだない'; if (!b) return '大隊を選ぶ'; if (b.away) return 'すでに入校中'; const w = whereBn(S, bid);
    if (w.d.order !== 'rest' || w.d.transit) return '師団を「後方で休養」にしてから入校させる'; if (S.courses.filter(c => c.school === k).length >= sc.lv) return `定員いっぱい（同時に${sc.lv}個大隊まで）`;
    if (!['inf', 'mot', 'cav', 'mg', 'asi'].includes(b.type) && !(to === 'htk' && b.type === 'tank')) return '歩兵系の大隊だけが入校できる'; if (to === 'htk' && b.type !== 'tank') return '重戦車は戦車大隊から転換する'; if (b.str < b.auth * .5) return '充足率50%以上が必要';
    if (capUsed(S) + T[to].cap - T[b.type].cap > capMax(S)) return '編成枠が足りない';
    b.away = 1; const left = D.COURSE_WEEKS[sc.lv]; S.courses.push({ school: k, bn: bid, to, left }); log(b, `${schoolsOf(S)[k].n}に入校（${typeName(S, to)}課程、${left}週）`);
  },
  rename(st, kind, i, name) { S = st; name = String(name).trim().slice(0, 24); if (!name) return '名前が空'; if (kind === 'div') S.divs.find(d => d.id === i).name = name; if (kind === 'reg') for (const d of S.divs) for (const r of d.regs) if (r.id === i) r.name = name; if (kind === 'bn') { const b = S.bns[i], o = bnName(S, b); b.nm = name; log(b, `${o}から${name}に改称`); } }
};
function tidy(d) { d.regs = d.regs.filter(r => r.bns.length); if (!d.regs.some(r => r.id === d.main)) d.main = d.regs[0] ? d.regs[0].id : ''; if (!d.regs.length) S.divs.splice(S.divs.indexOf(d), 1); }

/* 人数の収支。0なら矛盾なし */
const balance = b => b.t.recv + b.t.tin - b.t.tout - (b.str + hospN(b) + b.t.kia + b.t.mia + b.t.dow + b.t.dsick + b.t.dis);
const totals = st => Object.values(st.bns).reduce((a, b) => { for (const k of ['recv', 'kia', 'mia', 'wia', 'sick', 'dow', 'dsick', 'dis', 'ret']) a[k] += b.t[k]; a.str += b.str; a.hosp += hospN(b); for (const c in b.t.c) { const x = a.c[c] || (a.c[c] = { n: 0, d: 0, r: 0, x: 0, k: 0 }); for (const k in x) x[k] += b.t.c[c][k]; } return a; }, { recv: 0, kia: 0, mia: 0, wia: 0, sick: 0, dow: 0, dsick: 0, dis: 0, ret: 0, str: 0, hosp: 0, c: {} });

root.ENGINE = { create, step, ops, balance, totals, path, divBns, whereBn, bnShort, bnName, hospN, capUsed, capMax, climate, supply, today, dateOf, jdate, sumPart, canPara, RES, schoolsOf, typeName, billBlock };
if (typeof module !== 'undefined') module.exports = root.ENGINE;
})(typeof window !== 'undefined' ? window : globalThis);
