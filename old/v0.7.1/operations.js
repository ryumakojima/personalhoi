/* 作戦記録専用。命令・乱数・ゲームバランスには触れない。 */
(function(root) {
  const list = S => S.operations || [];
  const find = (S,id) => list(S).find(o => o.id === id);
  const pending = (S, aid) => list(S).find(o => o.armyId === aid && o.status === 'planned');
  const active = (S, aid) => list(S).find(o => o.armyId === aid && o.status === 'active');
  const labels = { planned:'計画中', active:'実行中', achieved:'目標解放', stopped:'中止', cancelled:'取消', ended:'終戦' };
  const snapshot = (S,a) => a.divs.map(id => S.divs[id]).filter(Boolean).map(d => ({id:d.id,name:d.name}));
  function plan(S,a,name,delay,P,side) {
    if (S.over) return '終戦後は作戦を作成できない';
    if (!a || !a.front || !a.goal || !P[a.goal] || side(S.ctl[a.goal]) !== 2) return '先に前線と敵の目標を設定する';
    if (a.exec || active(S,a.id)) return '実行中の攻勢を止めてから計画する';
    if (pending(S,a.id)) return '既存の計画を取り消してから新しく作成する';
    name = String(name || '').trim().slice(0,48);
    if (!name) return '作戦名を入力する';
    if (!Number.isInteger(delay) || delay < 0 || delay > 365) return '開始予定は0〜365日後';
    make(S,a,name,S.h+delay*24);
  }
  function make(S,a,name,planned) {
    const arr = S.operations ||= [];
    const o = {id:'op'+(arr.length+1),name,armyId:a.id,armyName:a.name,front:a.front,goal:a.goal,created:S.h,planned,start:null,end:null,status:'planned',divs:snapshot(S,a),progress:0};
    arr.push(o); return o;
  }
  function finish(o,status,h) { o.status=status; o.end=h; if(status==='achieved') o.progress=100; }
  function begin(S,a,P,side) {
    if (!a || !a.front || !a.goal || !P[a.goal] || S.over || side(S.ctl[a.goal]) !== 2) return;
    const old=active(S,a.id);
    if(old && old.goal===a.goal) return old;
    if(old) finish(old,'stopped',S.h);
    let o=pending(S,a.id);
    if(o && (o.goal!==a.goal || o.front!==a.front)) { finish(o,'cancelled',S.h); o=null; }
    if(!o) o=make(S,a,P[a.goal].n+'攻勢',S.h);
    o.start=S.h; o.status='active'; o.divs=snapshot(S,a); return o;
  }
  function sync(S,P,LM,side,progress=false) {
    if (!S.operations) return;
    for (const o of S.operations) {
      if (o.status==='planned') {
        const a=S.armies.find(a=>a.id===o.armyId);
        if(S.over || !a || a.goal!==o.goal || a.front!==o.front || side(S.ctl[o.goal])!==2) finish(o,'cancelled',S.h);
      } else if (o.status==='active') {
        const a=S.armies.find(a=>a.id===o.armyId);
        if(side(S.ctl[o.goal])===1) { finish(o,'achieved',S.h); continue; }
        if(S.over) { finish(o,'ended',S.h); continue; }
        if(!a || !a.exec || a.goal!==o.goal) { finish(o,'stopped',S.h); continue; }
        if(progress) {
          const g=P[o.goal], f=P[o.front], initial=Math.hypot(g.x-f.x,g.y-f.y);
          const ds=o.divs.map(d=>S.divs[d.id]).filter(d=>d && d.army===o.armyId && d.p && LM[d.p]===LM[o.goal]);
          if(initial>0 && ds.length) {
            const dist=Math.min(...ds.map(d=>Math.hypot(g.x-P[d.p].x,g.y-P[d.p].y)));
            o.progress=Math.max(o.progress,Math.min(99,Math.round(100*(1-dist/initial))));
          }
        }
      }
    }
  }
  function cancel(S,id) { const o=find(S,id); if(!o || o.status!=='planned') return '取消できる計画がない'; finish(o,'cancelled',S.h); }
  function rename(S,id,name) { const o=find(S,id); name=String(name||'').trim().slice(0,48); if(!o || !name) return '作戦名を入力する'; o.name=name; }
  function canStart(S,id) {
    const o=find(S,id), a=o && S.armies.find(a=>a.id===o.armyId);
    if(S.over || !o || o.status!=='planned' || !a || a.goal!==o.goal || a.front!==o.front || a.exec) return 'この計画は実行できない';
    if(S.h<o.planned) return '開始予定日になってから実行する';
    return '';
  }
  function attribution(S,d) {
    const o=active(S,d.army);
    return o && o.divs.some(q=>q.id===d.id) ? o.id : '';
  }
  const API={list,find,pending,active,labels,plan,begin,sync,cancel,rename,canStart,attribution};
  root.OPERATIONS=API;
  if(typeof module!=='undefined') module.exports=API;
})(typeof window!=='undefined'?window:globalThis);
