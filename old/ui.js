/* 戦史編纂室 — 画面。状態は S ひとつ。操作は data-a="名前|引数…" を act() が受ける */
{
const D = DATA, E = ENGINE, $ = i => document.getElementById(i), KEY = 'senki-save-1';
let S = null, view = 'hq', selB = '', selU = '', filt = 'live', arm = '', armT = 0;
const esc = x => String(x).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const n = x => Math.round(x).toLocaleString('ja-JP'), pc = (a, b) => b ? (a / b * 100).toFixed(1) + '%' : '0%';
const dt = w => E.jdate(E.dateOf(S, w)), N = () => D.NATIONS[S.nation], tn = k => E.typeName(S, k);
const opt = (v, t, s, dis) => `<option value="${esc(v)}"${s ? ' selected' : ''}${dis ? ' disabled' : ''}>${esc(t)}</option>`;

/* 保存 */
function save() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { } }
function load() { try { const x = JSON.parse(localStorage.getItem(KEY)); return x && x.v === 1 ? x : null; } catch (e) { return null; } }
function toast(t) { $('toast').textContent = t; clearTimeout(toast.t); toast.t = setTimeout(() => $('toast').textContent = '', 3200); }
async function give(name, text) {
  try { const d = window.claude && claude.use ? await claude.use('downloads') : null; if (d) { await d.save({ filename: name, data: text }); toast('保存しました'); return; } if (!window.claude) { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text])); a.download = name; a.click(); return; } } catch (e) { toast('保存は取り消されました'); return; }
  try { await navigator.clipboard.writeText(text); toast('内容をコピーしました'); } catch (e) { toast('この画面では書き出せません'); }
}

/* 部品 */
function sym(b, big) { const f = Math.min(100, b.str / b.auth * 100), t = D.TYPES[b.type]; return `<${big ? 'span' : 'button'} class="sym${f < 45 ? ' low' : ''}${b.away ? ' aw' : ''}"${big ? '' : ` data-a="unit|${b.id}" title="${esc(E.bnName(S, b))} ${esc(tn(b.type))} ${n(b.str)}/${n(b.auth)}"`}><i style="height:${f}%"></i><span>${t.s}</span></${big ? 'span' : 'button'}>`; }
const divStr = d => E.divBns(S, d).reduce((a, b) => { a[0] += b.str; a[1] += b.auth; a[2] += E.hospN(b); return a; }, [0, 0, 0]);
function causeBars(o, dead) { const e = Object.entries(o).sort((a, b) => b[1] - a[1]), m = e.length ? e[0][1] : 1; return e.length ? `<div class="cz">${e.map(([c, v]) => `<span>${D.CAUSES[c].n}</span><div class="bar"><i class="${D.CAUSES[c].k === 'w' ? 'f' : ''}" style="width:${v / m * 100}%"></i></div><span>${n(v)}${dead && dead[c] ? `<small class="sub"> 戦死${n(dead[c])}</small>` : ''}</span>`).join('')}</div>` : '<p class="sub">記録なし</p>'; }

/* 作戦図: 前線を中心に5地点の地形を描く */
const TER = { jungle: ['#5f7a4a', '#46603a'], mountain: ['#8d8a78', '#6d6a5b'], plain: ['#b5ab6c', '#978e56'], desert: ['#dcbf7c', '#c2a25f'], city: ['#a39b86', '#827a68'], beach: ['#d9cb97', '#bfae78'], river: ['#9aa66b', '#7c884f'] };
function strip(th) {
  const F = S.fronts[th], P = E.path(S, th), cl = E.climate(th, E.today(S)), snow = /winter/.test(cl), rain = cl === 'tropicRain' || cl === 'mud';
  const a = Math.max(0, Math.min(P.length - 5, F.idx - 1)), v = P.slice(a, a + 5), w = 150, W = w * v.length, sky = snow ? '#c9ced0' : rain ? '#a9b0a6' : cl.startsWith('desert') ? '#f0dcae' : '#d9dcc0';
  const fx = F.status !== 'open' ? (F.status === 'won' ? W : 0) : (F.idx - a + 1) * w + F.prog / 100 * w * .85;
  let g = '';
  v.forEach(([nm, t], i) => {
    const x = i * w, c = snow && t !== 'city' ? ['#eef0ec', '#d3d8d6'] : TER[t]; g += `<path d="M${x} 112q${w / 4} -14 ${w / 2} -4t${w / 2} 4V200H${x}z" fill="${c[0]}"/><path d="M${x} 142q${w / 3} 12 ${w * .6} 0t${w * .4} 0V200H${x}z" fill="${c[1]}"/>`;
    if (t === 'jungle') for (let k = 0; k < 6; k++) { const px = x + 14 + k * 24, h = 26 + (k * 7) % 15; g += `<path d="M${px} 128v-${h}" stroke="#4a3d28" stroke-width="3"/><path d="M${px - 15} ${134 - h}q15 -22 15 -10q0 -12 15 10q-15 -8 -15 -2q0 -6 -15 2z" fill="#2f4a2c"/>`; }
    if (t === 'mountain') g += `<path d="M${x} 118l34 -58 26 34 30 -50 60 74z" fill="#77745f"/><path d="M${x + 90} 44l60 74h-46z" fill="#5a5848"/><path d="M${x + 90} 44l12 15 -12 6 -10 -5z M${x + 34} 60l9 12 -10 4 -7 -5z" fill="#f3f1e6"/>`;
    if (t === 'city') g += [[12, 40], [38, 56], [66, 34], [90, 64], [118, 44]].map(([q, h]) => `<path d="M${x + q} 124v-${h}h20v${h}z" fill="#5d5748"/><path d="M${x + q + 14} 124v-${h}h6v${h}z" fill="#454034"/><path d="M${x + q + 4} ${132 - h}h6v5h-6zM${x + q + 4} ${144 - h}h6v5h-6z" fill="#e9d38a"/>`).join('');
    if (t === 'river') g += `<path d="M${x + 60} 106q22 28 -4 50t10 44h42q-26 -20 -4 -46t-14 -48z" fill="#5f8fa0"/>`;
    if (t === 'beach') g += `<path d="M${x} 172q20 -8 40 0t40 0t40 0t30 0V200H${x}z" fill="#5f8fa0"/>`;
    if (t === 'desert') g += `<path d="M${x + 10} 116q40 -34 74 -2q-30 -6 -74 2z" fill="#eed79c"/>`;
  });
  const lab = v.map(([nm, t], i) => { const mine = a + i <= F.idx; return `<rect x="${i * w + 4}" y="176" width="${w - 8}" height="21" fill="${mine ? '#1c4c9c' : '#b8241a'}"/><text x="${i * w + w / 2}" y="191.5" text-anchor="middle" font-size="${nm.length > 9 ? 11.5 : 13.5}" font-weight="700" fill="#fff">${esc(nm)}</text>`; }).join('');
  const own = S.divs.filter(d => d.th === th && !d.transit).length, foe = Math.max(1, Math.min(5, Math.round(F.men / 8000)));
  const box = (x, y, c, f) => `<rect x="${x}" y="${y}" width="30" height="20" fill="${f}" stroke="${c}" stroke-width="2.5"/><path d="M${x} ${y}l30 20M${x + 30} ${y}l-30 20" stroke="${c}" stroke-width="1.8"/>`;
  let u = ''; for (let i = 0; i < Math.min(6, own); i++) u += box(fx - 42 - (i % 2) * 36, 72 + (i >> 1) * 26, '#1c4c9c', '#dfe8f7'); if (F.status === 'open') for (let i = 0; i < foe; i++) u += box(fx + 12 + (i % 2) * 36, 72 + (i >> 1) * 26, '#b8241a', '#f8dcd6');
  return `<svg viewBox="0 0 ${W} 200" role="img" aria-label="${esc(D.THEATERS[th].n)}の前線"><rect width="${W}" height="200" fill="${sky}"/>${g}${snow ? Array.from({ length: 40 }, (_, i) => `<circle cx="${(i * 97) % W}" cy="${(i * 53) % 170}" r="2" fill="#fff"/>`).join('') : ''}${rain ? Array.from({ length: 36 }, (_, i) => `<path d="M${(i * 89) % W} ${(i * 47) % 150}l-4 12" stroke="#5f6f74" stroke-width="1.3"/>`).join('') : ''}${F.status === 'open' ? `<path d="M${fx} 52q-9 18 0 36t0 36t0 36t0 14" fill="none" stroke="#20231a" stroke-width="5" stroke-dasharray="11 5"/>` : ''}${u}${lab}</svg>`;
}

