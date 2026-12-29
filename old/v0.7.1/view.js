/* 戦史編纂室 — 地図の描画と操作。計算は engine.js、パネルは ui.js
   座標: 地図は 4096×2048。画面 = (地図 − cam) × z + 画面の中心 */
(function () {
const D = DATA, E = ENGINE, M = MAP, P = E.P, NP = E.NP, $ = i => document.getElementById(i);
const cv = $('map'), mini = $('mini'), TAU = Math.PI * 2;
const V = { cam: { x: 1500, y: 1240, z: 1.15 }, sel: new Set(), army: '', mode: null, hover: 0, prov: 0, layer: 'pol', battle: 0, chip: null, S: null, running: false, hits: [], past: null, scars: null, onclick: null, onorder: null, onhover: null, onselect: null };
let g = cv.getContext('2d'), W = 0, H = 0, dpr = 1, dirty = true, anim = 0, relief = null, pol = null, polKey = '', polCtl = null, polT = 0, relief2 = null, reliefS = null, sup = null, supKey = '', bordPath = null, frontPath = null, labels = [], img = new Image();
const rgb = (c, a) => `rgba(${c[0]},${c[1]},${c[2]},${a})`, nat = o => D.NATIONS[o], clamp = (x, a, b) => Math.max(a, Math.min(b, x));

/* ======== 形の準備 ======== */
const ARC = M.arcs.map(([l, r, f, d]) => {
  const p = [[d[0], d[1]]]; for (let i = 2; i < d.length; i += 2) p.push([p[p.length - 1][0] + d[i], p[p.length - 1][1] + d[i + 1]]);
  const o = [p[0]], n = p.length - 1; if (n < 2) o.push(p[n]); else { let a = p[0]; for (let i = 1; i < n; i++) { const c = p[i], b = i === n - 1 ? p[n] : [(p[i][0] + p[i + 1][0]) / 2, (p[i][1] + p[i + 1][1]) / 2]; for (let t = .25; t <= 1.001; t += .25) { const u = 1 - t; o.push([u * u * a[0] + 2 * u * t * c[0] + t * t * b[0], u * u * a[1] + 2 * u * t * c[1] + t * t * b[1]]); } a = b; } }
  return { l, r, f, p: o };
});
const lineTo = (q, p, move) => { p.forEach((a, i) => i || !move ? q.lineTo(a[0], a[1]) : q.moveTo(a[0], a[1])); };
const SHAPE = [null], BOX = [null], ARCS_OF = Array.from({ length: NP + 1 }, () => []);
ARC.forEach((a, i) => { if (a.l) ARCS_OF[a.l].push(i); if (a.r) ARCS_OF[a.r].push(i); });
for (let i = 0; i < NP; i++) {
  const q = new Path2D(); let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
  for (const ring of M.prov[i][9]) { let first = true; for (const s of ring) { const a = ARC[Math.abs(s) - 1].p, pts = s > 0 ? a : a.slice().reverse(); lineTo(q, pts, first); first = false; for (const [x, y] of pts) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; } } q.closePath(); }
  SHAPE.push(q); BOX.push([x0, y0, x1, y1]);
}
const inner = new Path2D(), coast = new Path2D(), rail = new Path2D(), river = [new Path2D(), new Path2D()];
for (const a of ARC) lineTo(a.l && a.r ? inner : coast, a.p, true);
for (const r of M.rivers) { const d = r[1], p = [[d[0], d[1]]]; for (let i = 2; i < d.length; i += 2) p.push([p[p.length - 1][0] + d[i], p[p.length - 1][1] + d[i + 1]]); const q = river[r[0] > 2 ? 1 : 0]; q.moveTo(p[0][0], p[0][1]); for (let i = 1; i < p.length - 1; i++) q.quadraticCurveTo(p[i][0], p[i][1], (p[i][0] + p[i + 1][0]) / 2, (p[i][1] + p[i + 1][1]) / 2); q.lineTo(p[p.length - 1][0], p[p.length - 1][1]); }
const spot = p => P[p].city ? [P[p].city.x, P[p].city.y] : [P[p].x, P[p].y];
{ const deg = {}, nb = {}; for (const [a, b] of M.rails) { (nb[a] = nb[a] || []).push(b); (nb[b] = nb[b] || []).push(a); } const used = new Set(), key = (a, b) => a < b ? a + '-' + b : b + '-' + a; const walk = (a, b) => { const c = [a, b]; used.add(key(a, b)); while (nb[c[c.length - 1]].length === 2) { const z = c[c.length - 1], n = nb[z].find(q => q !== c[c.length - 2]); if (n === undefined || used.has(key(z, n))) break; used.add(key(z, n)); c.push(n); } const s = c.map(spot); rail.moveTo(s[0][0], s[0][1]); for (let i = 1; i < s.length - 1; i++) rail.quadraticCurveTo(s[i][0], s[i][1], (s[i][0] + s[i + 1][0]) / 2, (s[i][1] + s[i + 1][1]) / 2); rail.lineTo(s[s.length - 1][0], s[s.length - 1][1]); };
  for (const a in nb) if (nb[a].length !== 2) for (const b of nb[a]) if (!used.has(key(+a, b))) walk(+a, b); for (const [a, b] of M.rails) if (!used.has(key(a, b))) walk(a, b); }
const CITY = []; for (let p = 1; p <= NP; p++) if (P[p].city) CITY.push(p);
const hitCtx = document.createElement('canvas').getContext('2d');
function provAt(x, y) { for (let p = 1; p <= NP; p++) { const b = BOX[p]; if (x >= b[0] && x <= b[2] && y >= b[1] && y <= b[3] && hitCtx.isPointInPath(SHAPE[p], x, y)) return p; } return 0; }
const sx = x => (x - V.cam.x) * V.cam.z + W / 2, sy = y => (y - V.cam.y) * V.cam.z + H / 2, wx = x => (x - W / 2) / V.cam.z + V.cam.x, wy = y => (y - H / 2) / V.cam.z + V.cam.y;

/* ======== 国の色 ======== */
function repaint(force) {
  if (force) supKey = ""; const S = V.S; if (!S) return; const C = V.past ? V.past.ctl : S.ctl, key = C.join(); if (key === polKey && !force) return; if (!force && V.running && !V.past && performance.now() - polT < 320) { dirty = true; return; }
  const ch = []; if (!force && polCtl) for (let p = 1; p <= NP; p++) if (polCtl[p] !== C[p]) ch.push(p); polKey = key; polT = performance.now(); polCtl = C.slice();
  if (!pol) { pol = document.createElement('canvas'); pol.width = 2048; pol.height = 1024; } const c = pol.getContext('2d'), part = ch.length > 0 && ch.length < 40, m = 34, rs = part ? ch.map(p => [BOX[p][0] - m, BOX[p][1] - m, BOX[p][2] + m, BOX[p][3] + m]) : [], on = new Uint8Array(NP + 1), U = {}, B = {};
  /* 支配が変わった州のまわりだけを塗り直す */
  for (let p = 1; p <= NP; p++) if (!part || rs.some(r => BOX[p][0] < r[2] + m && BOX[p][2] > r[0] - m && BOX[p][1] < r[3] + m && BOX[p][3] > r[1] - m)) { on[p] = 1; const o = C[p]; (U[o] = U[o] || new Path2D()).addPath(SHAPE[p]); }
  c.setTransform(.5, 0, 0, .5, 0, 0); c.lineJoin = 'round'; c.save(); if (part) { c.beginPath(); for (const r of rs) c.rect(r[0], r[1], r[2] - r[0], r[3] - r[1]); c.clip(); } c.clearRect(0, 0, M.w, M.h);
  bordPath = new Path2D(); frontPath = new Path2D();
  for (const a of ARC) { const x = a.l && C[a.l], y = a.r && C[a.r]; if (x === y) continue; if (x && on[a.l]) lineTo(B[x] = B[x] || new Path2D(), a.p, true); if (y && on[a.r]) lineTo(B[y] = B[y] || new Path2D(), a.p, true); if (x && y) lineTo(nat(x).side && nat(y).side && nat(x).side !== nat(y).side ? frontPath : bordPath, a.p, true); }
  for (const o in U) { const k = nat(o).col; c.save(); c.clip(U[o]); c.fillStyle = rgb(k, .30); c.fill(U[o]); if (B[o]) for (const [w, a] of [[62, .16], [38, .22], [20, .32], [9, .45]]) { c.strokeStyle = rgb(k, a); c.lineWidth = w; c.stroke(B[o]); } c.restore(); }
  c.restore(); makeLabels(); drawMini(true);
}
/* 国名を、支配している広がりに合わせて置く */
function makeLabels() {
  labels = []; const C = V.past ? V.past.ctl : V.S.ctl, seen = new Uint8Array(NP + 1);
  for (let p = 1; p <= NP; p++) { if (seen[p]) continue; const o = C[p], q = [p]; seen[p] = 1; let a = 0, mx = 0, my = 0; for (let i = 0; i < q.length; i++) { const u = P[q[i]]; a += u.a; mx += u.x * u.a; my += u.y * u.a; for (const e of E.ADJ[q[i]]) if (!seen[e.to] && C[e.to] === o) { seen[e.to] = 1; q.push(e.to); } } if (a < 3600) continue; mx /= a; my /= a;
    let xx = 0, yy = 0, xy = 0; for (const i of q) { const u = P[i], dx = u.x - mx, dy = u.y - my; xx += dx * dx * u.a; yy += dy * dy * u.a; xy += dx * dy * u.a; } xx /= a; yy /= a; xy /= a; let th = .5 * Math.atan2(2 * xy, xx - yy); const l1 = Math.sqrt(Math.max(1, xx * Math.cos(th) ** 2 + yy * Math.sin(th) ** 2 + 2 * xy * Math.sin(th) * Math.cos(th))), l2 = Math.sqrt(Math.max(1, xx * Math.sin(th) ** 2 + yy * Math.cos(th) ** 2 - 2 * xy * Math.sin(th) * Math.cos(th))); if (Math.abs(th) > .5) th = clamp(th, -.42, .42); const n = nat(o).n, len = Math.max(l1 * 2.7, 90); labels.push({ t: n, x: mx, y: my, th, fs: clamp(Math.min(len / n.length * .82, l2 * 1.5 + 14), 13, 88), gap: len / n.length }); }
}
function supplyPaint() { const k = V.S.h - V.S.h % 24 + ':' + V.S.ctl.join(); if (k === supKey) return; supKey = k; if (!sup) { sup = document.createElement('canvas'); sup.width = 2048; sup.height = 1024; } const c = sup.getContext('2d'); c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, 2048, 1024); c.setTransform(.5, 0, 0, .5, 0, 0); for (let p = 1; p <= NP; p++) if (E.friendly(p)) { const s = E.sup(1, p); c.fillStyle = `hsla(${s < .08 ? 0 : 8 + s * 112},46%,${s < .08 ? 26 : 43}%,.56)`; c.fill(SHAPE[p]); } else if (E.hostile(p)) { c.fillStyle = 'rgba(20,20,20,.35)'; c.fill(SHAPE[p]); } }

