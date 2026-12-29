"""2段目: 州に分け、形・隣り合い・地形・都市・鉄道を map.js に書く。地形の絵に都市を描き足して map.webp にする"""
import os, sys, json, ctypes, pickle, heapq, numpy as np, cv2
from collections import defaultdict, Counter
from world import *
OUT = os.environ.get('MAPWORK', '/home/claude/mapwork'); C = ctypes.CDLL(OUT + '/terrain.so'); P = np.ctypeslib.ndpointer
C.partition.argtypes = [P(np.float32, flags='C'), P(np.uint8, flags='C'), ctypes.c_int, ctypes.c_int, P(np.int32, flags='C'), P(np.int32, flags='C'), P(np.float32, flags='C'), ctypes.c_int, P(np.int32, flags='C')]
A = np.load(OUT + '/a.npz'); B = np.load(OUT + '/b.npz'); rng = np.random.default_rng(11); w, h = W // 2, H // 2
half = lambda a: np.ascontiguousarray(cv2.resize(a.astype(np.float32), (w, h), interpolation=cv2.INTER_AREA))
land = np.ascontiguousarray((half(A['land']) > .5).astype(np.uint8)); lake = half(A['lake']) > .4
hh, T, M, slope, dens, snow = half(A['h']), half(A['T']), half(A['M']), half(B['slope']), half(B['dens']), half(B['snow'])
rivers = pickle.load(open(OUT + '/rivers.pkl', 'rb')); riv = np.zeros((h, w), np.uint8)
for q, ww in rivers: cv2.polylines(riv, [(q / 2).round().astype(np.int32)], False, 1, 2)
riv &= land
def part(cost, sx, sy, sw=None):
    lab = np.zeros((h, w), np.int32); n = len(sx); C.partition(np.ascontiguousarray(cost.astype(np.float32)), land, w, h, np.array(sx, np.int32), np.array(sy, np.int32), np.array(sw if sw is not None else np.zeros(n), np.float32), n, lab); return lab
ly, lx = np.nonzero(land)
def snap(x, y, mask=None):
    yy, xx = (ly, lx) if mask is None else np.nonzero(mask); i = np.argmin((xx - x) ** 2 + (yy - y) ** 2); return int(xx[i]), int(yy[i])
# --- 地方の割り当て ---
sc = [snap(s[2][0] / 2, s[2][1] / 2) for s in STATES]; stl = part(np.ones((h, w)), [p[0] for p in sc], [p[1] for p in sc]) - 1
miss = (land > 0) & (stl < 0); yy, xx = np.nonzero(miss); cen = np.array([[s[2][0] / 2, s[2][1] / 2] for s in STATES])
stl[miss] = np.argmin((xx[:, None] - cen[None, :, 0]) ** 2 + (yy[:, None] - cen[None, :, 1]) ** 2, 1)
spac = np.where(stl >= 0, np.array([s[4] for s in STATES])[stl] / 2, 0)
# --- 種 ---
ncomp, comp, cst, _ = cv2.connectedComponentsWithStats(land, connectivity=4); big = np.array([0] + [int(cst[i, 4] > 1000) for i in range(1, ncomp)])[comp] > 0
er = cv2.distanceTransform(land, cv2.DIST_L2, 5); coastm = (land > 0) & (cv2.dilate(((1 - land) * (~lake)).astype(np.uint8), np.ones((3, 3), np.uint8)) > 0)
seeds = []; cityof = {}
for i, (nm, (cx, cy), sz, port, vp) in enumerate(CITIES):
    msk = big & (er >= 4) & (cv2.dilate(coastm.astype(np.uint8), np.ones((17, 17), np.uint8)) > 0) if port else big & (er >= 10)
    x, y = snap(cx / 2, cy / 2, msk); cityof[len(seeds)] = i; seeds.append((x, y))
