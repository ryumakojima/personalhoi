"""1段目: 高さ、海岸、川、気候、地形の絵。結果は $MAPWORK に保存する"""
import os, ctypes, numpy as np, cv2
from world import *
OUT = os.environ.get('MAPWORK', '/home/claude/mapwork'); C = ctypes.CDLL(OUT + '/terrain.so'); P = np.ctypeslib.ndpointer
f32 = P(np.float32, flags='C'); u8 = P(np.uint8, flags='C'); i32 = P(np.int32, flags='C')
C.erode.argtypes = [f32, u8, ctypes.c_int, ctypes.c_int, ctypes.c_int, ctypes.c_int, ctypes.c_float]
C.flow.argtypes = [f32, u8, ctypes.c_int, ctypes.c_int, f32, i32]
C.trees.argtypes = [u8, f32, u8, f32, ctypes.c_int, ctypes.c_int, ctypes.c_int, ctypes.c_int]

def noise(cell, seed, w=W, h=H):
    g = np.random.default_rng(seed).normal(0, 1, (h // cell + 4, w // cell + 4)).astype(np.float32)
    b = cv2.resize(g, (g.shape[1] * cell, g.shape[0] * cell), interpolation=cv2.INTER_CUBIC); return b[cell:cell + h, cell:cell + w] * .75
def fbm(cell, octs, seed, gain=.5):
    a, s, out = 1., 0., np.zeros((H, W), np.float32)
    for o in range(octs):
        c = max(2, cell >> o); out += a * noise(c, seed * 131 + o); s += a * a; a *= gain
    return (out / float(np.sqrt(s))).astype(np.float32)
def chaikin(p, n=3):
    p = np.array(p, np.float32)
    for _ in range(n): q = np.roll(p, -1, 0); p = np.stack([p * .75 + q * .25, p * .25 + q * .75], 1).reshape(-1, 2)
    return p
YY, XX = np.mgrid[0:H, 0:W].astype(np.float32)
smooth = lambda a, lo, hi: np.clip((a - lo) / (hi - lo), 0, 1) ** 2 * (3 - 2 * np.clip((a - lo) / (hi - lo), 0, 1))

# --- 陸と海 ---
m = np.zeros((H, W), np.uint8)
for k, p in LAND.items(): cv2.fillPoly(m, [chaikin(p).round().astype(np.int32)], 255)
sd = cv2.distanceTransform(m, cv2.DIST_L2, 5) - cv2.distanceTransform(255 - m, cv2.DIST_L2, 5)
wx = fbm(340, 1, 11) * 34 + fbm(190, 2, 1) * 38 + fbm(84, 2, 2) * 28 + fbm(34, 4, 3) * 12; wy = fbm(340, 1, 14) * 34 + fbm(190, 2, 4) * 38 + fbm(84, 2, 5) * 28 + fbm(34, 4, 6) * 12
sd = cv2.remap(sd.astype(np.float32), XX + wx, YY + wy, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE) + fbm(26, 4, 7) * 6
isl = fbm(44, 4, 8) * 20 - 47 + 24 * np.exp(-((sd + 40) / 30) ** 2) + 9 * fbm(260, 2, 9); sd = np.maximum(sd, np.where(sd < -13, isl, -99))   # 沿岸の小島
sd[:26] = -60; sd[-26:] = -60; sd[:, :26] = -60; sd[:, -26:] = -60
land = (sd > 0).astype(np.uint8)
n, lab, st, _ = cv2.connectedComponentsWithStats(land, connectivity=4)
for i in range(1, n):
    if st[i, 4] < 90: land[lab == i] = 0
n, lab, st, _ = cv2.connectedComponentsWithStats(1 - land, connectivity=4)
for i in range(1, n):
    if st[i, 4] < 2500: land[lab == i] = 1
lake = np.zeros((H, W), np.uint8)
for (cx, cy), (a, b) in LAKES:
    r = np.hypot((XX + fbm(24, 3, 90) * 9 - cx) / a, (YY + fbm(24, 3, 91) * 9 - cy) / b); lake[(r < 1) & (land > 0)] = 1
land[lake > 0] = 0
dl = cv2.distanceTransform(land, cv2.DIST_L2, 5); ds = cv2.distanceTransform(1 - land, cv2.DIST_L2, 5)

# --- 高さ ---
def line(pts, w):
    c = np.ones((H, W), np.uint8); cv2.polylines(c, [np.array(pts, np.int32)], False, 0, 1); d = cv2.distanceTransform(c, cv2.DIST_L2, 5)
    return cv2.remap(d, XX + fbm(120, 3, 21) * 26, YY + fbm(120, 3, 22) * 26, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
ridge = np.zeros((H, W), np.float32); a = 1.; s = 0
for o in range(6): ridge += a * (1 - np.abs(noise(max(3, 74 >> o), 300 + o)) * 1.35).clip(0, 1) ** 2; s += a; a *= .52
ridge /= s
mt = np.zeros((H, W), np.float32)
for pts, w, h in RANGES: d = line(pts, w); mt = np.maximum(mt, h * np.exp(-(d / w) ** 1.7))
hill = smooth(fbm(150, 3, 31), .25, 1.5) * .20
h = .035 * (1 - np.exp(-dl / 30)) + .055 * (1 - np.exp(-dl / 160)) + (fbm(190, 5, 32) * .03 + .02) * (1 - np.exp(-dl / 70)) + hill * (1 - np.exp(-dl / 50)) * (.35 + ridge) + (.012 + .055 * ridge ** 1.5) * (1 - np.exp(-dl / 34)) + mt * (.18 + .95 * ridge) * (1 - np.exp(-dl / 26))
h = np.where(land > 0, np.maximum(h, .002), 0).astype(np.float32); h = np.ascontiguousarray(h)
C.erode(h, np.ascontiguousarray(land), W, H, 8100000, 5, 1.0)
h = np.where(land > 0, np.maximum(h, .001), 0).astype(np.float32); h = cv2.GaussianBlur(h, (0, 0), .7) * land

# --- 川（半分の解像度で計算） ---
hs = np.ascontiguousarray(cv2.resize(h, (W // 2, H // 2), interpolation=cv2.INTER_AREA)); ls = np.ascontiguousarray((cv2.resize(land, (W // 2, H // 2), interpolation=cv2.INTER_AREA) > 0).astype(np.uint8))
acc = np.zeros_like(hs); to = np.zeros(hs.shape, np.int32); C.flow(hs, ls, W // 2, H // 2, acc, to)

# --- 気候 ---
lat = np.abs(YY - EQ) * DEG
T = 28 - .0075 * lat ** 2 - .12 * lat + fbm(420, 2, 43) * 2.2 + fbm(200, 3, 41) * 1.8 - h * 26
for (cx, cy), r, d in TEMP: T += d * np.exp(-(((XX - cx) ** 2 + (YY - cy) ** 2) / (r * r)))
M = .5 + fbm(210, 4, 42) * .17 + .12 * np.exp(-dl / 60)
for (cx, cy), r, d in WET: M += d * np.exp(-(((XX - cx) ** 2 + (YY - cy) ** 2) / (r * r)))
M = M.clip(0, 1.2)
np.savez(OUT + '/a.npz', land=land, lake=lake, h=h, acc=acc, to=to, T=T.astype(np.float32), M=M.astype(np.float32), dl=dl, ds=ds, mt=mt)

# --- 絵 ---
g = cv2.GaussianBlur(h, (0, 0), .8).clip(0) ** .72; gy, gx = np.gradient(g); K = 46
def lit(az, el): nx, ny, nz = -gx * K, -gy * K, 1.; L = (np.cos(el) * np.cos(az), np.cos(el) * np.sin(az), np.sin(el)); return ((nx * L[0] + ny * L[1] + nz * L[2]) / np.sqrt(nx * nx + ny * ny + 1)).clip(0, 1)
sh = .62 * lit(np.deg2rad(225), .72) + .22 * lit(np.deg2rad(265), .8) + .16 * lit(np.deg2rad(170), .9); flat = .62 * np.sin(.72) + .22 * np.sin(.8) + .16 * np.sin(.9); sh = sh / flat
ao = (h - cv2.GaussianBlur(h, (0, 0), 14)) * 5; sh = (sh * (1 + ao.clip(-.35, .3))).clip(.22, 1.75)
slope = np.hypot(*np.gradient(cv2.GaussianBlur(h, (0, 0), .8))) * 62; det = fbm(9, 3, 51) * .5 + fbm(40, 3, 52) * .5
def mix(a, b, t): return a + (b - a) * t[..., None]
col = lambda *c: np.array(c, np.float32) * np.ones((H, W, 3), np.float32)
dry, wet = smooth(-M, -.36, -.14), smooth(M, .42, .85)
base = mix(col(158, 150, 104), col(118, 128, 78), smooth(M, .3, .7))            # 草地
base = mix(base, col(205, 180, 128), dry * smooth(T, 10, 19))                  # 砂漠
base = mix(base, col(168, 156, 122), dry * (1 - smooth(T, 10, 19)))            # 乾いた寒地
base = mix(base, col(136, 134, 108), smooth(-T, -9, -2) * .8)                  # 寒冷地の草
base *= (1 + det * .07)[..., None]
field = (cv2.resize(np.random.default_rng(5).random((H // 11, W // 13)).astype(np.float32), (W, H), interpolation=cv2.INTER_NEAREST) - .5)   # 畑の模様
fm = smooth(M, .35, .55) * smooth(-slope, -.35, -.12) * smooth(T, 6, 12) * smooth(fbm(120, 3, 53), -.2, .8); base = base * (1 + field * .16 * fm)[..., None]
rock = mix(col(128, 118, 100), col(150, 140, 122), smooth(h, .3, .8)); base = mix(base, rock * (1 + det * .1)[..., None], smooth(slope, .55, 1.35) * .9)
base = mix(base, rock, smooth(h, .42, .7) * .8)
snow = smooth(-T + det * 1.8, 6.5, 13) * .93 * (1 - smooth(slope, 1.6, 2.6) * .55); base = mix(base, col(226, 231, 234), snow)
img = base * sh[..., None]
dens = (smooth(M, .48, .8) * smooth(T, -2, 4) * (1 - smooth(slope, 1.1, 2.2)) * (1 - smooth(h, .45, .62)) * smooth(fbm(52, 4, 54) + (M - .55) * 3.2, -.1, 1.1)).astype(np.float32) * land * (dl > 3) * (1 - snow * .6)
ty = np.where((T > 21) & (M > .72), 2, np.where(T < 9, 1, 0)).astype(np.uint8); dens = np.where(ty == 2, dens * 1.4, dens).clip(0, 1).astype(np.float32)
img8 = np.ascontiguousarray(img.clip(0, 255).astype(np.uint8)); C.trees(img8, np.ascontiguousarray(dens), np.ascontiguousarray(ty), np.ascontiguousarray(sh.astype(np.float32)), W, H, 3400000, 9)
img = img8.astype(np.float32)
# 海
lf = land.astype(np.float32); near = cv2.GaussianBlur(lf, (0, 0), 13) * 1.15 + cv2.GaussianBlur(lf, (0, 0), 46) * .75 + cv2.GaussianBlur(cv2.resize(lf, (W // 4, H // 4), interpolation=cv2.INTER_AREA), (0, 0), 34).repeat(4, 0).repeat(4, 1) * .6 + fbm(150, 4, 63) * .045
sea = mix(col(36, 58, 80), col(54, 86, 106), smooth(near, .05, .5)); sea = mix(sea, col(98, 136, 146), smooth(near, .5, 1.25))
sw = fbm(300, 5, 61); sea *= (1 + sw * .055 + fbm(16, 3, 62) * .018)[..., None]; sea = mix(sea, col(196, 210, 206), np.exp(-(ds / 2.2) ** 2) * .45)
lakec = mix(col(98, 134, 146), col(70, 104, 124), smooth(ds, 0, 14)); sea = np.where((lake > 0)[..., None], lakec, sea)
# 川の本流をたどって描く
acc2, W2, H2 = acc, W // 2, H // 2; up = {}; ys, xs = np.nonzero((acc > 1500) & (ls > 0))
for y, x in zip(ys, xs): up.setdefault(int(to[y, x]), []).append(int(y) * W2 + int(x))
rivers = []; flat = acc.ravel(); stack = [(j, None) for i, v in up.items() if i >= 0 and ls.ravel()[i] == 0 for j in v if flat[j] > 3600]
while stack:
    j, head = stack.pop(); pts = [head] if head is not None else [int(to.ravel()[j])]; k = j
    while True:
        pts.append(k); nx = sorted(up.get(k, []), key=lambda q: -flat[q])
        for q in nx[1:]:
            if flat[q] > 2300: stack.append((q, k))
        if not nx: break
        k = nx[0]
    if len(pts) < 26: continue
    p = np.array([(q % W2 * 2 + 1, q // W2 * 2 + 1) for q in pts], np.float32); w = np.array([flat[q] for q in pts], np.float32); w[0] = w[1]
    ker = np.exp(-(np.arange(-7, 8) / 3.2) ** 2); ker /= ker.sum(); q = np.stack([np.convolve(np.pad(p[:, i], 7, mode='edge'), ker, 'valid') for i in (0, 1)], 1); q[0] = p[0]; q[-1] = p[-1]
    rivers.append((q, w))
rv = np.zeros((H, W), np.float32)
for q, w in rivers:
    for i in range(len(q) - 1):
        t = float(np.clip(.9 + (w[i] / 30000) ** .5 * 3.0, 1, 3.6)); c = cv2.line(np.zeros((1, 1), np.uint8), (0, 0), (0, 0), 1) if False else None
        cv2.line(rv, tuple(int(v * 16) for v in q[i]), tuple(int(v * 16) for v in q[i + 1]), 1., max(1, round(t)), cv2.LINE_AA, 4)
rv = cv2.GaussianBlur(rv, (0, 0), .7).clip(0, 1); img = mix(img, col(84, 122, 142), rv * .95) ; print('rivers', len(rivers))
import pickle; pickle.dump(rivers, open(OUT + '/rivers.pkl', 'wb'))
img = np.where((land > 0)[..., None], img, sea); edge = np.exp(-((dl - 1) / 1.5) ** 2) * land; img *= (1 - .34 * edge)[..., None]
np.savez(OUT + '/b.npz', dens=dens, snow=snow.astype(np.float32), slope=slope.astype(np.float32))
cv2.imwrite(OUT + '/relief.png', cv2.cvtColor(img.clip(0, 255).astype(np.uint8), cv2.COLOR_RGB2BGR), [cv2.IMWRITE_PNG_COMPRESSION, 1])
print('land', land.mean(), 'acc max', acc.max())