/* ======== 描画 ======== */
function text(t, x, y, font, fill, halo, w) { g.font = font; g.lineJoin = 'round'; g.lineWidth = w || 3; g.strokeStyle = halo || 'rgba(16,18,12,.8)'; g.strokeText(t, x, y); g.fillStyle = fill; g.fillText(t, x, y); }
const F = (n, w) => `${w || 700} ${n}px "Zen Kaku Gothic New","Hiragino Sans","Noto Sans CJK JP",sans-serif`, FM = n => `700 ${n}px "Shippori Mincho B1","Hiragino Mincho ProN","Noto Serif CJK JP",serif`;
function draw(now) {
  const S = V.S; if (!S) { if (!relief) return; g.setTransform(dpr, 0, 0, dpr, 0, 0); const q = Math.max(W / M.w, H / M.h) * 1.55, ox = (M.w * q - W) * (.5 + .5 * Math.sin(now / 42000)), oy = (M.h * q - H) * .42; g.imageSmoothingQuality = 'high'; g.drawImage(relief, -ox, -oy, M.w * q, M.h * q); anim = !matchMedia('(prefers-reduced-motion:reduce)').matches; return; } repaint(); const z = V.cam.z; g.setTransform(dpr, 0, 0, dpr, 0, 0); g.fillStyle = '#22394d'; g.fillRect(0, 0, W, H); g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
  const X = sx(0), Y = sy(0); if (relief) g.drawImage(z * dpr < .52 && relief2 ? relief2 : relief, X, Y, M.w * z, M.h * z); if (V.layer === 'pol' && pol) g.drawImage(pol, X, Y, M.w * z, M.h * z); if (V.layer === 'sup') { supplyPaint(); g.drawImage(sup, X, Y, M.w * z, M.h * z); }
  const world = () => g.setTransform(dpr * z, 0, 0, dpr * z, dpr * X, dpr * Y), screen = () => g.setTransform(dpr, 0, 0, dpr, 0, 0); world(); g.lineJoin = g.lineCap = 'round';
  if (z > 1.3) { g.strokeStyle = 'rgba(92,134,156,.75)'; g.lineWidth = 2; g.stroke(river[0]); g.lineWidth = 3; g.stroke(river[1]); }
  if (z > .42) { g.strokeStyle = `rgba(18,20,14,${clamp((z - .42) * .8, 0, .46)})`; g.lineWidth = 1 / z; g.stroke(inner); }
  if (z > .6) { g.strokeStyle = 'rgba(30,24,18,.8)'; g.lineWidth = 2.6 / z; g.stroke(rail); g.strokeStyle = 'rgba(214,204,176,.75)'; g.lineWidth = 1.1 / z; g.setLineDash([5 / z, 5 / z]); g.stroke(rail); g.setLineDash([]); }
  g.strokeStyle = 'rgba(12,16,18,.55)'; g.lineWidth = 1.2 / z; g.stroke(coast); g.strokeStyle = 'rgba(14,14,10,.85)'; g.lineWidth = Math.max(2.2 / z, 1.2); g.stroke(bordPath); g.strokeStyle = 'rgba(12,10,8,.95)'; g.lineWidth = Math.max(4.6 / z, 2); g.stroke(frontPath); g.strokeStyle = 'rgba(236,228,204,.8)'; g.lineWidth = Math.max(1.5 / z, .6); g.stroke(frontPath);
  if(V.layer==='sup'&&!V.past) drawSupplyRoute(z);
  modeHints(z, now); for (const [p, a, w] of [[V.hover, .10, 1.4], [V.prov, .10, 2.4]]) if (p) { g.fillStyle = `rgba(255,250,230,${a})`; g.fill(SHAPE[p]); g.strokeStyle = 'rgba(255,248,222,.85)'; g.lineWidth = w / z; g.stroke(SHAPE[p]); }
  screen(); V.hits = []; g.textAlign = 'center'; g.textBaseline = 'middle'; seaNames(z); if (z < 1.05) nationNames(z); if (z > .62) regionNames(z);
  if (V.past) { cities(z); pastBattles(z, now); } else { fronts(z, now); cities(z); moves(z, now); if (V.scars) scars(z); counters(z, now); bubbles(z, now); } if (V.box) { g.fillStyle = 'rgba(160,200,255,.16)'; g.strokeStyle = '#cfe0ff'; g.lineWidth = 1.2; const b = V.box; g.fillRect(b.x0, b.y0, b.x1 - b.x0, b.y1 - b.y0); g.strokeRect(b.x0, b.y0, b.x1 - b.x0, b.y1 - b.y0); }
  drawMini();
}
/* 日次補給計算が採用した経路。鉄道は実線、陸路は破線。 */
function drawSupplyRoute(z){
 const unit=[...V.sel].length===1&&V.S.divs[[...V.sel][0]];
 const p=V.prov||(unit&&unit.p); if(!p)return;
 const path=E.supplyRoute(p); if(!path.length)return;
 g.save();g.lineJoin=g.lineCap='round';
 for(let i=1;i<path.length;i++){
  const a=P[path[i-1]],b=P[path[i]],rail=E.ADJ[a.id].some(e=>e.to===b.id&&e.rail),changed=!E.friendly(a.id)||!E.friendly(b.id);
  g.beginPath();g.moveTo(a.x,a.y);g.lineTo(b.x,b.y);g.setLineDash([]);g.lineWidth=6/z;g.strokeStyle='#19221c';g.stroke();
  g.lineWidth=3/z;g.strokeStyle=changed?'#e9816e':'#9cece0';g.setLineDash(rail?[]:[5/z,4/z]);g.stroke();
 }
 g.setLineDash([]); const s=P[path[0]];g.beginPath();g.arc(s.x,s.y,7/z,0,Math.PI*2);g.fillStyle='#9cece0';g.fill();g.lineWidth=2/z;g.strokeStyle='#17231d';g.stroke();g.restore();
}
const vis = (x, y, m) => x > -m && y > -m && x < W + m && y < H + m;
function modeHints(z, now) { const m = V.mode; if (!m) return; const l = []; if (m.k === 'front') { for (let p = 1; p <= NP; p++) if (E.friendly(p) && P[p].nat === 'PR' && E.ADJ[p].some(e => E.hostile(e.to))) l.push(p); } if (m.k === 'goal') for (let p = 1; p <= NP; p++) if (E.hostile(p) && P[p].city) l.push(p); if (m.k === 'land') for (let p = 1; p <= NP; p++) if (E.hostile(p) && P[p].c) l.push(p); if (m.k === 'drop') { for (let p = 1; p <= NP; p++) if (E.hostile(p) && E.planOrder(V.S, "drop", m.ids, p).some(x => !x.er)) l.push(p); }
  const a = .24 + .10 * Math.sin(now / 260); g.fillStyle = m.k === 'front' ? `rgba(120,220,210,${a})` : `rgba(255,214,110,${a})`; g.strokeStyle = m.k === 'front' ? 'rgba(160,240,230,.9)' : 'rgba(255,224,140,.8)'; g.lineWidth = 1.6 / z; for (const p of l) { g.fill(SHAPE[p]); g.stroke(SHAPE[p]); } }