/* 司令部 */
function vHq() {
  const last = S.hist[S.hist.length - 1];
  const fr = Object.keys(S.fronts).map(th => {
    const F = S.fronts[th], H = D.THEATERS[th], P = E.path(S, th), ds = S.divs.filter(d => d.th === th), B = S.battles.find(b => b.id === F.battle), nx = P[F.idx + 1], cl = E.climate(th, E.today(S));
    const st = F.status === 'won' ? '制圧済み' : F.status === 'lost' ? '喪失' : `前線は${P[F.idx][0]}。次の目標は${nx[0]}（${D.TERRAIN[nx[1]].n}、前線幅${D.TERRAIN[nx[1]].w}個大隊）`;
    return `<section class="panel front">${F.status === 'lost' ? '' : strip(th)}<div><div class="row"><h2>${H.n}</h2><span class="sp"></span>${B ? `<button data-a="rep|${B.id}">${esc(B.name)}の詳報</button>` : ''}</div><p>${esc(st)}</p>
    ${F.status === 'open' ? `<p class="sub">${D.CLIMATE_NAME[cl]}、補給${Math.round(E.supply(S, th) * 100)}%${F.sup < .5 ? '（栄養失調が出る）' : ''}、進み具合${F.prog >= 0 ? '+' : ''}${Math.round(F.prog)}／100。${H.en || '敵'} 推定${n(Math.round(F.men / 1000) * 1000)}名</p>` : ''}
    <div class="divs">${ds.map(d => dvCard(d, F)).join('') || (F.status === 'open' ? '<p class="sub">師団がいない。友軍が守っているが、少しずつ押される。</p>' : '')}</div></div></section>`;
  }).join('');
  return `${S.over ? endPanel() : ''}${fr}<div class="grid"><section class="panel"><h3>最近の出来事</h3><ul class="news">${S.news.slice(0, 60).map(x => `<li class="${x.k}"><time>${dt(x.w)}</time>${esc(x.x)}</li>`).join('')}</ul></section>
  <section class="panel"><h3>先週の損害</h3>${last ? `<div class="big4"><div><b class="bad">${n(last.kia)}</b>戦死</div><div><b>${n(last.wia)}</b>戦傷</div><div><b>${n(last.mia)}</b>行方不明</div><div><b>${n(last.sick)}</b>戦病</div></div><p class="sub">病院で死亡${n(last.dow + last.dsick)}、除隊${n(last.dis)}、復帰${n(last.ret)}、補充${n(last.recv)}</p><div class="sec">${causeBars(last.c)}</div>` : '<p class="sub">1週進めると、ここに損害の内訳が出る。</p>'}</section></div>`;
}
function dvCard(d, F) {
  const [a, b, h] = divStr(d), nx = E.path(S, d.th)[F.idx + 1], open = Object.keys(S.fronts).filter(k => S.fronts[k].status === 'open');
  if (d.transit) return `<div class="dv"><h3>${esc(d.name)}</h3><p class="sub">移動中。到着まで${d.transit}週</p><div class="syms">${E.divBns(S, d).map(b => sym(b)).join('')}</div></div>`;
  return `<div class="dv"><h3><button class="lnk" data-a="go|oob|${d.id}">${esc(d.name)}</button></h3><p class="sub num">現員${n(a)}／定員${n(b)}（${Math.round(a / b * 100)}%）、入院${n(h)}</p><div class="syms">${E.divBns(S, d).map(b => sym(b)).join('')}</div>
  <div class="two"><label>作戦命令<select id="o-${d.id}" data-c="order|${d.id}">${Object.entries(D.ORDERS).map(([k, o]) => opt(k, o.n, d.order === k, (k === 'para' && !E.canPara(S, d)) || (k === 'land' && !(nx && nx[1] === 'beach')))).join('')}</select></label>
  <label>主攻の連隊<select id="m-${d.id}" data-c="main|${d.id}">${d.regs.map(r => opt(r.id, r.name, d.main === r.id)).join('')}</select></label>
  <label>補充<select id="r-${d.id}" data-c="repl|${d.id}">${opt(2, '優先', d.repl === 2)}${opt(1, '通常', d.repl === 1)}${opt(0, '止める', d.repl === 0)}</select></label>
  <label>戦線<select id="t-${d.id}" data-c="move|${d.id}">${(open.includes(d.th) ? open : [d.th, ...open]).map(k => opt(k, D.THEATERS[k].n, k === d.th)).join('')}</select></label></div><p class="sub" style="margin-top:6px">${D.ORDERS[d.order].d}</p></div>`;
}
function endPanel() {
  const t = E.totals(S), f = Object.values(S.fronts); return `<section class="panel"><h2>${S.over === 'won' ? '全戦線を制圧した' : S.over === 'lost' ? '全戦線を失った' : '戦争が終わった'}</h2><p>${dt(S.week)}。戦死・戦傷死${n(t.kia + t.dow)}、戦病死${n(t.dsick)}、行方不明${n(t.mia)}。</p><p>敵の損害は、戦闘詳報の推定では${n(f.reduce((a, x) => a + x.lossEst, 0))}名。戦後の調査で分かった実数は${n(f.reduce((a, x) => a + x.lossTrue, 0))}名だった。</p><p class="row" style="margin-top:10px"><button data-a="go|stat">最終の記録を見る</button><button data-a="new">新しく始める</button></p></section>`;
}

