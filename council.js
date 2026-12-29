/* 国務会議。時間はゲーム内の時間数。既存セーブの敵は標準のまま。 */
(function(root) {
  const offices = [
    ['国防相', ['エルナ・バルト','補充兵の練度＋3'], ['レオ・クラン','組織率の回復量＋6%']],
    ['財務相', ['ミナ・オルス','週の歳入＋0.4'], ['テオ・ラント','予算配分案の賛成率＋6ポイント']],
    ['外相', ['イリス・ホルム','援助の必要支持率−8ポイント'], ['ユリ・ベルク','講和の必要解放率−5ポイント']]
  ];
  const profiles = [
    {name:'均衡派',text:'標準の戦力差で攻勢を決める。',ratio:1,limit:2,peace:65},
    {name:'慎重派',text:'戦力差を重視し、同時に攻める州を絞る。',ratio:1.1,limit:1,peace:60},
    {name:'積極派',text:'小さな優勢でも攻め、複数の州に圧力をかける。',ratio:.92,limit:3,peace:70}
  ];
  function init(S,seed) {
    S.council ??= {profile:seed===undefined?0:Math.abs(seed|0)%3, seats:[0,0,0], since:[0,0,0],
      share:0, voteAt:0, talkAt:0, offer:null, last:null};
    return S.council;
  }
  const time=x=>Number.isSafeInteger(x)&&x>=0;
  const amount=x=>Number.isFinite(x)&&x>=0;
  function valid(c) {
    return !!c && [0,1,2].includes(c.profile) && Array.isArray(c.seats) && c.seats.length===3 &&
      c.seats.every(x=>[0,1,2].includes(x)) && Array.isArray(c.since) && c.since.length===3 && c.since.every(time) &&
      [0,25,50].includes(c.share) && time(c.voteAt) && time(c.talkAt) &&
      (c.offer===null || (c.offer && ['aid','peace'].includes(c.offer.kind)&&time(c.offer.due))) &&
      (c.last===null || (c.last && time(c.last.h)&&amount(c.last.total)&&amount(c.last.cost)&&time(c.last.men)));
  }
  function appoint(S,i,k,news) {
    const c=S.council;
    if(S.over || ![0,1,2].includes(i) || ![0,1,2].includes(k) || c.seats[i]===k) return '任命内容を確認してください';
    if(c.since[i]>S.h) return '次の改閣まで待ってください';
    c.seats[i]=k; c.since[i]=S.h+28*24;
    news(offices[i][0]+'を'+(k?offices[i][k][0]+'に交代':'空席に変更'));
  }
  function budget(S) {
    const c=S.council, total=1.5+S.pol.sup/35+S.pol.sch*1.5+(c.seats[1]===1?.4:0);
    const cost=total*c.share/100;
    return {h:S.h,total,cost,men:Math.floor(cost*80)};
  }
  function settle(S) {
    const b=budget(S); S.council.last=b;
    S.edu+=b.total-b.cost; S.pool+=b.men;
  }
  function vote(S,share,ballot,news) {
    const c=S.council;
    if(S.over || ![0,25,50].includes(share) || c.share===share) return '変更する配分を選んでください';
    if(S.h<c.voteAt) return '次の採決まで待ってください';
    const v=ballot('bud',c.seats[1]===2?.06:0);
    v.n='補充費配分案（'+share+'%）'; v.k='allocation';
    S.pol.votes.unshift(v); S.pol.votes.length=Math.min(30,S.pol.votes.length);
    c.voteAt=S.h+672;
    if(v.ok)c.share=share;
    news(v.n+'は'+(v.ok?'可決':'否決')+'。上院 '+v.h.up.y+'/'+v.h.up.t+'、下院 '+v.h.lo.y+'/'+v.h.lo.t);
  }
  function terms(S,kind) {
    const c=S.council;
    return kind==='aid'?{label:'ハクシブルクへの援助要請',need:c.seats[2]===1?47:55,cost:4}:
      {label:'旧政権への講和提案',need:profiles[c.profile].peace-(c.seats[2]===2?5:0),cost:8};
  }
  function propose(S,kind,news) {
    const c=S.council;
    if(S.over || !['aid','peace'].includes(kind) || c.offer) return '現在は提案できません';
    if(c.talkAt>S.h) return '次の交渉まで待ってください';
    const t=terms(S,kind);
    if(S.edu<t.cost)return '予算が足りません';
    S.edu-=t.cost; c.offer={kind,due:S.h+168}; c.talkAt=S.h+24*56;
    news(t.label+'を送付。交渉費 '+t.cost);
  }
  function resolve(S,share,news) {
    const c=S.council, o=c.offer;
    if(!o)return;
    if(S.over){c.offer=null;news('終戦により交渉終了');return;}
    if(S.h<o.due)return;
    const t=terms(S,o.kind); c.offer=null;
    const ok=o.kind==='aid'?S.pol.sup>=t.need:share*100>=t.need&&S.pol.sup>=40;
    if(!ok){news(t.label+'は拒否された','bad');return;}
    if(o.kind==='aid'){S.pool+=1200;news('ハクシブルクの援助が到着。補充兵＋1,200名','win');}
    else {S.over='peace';news('講和成立。内戦は終結した','big',0,'現時点の支配地域を維持し、双方が戦闘を終了した。');}
  }
  const api={init,valid,offices,profiles,appoint,budget,settle,vote,terms,propose,resolve};
  root.COUNCIL=api;
  if(typeof module!=='undefined')module.exports=api;
})(typeof window!=='undefined'?window:globalThis);