function seaNames(z) { if (z > 1.8) return; const put = []; for (const [n, x, y] of M.seas) { const X = sx(x), Y = sy(y); if (!vis(X, Y, 200)) continue; const fs = clamp(20 * z + 6, 12, 26), s = fs * (z < .7 ? 1.25 : 1.7), w = n.length * s / 2 + 8; if (put.some(q => Math.abs(q[0] - X) < q[2] + w && Math.abs(q[1] - Y) < fs * 1.6)) continue; put.push([X, Y, w]); g.font = `italic ${FM(fs)}`; g.fillStyle = 'rgba(196,216,226,.42)'; [...n].forEach((c, i) => g.fillText(c, X + (i - (n.length - 1) / 2) * s, Y)); } }
function nationNames(z) { const a = clamp((1.05 - z) * 3, 0, 1); for (const l of labels) { const X = sx(l.x), Y = sy(l.y); if (!vis(X, Y, 400)) continue; const fs = l.fs * z; if (fs < 8) continue; g.save(); g.translate(X, Y); g.rotate(l.th); g.font = FM(fs); g.lineWidth = Math.max(2, fs * .12); g.strokeStyle = `rgba(14,16,10,${.55 * a})`; g.fillStyle = `rgba(244,238,216,${.86 * a})`; const s = l.gap * z * .92, n = l.t.length; [...l.t].forEach((c, i) => { const u = i - (n - 1) / 2, x = u * s, y = (u * u) * s * .02 - (n * n) * s * .0025; g.strokeText(c, x, y); g.fillText(c, x, y); }); g.restore(); } }
function regionNames(z) { const a = clamp((z - .62) * 3, 0, 1) * clamp((2.3 - z) * 2, 0, 1) * .5; if (a <= 0) return; for (const s of M.states) { const X = sx(s[2]); let Y = sy(s[3]) + 24 * z; if (!vis(X, Y, 200)) continue; const fs = clamp(15 * z, 11, 21), n = s[1], hw = n.length * fs * .68 + 34, near = CITY.map(p => [sx(P[p].city.x), sy(P[p].city.y)]).filter(q => Math.abs(q[0] - X) < hw && Math.abs(q[1] - Y) < 130); for (const o of [0, 34, -44, 62, -72, 90, 116]) if (!near.some(q => Y + o > q[1] - 40 && Y + o < q[1] + 32)) { Y += o; break; } g.font = FM(fs); g.lineWidth = 2.5; g.strokeStyle = `rgba(14,16,10,${a})`; g.fillStyle = `rgba(240,232,206,${a * 1.35})`; const w = fs * 1.35; [...n].forEach((c, i) => { const x = X + (i - (n.length - 1) / 2) * w; g.strokeText(c, x, Y); g.fillText(c, x, Y); }); } }
function cities(z) {
  for (let p = 1; p <= NP; p++) { const c = P[p].city; if (!c || (z < .55 && c.sz < 3) || (z < .85 && c.sz < 2)) continue; const nm = z > .55 || P[p].nat === 'PR'; const X = sx(c.x), Y = sy(c.y); if (!vis(X, Y, 60)) continue; const r = [0, 2.6, 3.6, 5][c.sz]; g.fillStyle = '#f5efdc'; g.strokeStyle = '#14160f'; g.lineWidth = 1.6;
    if (c.sz === 3) { g.beginPath(); for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, q = i % 2 ? 3 : 7; g.lineTo(X + Math.cos(a) * q, Y + Math.sin(a) * q); } g.closePath(); g.stroke(); g.fill(); } else { g.beginPath(); g.arc(X, Y, r, 0, TAU); g.stroke(); g.fill(); }
    if (c.port && z > .85) { g.font = F(11); text('⚓', X - r - 9, Y + 1, F(11), '#d6e6ee'); } if (nm) text(P[p].n, X, Y + r + 9, F(c.sz === 3 ? 14 : c.sz === 2 ? 12.5 : 11.5), '#f5efdc'); }
  if (z > 1.55) for (let p = 1; p <= NP; p++) if (!P[p].city) { const X = sx(P[p].x), Y = sy(P[p].y) + 15; if (vis(X, Y, 40)) text(P[p].n, X, Y, F(10.5, 400), 'rgba(238,232,210,.72)', 'rgba(16,18,12,.55)', 2.4); }
}

