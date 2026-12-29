/* node test.js [回数] [--log] [--dif=0〜2] [--passive] : 自動で最後まで遊び、人数の収支・勝敗・日程を見る
   bot: 前線を割り当て、近い都市を順に目標にして攻める。大陸が片づいたら船で次へ向かう */
const R = require('./records.js'), E = require('./engine.js'), D = require('./data.js'), O = E.ops, args = process.argv.slice(2), N = +(args.find(a => /^\d+$/.test(a)) || 3), LOG = args.includes('--log'), PASS = args.includes('--passive'), NOSEND = args.includes('--nosend'), DIF = +((args.find(a => a.startsWith('--dif=')) || '--dif=1').slice(6));
if (process.env.AI) Object.assign(D.AI, JSON.parse(process.env.AI));
let bad = 0; const fail = (...a) => { if (bad++ < 8) console.log('NG', ...a); };
function check(S) {
  for (const i in S.bns) { const b = S.bns[i], co = b.co; if (!co) continue; const on = new Set(); for (const m of co.seat) if (m >= 0) { if (on.has(m) || co.men[m].s > 1) fail('名簿の席', E.bnName(b), m, co.men[m].s); on.add(m); } co.men.forEach((x, m) => { if (x.s <= 1 && !on.has(m)) fail('名簿の席がない', E.bnName(b), x.n, x.s, E.jdate(S.h)); if (x.s === 1 && !b.hosp[x.c]) fail('名簿の入院', x.n, x.c, E.jdate(S.h)); }); if (co.seat.length !== 130 || co.seat.filter(m => m >= 0 && co.men[m].s === 0).length > Math.max(b.str, 0)) fail('名簿の人数', E.bnName(b), b.str); }
  for (const i in S.bns) { const b = S.bns[i]; if (new Set(b.bt).size !== b.bt.length) fail('戦闘ID重複', b.id); if (E.balance(b) || b.str < 0 || !Number.isFinite(b.exp + b.mor + b.str)) fail('人数の収支', E.jdate(S.h), E.bnName(b), E.balance(b)); }
  for (const k in S.divs) { const d = S.divs[k]; if (!Number.isFinite(d.org + d.sup + (d.men || 0)) || (!d.p && !d.sea && !d.land && !d.drop)) fail('師団の状態', d.name, JSON.stringify({ p: d.p, org: d.org, sup: d.sup, path: d.path })); if (d.p && E.at(d.p).filter(x => x === d).length !== 1) fail('位置の索引', d.name); if (d.p && !d.path.length && E.hostile(d.p) && E.isBL(d)) fail('敵の州で止まっている', d.name, E.P[d.p].n, d.ret, E.jdate(S.h)); }
  for (const B of S.battles) if (B.end !== null && !B.ok) { B.ok = 1; const sum = R.sum(R.entries(B)), total = E.sumPart(B); if (Object.keys(total).some(k => sum[k] !== total[k])) fail('詳報参加人数', B.id); for (const p of Object.values(B.part)) { let w = 0, k = 0; for (const c in p.c) if (D.CAUSES[c].k === 'w') w += p.c[c]; for (const c in p.k) k += p.k[c]; if (w !== p.wia || k !== p.kia) fail('詳報の合計', B.name); } }
}
function checkFoes(S) {
  let losses = 0, captured = 0;
  for (const d of Object.values(S.divs)) {
    if (E.side(d.o) !== 2) continue;
    const book = S.foeBooks[d.id];
    if (!book || book.bns.reduce((a, b) => a + b.men, 0) !== d.men) fail('敵師団の現員', d.name);
  }
  for (const [id, book] of Object.entries(S.foeBooks)) {
    for (const b of book.bns) {
      if (b.start + b.recv !== b.men + b.l + b.cap + b.other || b.men > 500 ||
          Object.values(b).some(v => !Number.isInteger(v) || v < 0)) fail('敵大隊の収支', id, b);
      losses += b.l + b.cap;
      captured += b.cap;
    }
  }
  if (losses !== S.foeLoss || captured !== S.cap) fail('敵の戦闘損害と捕虜', losses, S.foeLoss, captured, S.cap);
  for (const r of S.battles) for (const f of r.foe) {
    if (!r.foeDetail || !f.bns || !S.foeBooks[f.id] || f.bns.length !== S.foeBooks[f.id].bns.length) { fail('敵大隊の記録なし', r.name, f.n); continue; }
    const sum = k => f.bns.reduce((a, b) => a + b[k], 0);
    if (sum('st') !== f.m || sum('l') !== f.l || sum('cap') !== (f.cap || 0)) fail('敵の詳報の合計', r.name, f.n);
  }
}