/* 編制 */
let oobSel = '';
const mkTypes = () => Object.keys(D.TYPES).filter(k => !D.TYPES[k].school && !(N().no || []).includes(k));
const trainable = () => new Set(Object.values(E.schoolsOf(S)).flatMap(x => x.trains || []));
function vOob() {
  const d = S.divs.find(x => x.id === oobSel) || S.divs[0]; if (!d) return '<section class="panel"><h2>師団がない</h2>' + newDiv() + '</section>'; oobSel = d.id; const [a, b, h] = divStr(d);
  return `<section class="panel"><div class="row"><h2>編制表</h2><span class="sp"></span><span class="num">編成枠 <b>${E.capUsed(S)}</b>／${E.capMax(S)}</span></div><div class="row" style="margin-top:10px">${S.divs.map(x => `<button data-a="go|oob|${x.id}" ${x === d ? 'class="go"' : ''}>${esc(x.name)}</button>`).join('')}</div></section>
  <section class="panel"><div class="row"><h2>${esc(d.name)}</h2><button data-a="ren|div|${d.id}">改称</button></div><p class="sub num">${D.THEATERS[d.th].n}、${E.divBns(S, d).length}個大隊、現員${n(a)}／定員${n(b)}、入院${n(h)}</p>
  <div class="oob sec">${d.regs.map(r => `<div class="reg"><div class="row"><h3>${esc(r.name)}${d.main === r.id ? '（主攻）' : ''}</h3><button class="lnk" data-a="ren|reg|${r.id}">改称</button><span class="sp"></span><select id="ab-${r.id}" aria-label="増やす兵種">${mkTypes().map(k => opt(k, `${tn(k)}（枠${D.TYPES[k].cap}）`, k === S.bns[r.bns[0]].type)).join('')}</select><button data-a="addbn|${d.id}|${r.id}">大隊を新設</button></div>
  <div class="bns">${r.bns.map(i => { const b = S.bns[i]; return `<button class="bn" data-a="unit|${b.id}">${sym(b, 1)}<b>${esc(E.bnShort(b))}</b><span>${esc(tn(b.type))}${b.away ? '（入校中）' : ''}</span><span class="num" style="grid-column:1/-1">${n(b.str)}／${n(b.auth)}　練度${Math.round(b.exp)}　士気${Math.round(b.mor)}</span><span class="sub" style="grid-column:1/-1">${esc(b.cmd.r)} ${esc(b.cmd.n)}</span></button>`; }).join('')}</div></div>`).join('')}</div>
  <div class="sec row"><input id="rn" placeholder="新しい連隊の名前" aria-label="新しい連隊の名前" maxlength="24"><select id="rt" aria-label="兵種">${mkTypes().map(k => opt(k, tn(k))).join('')}</select><select id="rc" aria-label="大隊数">${[1, 2, 3, 4].map(i => opt(i, i + '個大隊', i === 3)).join('')}</select><button data-a="addreg|${d.id}">連隊を新設</button></div></section>
  <section class="panel"><h3>師団を新設</h3><p class="sub">新しい部隊は0名から始まり、補充兵で埋まる。</p>${newDiv()}</section>
  <section class="panel"><h3>兵種の一覧</h3><div class="scroll"><table><thead><tr><th>兵種</th><th>攻撃</th><th>防御</th><th>枠</th><th>編成</th><th style="text-align:left">特徴</th></tr></thead><tbody>${Object.entries(D.TYPES).filter(([k, t]) => !(N().no || []).includes(k) && (!t.school || trainable().has(k))).map(([k, t]) => `<tr><td>${esc(tn(k))}</td><td>${t.atk.toFixed(2)}</td><td>${t.def.toFixed(2)}</td><td>${t.cap}</td><td>${t.school ? '入校' : '新設'}</td><td style="text-align:left">${t.d}</td></tr>`).join('')}</tbody></table></div></section>`;
}
const newDiv = () => `<div class="row" style="margin-top:8px"><input id="dn" placeholder="師団の名前" aria-label="師団の名前" maxlength="24"><select id="dt" aria-label="型">${opt('inf', '歩兵師団')}${opt('mot', '自動車化師団')}${opt('arm', '機甲師団')}${opt('brig', '独立旅団')}</select><select id="dth" aria-label="戦線">${Object.keys(S.fronts).filter(k => S.fronts[k].status === 'open').map(k => opt(k, D.THEATERS[k].n)).join('')}</select><button data-a="adddiv">新設</button></div>`;