/* 軍の前線と攻勢の矢印 */
function fronts(z, now) {
  for (const a of V.S.armies) {
    if (!a.front) continue; const col = D.ARMY_COL[a.col], on = V.army === a.id, seg = (a.seg || []).filter(p => E.friendly(p)); g.globalAlpha = V.army && !on ? .55 : 1;
    for (const p of seg) for (const i of ARCS_OF[p]) { const A = ARC[i], o = A.l === p ? A.r : A.l; if (!o || !E.hostile(o)) continue; const q = A.p.map(([x, y]) => [sx(x), sy(y)]); if (!q.some(([x, y]) => vis(x, y, 80))) continue; const inw = A.l === p ? 1 : -1;
      const off = q.map((c, k) => { const u = q[Math.max(0, k - 1)], v = q[Math.min(q.length - 1, k + 1)], dx = v[0] - u[0], dy = v[1] - u[1], l = Math.hypot(dx, dy) || 1; return [c[0] + dy / l * 4 * inw, c[1] - dx / l * 4 * inw, dy / l * inw, -dx / l * inw]; });
      const path = () => { g.beginPath(); off.forEach((c, k) => k ? g.lineTo(c[0], c[1]) : g.moveTo(c[0], c[1])); }; g.lineCap = 'round'; path(); g.strokeStyle = 'rgba(10,12,8,.9)'; g.lineWidth = on ? 7 : 5.500; g.stroke(); path(); g.strokeStyle = col; g.lineWidth = on ? 4 : 3; g.stroke();
      let acc = 0; g.lineWidth = 2.200; for (let k = 1; k < off.length; k++) { const l = Math.hypot(off[k][0] - off[k - 1][0], off[k][1] - off[k - 1][1]); acc += l; if (acc > 9) { acc = 0; const c = off[k]; g.beginPath(); g.moveTo(c[0], c[1]); g.lineTo(c[0] - c[2] * 7, c[1] - c[3] * 7); g.stroke(); } } }
    if (a.goal && seg.length) { let x = 0, y = 0; for (const p of seg) { x += P[p].x; y += P[p].y; } plan([sx(x / seg.length), sy(y / seg.length)], [sx(P[a.goal].x), sy(P[a.goal].y)], col, a.exec, now, z); } g.globalAlpha = 1;
  }
}
function plan(a, b, col, exec, now, z) {
  const dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy); if (L < 12) return; const nx = -dy / L, ny = dx / L, c = [(a[0] + b[0]) / 2 + nx * L * .12, (a[1] + b[1]) / 2 + ny * L * .12], w0 = clamp(L * .06, 6, 15), w1 = w0 * .62, pt = t => { const u = 1 - t; return [u * u * a[0] + 2 * u * t * c[0] + t * t * b[0], u * u * a[1] + 2 * u * t * c[1] + t * t * b[1]]; }, tn = t => { const x = 2 * (1 - t) * (c[0] - a[0]) + 2 * t * (b[0] - c[0]), y = 2 * (1 - t) * (c[1] - a[1]) + 2 * t * (b[1] - c[1]), l = Math.hypot(x, y) || 1; return [x / l, y / l]; };
  const hl = clamp(w0 * 2.600, 16, 34), te = 1 - hl / L, l = [], r = []; for (let i = 0; i <= 24; i++) { const t = te * i / 24, q = pt(t), n = tn(t), w = w0 + (w1 - w0) * t; l.push([q[0] - n[1] * w, q[1] + n[0] * w]); r.push([q[0] + n[1] * w, q[1] - n[0] * w]); } const e = pt(te), n = tn(te), hw = w1 * 2.300; g.beginPath(); l.forEach((q, i) => i ? g.lineTo(q[0], q[1]) : g.moveTo(q[0], q[1])); g.lineTo(e[0] - n[1] * hw, e[1] + n[0] * hw); g.lineTo(b[0], b[1]); g.lineTo(e[0] + n[1] * hw, e[1] - n[0] * hw); r.reverse().forEach(q => g.lineTo(q[0], q[1])); g.closePath();
  const gr = g.createLinearGradient(a[0], a[1], b[0], b[1]); gr.addColorStop(0, col + '22'); gr.addColorStop(.35, col + (exec ? 'b0' : '70')); gr.addColorStop(1, col + (exec ? 'f0' : 'a8')); g.fillStyle = gr; g.fill(); g.strokeStyle = exec ? '#fffbe8' : col; g.lineWidth = exec ? 1.800 : 1.500; if (!exec) g.setLineDash([7, 5]); g.stroke(); g.setLineDash([]);
  if (exec) { g.strokeStyle = 'rgba(255,255,255,.85)'; g.lineWidth = 2.400; const s = (now / 900) % 1; for (let i = 0; i < 5; i++) { const t = ((i + s) / 5) * te, q = pt(t), m = tn(t), w = (w0 + (w1 - w0) * t) * .62; g.globalAlpha *= 1; g.beginPath(); g.moveTo(q[0] - m[1] * w - m[0] * w * .8, q[1] + m[0] * w - m[1] * w * .8); g.lineTo(q[0], q[1]); g.lineTo(q[0] + m[1] * w - m[0] * w * .8, q[1] - m[0] * w - m[1] * w * .8); g.stroke(); } anim = 1; }
}
/* 移動と攻撃の矢印、船 */
function arrow(a, b, col, w, prog) { const dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy); if (L < 8) return; const x = dx / L, y = dy / L, h = Math.min(11 + w, L * .5), s = [a[0] + x * 12, a[1] + y * 12], e = [b[0] - x * 9, b[1] - y * 9], m = [e[0] - x * h, e[1] - y * h]; g.lineCap = 'butt'; g.strokeStyle = 'rgba(10,12,8,.75)'; g.lineWidth = w + 2.500; g.beginPath(); g.moveTo(s[0], s[1]); g.lineTo(m[0], m[1]); g.stroke(); g.strokeStyle = col; g.lineWidth = w; g.stroke(); if (prog > 0) { g.strokeStyle = '#fff'; g.lineWidth = Math.max(1.200, w * .4); g.beginPath(); g.moveTo(s[0], s[1]); g.lineTo(s[0] + (m[0] - s[0]) * prog, s[1] + (m[1] - s[1]) * prog); g.stroke(); } g.beginPath(); g.moveTo(e[0], e[1]); g.lineTo(m[0] - y * (w + 4), m[1] + x * (w + 4)); g.lineTo(m[0] + y * (w + 4), m[1] - x * (w + 4)); g.closePath(); g.fillStyle = col; g.strokeStyle = 'rgba(10,12,8,.75)'; g.lineWidth = 1.200; g.fill(); g.stroke(); }
function moves(z, now) {
  const S = V.S, at = p => { const s = spot(p); return [sx(s[0]), sy(s[1])]; };
  if (z > .5) for (const k in S.act) { const B = S.act[k]; if (!E.vis(B.p)) continue; const from = new Set(B.att.map(i => S.divs[i]).filter(d => d && d.p).map(d => d.p)), b = at(B.p); if (!vis(b[0], b[1], 120)) continue; for (const f of from) arrow(at(f), b, B.side === 1 ? 'rgba(120,176,255,.95)' : 'rgba(240,112,92,.95)', 5, 0); }
  for (const k in S.divs) { const d = S.divs[k]; if (!E.isBL(d)) { continue; } const on = V.sel.has(k);
    if (d.sea) { const r = E.seaRoute(d.sea.a, d.sea.b), q = r.pts.map(([x, y]) => [sx(x), sy(y)]), t = clamp(d.sea.t / d.sea.need, 0, 1) * r.len; g.strokeStyle = on ? '#fff' : 'rgba(170,205,255,.75)'; g.lineWidth = on ? 2.500 : 1.600; g.setLineDash([6, 6]); g.beginPath(); q.forEach((c, i) => i ? g.lineTo(c[0], c[1]) : g.moveTo(c[0], c[1])); g.stroke(); g.setLineDash([]); let l = 0, pt = r.pts[r.pts.length - 1]; for (let i = 1; i < r.pts.length; i++) { const s = Math.hypot(r.pts[i][0] - r.pts[i - 1][0], r.pts[i][1] - r.pts[i - 1][1]); if (l + s >= t) { const u = (t - l) / s; pt = [r.pts[i - 1][0] + (r.pts[i][0] - r.pts[i - 1][0]) * u, r.pts[i - 1][1] + (r.pts[i][1] - r.pts[i - 1][1]) * u]; break; } l += s; } d._sx = pt[0]; d._sy = pt[1]; continue; }
    if (d.p && d.path.length && !(d.path.length === 1 && S.act[d.path[0]])) { let a = at(d.p); d.path.forEach((n, i) => { if (n < 0) { const r = E.seaRoute(i ? Math.abs(d.path[i - 1]) : d.p, -n); g.strokeStyle = 'rgba(170,205,255,.6)'; g.lineWidth = 1.600; g.setLineDash([5, 6]); g.beginPath(); r.pts.forEach(([x, y], j) => j ? g.lineTo(sx(x), sy(y)) : g.moveTo(sx(x), sy(y))); g.stroke(); g.setLineDash([]); a = at(-n); return; } const b = at(n); if (i === d.path.length - 1) arrow(a, b, on ? '#ffffff' : d.ret ? 'rgba(230,150,120,.9)' : 'rgba(150,195,255,.85)', on ? 4 : 2.600, i ? 0 : d.mv / Math.max(1, E.hopHours(d, E.ADJ[d.p].find(e => e.to === n) || { to: n, d: 60 }, d.ret))); else { g.strokeStyle = on ? 'rgba(255,255,255,.85)' : 'rgba(150,195,255,.55)'; g.lineWidth = on ? 3 : 1.800; g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.stroke(); } a = b; }); }
    if (d.land && d.land.st === 'prep' && d.p) { const r = E.seaRoute(d.land.from, d.land.to); g.strokeStyle = 'rgba(255,220,130,.85)'; g.lineWidth = 2; g.setLineDash([9, 6]); g.beginPath(); r.pts.forEach(([x, y], j) => j ? g.lineTo(sx(x), sy(y)) : g.moveTo(sx(x), sy(y))); g.stroke(); g.setLineDash([]); const q = r.pts.slice(-2).map(([x, y]) => [sx(x), sy(y)]); arrow(q[0], q[1], '#ffdc82', 4, 0); }
    if (d.drop && d.p) { const a = at(d.p), b = at(d.drop.to); g.strokeStyle = 'rgba(255,220,130,.9)'; g.lineWidth = 2; g.setLineDash([4, 6]); g.beginPath(); g.moveTo(a[0], a[1]); g.quadraticCurveTo((a[0] + b[0]) / 2, Math.min(a[1], b[1]) - 60, b[0], b[1]); g.stroke(); g.setLineDash([]); } }
}

