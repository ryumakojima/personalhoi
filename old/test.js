/* node test.js [国] : 自動で最後まで遊び、人数の収支と勝敗の偏りを見る */
const E=require('./engine.js'),D=require('./data.js');
const nats=process.argv[2]?process.argv[2].split(','):Object.keys(D.NATIONS);let bad=0;
for(const n of nats)for(let s=1;s<=3;s++){const S=E.create(n,s*7919);const tl=[];
 const cap0=E.capUsed(S)+'/'+E.capMax(S);
 while(!S.over){
  for(const d of S.divs){if(d.transit)continue;const bs=E.divBns(S,d).filter(b=>D.TYPES[b.type].fr);const f=bs.reduce((a,b)=>a+b.str/b.auth,0)/Math.max(1,bs.length);
   const F=S.fronts[d.th];
   if(F.status!=='open'){const t=Object.keys(S.fronts).filter(k=>S.fronts[k].status==='open').sort((a,b)=>S.fronts[a].men-S.fronts[b].men)[0];if(t)E.ops.move(S,d.id,t);continue;}
   const e=S.divs.filter(x=>x.th===d.th&&!x.transit&&x!==d&&x.order!=='rest').length;
   if(d.order==='rest'){if(f>.93)E.ops.order(S,d.id,'atk')}else if(f<.68&&e)E.ops.order(S,d.id,'rest');else if(f<.5)E.ops.order(S,d.id,'dig');else if(f>.75)E.ops.order(S,d.id,'atk');}
  if(S.pol){for(const k of['bud','sch','wel','mem'])E.billBlock(S,k)||E.ops.bill(S,k);if(S.pol.sup>50&&S.pool<800)E.billBlock(S,'mob')||E.ops.bill(S,'mob');if(s===3)E.ops.pub(S,'hide')}
  for(const k of ['mdc','inf','off'])if(S.edu>=60)E.ops.build(S,k);
  for(const [k,x] of Object.entries(E.schoolsOf(S)))if(x.trains&&S.schools[k])for(const b of Object.values(S.bns)){const w=!b.dead&&E.whereBn(S,b.id);if(w&&b.type==='inf'&&w.d.order==='rest'){E.ops.enroll(S,k,b.id,x.trains[S.week%x.trains.length]);break;}}
  if(S.week===60){const r=S.divs[0].regs.find(r=>r.bns.length>1);if(r){E.ops.merge(S,r.bns[0],r.bns[1]);E.ops.disband(S,r.bns[0]);}}
  if(S.week%40===20)E.ops.addDiv(S,'',S.divs[0].th,'brig');
  E.step(S);if(S.week%26===0&&s===1)tl.push(S.week+':'+Object.entries(S.fronts).map(([k,f])=>k[0]+k.slice(-1)+f.idx+f.status[0]+Math.round(f.men/1000)).join(',')+(S.pol?' 支'+Math.round(S.pol.sup)+' L'+S.pol.lv+' 補'+S.pool+' 予'+Math.round(S.edu):'補'+S.pool));
  for(const b of Object.values(S.bns))if(E.balance(b)||b.str<0)bad++;}
 const t=E.totals(S);console.log(n,s,cap0,S.over,S.week,`戦死${t.kia} 戦傷${t.wia} 不明${t.mia} 戦病${t.sick} 傷死${t.dow} 病死${t.dsick} 補充${t.recv}`,Object.entries(S.fronts).map(([k,f])=>k+f.start+'→'+f.idx+f.status).join(' '),'戦い'+S.battles.length);if(tl.length)console.log('  '+tl.join('\n  '));}
console.log(bad?'NG 収支の矛盾 '+bad:'OK 収支の矛盾なし');process.exit(bad?1:0);