/* 兵学校 */
function vSch() {
  const el = Object.values(S.bns).filter(b => { if (b.dead || b.away) return 0; const w = E.whereBn(S, b.id); return w.d.order === 'rest' && !w.d.transit && ['inf', 'mot', 'cav', 'mg', 'asi', 'tank'].includes(b.type) && b.str >= b.auth * .5; });
  return `<section class="panel"><div class="row"><h2>兵学校</h2><span class="sp"></span><span class="num">教育予算 <b>${Math.floor(S.edu)}</b></span></div><p>師団を「後方で休養」にすると、歩兵系の大隊を入校させられる。修了すると専門兵種になり、期が部隊史に残る。</p></section><div class="grid">${Object.entries(E.schoolsOf(S)).map(([k, s]) => {
    const c = S.schools[k], lv = c ? c.lv : 0, cs = S.courses.filter(x => x.school === k);
    return `<section class="panel"><h3>${s.n}</h3><p class="sub">${s.d}</p><p class="num">${lv ? `${lv}級${s.trains ? `、同時に${lv}個大隊、教育${D.COURSE_WEEKS[lv]}週、これまで${c.cls}期` : ''}` : '未開設'}</p>${cs.map(x => `<p class="own">${esc(E.bnName(S, S.bns[x.bn]))}：${esc(tn(x.to))}課程、残り${x.left}週</p>`).join('')}
    ${lv && s.trains ? `<div class="two"><label>大隊<select id="sb-${k}">${el.length ? el.map(b => opt(b.id, `${E.bnName(S, b)}（${tn(b.type)}）`)).join('') : opt('', '入校できる大隊がない')}</select></label><label>課程<select id="st-${k}">${s.trains.map(t => opt(t, tn(t))).join('')}</select></label></div><p style="margin-top:8px"><button data-a="enroll|${k}" ${el.length ? '' : 'disabled'}>入校させる</button></p>` : ''}
    ${lv < 3 ? `<p style="margin-top:8px"><button data-a="build|${k}" ${S.edu < D.SCHOOL_COST[lv] ? 'disabled' : ''}>${lv ? `${lv + 1}級へ拡張` : '開設'}（予算${D.SCHOOL_COST[lv]}）</button></p>` : ''}</section>`; }).join('')}</div>`;
}

/* 国会 */
const PC = { f: '#1c4c9c', k: '#a8322a', m: '#8a5a9e', r: '#1f7f86', z: '#a87414', c: '#5b5a48', l: '#77745f', i: '#8d8a78' };
function vPol() {
  const p = S.pol, L = D.POL.lv, x = L[p.lv];
  const bar = (h, t) => { const e = Object.entries(p.seats).filter(([, v]) => v[h][0] + v[h][1]); return `<h3>${t}</h3><div class="seats">${e.map(([k, v]) => { const m = v[h][0] + v[h][1]; return `<i style="flex:${m};background:${PC[k]}" title="${D.POL.parties[k].n} ${m}">${m > 30 ? m : ''}</i>`; }).join('')}</div><p class="sub num">${e.map(([k, v]) => `<span style="color:${PC[k]}">■</span> ${D.POL.parties[k].n}${v[h][0] + v[h][1]}${v[h][1] ? `（抽選${v[h][1]}）` : ''}`).join('　')}</p>`; };
  return `<section class="panel"><h2>国会と動員</h2><div class="big4"><div><b class="${p.sup < 30 ? 'bad' : ''}">${Math.round(p.sup)}%</b>支持率</div><div><b>${x.k}</b>${x.n}</div><div><b>${Math.floor(S.edu)}</b>予算</div><div><b>${n(p.hid)}</b>未公表の死者・行方不明</div></div><p>議案は上院と下院の両方で過半数が要る。抽選議員倶楽部の票は支持率にほぼ連動する。支持率が12%を切ると内閣は総辞職する。</p><div class="sec">${bar('up', '上院 550議席')}</div><div class="sec">${bar('lo', '下院 706議席')}</div><p class="sub">次の下院選挙は${dt(p.elect)}。このとき抽選議員も入れ替わる。</p></section>
  <div class="grid"><section class="panel"><h3>議案</h3>${Object.entries(D.POL.bills).map(([k, b]) => { const e = E.billBlock(S, k), nx = L[p.lv + 1], r = S.week - p.royal < 52; return `<div style="padding:10px 0;border-bottom:1px solid var(--line)"><b>${b.n}</b><p class="sub">${k === 'mob' ? (nx ? `${nx.k} ${nx.n}へ。毎週の補充兵が約${n(x.pool)}名から${n(nx.pool)}名に、編成枠が${nx.cap - x.cap}増える。補充兵の練度と支持率は下がる` : '最上位') : b.d}</p><div class="row"><button data-a="bill|${k}" ${e ? 'disabled' : ''}>国会に提出</button><button data-a="royal|${k}" ${e || r ? 'disabled' : ''}>国王の勅命</button>${e ? `<span class="sub">${e}</span>` : ''}</div></div>`; }).join('')}<p style="margin-top:10px"><button data-a="demob" ${p.lv ? '' : 'disabled'}>事態対応レベルを下げる</button></p><p class="sub">勅命は国会を通さずに実施できる。52週に1回だけで、支持率が9下がる。${S.week - p.royal < 52 ? `次は${dt(p.royal + 52)}以降。` : ''}</p></section>
  <section class="panel"><h3>戦死者の公表</h3><div class="row">${Object.entries(D.POL.pub).map(([k, v]) => `<button data-a="pub|${k}" class="${p.pub === k ? 'go' : ''}" ${p.lock > S.week && k !== p.pub ? 'disabled' : ''}>${v.n}</button>`).join('')}</div><p style="margin-top:8px">${D.POL.pub[p.pub].d}。</p>${p.lock > S.week ? `<p class="bad">国務監査委員会の報告を受け、${dt(p.lock)}まで変更できない。</p>` : ''}<h3 class="sec">採決の記録</h3><ul class="log">${p.votes.map(v => `<li><time>${dt(v.w)}</time><span>${esc(v.n)}：${v.royal ? '勅命で実施' : `${v.ok ? '可決' : '否決'}（上院${v.h.up.y}/${v.h.up.t}、下院${v.h.lo.y}/${v.h.lo.t}）<br><span class="sub">${Object.entries(v.h.lo.by).map(([k, [y, t]]) => `${D.POL.parties[k].n}${y}/${t}`).join('、')}（下院）</span>`}</span></li>`).join('') || '<li><span>まだない</span></li>'}</ul></section></div>`;
}