/* 師団のコマ */
const SPOT = [[0, 0], [0, -26], [0, 26], [0, -52], [0, 52], [64, 0], [-64, 0], [64, -26], [-64, -26], [64, 26], [-64, 26], [0, -78], [0, 78], [64, -52], [-64, -52], [64, 52], [-64, 52], [0, -104]], SYMP = {}; function symPath(k) { if (!SYMP[k]) { const [l, f] = (ART.SYM[k] || ART.SYM.inf).split('|'); SYMP[k] = [l ? new Path2D(l) : null, f ? new Path2D(f) : null]; } return SYMP[k]; }
const mainType = d => { if (!E.isBL(d)) return d.k; const c = {}; for (const b of E.divBns(d)) if (D.TYPES[b.type].fr) c[b.type] = (c[b.type] || 0) + D.TYPES[b.type].cap; return Object.keys(c).sort((a, b) => c[b] - c[a])[0] || 'inf'; };
function plate(x, y, o, k, n, str, org, opt) {
  const c = nat(o).col, w = 60, h = 23, X = Math.round(x - w / 2), Y = Math.round(y - h / 2); g.globalAlpha = opt.dim ? .75 : 1; g.fillStyle = 'rgba(0,0,0,.45)'; g.fillRect(X + 1.500, Y + 2.500, w, h); if (opt.sel) { g.fillStyle = '#fff6cf'; g.fillRect(X - 3, Y - 3, w + 6, h + 6); }
  g.fillStyle = `rgb(${c.map(v => Math.round(v * .42 + 12)).join()})`; g.fillRect(X, Y, w, h); g.fillStyle = `rgb(${c.map(v => Math.round(v * .62 + 20)).join()})`; g.fillRect(X, Y, w, 1.500); g.strokeStyle = '#0c0e09'; g.lineWidth = 1.200; g.strokeRect(X - .5, Y - .5, w + 1, h + 1); if (opt.col) { g.fillStyle = opt.col; g.fillRect(X, Y, 4, h); }
  g.save(); g.translate(X + 7.500, Y + 3.700); g.scale(.86, .78); g.fillStyle = `rgb(${c.map(v => Math.round(v * .22 + 196)).join()})`; g.fillRect(0, 0, 30, 20); const dk = `rgb(${c.map(v => Math.round(v * .5)).join()})`, s = symPath(k); g.strokeStyle = dk; g.lineWidth = 2; g.save(); g.beginPath(); g.rect(0, 0, 30, 20); g.clip(); if (s[0]) g.stroke(s[0]); g.fillStyle = dk; if (s[1]) g.fill(s[1]); g.restore(); g.strokeRect(0, 0, 30, 20); g.restore();
  const bx = X + 36, bw = 20; g.fillStyle = '#0d0f0a'; g.fillRect(bx, Y + 14.500, bw, 3); g.fillRect(bx, Y + 18.500, bw, 3); g.fillStyle = str > .6 ? '#8fc46a' : str > .35 ? '#e0b64a' : '#e0604a'; g.fillRect(bx, Y + 14.500, bw * clamp(str, 0, 1), 3); g.fillStyle = '#e8d9a0'; g.fillRect(bx, Y + 18.500, bw * clamp(org / 100, 0, 1), 3); g.textAlign = 'center'; g.font = F(12, 900); g.fillStyle = '#fbf6e4'; g.fillText(n, bx + bw / 2, Y + 7.800);
  if (opt.badge) { g.fillStyle = opt.badge[1]; g.beginPath(); g.arc(X + w, Y, 6.500, 0, TAU); g.fill(); g.strokeStyle = '#0c0e09'; g.stroke(); g.fillStyle = '#fff'; g.font = F(9, 900); g.fillText(opt.badge[0], X + w, Y + .5); } g.globalAlpha = 1; return [X, Y, w, h];
}
function counters(z, now) {
  const S = V.S, far = z < .8, items = [], G = [];
  for (const k in S.divs) { const d = S.divs[k]; let x, y; const p = d.p; if (p) { if (!E.vis(p) && E.side(d.o) === 2) continue; const c = P[p].city; x = sx(c ? c.x : P[p].x); y = sy(c ? c.y : P[p].y) - (c ? 21 : 2); } else if (d.sea && d._sx) { x = sx(d._sx); y = sy(d._sy); } else if (d.land && d.land.st === 'fight') { const q = E.seaRoute(d.land.from, d.land.to).pts; x = sx(q[q.length - 1][0]) + 26; y = sy(q[q.length - 1][1]) + 26; } else if (d.drop) { x = sx(P[d.drop.to].x); y = sy(P[d.drop.to].y) - 40; } else continue; if (!vis(x, y, 60)) continue;
    items.push({ d, x, y, p, g: E.isBL(d) ? 'BL' + (d.army || '') : far ? 's' + E.side(d.o) : d.o }); }
  /* 引いた地図では、近くにいる同じ軍・同じ陣営をひとつにまとめる */
  if (far) items.sort((a, b) => a.y - b.y || a.x - b.x); const K = {};
  for (const t of items) { let c = null; if (far) { let m = 1e9; for (const q of G) if (q.g === t.g) { const dx = Math.abs(q.x - t.x), dy = Math.abs(q.y - t.y); if (dx < 88 && dy < 52 && dx + dy < m) { m = dx + dy; c = q; } } } else c = K[t.g + ':' + (t.p || t.d.id)]; if (c) { const n = c.ds.length; c.x = (c.x * n + t.x) / (n + 1); c.y = (c.y * n + t.y) / (n + 1); c.ds.push(t.d); } else { c = { g: t.g, ds: [t.d], x: t.x, y: t.y, p: t.p, o: t.d.o, bl: E.isBL(t.d), army: t.d.army }; K[t.g + ':' + (t.p || t.d.id)] = c; G.push(c); } }
  /* 重ならない位置を探して置く。王国軍を先に置く */
  const put = []; G.sort((a, b) => (b.bl ? 1 : 0) - (a.bl ? 1 : 0) || E.side(a.o) - E.side(b.o) || a.y - b.y); for (const c of G) { let o = SPOT[0]; for (const q of SPOT) if (!put.some(u => Math.abs(u.px - c.x - q[0]) < 63 && Math.abs(u.py - c.y - q[1]) < 25.500)) { o = q; break; } c.px = c.x + o[0]; c.py = c.y + o[1]; put.push(c); }
  put.sort((a, b) => a.py - b.py); for (const c of put) { const n = c.ds.length, ty = {}; let s = 0, o = 0; for (const d of c.ds) { const t = mainType(d); ty[t] = (ty[t] || 0) + 1; s += E.strOf(d); o += d.org; } const t = Object.keys(ty).sort((a, b) => ty[b] - ty[a])[0], a = c.army && S.armies.find(q => q.id === c.army), sel = c.bl && c.ds.some(d => V.sel.has(d.id)), cut = c.bl && c.p && c.ds.every(d => d.sup < .2);
    V.hits.push({ r: plate(c.px, c.py, c.o, t, n, s / n, o / n, { sel, col: a ? D.ARMY_COL[a.col] : c.bl ? '#9aa090' : '', badge: cut ? ['!', '#c8402e'] : null }), k: 'div', ids: c.ds.map(d => d.id), bl: c.bl, p: c.p }); }
}
/* 戦いの丸印。数字は革命側から見た優勢（%） */
function bubbles(z, now) {
  const S = V.S; for (const k in S.act) { const B = S.act[k]; if (!E.vis(B.p)) continue; const c = spot(B.p); let x = sx(c[0]), y = sy(c[1]); if (!vis(x, y, 60)) continue; const bl = !!B.rec, a = B.att.map(i => S.divs[i]).filter(d => d && d.p); if (a.length) { let ax = 0, ay = 0; for (const d of a) { const q = spot(d.p); ax += sx(q[0]); ay += sy(q[1]); } x += (ax / a.length - x) * .42; y += (ay / a.length - y) * .42; } else y += 24;
    const pr = clamp((B.pa || 50) * Math.min(3, B.R) / ((B.pa || 50) * Math.min(3, B.R) + (B.pd || 50)), 0, 1), good = B.side === 1 ? pr : 1 - pr, r = bl ? 15 : 10; if (z < .55 && !bl) { g.fillStyle = good > .5 ? '#7fae5c' : '#c9523f'; g.beginPath(); g.arc(x, y, 5, 0, TAU); g.fill(); continue; }
    g.fillStyle = 'rgba(0,0,0,.45)'; g.beginPath(); g.arc(x + 1, y + 2, r + 2, 0, TAU); g.fill(); g.fillStyle = good > .56 ? '#4f8a3f' : good < .44 ? '#b23a2a' : '#b98a2c'; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill(); g.strokeStyle = '#12140e'; g.lineWidth = 3; g.stroke(); g.strokeStyle = '#fff3cf'; g.lineWidth = 2.200; g.beginPath(); g.arc(x, y, r, -Math.PI / 2, -Math.PI / 2 + TAU * good); g.stroke(); if (V.battle === B.p) { g.strokeStyle = '#fff'; g.lineWidth = 1.500; g.beginPath(); g.arc(x, y, r + 5, 0, TAU); g.stroke(); } g.textAlign = 'center'; g.font = F(bl ? 13 : 10, 900); g.fillStyle = '#fff'; g.fillText(Math.round(good * 100), x, y + .5); V.hits.push({ r: [x - r - 3, y - r - 3, r * 2 + 6, r * 2 + 6], k: 'battle', p: B.p }); }
}
/* 交差した剣の印 */
function swords(x, y, r, fill, line) { g.fillStyle = 'rgba(0,0,0,.4)'; g.beginPath(); g.arc(x + 1, y + 1.500, r + 1, 0, TAU); g.fill(); g.fillStyle = fill; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill(); g.strokeStyle = '#0d0f0a'; g.lineWidth = 1.200; g.stroke(); const q = r * .56; g.strokeStyle = line; g.lineCap = 'round'; g.lineWidth = Math.max(1.200, r * .17); g.beginPath(); g.moveTo(x - q, y - q); g.lineTo(x + q, y + q); g.moveTo(x + q, y - q); g.lineTo(x - q, y + q); g.moveTo(x - q * 1.050, y + q * .35); g.lineTo(x - q * .35, y + q * 1.050); g.moveTo(x + q * 1.050, y + q * .35); g.lineTo(x + q * .35, y + q * 1.050); g.stroke(); }
/* 戦跡。終わった戦いを州ごとにまとめて残す。V.scars = [{p, n回数, k戦死, w勝ち}] */
function scars(z) { for (const q of V.scars) { const c = P[q.p].city, X = sx(P[q.p].city ? c.x : P[q.p].x) + (c ? 0 : 0), Y = sy(c ? c.y : P[q.p].y) + (c ? 26 : 14); if (!vis(X, Y, 40)) continue; const r = clamp(5 + Math.sqrt(q.k) * .55, 6, 19) * clamp(z + .25, .6, 1.150); swords(X, Y, r, q.w ? '#5f6f45' : '#7d3a2d', '#f3e6bf'); if (z > .95) text(q.k ? `戦死${q.k.toLocaleString()}` : `${q.n}回`, X, Y + r + 8, F(10.500), '#f1e2b8'); V.hits.push({ r: [X - r - 2, Y - r - 2, r * 2 + 4, r * 2 + 4], k: 'scar', p: q.p }); } }
/* 戦史の再生で、その日に続いていた戦い */
function pastBattles(z, now) { const l = V.past.bt || [], put = []; for (const q of l) { const c = P[q.p].city, X = sx(c ? c.x : P[q.p].x), Y = sy(c ? c.y : P[q.p].y); if (!vis(X, Y, 60)) continue; g.globalAlpha = q.a; const r = 10 + 2 * Math.sin(now / 140 + q.p); swords(X, Y - 16, r, q.w ? '#4f8a3f' : '#b23a2a', '#fff3cf'); if (q.a === 1 && !put.some(u => Math.abs(u[0] - X) < 130 && Math.abs(u[1] - Y) < 18)) { put.push([X, Y]); text(q.n, X, Y - 36, F(12.500), '#fff6da'); } g.globalAlpha = 1; } }
let miniT = 0; function drawMini(f) { if (!mini || !mini.offsetParent || !relief) return; const n = performance.now(); if (!f && n - miniT < 90) return; miniT = n; const c = mini.getContext('2d'), w = mini.width, h = mini.height; c.drawImage(reliefS, 0, 0, w, h); c.fillStyle = 'rgba(10,14,16,.25)'; c.fillRect(0, 0, w, h); if (pol) c.drawImage(pol, 0, 0, w, h); const k = w / M.w; c.strokeStyle = '#fff'; c.lineWidth = 1.500; c.strokeRect((V.cam.x - W / 2 / V.cam.z) * k, (V.cam.y - H / 2 / V.cam.z) * k, W / V.cam.z * k, H / V.cam.z * k); }