/* 旧版は再開時を起点にする。再読込で補充や損害を消さない。 */
function checkMigration() {
  const old = E.create(4321, 1);
  for (let h = 0; h < 72; h++) E.tick(old);
  delete old.foeBooks;
  for (const r of old.battles) {
    delete r.foeDetail;
    for (const f of r.foe) delete f.bns;
  }
  const st = E.use(JSON.parse(JSON.stringify(old)));
  for (const d of Object.values(st.divs)) if (E.side(d.o) === 2) {
    const book = st.foeBooks[d.id];
    if (book.from !== st.h || book.bns.reduce((a, b) => a + b.start, 0) !== d.men) fail('旧版の現員', d.name);
  }
  for (let h = 0; h < 72; h++) E.tick(st);
  const saved = JSON.stringify(st.foeBooks);
  if (JSON.stringify(E.use(JSON.parse(JSON.stringify(st))).foeBooks) !== saved) fail('敵大隊の再読込');
}
checkMigration();
function bot(S) {
  const bl = Object.values(S.divs).filter(E.isBL), lmE = p => E.LM[p], cities = E.P.slice(1).filter(p => p.nat === 'PR' && p.city && E.hostile(p.id));
  for (const k of ['sch', 'bud', 'wel', 'mem']) if (!E.billBlock(k)) O.bill(S, k); if (S.pol.sup > 46 && !E.billBlock('mob') && S.pol.lv < 5) O.bill(S, 'mob');
  for (const k of ['inf', 'mdc', 'off', 'tec']) if (S.edu >= 60) O.build(S, k);
  /* 本国からの派遣。支持率に余裕があれば、枠と船団が許すだけ送る */
  if (S.pol.sup > 42 && !NOSEND) { const l = E.HOME.corps.filter(c => !c.lock).flatMap(c => c.u).filter(k => !E.sendBlock(k)); let room = E.capMax() - E.capUsed() - 4, n = E.lift() - E.inConvoy(); const ks = []; for (const k of l) if (n > 0 && E.unitCap(k) <= room) { ks.push(k); room -= E.unitCap(k); n--; } const a = S.armies.filter(a => a.front && a.divs.length < 7)[0], p = ks.length && E.sendPorts(a && a.id)[0]; if (p) { const e = O.dispatch(S, ks, p, a ? a.id : ''); if (e) fail('派遣', e); } }
  const fronts = new Set(); for (const p of E.P) if (p && p.nat === 'PR' && E.friendly(p.id) && !fronts.has(lmE(p.id)) && E.frontProv(1, lmE(p.id)).length) fronts.add(lmE(p.id));
  for (const d of bl) if (!d.army) { const a = S.armies.filter(a => a.divs.length < 7).sort((x, y) => x.divs.length - y.divs.length)[0]; if (a && S.armies.length >= 1 + Math.floor(bl.length / 7)) O.assign(S, [d.id], a.id); else O.army(S, [d.id]); }
  S.armies.forEach((a, i) => {
    const ds = a.divs.map(i => S.divs[i]).filter(Boolean), here = ds.find(d => d.p); if (!here) return; if (ds.some(d => d.land || d.sea)) return;
    let lm = lmE(here.p); if (!fronts.has(lm)) { const f = [...fronts][i % Math.max(1, fronts.size)]; if (f) { const p = E.ports(1).find(p => lmE(p) === f) || E.frontProv(1, f)[0]; if (!ds.some(d => d.path.length)) O.move(S, a.divs, p); return; }
      const w = S.armies.filter(a => a.divs.length); if (w.some(a => a.divs.some(i => { const d = S.divs[i]; return d && (d.land || d.sea || d.org < 85 || E.strOf(d) < .8); }))) return;
      if (!S.tg || E.friendly(S.tg)) { const t = cities.filter(c => c.city.port && c.city.vp >= 5).sort((x, y) => E.at(x.id).length * 90 + Math.hypot(x.x - E.P[here.p].x, x.y - E.P[here.p].y) * .2 - (E.at(y.id).length * 90 + Math.hypot(y.x - E.P[here.p].x, y.y - E.P[here.p].y) * .2))[0]; const g = t && E.ADJ[t.id].map(e => E.P[e.to]).filter(p => p.c && E.hostile(p.id)).sort((x, y) => E.at(x.id).length - E.at(y.id).length)[0]; S.tg = g && g.id; }
      if (S.tg) for (const z of w) O.invade(S, z.divs, S.tg); return; }
    if (a.exec) { const o = ds.reduce((x, d) => x + d.org, 0) / ds.length; if (o < 30) O.exec(S, a.id, 0); return; }
    const o = ds.reduce((x, d) => x + d.org * E.strOf(d), 0) / ds.length; if (o < (E.P.filter(p => p && lmE(p.id) === lm && E.friendly(p.id)).length < 9 ? 38 : 72)) { if (!a.front) O.front(S, a.id, here.p); return; }
    const c = cities.filter(c => lmE(c.id) === lm); if (!c.length) { const h = E.frontProv(1, lm)[0]; if (h) { const q = E.ADJ[h].find(e => E.hostile(e.to)); if (q) { O.front(S, a.id, h); O.goal(S, a.id, q.to); O.exec(S, a.id, 1); } } return; }
    const at = E.P[a.front && lmE(a.front) === lm ? a.front : here.p]; c.sort((x, y) => Math.hypot(x.x - at.x, x.y - at.y) - x.city.vp * 6 - (Math.hypot(y.x - at.x, y.y - at.y) - y.city.vp * 6)); O.front(S, a.id, c[Math.min(i % 2, c.length - 1)].id); O.goal(S, a.id, c[Math.min(i % 2, c.length - 1)].id); O.exec(S, a.id, 1);
  });
}
const SEED0 = +((args.find(a => a.startsWith("--from=")) || "--from=1").slice(7));
for (let s = SEED0; s < SEED0 + N; s++) {
  const S = E.create(s * 7919, DIF), t0 = Date.now(), tl = [];
  while (!S.over) { E.tick(S); if (S.h % 72 === 0) { if (!PASS) bot(S); check(S); } if (S.h % (24 * 90) === 0) { const c = {}; for (const k in S.divs) { const d = S.divs[k]; c[d.o] = (c[d.o] || 0) + 1; } tl.push(`${E.jdate(S.h)} 解放${(E.vpShare() * 100).toFixed(0)}% ${JSON.stringify(c).replace(/"/g, '')} 支持${S.pol.sup.toFixed(0)} L${S.pol.lv} 補${S.pool} 予${S.edu.toFixed(0)} 枠${E.capUsed()}/${E.capMax()}`); } }
  check(S); checkFoes(S);
  const ops = new Map((S.operations||[]).map(o=>[o.id,o]));
  for(const o of ops.values()) if(o.status==='active'||o.status==='planned'||o.progress<0||o.progress>100)fail('終戦時作戦',o);
  for(const B of S.battles)for(const [,p] of R.entries(B))if(p.opId&&(!ops.has(p.opId)||!ops.get(p.opId).divs.some(d=>d.id===p.divId)))fail('作戦所属',B.id,p.opId);
  const t = E.totals(S); if (LOG) console.log(tl.join('\n'));
  console.log(`#${s} ${S.over} ${E.jdate(S.h)} 解放${(E.vpShare() * 100).toFixed(0)}% 戦死${t.kia} 戦傷${t.wia} 不明${t.mia} 戦病${t.sick} 戦傷死${t.dow} 戦病死${t.dsick} 詳報${S.battles.length} 敵損害${S.foeLoss}（推定${S.foeEst}） ${Math.round(JSON.stringify(S).length / 1024)}KB ${((Date.now() - t0) / 1000).toFixed(1)}秒`);
}
console.log(bad ? `NG ${bad}件` : 'OK 矛盾なし'); process.exitCode = bad ? 1 : 0;