/* 戦闘詳報 */
function vRep() {
  const bs = S.battles.slice().reverse(); if (!bs.length) return '<section class="panel"><h2>戦闘詳報</h2><p>まだ戦いがない。司令部で師団に「攻撃」を命じて1週進めると、最初の詳報ができる。</p></section>';
  const B = S.battles.find(b => b.id === selB) || bs[0]; selB = B.id; const s = E.sumPart(B), tot = s.kia + s.wia + s.mia, c = {}, k = {};
  for (const p of Object.values(B.part)) { for (const x in p.c) c[x] = (c[x] || 0) + p.c[x]; for (const x in p.k) k[x] = (k[x] || 0) + p.k[x]; }
  const all = {}; for (const x in c) if (D.CAUSES[x].k === 'w') all[x] = c[x]; const sk = {}; for (const x in c) if (D.CAUSES[x].k === 's') sk[x] = c[x]; for (const x in k) all[x] = (all[x] || 0) + k[x];
  const G = {}; for (const [i, p] of Object.entries(B.part)) ((G[p.d] = G[p.d] || {})[p.r] = G[p.d][p.r] || []).push([i, p]);
  const add = l => l.reduce((a, [, p]) => { for (const q of ['st', 'kia', 'wia', 'mia', 'sick']) a[q] += p[q]; return a; }, { st: 0, kia: 0, wia: 0, mia: 0, sick: 0 });
  const tr = (nm, p, cls, i) => `<tr class="${cls}"><td>${i ? `<button class="lnk" data-a="unit|${i}">${esc(nm)}</button>` : esc(nm)}</td><td>${n(p.st)}</td><td>${n(p.kia)}</td><td>${n(p.wia)}</td><td>${n(p.mia)}</td><td>${n(p.sick)}</td><td>${pc(p.kia + p.wia + p.mia, p.st)}</td></tr>`;
  const wst = Object.values(B.part).filter(p => p.st > 50).sort((a, b) => (b.kia + b.wia + b.mia) / b.st - (a.kia + a.wia + a.mia) / a.st)[0], top = Object.entries(all).sort((a, b) => b[1] - a[1])[0], ts = Object.entries(sk).sort((a, b) => b[1] - a[1])[0];
  const wk = (B.end === null ? S.week : B.end) - B.start + (B.end === null ? 1 : 0);
  const txt = `${B.kind === 'atk' ? `${B.place}を攻撃した` : `${B.place}で敵の攻勢を受けた`}戦い。期間は${Math.max(1, wk)}週。` + (tot ? `死傷と行方不明は${n(tot)}名で、参加人員の${pc(tot, s.st)}にあたる。` : '') + (wst && tot ? `最も損害の割合が大きかったのは${wst.r} ${wst.n}で、${n(wst.st)}名のうち${n(wst.kia + wst.wia + wst.mia)}名を失った。` : '') + (top ? `死傷の原因は${D.CAUSES[top[0]].n}が最も多い。` : '') + (ts ? `戦病では${D.CAUSES[ts[0]].n}が${n(ts[1])}名と目立つ。` : '');
  const mx = Math.max(1, ...B.wk.map(x => x.l));
  return `<div class="rep"><div class="list">${bs.map(b => { const q = E.sumPart(b); return `<button data-a="rep|${b.id}" aria-current="${b === B}"><b>${esc(b.name)}</b><br><span class="sub num">${b.end === null ? '継続中' : E.RES[b.res]}、戦死${n(q.kia)}</span></button>`; }).join('')}</div>
  <article class="panel"><p class="sub">${D.THEATERS[B.th].n}、${dt(B.start)}から${B.end === null ? '継続中' : dt(B.end)}</p><h2>${esc(B.name)}　${B.end === null ? '継続中' : E.RES[B.res]}</h2><p style="margin-top:8px">${esc(txt)}</p>
  <div class="big4"><div><b class="bad">${n(s.kia)}</b>戦死</div><div><b>${n(s.wia)}</b>戦傷</div><div><b>${n(s.mia)}</b>行方不明</div><div><b>${n(s.sick)}</b>戦病</div><div><b>${n(B.foeEst)}</b>敵の損害（推定）</div></div>
  <div class="sec"><h3>大隊ごとの損害</h3><div class="scroll"><table><thead><tr><th>部隊</th><th>参加</th><th>戦死</th><th>戦傷</th><th>不明</th><th>戦病</th><th>損耗率</th></tr></thead><tbody>${Object.entries(G).map(([d, R]) => tr(d, add(Object.values(R).flat()), 'grp') + Object.entries(R).map(([r, l]) => l.map(([i, p]) => tr(p.n.includes('大隊') && !/^第\d+大隊$/.test(p.n) ? p.n : `${r} ${p.n}`, p, '', i)).join('')).join('')).join('')}</tbody></table></div><p class="sub">損耗率は戦死、戦傷、行方不明の合計。戦傷がもとで後日亡くなった人は、部隊史の「戦傷死」に入る。</p></div>
  <div class="grid"><div class="sec"><h3>死傷の原因</h3>${causeBars(all, k)}</div><div class="sec"><h3>戦病の内訳</h3>${causeBars(sk)}</div></div>
  <div class="grid"><div class="sec"><h3>週ごとの死傷者</h3><div class="cz">${B.wk.map(x => `<span>${dt(x.w)}</span><div class="bar"><i class="f" style="width:${x.l / mx * 100}%"></i></div><span>${n(x.l)}</span>`).join('')}</div></div><div class="sec"><h3>特記事項</h3><ul class="log">${B.notes.map(x => `<li><time>${dt(x.w)}</time><span>${esc(x.x)}</span></li>`).join('') || '<li><span>なし</span></li>'}</ul></div></div>
  <p class="sec"><button data-a="csvb|${B.id}">この詳報をCSVで書き出す</button></p></article></div>`;
}