/* ======== 書類に入れる小さな地図 ======== */
/* 別のキャンバスに、その時点の支配で地図を描く。ps=収める州 */
function chart(c2, ps, ctl, zmax, over) {
  const sv = [g, W, H, V.cam, V.hits], w = c2.clientWidth || 640, h = c2.clientHeight || 300; if (!relief) return; c2.width = w * dpr; c2.height = h * dpr; g = c2.getContext('2d'); W = w; H = h;
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; for (const p of ps) { x0 = Math.min(x0, BOX[p][0]); y0 = Math.min(y0, BOX[p][1]); x1 = Math.max(x1, BOX[p][2]); y1 = Math.max(y1, BOX[p][3]); }
  const z = clamp(Math.min(w / (x1 - x0 + 50), h / (y1 - y0 + 40)), .24, zmax); V.cam = { x: clamp((x0 + x1) / 2, w / 2 / z, M.w - w / 2 / z), y: clamp((y0 + y1) / 2, h / 2 / z, M.h - h / 2 / z), z }; const X = sx(0), Y = sy(0), a = [wx(-60), wy(-60), wx(w + 60), wy(h + 60)];
  try {
    g.setTransform(dpr, 0, 0, dpr, 0, 0); g.imageSmoothingQuality = 'high'; g.fillStyle = '#22394d'; g.fillRect(0, 0, w, h); g.drawImage(z * dpr < .52 && relief2 ? relief2 : relief, X, Y, M.w * z, M.h * z); g.setTransform(dpr * z, 0, 0, dpr * z, dpr * X, dpr * Y); g.lineJoin = g.lineCap = 'round';
    const U = {}, B = {}, bo = new Path2D(), fr = new Path2D(), on = p => p && BOX[p][0] < a[2] && BOX[p][2] > a[0] && BOX[p][1] < a[3] && BOX[p][3] > a[1]; for (let p = 1; p <= NP; p++) if (on(p)) (U[ctl[p]] = U[ctl[p]] || new Path2D()).addPath(SHAPE[p]);
    for (const q of ARC) { const m = q.l && ctl[q.l], n = q.r && ctl[q.r]; if (m === n || !(on(q.l) || on(q.r))) continue; if (m) lineTo(B[m] = B[m] || new Path2D(), q.p, true); if (n) lineTo(B[n] = B[n] || new Path2D(), q.p, true); if (m && n) lineTo(nat(m).side && nat(n).side && nat(m).side !== nat(n).side ? fr : bo, q.p, true); }
    for (const o in U) { const k = nat(o).col; g.save(); g.clip(U[o]); g.fillStyle = rgb(k, .34); g.fill(U[o]); if (B[o]) for (const [lw, al] of [[34, .24], [16, .34]]) { g.strokeStyle = rgb(k, al); g.lineWidth = lw; g.stroke(B[o]); } g.restore(); }
    if (z > .5) { g.strokeStyle = 'rgba(18,20,14,.35)'; g.lineWidth = 1 / z; g.stroke(inner); g.strokeStyle = 'rgba(30,24,18,.7)'; g.lineWidth = 2 / z; g.stroke(rail); } g.strokeStyle = 'rgba(12,16,18,.6)'; g.lineWidth = 1.200 / z; g.stroke(coast); g.strokeStyle = 'rgba(14,14,10,.85)'; g.lineWidth = 2 / z; g.stroke(bo); g.strokeStyle = 'rgba(12,10,8,.95)'; g.lineWidth = 4.500 / z; g.stroke(fr); g.strokeStyle = 'rgba(240,232,208,.9)'; g.lineWidth = 1.600 / z; g.stroke(fr);
    g.setTransform(dpr, 0, 0, dpr, 0, 0); g.textAlign = 'center'; g.textBaseline = 'middle'; V.hits = []; over(z);
  } finally { [g, W, H, V.cam, V.hits] = sv; }
}
const pos2 = p => { const s = spot(p); return [sx(s[0]), sy(s[1])]; };
/* 詳報の戦況図。B=戦いの記録 */
V.sketch = (c2, B, ctl) => { const fr = B.fr || [], ps = [B.p, ...fr, ...E.ADJ[B.p].map(e => e.to)]; chart(c2, ps, ctl, 2.200, z => {
  cities(z); const b = pos2(B.p), ours = B.kind === 'atk', col = ours ? 'rgba(120,176,255,.97)' : 'rgba(244,120,98,.97)'; if (B.lf) { const r = E.seaRoute(B.lf, B.p); g.strokeStyle = col; g.lineWidth = 2.500; g.setLineDash([8, 6]); g.beginPath(); r.pts.forEach(([x, y], i) => i ? g.lineTo(sx(x), sy(y)) : g.moveTo(sx(x), sy(y))); g.stroke(); g.setLineDash([]); }
  const put = []; for (const [p, o, k, n] of (B.sn || []).slice().sort((a, b) => (a[1] === 'BL') - (b[1] === 'BL'))) { const c = P[p].city, x = sx(c ? c.x : P[p].x), y0 = sy(c ? c.y : P[p].y) - (c ? 21 : 2); if (!vis(x, y0, 20)) continue; let y = y0; for (const q of SPOT) if (!put.some(u => Math.abs(u[0] - x - q[0]) < 63 && Math.abs(u[1] - y0 - q[1]) < 25.500)) { put.push([x + q[0], y0 + q[1], o, k, n]); break; } }
  for (const f of fr) arrow(pos2(f), b, col, 6, 0); for (const [x, y, o, k, n] of put) plate(x, y, o, k, n, 1, 100, {}); swords(b[0], b[1] + (P[B.p].city ? 26 : 22), 13, B.res === 'win' || B.res === 'hold' ? '#4f8a3f' : B.end === null ? '#b98a2c' : '#b23a2a', '#fff3cf'); }); };
