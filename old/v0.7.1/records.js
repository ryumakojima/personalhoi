/* 戦史の読み取り専用集計。旧版で不明な所属を推測しない。 */
(function (root) {
  const zero = () => ({ st: 0, kia: 0, wia: 0, mia: 0, sick: 0 });
  function entries(B) {
    const rows = [...Object.entries(B.part), ...(B.quiet || []).map(p => [p.bnId || '', p])];
    const unknown = (B.st0 || 0) - (B.quiet || []).reduce((s, p) => s + p.st, 0);
    if (unknown > 0) rows.push(['', { ...zero(), st: unknown, d: '旧版・所属未記録', r: '', n: '無損害参加者（集計のみ）', c: {}, k: {} }]);
    return rows;
  }
  const sum = rows => rows.reduce((a, [, p]) => { for (const k in a) a[k] += p[k]; return a; }, zero());
  function divisionBattles(S, id) {
    return S.battles.flatMap(B => {
      const rows = entries(B).filter(([, p]) => p.divId === id);
      return rows.length ? [[B, sum(rows)]] : [];
    });
  }
  function uncertainBattles(S, bns) {
    const ids = new Set(bns.flatMap(b => b.bt)), bIds = new Set(bns.map(b => b.id));
    return S.battles.filter(B => ids.has(B.id) && (entries(B).some(([i, p]) => bIds.has(i) && !p.divId) || (B.st0 || 0) > (B.quiet || []).reduce((s, p) => s + p.st, 0)));
  }
  function search(battles, query, province, names) {
    const words = query.normalize('NFKC').toLowerCase().trim().split(/\s+/).filter(Boolean);
    return battles.filter(B => (!province || B.p === province) && (!words.length || words.every(w => [B.name, names(B), ...entries(B).flatMap(([, p]) => [p.d, p.r, p.n]), ...B.foe.map(f => f.n), ...B.ally.map(f => f.n)].join(' ').normalize('NFKC').toLowerCase().includes(w))));
  }
  const R = { entries, sum, divisionBattles, uncertainBattles, search };
  root.RECORDS = R;
  if (typeof module !== 'undefined') module.exports = R;
})(typeof window !== 'undefined' ? window : globalThis);