/* 傷病統計 */
function vStat() {
  const t = E.totals(S), all = Object.entries(t.c).sort((a, b) => b[1].n + b[1].k - a[1].n - a[1].k), dead = t.kia + t.dow + t.dsick;
  const bs = Object.values(S.bns).sort((a, b) => (b.t.kia + b.t.dow) - (a.t.kia + a.t.dow)).slice(0, 12);
  const mx = Math.max(1, ...S.hist.map(h => h.kia + h.wia + h.mia)), hh = S.hist.slice(-104), sm = Math.max(1, ...hh.map(h => h.sick));
  return `<section class="panel"><h2>${dead ? `これまでに${n(dead)}名が亡くなった` : 'まだ死者はいない'}</h2><div class="big4"><div><b class="bad">${n(t.kia)}</b>戦死</div><div><b>${n(t.dow)}</b>戦傷死</div><div><b>${n(t.dsick)}</b>戦病死</div><div><b>${n(t.mia)}</b>行方不明</div><div><b>${n(t.wia)}</b>戦傷（延べ）</div><div><b>${n(t.sick)}</b>戦病（延べ）</div><div><b>${n(t.dis)}</b>傷病除隊</div><div><b>${n(t.hosp)}</b>入院中</div></div>
  ${hh.length > 1 ? `<h3>週ごとの死傷者（赤）と戦病者（青）</h3><svg viewBox="0 0 ${hh.length * 6} 120" preserveAspectRatio="none" style="width:100%;height:150px;display:block" role="img" aria-label="週ごとの損害">${hh.map((h, i) => { const a = (h.kia + h.wia + h.mia) / Math.max(mx, sm) * 116, b = h.sick / Math.max(mx, sm) * 116; return `<rect x="${i * 6}" y="${120 - a}" width="2.6" height="${a}" fill="var(--foe)"/><rect x="${i * 6 + 2.8}" y="${120 - b}" width="2.6" height="${b}" fill="var(--own)"/>`; }).join('')}</svg><p class="row sub"><span>${dt(hh[0].w)}</span><span class="sp"></span><span>最大${n(Math.max(mx, sm))}名／週</span><span class="sp"></span><span>${dt(hh[hh.length - 1].w)}</span></p>` : ''}</section>
  <section class="panel"><h3>原因ごとの行方</h3><div class="scroll"><table><thead><tr><th>原因</th><th>その場で戦死</th><th>入院（延べ）</th><th>病院で死亡</th><th>復帰</th><th>除隊</th><th>入院中</th><th>入院者の死亡率</th></tr></thead><tbody>${all.map(([c, x]) => `<tr><td>${D.CAUSES[c].n}</td><td>${n(x.k)}</td><td>${n(x.n)}</td><td>${n(x.d)}</td><td>${n(x.r)}</td><td>${n(x.x)}</td><td>${n(x.n - x.d - x.r - x.x)}</td><td>${pc(x.d, x.n)}</td></tr>`).join('') || '<tr><td>記録なし</td></tr>'}</tbody></table></div></section>
  <section class="panel"><h3>戦死・戦傷死の多い大隊</h3><div class="scroll"><table><thead><tr><th>大隊</th><th>戦死</th><th>戦傷死</th><th>戦病死</th><th>不明</th><th>累計配属</th></tr></thead><tbody>${bs.map(b => `<tr><td><button class="lnk" data-a="unit|${b.id}">${esc(E.bnName(S, b))}</button></td><td>${n(b.t.kia)}</td><td>${n(b.t.dow)}</td><td>${n(b.t.dsick)}</td><td>${n(b.t.mia)}</td><td>${n(b.t.recv + b.t.tin)}</td></tr>`).join('')}</tbody></table></div><p style="margin-top:12px"><button data-a="csvu">全大隊の記録をCSVで書き出す</button></p></section>`;
}
/* 部隊史 */
function vHist() {
  const l = Object.values(S.bns).filter(b => filt === 'dead' ? b.dead : filt === 'hon' ? b.hon.length : !b.dead);
  return `<section class="panel"><h2>部隊史</h2><div class="row" style="margin:10px 0">${[['live', '現存'], ['hon', '栄誉のある大隊'], ['dead', '解隊・統合']].map(([k, t]) => `<button data-a="filt|${k}" class="${filt === k ? 'go' : ''}">${t}</button>`).join('')}</div><div class="scroll"><table><thead><tr><th>大隊</th><th>兵種</th><th>戦い</th><th>栄誉</th><th>戦死</th><th>大隊長</th></tr></thead><tbody>${l.map(b => `<tr><td><button class="lnk" data-a="unit|${b.id}">${esc(E.bnName(S, b))}</button></td><td>${esc(tn(b.type))}</td><td>${b.bt.length}</td><td>${b.hon.length || ''}</td><td>${n(b.t.kia)}</td><td>${b.dead ? '' : esc(b.cmd.n) + `（${b.old.length + 1}代目）`}</td></tr>`).join('') || '<tr><td>該当なし</td></tr>'}</tbody></table></div></section>`;
}
function unit(i) {
  const b = S.bns[i]; if (!b) return; selU = i; const w = E.whereBn(S, i), t = b.t, mates = w ? w.d.regs.flatMap(r => r.bns).filter(x => x !== i && S.bns[x].type === b.type) : [], hb = {}; for (const c in t.c) if (t.c[c].n) hb[c] = t.c[c].n;
  $('dlg').innerHTML = `<div class="row"><h2>${esc(E.bnName(S, b))}</h2><span class="sp"></span><button data-a="close">閉じる</button></div><p class="sub">${w ? esc(w.d.name) + '、' : `${dt(b.deadW)}に消滅。`}${esc(tn(b.type))}。${dt(b.raised)}から記録</p>
  ${b.dead ? '' : `<p class="num">現員${n(b.str)}／定員${n(b.auth)}、入院${n(E.hospN(b))}、練度${Math.round(b.exp)}、士気${Math.round(b.mor)}</p>`}
  ${b.hon.map(h => `<p><b>${esc(h.n)}</b>（${esc(h.b)}）</p>`).join('')}
  <div class="big4"><div><b class="bad">${n(t.kia)}</b>戦死</div><div><b>${n(t.dow)}</b>戦傷死</div><div><b>${n(t.dsick)}</b>戦病死</div><div><b>${n(t.mia)}</b>行方不明</div><div><b>${n(t.wia)}</b>戦傷</div><div><b>${n(t.sick)}</b>戦病</div></div>
  ${w ? `<div class="row"><button data-a="ren|bn|${i}">改称</button>${mates.length ? `<select id="mg" aria-label="統合する相手">${mates.map(x => opt(x, E.bnName(S, S.bns[x]))).join('')}</select><button data-a="merge|${i}">相手を編入して統合</button>` : ''}</div><div class="row" style="margin-top:8px"><select id="tr" aria-label="転属先">${S.divs.filter(d => d.th === w.d.th).flatMap(d => d.regs.filter(r => r !== w.r).map(r => opt(r.id, `${d.name} ${r.name}`))).join('')}</select><button data-a="trans|${i}">転属</button><button data-a="disband|${i}">${arm === 'disband' + i ? 'もう一度押すと解隊' : '解隊'}</button></div>` : ''}
  <div class="sec"><h3>傷病の内訳</h3>${causeBars(hb)}</div>
  <div class="sec"><h3>歴代の大隊長</h3><ul class="log">${b.old.map((c, k) => `<li><time>${k + 1}代</time><span>${esc(c.r)} ${esc(c.n)}${c.g ? `（士官大学校第${c.g}期）` : ''}<br><span class="sub">${dt(c.from)}から${dt(c.to)}、${esc(c.fate)}</span></span></li>`).join('')}${b.dead ? '' : `<li><time>${b.old.length + 1}代</time><span>${esc(b.cmd.r)} ${esc(b.cmd.n)}${b.cmd.g ? `（士官大学校第${b.cmd.g}期）` : ''}、能力${b.cmd.s}／5<br><span class="sub">${dt(b.cmd.from)}から</span></span></li>`}</ul></div>
  <div class="sec"><h3>戦歴</h3><ul class="log">${b.log.slice().reverse().map(x => `<li><time>${dt(x.w)}</time><span>${esc(x.x)}</span></li>`).join('')}</ul></div>`;
  if (!$('dlg').open) $('dlg').showModal();
}