/* 師団の足あと。tr=[[時, 州]…] */
V.trail = (c2, tr, ctl, bt, label) => { if (!tr.length) return; { let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; for (const t of tr) { const b = BOX[t[1]]; x0 = Math.min(x0, b[0]); y0 = Math.min(y0, b[1]); x1 = Math.max(x1, b[2]); y1 = Math.max(y1, b[3]); } const w = c2.clientWidth || 640; c2.style.height = clamp((y1 - y0 + 60) / (x1 - x0 + 60) * w, 260, Math.min(620, w * 1.150)) + 'px'; } chart(c2, tr.map(t => t[1]), ctl, 1.700, z => {
  const pt = tr.map(t => pos2(t[1])); g.lineCap = g.lineJoin = 'round'; for (let i = 1; i < pt.length; i++) { const a = pt[i - 1], b = pt[i], sea = !E.ADJ[tr[i - 1][1]].some(e => e.to === tr[i][1]), u = i / pt.length; for (const [w, c] of [[5, 'rgba(10,12,8,.7)'], [2.600, `rgba(${Math.round(150 + 105 * u)},${Math.round(190 + 40 * u)},255,.95)`]]) { g.strokeStyle = c; g.lineWidth = w; if (sea) g.setLineDash([7, 7]); g.beginPath(); g.moveTo(a[0], a[1]); if (sea) { for (const q of E.seaRoute(tr[i - 1][1], tr[i][1]).pts) g.lineTo(sx(q[0]), sy(q[1])); } g.lineTo(b[0], b[1]); g.stroke(); g.setLineDash([]); } }
  for (const p of bt) { const q = pos2(p); swords(q[0], q[1], 7, '#7d3a2d', '#f3e6bf'); } cities(Math.min(z, .84)); const put = [], seen = new Set(); tr.forEach((t, i) => { const last = i === tr.length - 1; if (!last && i && (!P[t[1]].city || seen.has(t[1]))) return; seen.add(t[1]); const [x, y] = pt[i]; if (!last && i && put.some(q => Math.abs(q[0] - x) < 84 && Math.abs(q[1] - y) < 30)) return; put.push([x, y]); text((last ? 'いま ' : '') + label(t[0]), x, y - 14, F(11.500), last ? '#ffe9a8' : '#dfeaff'); });
  const e = pt[pt.length - 1]; g.fillStyle = '#ffe9a8'; g.strokeStyle = '#12140e'; g.lineWidth = 2; g.beginPath(); g.arc(e[0], e[1], 6, 0, TAU); g.fill(); g.stroke(); }); };

