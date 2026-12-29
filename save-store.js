/* 保存の失敗と未保存を区別する。書き込みは順番に実行する。 */
(function (root) {
  const obj = x => x && typeof x === 'object' && !Array.isArray(x);
  function parse(text, E, D) {
    if (text == null) return null;
    const s = JSON.parse(text), bad = () => { throw Object.assign(new Error('セーブの形式または地図が一致しない'), { old: obj(s) && s.v === 3 && !!s.mapId && s.mapId !== E.MAP_ID }); };
    if (!obj(s) || s.v !== 3 || (s.mapId && s.mapId !== E.MAP_ID) || !Number.isSafeInteger(s.h) || s.h < 0 || !Number.isInteger(s.seed)) bad();
    if (!Array.isArray(s.ctl) || s.ctl.length !== E.NP + 1 || !s.ctl.every(o => Object.hasOwn(D.NATIONS,o))) bad();
    if (!['divs','bns','act','pol','schools','cnt','calm','wk','sent'].every(k => obj(s[k])) || !['armies','battles','news','hist','courses'].every(k => Array.isArray(s[k]))) bad();
    const province = p => Number.isInteger(p) && p >= 0 && p <= E.NP;
    for (const [id,d] of Object.entries(s.divs)) {
      if (!obj(d) || d.id !== id || !Object.hasOwn(D.NATIONS,d.o) || !province(d.p) || !Array.isArray(d.path)) bad();
      if (d.regs && (!Array.isArray(d.regs) || !d.regs.every(r => obj(r) && Array.isArray(r.bns) && r.bns.every(i => Object.hasOwn(s.bns,i))))) bad();
    }
    for (const [id,b] of Object.entries(s.bns)) if (!obj(b) || b.id !== id || !Object.hasOwn(D.TYPES,b.type) || !Array.isArray(b.bt) || !obj(b.t) || !obj(b.hosp)) bad();
    for (const B of s.battles) if (!obj(B) || !province(B.p) || !B.p || !obj(B.part) || !['foe','ally','days','notes'].every(k => Array.isArray(B[k])) || (B.quiet && !Array.isArray(B.quiet))) bad();
    if (s.daily && (!Array.isArray(s.daily.sup) || s.daily.sup.length !== 2 || ![...s.daily.sup,s.daily.vis].every(a => Array.isArray(a) && a.length === E.NP + 1 && a.every((x,i) => Number.isFinite(x) && (i === 0 || (x >= 0 && x <= 1)))) || !Number.isFinite(s.vp1))) bad();
    if (s.council !== undefined && !(root.COUNCIL || require("./council.js")).valid(s.council)) bad();
    if (s.chronicle !== undefined && (!Array.isArray(s.chronicle) || !Number.isSafeInteger(s.chronicleFrom) || s.chronicleFrom<0 || !s.chronicle.every(e=>obj(e)&&Number.isSafeInteger(e.h)&&typeof e.x==='string'))) bad();
    if (s.operations !== undefined) {
      if (!Array.isArray(s.operations)) bad();
      const ids = new Set();
      for (const o of s.operations) { if (!obj(o) || typeof o.id !== 'string' || ids.has(o.id) || !['name','armyId','armyName'].every(k=>typeof o[k]==='string') || !province(o.front) || !o.front || !province(o.goal) || !o.goal || !['planned','active','achieved','stopped','cancelled','ended'].includes(o.status) || !['created','planned'].every(k=>Number.isSafeInteger(o[k])&&o[k]>=0) || !['start','end'].every(k=>o[k]===null || Number.isSafeInteger(o[k])&&o[k]>=0) || !Number.isFinite(o.progress) || o.progress<0 || o.progress>100 || !Array.isArray(o.divs) || !o.divs.every(d=>obj(d)&&typeof d.id==='string'&&typeof d.name==='string')) bad(); ids.add(o.id); }
    }
    if (s.daily?.parent !== undefined && (!Array.isArray(s.daily.parent) || s.daily.parent.length!==2 || !s.daily.parent.every(a=>Array.isArray(a) && a.length===E.NP+1 && a.every(x=>Number.isInteger(x)&&x>=-1&&x<=E.NP)))) bad();
    return s;
  }
  function transaction(mode, fn) {
    return new Promise((resolve, reject) => {
      const r = indexedDB.open('senki', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('kv');
      r.onerror = () => reject(r.error);
      r.onblocked = () => reject(new Error('保存領域が開かれている'));
      r.onsuccess = () => {
        const db = r.result;
        try {
          const t = db.transaction('kv', mode), q = fn(t.objectStore('kv'));
          t.oncomplete = () => { db.close(); resolve(q.result); };
          t.onabort = t.onerror = () => { db.close(); reject(t.error || q.error || new Error('保存処理が中断された')); };
        } catch (e) { db.close(); reject(e); }
      };
    });
  }
  let queue = Promise.resolve();
  function write(text) { const p = queue.then(() => transaction('readwrite', s => s.put(text, 'save4'))); queue = p.catch(() => {}); return p; }
  const read = () => queue.then(() => transaction('readonly', s => s.get('save4')));
  /* 0.7.1までの地図の記録。読むだけで、書き換えない */
  const readOld = () => transaction('readonly', s => s.get('save3'));
  const Store = { parse, read, write, readOld };
  root.SAVE_STORE = Store;
  if (typeof module !== 'undefined') module.exports = Store;
})(typeof window !== 'undefined' ? window : globalThis);