/* 記録の保存と開始 */
const vFile = () => `<section class="panel"><h2>セーブ</h2><p>1手ごとに、このブラウザへ自動で保存される。別の端末や手元のファイル版に移すときは書き出して読み込む。</p><p class="row" style="margin-top:12px"><button data-a="exp">セーブを書き出す</button><label class="row">読み込む<input type="file" id="imp" accept=".json"></label><button data-a="new">${arm === 'new' ? 'もう一度押すと最初に戻る' : '新しく始める'}</button></p><p class="sub" style="margin-top:12px">バージョン${D.VERSION}</p></section>`;
function start() {
  $('hd').hidden = true; const sky = `<svg viewBox="0 0 900 250" role="img" aria-label="夜明けの前線と兵科記号"><rect width="900" height="250" fill="#d9a94a"/><circle cx="640" cy="150" r="62" fill="#f6e2a0"/><path d="M0 150l90-60 70 44 120-94 110 88 90-50 130 74 110-62 180 70v90H0z" fill="#8d7a45"/><path d="M0 190q150-46 320-14t330-8 250 8v74H0z" fill="#5d6138"/><path d="M0 218q200-30 420-6t480-10v48H0z" fill="#2c3323"/>${[[120, 0], [168, 0], [216, 0], [144, 1], [192, 1], [300, 0], [348, 0]].map(([x, r]) => `<g transform="translate(${x} ${150 + r * 32})"><rect width="40" height="26" fill="#e6edf8" stroke="#1c4c9c" stroke-width="3"/><path d="M0 0l40 26M40 0L0 26" stroke="#1c4c9c" stroke-width="2"/><path d="M16-9v7M24-9v7" stroke="#1c4c9c" stroke-width="3"/></g>`).join('')}${[[560, 0], [608, 0], [656, 0], [584, 1], [632, 1]].map(([x, r]) => `<g transform="translate(${x} ${150 + r * 32})"><rect width="40" height="26" fill="#f8dcd6" stroke="#b8241a" stroke-width="3"/><path d="M0 0l40 26M40 0L0 26" stroke="#b8241a" stroke-width="2"/></g>`).join('')}<path d="M470 126q-14 26 0 52t0 60" fill="none" stroke="#20231a" stroke-width="7" stroke-dasharray="14 7"/></svg>`;
  $('main').innerHTML = `<section class="start">${sky}<div><h2>戦史編纂室</h2><p>602AIY、惑星プリューラ。バーラウル王国の第一即応軍団とコンパティエンテ旅団を率いて、内戦に介入する。戦いのたびに、大隊ごとの戦死、戦傷、病気、大隊長の交代が記録に残る。</p><div class="row"><button class="go" data-a="begin|bl">バーラウル王国で始める</button></div><p class="sub" style="color:#d5d0b8;margin:22px 0 8px">史実の国でも遊べる（国会なし。戦いの展開は架空）</p><div class="row">${Object.entries(D.NATIONS).filter(([k]) => k !== 'bl').map(([k, x]) => `<button data-a="begin|${k}">${x.n}</button>`).join('')}</div></div></section>`;
}