/* ======== カメラ ======== */
const zmin = () => Math.max(W / M.w, H / M.h, .2);
function fix() { const c = V.cam; c.z = clamp(c.z, zmin(), 3.2); c.x = clamp(c.x, W / 2 / c.z, M.w - W / 2 / c.z); c.y = clamp(c.y, H / 2 / c.z, M.h - H / 2 / c.z); dirty = true; }
let fly = null; function go(p, z, dy) { const t = z || Math.max(V.cam.z, 1.05), s = (typeof p === 'number' ? spot(p) : p).slice(); if (dy) s[1] -= dy / t; if (matchMedia('(prefers-reduced-motion:reduce)').matches) { V.cam.x = s[0]; V.cam.y = s[1]; V.cam.z = t; fix(); return; } fly = { a: { ...V.cam }, b: { x: s[0], y: s[1], z: t }, t: performance.now() }; }
function zoom(f, x, y) { const a = wx(x), b = wy(y); V.cam.z = clamp(V.cam.z * f, zmin(), 3.2); V.cam.x = a - (x - W / 2) / V.cam.z; V.cam.y = b - (y - H / 2) / V.cam.z; fly = null; fix(); }
function size() { W = cv.clientWidth; H = cv.clientHeight; dpr = Math.min(2, window.devicePixelRatio || 1); cv.width = W * dpr; cv.height = H * dpr; fix(); }
new ResizeObserver(size).observe(cv);

/* ======== 入力 ======== */
const PT = new Map(); let drag = null, pinch = 0, lastTap = 0; const keys = new Set(), hit = (x, y) => { for (let i = V.hits.length - 1; i >= 0; i--) { const [a, b, w, h] = V.hits[i].r; if (x >= a - 2 && y >= b - 2 && x <= a + w + 2 && y <= b + h + 2) return V.hits[i]; } return null; };
const pos = e => { const r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
cv.addEventListener('pointerdown', e => { const [x, y] = pos(e); PT.set(e.pointerId, [x, y]); try { cv.setPointerCapture(e.pointerId); } catch (_) { } fly = null; if (PT.size === 2) { const q = [...PT.values()]; pinch = Math.hypot(q[0][0] - q[1][0], q[0][1] - q[1][1]); drag = null; return; } drag = { x, y, x0: x, y0: y, b: e.button, t: e.pointerType, box: e.button === 0 && (e.shiftKey || V.boxmode), moved: false }; });
cv.addEventListener('pointermove', e => { const [x, y] = pos(e); if (PT.has(e.pointerId)) { const o = PT.get(e.pointerId); PT.set(e.pointerId, [x, y]); if (PT.size === 2) { const q = [...PT.values()], d = Math.hypot(q[0][0] - q[1][0], q[0][1] - q[1][1]), mx = (q[0][0] + q[1][0]) / 2, my = (q[0][1] + q[1][1]) / 2; if (pinch) zoom(d / pinch, mx, my); pinch = d; V.cam.x -= (x - o[0]) / 2 / V.cam.z; V.cam.y -= (y - o[1]) / 2 / V.cam.z; fix(); return; } }
  if (drag) { if (!drag.moved && Math.hypot(x - drag.x0, y - drag.y0) > (drag.t === 'touch' ? 9 : 5)) drag.moved = true; if (drag.moved) { if (drag.box) { V.box = { x0: Math.min(x, drag.x0), y0: Math.min(y, drag.y0), x1: Math.max(x, drag.x0), y1: Math.max(y, drag.y0) }; dirty = true; } else { V.cam.x -= (x - drag.x) / V.cam.z; V.cam.y -= (y - drag.y) / V.cam.z; fix(); } } drag.x = x; drag.y = y; }
  else if (e.pointerType !== 'touch') { const h = hit(x, y), p = provAt(wx(x), wy(y)); if (p !== V.hover) { V.hover = p; dirty = true; } cv.style.cursor = V.mode ? 'crosshair' : h ? 'pointer' : 'default'; if (V.onhover) V.onhover(p, h, e.clientX, e.clientY); } });
const up = e => { const [x, y] = pos(e); PT.delete(e.pointerId); if (PT.size) { pinch = 0; drag = null; return; } pinch = 0; const d = drag; drag = null; if (!d) return; if (d.box && d.moved && V.box) { const b = V.box; V.box = null; const ids = V.hits.filter(h => h.k === 'div' && h.bl && h.r[0] + 30 > b.x0 && h.r[0] + 30 < b.x1 && h.r[1] + 11 > b.y0 && h.r[1] + 11 < b.y1).flatMap(h => h.ids); if (V.onselect) V.onselect(ids, e.ctrlKey || e.metaKey); dirty = true; return; } if (d.moved) return; const p = provAt(wx(x), wy(y)), h = hit(x, y);
  if (d.b === 2) { if (V.onorder) V.onorder(p, h, e); return; } if (d.b === 0) { const n = performance.now(), dbl = n - lastTap < 320; lastTap = n; if (V.onclick) V.onclick(p, h, e, dbl, d.t === 'touch'); } };
cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', e => { PT.delete(e.pointerId); drag = null; pinch = 0; V.box = null; }); cv.addEventListener('pointerleave', () => { if (!drag) { V.hover = 0; dirty = true; if (V.onhover) V.onhover(0); } }); cv.addEventListener('contextmenu', e => e.preventDefault());
cv.addEventListener('wheel', e => { e.preventDefault(); const [x, y] = pos(e); zoom(Math.exp(-e.deltaY * (e.ctrlKey ? .012 : .0016)), x, y); }, { passive: false });
if (mini) { const mv = e => { const r = mini.getBoundingClientRect(); V.cam.x = (e.clientX - r.left) / r.width * M.w; V.cam.y = (e.clientY - r.top) / r.height * M.h; fly = null; fix(); }; mini.addEventListener('pointerdown', e => { mini.setPointerCapture(e.pointerId); mv(e); }); mini.addEventListener('pointermove', e => { if (e.buttons) mv(e); }); }
const typing = () => /INPUT|SELECT|TEXTAREA/.test((document.activeElement || {}).tagName || '');
addEventListener('keydown', e => { if (typing() || e.ctrlKey || e.metaKey || e.altKey) return; if (/^(Arrow(Up|Down|Left|Right)|[wasd])$/.test(e.key)) { if (document.activeElement && document.activeElement.closest && document.activeElement.closest('.sheet')) return; keys.add(e.key); e.preventDefault(); dirty = true; } }); addEventListener('keyup', e => keys.delete(e.key)); addEventListener('blur', () => keys.clear());

/* ======== 繰り返し ======== */
let last = 0; function loop(now) {
  const dt = Math.min(.1, (now - last) / 1000); last = now; if (V.tick && V.S) V.tick(dt, now);
  if (keys.size) { const s = 620 * dt / V.cam.z, k = c => keys.has(c); V.cam.x += ((k('ArrowRight') || k('d')) - (k('ArrowLeft') || k('a'))) * s; V.cam.y += ((k('ArrowDown') || k('s')) - (k('ArrowUp') || k('w'))) * s; fix(); }
  if (fly) { const t = clamp((now - fly.t) / 480, 0, 1), u = t * t * (3 - 2 * t); for (const k of ['x', 'y', 'z']) V.cam[k] = fly.a[k] + (fly.b[k] - fly.a[k]) * u; if (t >= 1) fly = null; fix(); }
  if (dirty || anim || V.running || V.mode || V.past) { dirty = false; anim = 0; draw(now); } requestAnimationFrame(loop);
}
V.load = cb => { img.onload = () => { relief = img; const small = (s, w) => { const c = document.createElement('canvas'); c.width = w; c.height = w / 2; const x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(s, 0, 0, w, w / 2); return c; }; relief2 = small(img, 2048); reliefS = small(small(relief2, 1024), 440); dirty = true; cb && cb(); }; img.onerror = () => { cb && cb(); dirty = true; }; img.src = 'map.webp'; };
Object.assign(V, { go, zoom, repaint, provAt, spot, mainType, touch: () => { dirty = true; }, start: () => { size(); requestAnimationFrame(loop); if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { dirty = true; }); }, mid: () => [W / 2, H / 2], at: p => { const s = spot(p); return [sx(s[0]), sy(s[1])]; } });
window.VIEW = V;
})();