nc = len(seeds); cand = np.stack([lx, ly], 1)[big[ly, lx]]; rng.shuffle(cand); grid = defaultdict(list)
def ok(x, y, r):
    g = 12
    for a in range(int((x - r) // g), int((x + r) // g) + 1):
        for b in range(int((y - r) // g), int((y + r) // g) + 1):
            for (u, v) in grid[(a, b)]:
                if (u - x) ** 2 + (v - y) ** 2 < r * r: return False
    return True
def add(x, y): grid[(int(x // 12), int(y // 12))].append((x, y))
for x, y in seeds: add(x, y)
for x, y in cand:
    r = spac[y, x] * .80
    if er[y, x] > 3 and ok(x, y, r): seeds.append((int(x), int(y))); add(x, y)
for c in range(1, ncomp):   # 種のない大きな島
    if cst[c, 4] > 1000 and not any(comp[y, x] == c for x, y in seeds): yy, xx = np.nonzero(comp == c); j = np.argmax(er[yy, xx]); seeds.append((int(xx[j]), int(yy[j])))
g = np.random.default_rng(3); nz = cv2.resize(g.random((h // 5, w // 5)).astype(np.float32), (w, h), interpolation=cv2.INTER_CUBIC) + .6 * cv2.resize(g.random((h // 13, w // 13)).astype(np.float32), (w, h), interpolation=cv2.INTER_CUBIC)
cost = .55 + nz * .9 + riv * 11 + slope.clip(0, 2.2) * 1.5; cost += (cv2.morphologyEx(np.where(land > 0, stl, 0).astype(np.float32), cv2.MORPH_GRADIENT, np.ones((3, 3), np.uint8)) > 0) * 2.0
for it in range(4):
    lab = part(cost, [s[0] for s in seeds], [s[1] for s in seeds]); ar = np.bincount(lab.ravel(), minlength=len(seeds) + 1); ns = list(seeds)
    sx = np.bincount(lab.ravel(), np.tile(np.arange(w), h), len(seeds) + 1); sy = np.bincount(lab.ravel(), np.repeat(np.arange(h), w), len(seeds) + 1)
    for k in range(nc, len(seeds)):
        if ar[k + 1] < 4: continue
        x, y = sx[k + 1] / ar[k + 1], sy[k + 1] / ar[k + 1]; X, Y = int(x), int(y)
        if lab[Y, X] == k + 1 and riv[Y, X] == 0: ns[k] = (X, Y)
    seeds = ns
# 小さすぎる州を隣へ吸収する
def neigh(lab):
    e = Counter()
    for a, b in ((lab[:, 1:], lab[:, :-1]), (lab[1:], lab[:-1])):
        m = (a != b) & (a > 0) & (b > 0); lo, hi = np.minimum(a[m], b[m]), np.maximum(a[m], b[m])
        for k, c in zip(*np.unique(lo.astype(np.int64) * 100000 + hi, return_counts=True)): e[(int(k // 100000), int(k % 100000))] += int(c)
    return e
for _ in range(40):
    ar = np.bincount(lab.ravel(), minlength=len(seeds) + 1); E = neigh(lab); nbs = defaultdict(list); done = set(); lut = np.arange(len(seeds) + 1)
    for (a, b), c in E.items(): nbs[a].append((c, b)); nbs[b].append((c, a))
    for k in sorted(range(nc + 1, len(seeds) + 1), key=lambda k: ar[k]):
        if not ar[k] or k in done or ar[k] >= .36 * spac[seeds[k - 1][1], seeds[k - 1][0]] ** 2 or not nbs[k]: continue
        to = max(nbs[k])[1]
        if to in done: continue
        lut[k] = to; done |= {k, to}
    if not done: break
    lab = lut[lab].astype(np.int32)
# 飛び地を直し、境目をなめらかにする
for _ in range(3):
    up = lab.astype(np.float32); med = cv2.medianBlur(np.clip(lab, 0, 65535).astype(np.uint16), 5).astype(np.int32); lab = np.where((land > 0) & (med > 0) & (lab > 0), med, lab)
for k in np.unique(lab):
    if k == 0: continue
    ys, xs = np.nonzero(lab == k); y0, x0 = ys.min(), xs.min(); sub = (lab[y0:ys.max() + 1, x0:xs.max() + 1] == k).astype(np.uint8); n, cc, st, _ = cv2.connectedComponentsWithStats(sub, connectivity=4)
    if n > 2:
        keep = 1 + np.argmax(st[1:, 4])
        for c in range(1, n):
            if c != keep:
                yy, xx = np.nonzero(cc == c); yy, xx = yy + y0, xx + x0; ring = Counter()
                for y, x in zip(yy, xx):
                    for dy, dx in ((0, 1), (0, -1), (1, 0), (-1, 0)):
                        Y, X = y + dy, x + dx
                        if 0 <= Y < h and 0 <= X < w and lab[Y, X] not in (0, k): ring[lab[Y, X]] += 1
                lab[yy, xx] = ring.most_common(1)[0][0] if ring else 0
# 小島は近くの州に含める
main = lab > 0; dist, near = cv2.distanceTransformWithLabels((~main).astype(np.uint8), cv2.DIST_L2, 5, labelType=cv2.DIST_LABEL_PIXEL); lut = np.zeros(near.max() + 1, np.int32); lut[near[main]] = lab[main]
isl = (land > 0) & (lab == 0); ncc, cc, st, _ = cv2.connectedComponentsWithStats(isl.astype(np.uint8), connectivity=4)
for c in range(1, ncc):
    m = cc == c; i = np.argmin(np.where(m, dist, 1e9)); lab[m] = lut[near.ravel()[i]] if dist.ravel()[i] < 48 and st[c, 4] > 12 else 0
ids = [k for k in np.unique(lab) if k]; re = np.zeros(lab.max() + 1, np.int32); re[ids] = np.arange(1, len(ids) + 1); lab = re[lab]; n = len(ids); print('州の数', n)
seedof = {int(re[k + 1]): cityof[k] for k in range(nc) if re[k + 1]}
# --- 境目の線 ---
arcs = []; adjp = defaultdict(list); L = np.pad(lab, 1)
vy, vx = np.nonzero(L[:, 1:] != L[:, :-1]); hy, hx = np.nonzero(L[1:] != L[:-1])
for y, x in zip(vy.tolist(), vx.tolist()): a, b = (x, y - 1), (x, y); adjp[a].append(b); adjp[b].append(a)
for y, x in zip(hy.tolist(), hx.tolist()): a, b = (x - 1, y), (x, y); adjp[a].append(b); adjp[b].append(a)
def sides(a, b):   # 進む向き a→b の左右の州
    if a[0] == b[0]: y = min(a[1], b[1]); e, wv = int(L[y + 1, a[0] + 1]), int(L[y + 1, a[0]]); return (e, wv) if b[1] > a[1] else (wv, e)
    x = min(a[0], b[0]); s, nn = int(L[a[1] + 1, x + 1]), int(L[a[1], x + 1]); return (nn, s) if b[0] > a[0] else (s, nn)
used = set(); node = {p for p, v in adjp.items() if len(v) != 2}
def trace(a, b):
    pts = [a, b]; used.add((a, b)); used.add((b, a)); s = sides(a, b)
    while b not in node and b != pts[0]:
        c = adjp[b][0] if adjp[b][0] != a else adjp[b][1]; a, b = b, c; used.add((a, b)); used.add((b, a)); pts.append(b)
    arcs.append((s, pts))
for p in node:
    for q in adjp[p]:
        if (p, q) not in used: trace(p, q)
for p, v in adjp.items():
    for q in v:
        if (p, q) not in used: trace(p, q)
rd = cv2.dilate(riv, np.ones((5, 5), np.uint8)); lakeid = cv2.dilate(lake.astype(np.uint8), np.ones((5, 5), np.uint8)); arcd = []; adj = {}; coast = set()
for (l, r), pts in arcs:
    a = np.array(pts, np.float32); closed = pts[0] == pts[-1]; ix = np.clip(a.astype(int), 0, [w - 1, h - 1]); fr = rd[ix[:, 1], ix[:, 0]].mean(); lk = lakeid[ix[:, 1], ix[:, 0]].mean() > .5
    s = cv2.approxPolyDP((a * 2).reshape(-1, 1, 2), 2.1, False).reshape(-1, 2) if len(a) > 3 else a * 2
    fl = 0
    if l and r:
        fl = 1 if fr > .42 else 0; k = (min(l, r), max(l, r)); o = adj.setdefault(k, [0, 0]); o[0] += len(pts); o[1] += len(pts) * fl
    elif lk: fl = 2
    else: coast.add(l or r)
    arcd.append((l, r, fl, s.round().astype(int).tolist()))
rings = defaultdict(list)
for p in range(1, n + 1):
    mine = {i: (arcd[i][3][0], arcd[i][3][-1]) for i, a in enumerate(arcd) if p in (a[0], a[1])}
    while mine:
        i = next(iter(mine)); s, e = mine.pop(i); ring = [i + 1]; cur = tuple(e); st0 = tuple(s)
        while cur != st0:
            for j, (u, v) in mine.items():
                if tuple(u) == cur: ring.append(j + 1); cur = tuple(v); mine.pop(j); break
                if tuple(v) == cur: ring.append(-j - 1); cur = tuple(u); mine.pop(j); break
            else: break
        rings[p].append(ring)
# --- 州の性質 ---
names = {}; used_n = {'白江', '青嶺'} | {c[0] for c in CITIES if c[0][0] != '*'}
def newname(k):
    a, b = NAMES[k]
    for _ in range(4000):
        x = a[rng.integers(len(a))] + b[rng.integers(len(b))]
        if x not in used_n and len(x) <= 9: used_n.add(x); return x
    return a[rng.integers(len(a))] + '第' + str(rng.integers(2, 9))
TER = ['plain', 'forest', 'hill', 'mountain', 'jungle', 'desert', 'marsh', 'city']; prov = []; cities = []
for p in range(1, n + 1):
    ys, xs = np.nonzero(lab == p); s = Counter(stl[ys, xs].tolist()).most_common(1)[0][0]
    y0, x0 = max(0, ys.min() - 1), max(0, xs.min() - 1); d = cv2.distanceTransform(np.pad((lab[y0:ys.max() + 2, x0:xs.max() + 2] == p).astype(np.uint8), 1), cv2.DIST_L2, 5)[1:-1, 1:-1]; mx, my = xs.mean(), ys.mean()
    yy, xx = np.mgrid[0:d.shape[0], 0:d.shape[1]]; sc_ = d - .25 * np.hypot(xx + x0 - mx, yy + y0 - my); j = np.unravel_index(np.argmax(np.where(d > 0, sc_, -99)), d.shape); cx, cy = (x0 + j[1]) * 2, (y0 + j[0]) * 2
    f = lambda m: float(np.mean(m)); sl, hv, de, tt, mm = slope[ys, xs], hh[ys, xs], dens[ys, xs], T[ys, xs], M[ys, xs]
    if f((hv > .27) | (sl > 1.15)) > .30: t = 'mountain'
    elif f((tt > 21) & (mm > .72) & (de > .3)) > .42: t = 'jungle'
    elif f((mm < .27) & (tt > 14)) > .5: t = 'desert'
    elif f(de > .28) > .42: t = 'forest'
    elif f((sl > .5) | (hv > .17)) > .34: t = 'hill'
    elif f((mm > .52) & (hv < .075) & (sl < .22)) > .55 and rng.random() < .5: t = 'marsh'
    else: t = 'plain'
    ci = seedof.get(p); nm = None; cinfo = None
    if ci is not None:
        c = CITIES[ci]; nm = newname(c[0][1:]) if c[0][0] == '*' else c[0]; pos = seeds[[k for k, v in cityof.items() if v == ci][0]]; cinfo = [pos[0] * 2, pos[1] * 2, c[2], c[3], c[4]]
        if c[2] >= 2: t = 'city'
    prov.append(dict(n=nm or newname(STATES[s][3]), s=s, t=TER.index(t), x=int(cx), y=int(cy), r=rings[p], c=int(p in coast), a=int(len(ys)), T=round(f(tt), 1), M=round(f(mm), 2), city=cinfo))
print(Counter(TER[p['t']] for p in prov)); print(Counter(STATES[p['s']][0] for p in prov))
# --- 鉄道: 近い都市どうしを州づたいに結ぶ ---
nb = defaultdict(list); TC = [1, 1.6, 1.7, 3.2, 2.4, 1.5, 2.2, .7]
for (a, b), (ln, rl) in adj.items():
    if ln < 5: continue
    d = np.hypot(prov[a - 1]['x'] - prov[b - 1]['x'], prov[a - 1]['y'] - prov[b - 1]['y']); c = d * (TC[prov[a - 1]['t']] + TC[prov[b - 1]['t']]) / 2 * (1.25 if rl > ln * .5 else 1); nb[a].append((b, c)); nb[b].append((a, c))
cp = [i + 1 for i, p in enumerate(prov) if p['city']]; paths = []
for s in cp:
    D = {s: 0}; pv = {}; q = [(0, s)]
    while q:
        d, u = heapq.heappop(q)
        if d > D[u]: continue
        for v, c in nb[u]:
            if d + c < D.get(v, 1e9): D[v] = d + c; pv[v] = u; heapq.heappush(q, (d + c, v))
    for t in cp:
        if t > s and t in D: pa = [t]; exec('while pa[-1] != s: pa.append(pv[pa[-1]])'); paths.append((D[t], s, t, pa))
paths.sort(); par = {c: c for c in cp}; deg = Counter(); rails = set()
def find(x):
    while par[x] != x: x = par[x]
    return x
for d, s, t, pa in paths:
    if find(s) != find(t) or (deg[s] < 2 and deg[t] < 3 and d < 420): par[find(s)] = find(t); deg[s] += 1; deg[t] += 1; rails |= {(min(a, b), max(a, b)) for a, b in zip(pa, pa[1:])}
# --- 絵に都市を描く ---
img = cv2.imread(OUT + '/relief.png'); r2 = np.random.default_rng(8)
for p in prov:
    if not p['city']: continue
    x, y, sz, _, _ = p['city']; R = [0, 11, 19, 31][sz]
    for _ in range([0, 46, 130, 330][sz]):
        a, d = r2.random() * 6.283, abs(r2.normal(0, .48)) * R; cx, cy = int(x + np.cos(a) * d), int(y + np.sin(a) * d * .8)
        if not (0 < cx < W - 6 and 0 < cy < H - 6) or not A['land'][cy, cx]: continue
        ww, hw = int(r2.integers(2, 5)), int(r2.integers(2, 4)); g_ = int(r2.integers(118, 186)); cv2.rectangle(img, (cx + 1, cy + 1), (cx + ww + 1, cy + hw + 1), (52, 58, 60), -1); cv2.rectangle(img, (cx, cy), (cx + ww, cy + hw), (g_ - 22, g_ - 8, g_), -1)
cv2.imwrite(OUT + '/map.png', img, [cv2.IMWRITE_PNG_COMPRESSION, 1]); root = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..'); cv2.imwrite(os.path.join(root, 'map.webp'), img, [cv2.IMWRITE_WEBP_QUALITY, 80])
# --- 海の格子（航路用, 1マス32） ---
sea = ((cv2.resize(A['land'].astype(np.float32), (W // 32, H // 32), interpolation=cv2.INTER_AREA) < .45)).astype(int)
def dl(p): o = [p[0][0], p[0][1]]; [o.extend((b[0] - a[0], b[1] - a[1])) for a, b in zip(p, p[1:])]; return o
J = dict(w=W, h=H, nations=NATION, ter=TER, states=[[s[0], s[1], *s[2], s[3]] for s in STATES], arcs=[[a[0], a[1], a[2], dl(a[3])] for a in arcd],
    prov=[[p['n'], p['s'], p['t'], p['x'], p['y'], p['c'], p['a'], p['T'], p['M'], p['r'], p['city'] or 0] for p in prov], adj=[[a, b, int(v[1] > v[0] * .5)] for (a, b), v in adj.items() if v[0] >= 5], rails=sorted(map(list, rails)),
    eq=EQ, deg=DEG, rivers=[[int(min(4, 1 + (ww.max() / 30000) ** .5 * 3)), dl(q[::4].round().astype(int).tolist())] for q, ww in rivers], sea=[''.join(map(str, r)) for r in sea], seas=[[a, *b] for a, b, _ in SEA])
s = '/* tools/mapgen/provinces.py の出力。手で直さない */\n(function(r){r.MAP=' + json.dumps(J, ensure_ascii=False, separators=(',', ':')) + ';if(typeof module!=="undefined")module.exports=r.MAP})(typeof window!=="undefined"?window:globalThis);\n'
open(os.path.join(root, 'map.js'), 'w', encoding='utf8').write(s); print('map.js', len(s) // 1024, 'KB  map.webp', os.path.getsize(os.path.join(root, 'map.webp')) // 1024, 'KB  鉄道', len(rails), ' 線', len(arcd))
np.save(OUT + '/lab.npy', lab)