const VIEWS = [['hq', '司令部', vHq], ['oob', '編制', vOob], ['sch', '兵学校', vSch], ['pol', '国会', vPol], ['rep', '戦闘詳報', vRep], ['stat', '傷病統計', vStat], ['hist', '部隊史', vHist], ['file', 'セーブ', vFile]];
function draw(top) {
  if (!S) return start(); const t = E.totals(S), y = scrollY; $('hd').hidden = false; $('nat').textContent = `${N().n}軍`; $('date').textContent = E.jdate(E.today(S));
  $('facts').innerHTML = `<span>第<b>${S.week}</b>週</span><span>現員<b>${n(t.str)}</b></span><span>入院<b>${n(t.hosp)}</b></span><span>死者<b>${n(t.kia + t.dow + t.dsick)}</b></span><span>補充兵の待機<b>${n(S.pool)}</b></span>${S.pol ? `<span>支持率<b>${Math.round(S.pol.sup)}%</b></span>` : ''}`;
  if (view === 'pol' && !S.pol) view = 'hq';
  $('nav').innerHTML = VIEWS.filter(v => v[0] !== 'pol' || S.pol).map(v => `<button data-a="go|${v[0]}" aria-current="${v[0] === view}">${v[1]}</button>`).join('');
  document.querySelectorAll('header [data-a^=step]').forEach(b => b.disabled = !!S.over);
  $('main').innerHTML = VIEWS.find(v => v[0] === view)[2](); scrollTo(0, top ? 0 : y);
}
function csv(rows) { return '\ufeff' + rows.map(r => r.map(x => { x = String(x); if (/^[=+@-]/.test(x) && isNaN(x)) x = "'" + x; return /[",\n]/.test(x) ? '"' + x.replace(/"/g, '""') + '"' : x; }).join(',')).join('\r\n'); }
function done(e) { if (e) { toast(e); return false; } save(); draw(); return true; }
function twice(k, f) { if (arm === k) { arm = ''; f(); return; } arm = k; clearTimeout(armT); armT = setTimeout(() => { arm = ''; }, 5000); if ($('dlg').open) unit(selU); else draw(); }
const val = i => $(i) ? $(i).value : '';
function act(a, el) {
  const [k, x, y] = a.split('|'), O = E.ops;
  if (k === 'begin') { S = E.create(x, Date.now() % 2147483647); view = 'hq'; save(); return draw(1); }
  if (k === 'step') { const w0 = S.week; for (let i = 0; i < +x && !S.over; i++) { E.step(S); if (S.stop && +x > 1) break; } save(); draw(); if (+x > 1 && S.week - w0 < +x && !S.over) toast('大きな出来事があったので止めた'); return; }
  if (k === 'go') { view = x; if (x === 'oob' && y) oobSel = y; return draw(1); }
  if (k === 'rep') { selB = x; const s = view === 'rep'; view = 'rep'; return draw(!s || innerWidth < 900); }
  if (k === 'unit') return unit(x); if (k === 'close') return $('dlg').close(); if (k === 'filt') { filt = x; return draw(); }
  if (k === 'addbn') return done(O.addBn(S, x, y, val('ab-' + y))); if (k === 'addreg') return done(O.addReg(S, x, val('rn').trim(), val('rt'), +val('rc')));
  if (k === 'adddiv') return done(O.addDiv(S, val('dn').trim(), val('dth'), val('dt')));
  if (k === 'build') return done(O.build(S, x)); if (k === 'enroll') return done(O.enroll(S, x, val('sb-' + x), val('st-' + x)));
  if (k === 'bill') { if (done(O.bill(S, x))) toast(`${S.pol.votes[0].n}：${S.pol.votes[0].ok ? '可決' : '否決'}`); return; } if (k === 'royal') return done(O.royal(S, x)); if (k === 'demob') return done(O.demob(S)); if (k === 'pub') return done(O.pub(S, x));
  if (k === 'merge') { if (done(O.merge(S, x, val('mg')))) unit(x); return; } if (k === 'trans') { if (done(O.transfer(S, x, val('tr')))) unit(x); return; }
  if (k === 'disband') return twice('disband' + x, () => { if (done(O.disband(S, x))) unit(x); });
  if (k === 'new') { if (S.over) { S = null; return start(); } return twice('new', () => { S = null; start(); }); }
  if (k === 'ren') { const cur = x === 'bn' ? E.bnName(S, S.bns[y]) : x === 'div' ? S.divs.find(d => d.id === y).name : S.divs.flatMap(d => d.regs).find(r => r.id === y).name; const p = el.parentElement; el.outerHTML = `<input id="nm" value="${esc(cur)}" maxlength="24" aria-label="新しい名前"><button data-a="renok|${x}|${y}">決定</button>`; $('nm').focus(); return p; }
  if (k === 'renok') { if (done(O.rename(S, x, y, val('nm'))) && x === 'bn') unit(y); return; }
  if (k === 'exp') return give('senki-save.json', JSON.stringify(S));
  if (k === 'csvb') { const B = S.battles.find(b => b.id === x), cs = Object.keys(D.CAUSES); return give(B.name + '.csv', csv([['師団', '連隊', '大隊', '兵種', '参加', '戦死', '戦傷', '行方不明', '戦病', ...cs.map(c => D.CAUSES[c].n)], ...Object.values(B.part).map(p => [p.d, p.r, p.n, tn(p.ty), p.st, p.kia, p.wia, p.mia, p.sick, ...cs.map(c => p.c[c] || 0)])])); }
  if (k === 'csvu') { const cs = Object.keys(D.CAUSES); return give('大隊の記録.csv', csv([['大隊', '兵種', '現員', '定員', '入院', '戦死', '戦傷死', '戦病死', '行方不明', '戦傷', '戦病', '除隊', ...cs.map(c => D.CAUSES[c].n)], ...Object.values(S.bns).map(b => [E.bnName(S, b), tn(b.type), b.str, b.auth, E.hospN(b), b.t.kia, b.t.dow, b.t.dsick, b.t.mia, b.t.wia, b.t.sick, b.t.dis, ...cs.map(c => (b.t.c[c] || {}).n || 0)])])); }
}
document.addEventListener('click', e => { const t = e.target.closest('[data-a]'); if (t && !t.disabled) act(t.dataset.a, t); else if (e.target === $('dlg')) $('dlg').close(); });
document.addEventListener('change', e => {
  const c = e.target.dataset.c; if (c) { const [k, i] = c.split('|'), v = e.target.value, d = S.divs.find(x => x.id === i); let er; if (k === 'order') er = E.ops.order(S, i, v); if (k === 'main') d.main = v; if (k === 'repl') d.repl = +v; if (k === 'move') er = E.ops.move(S, i, v); if (er) toast(er); save(); draw(); }
  if (e.target.id === 'imp' && e.target.files[0]) e.target.files[0].text().then(t => { const x = JSON.parse(t); if (x.v !== 1 || !D.NATIONS[x.nation] || !Array.isArray(x.divs)) throw 0; S = x; save(); view = 'hq'; draw(1); toast('読み込んだ'); }).catch(() => toast('このファイルは読み込めない'));
});
const hot = window.claude && claude.hot, boot = d => { if (d && d.S) { S = d.S; view = d.view || 'hq'; } else S = load(); draw(); };
if (hot && hot.snapshot) hot.snapshot(() => ({ S, view }));
if (hot && hot.ready) hot.ready(boot); else boot(hot && hot.data);
}
