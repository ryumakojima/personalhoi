/* node test-regression.js — 保存、記録、操作判定の回帰検査 */
const assert = require('node:assert/strict'), E = require('./engine'), D = require('./data'), R = require('./records'), Store = require('./save-store');
const copy = s => JSON.parse(JSON.stringify(s));
const S = E.create(7919, 1);
const ids = S.armies[0].divs, p = S.divs[ids[0]].p;
const before = JSON.stringify(S);
const plans = E.planOrder(S, 'move', [ids[0], 'missing'], p);
assert.equal(plans[0].er, undefined); assert.ok(plans[1].er);
assert.equal(JSON.stringify(S), before);
assert.ok(E.planOrder(S, 'drop', [ids[0]], p)[0].er);
assert.throws(() => Store.parse('{}', E, D));
assert.throws(() => Store.parse(JSON.stringify({...S, mapId:'other'}), E, D));
assert.throws(() => Store.parse(JSON.stringify({...S, bns:null}), E, D));
assert.equal(Store.parse(undefined,E,D), null);
const legacy = copy(S); delete legacy.mapId; delete legacy.daily; E.use(Store.parse(JSON.stringify(legacy), E,D));
E.use(S);
const row = { divId: ids[0], bnId:'bn1', d:'旧名', r:'連隊', n:'大隊', st:100, kia:0,wia:0,mia:0,sick:0,c:{},k:{} };
const B = {id:'test',name:'戦闘',p,part:{},quiet:[row],st0:150,foe:[],ally:[]};
assert.deepEqual(R.sum(R.entries(B)),E.sumPart(B));
assert.equal(R.divisionBattles({battles:[B]},ids[0]).length,1);
assert.equal(R.divisionBattles({battles:[B]},ids[1]).length,0);
assert.equal(R.search([B],'旧名',p,()=> '州').length,1);
assert.equal(R.search([B],'不一致',p,()=> '州').length,0);
while (S.h < 265) E.tick(S);
const snap = Array.from({length:E.NP+1},(_,p)=>[E.sup(1,p),E.sup(2,p),E.vis(p)]);
const restored = E.use(Store.parse(JSON.stringify(S),E,D));
assert.deepEqual(Array.from({length:E.NP+1},(_,p)=>[E.sup(1,p),E.sup(2,p),E.vis(p)]),snap);
assert.equal(restored.vp1,S.vp1);
console.log('OK 保存・記録・命令');
const TU = require('./tutorial');
let t = TU.start(0), a = {id:'a',front:0,goal:0,exec:0};
const step = (army,h=0,running=false) => (t = TU.advance(t,{army,h,running})).step;
assert.equal(step(null),0); assert.equal(step(a),1); a.front=1; assert.equal(step(a),2); a.goal=2; assert.equal(step(a),3); a.exec=1; assert.equal(step(a),4); assert.equal(step(a,1,true),5); assert.equal(step(a,1,false),6);
console.log('OK チュートリアル');

const OP=require('./operations'), CAM=require('./campaign');
const g=E.create(7919,1), a2=g.armies[0], front=E.P.find(p=>p&&p.nat==='PR'&&E.friendly(p.id)&&E.ADJ[p.id].some(e=>E.hostile(e.to))).id;
const goal=E.ADJ[front].find(e=>E.hostile(e.to)).to;
assert.equal(E.ops.front(g,a2.id,front),undefined);
assert.equal(E.ops.goal(g,a2.id,goal),undefined);
const seed=g.seed,nid=g.nid;
assert.equal(E.ops.planOperation(g,a2.id,'検証作戦',1),undefined);
const plan=OP.list(g)[0]; assert.equal(plan.status,'planned');assert.equal(plan.planned,g.h+24);
assert.equal(g.seed,seed);assert.equal(g.nid,nid);assert.ok(E.ops.startOperation(g,plan.id));
assert.equal(E.ops.cancelOperation(g,plan.id),undefined);assert.equal(plan.status,'cancelled');
assert.equal(E.ops.planOperation(g,a2.id,'検証作戦2',0),undefined);
const plan2=OP.list(g).at(-1);assert.equal(E.ops.startOperation(g,plan2.id),undefined);assert.equal(plan2.status,'active');
assert.equal(OP.attribution(g,g.divs[a2.divs[0]]),plan2.id);
const bs={id:'b',name:'test',start:g.h,end:null,p:goal,part:{one:{...row,opId:plan2.id,kia:2}},quiet:[],st0:0};
g.battles.push(bs);assert.equal(CAM.operationStats(g,R).get(plan2.id).kia,2);
assert.equal(CAM.operationStats(g,R).get(plan2.id).battles.size,1);
g.battles.pop();
const pos=g.divs[a2.divs[0]].p, route=E.supplyRoute(pos);
assert.equal(route.at(-1),pos);assert.ok(route.every((p,i)=>!i||E.ADJ[route[i-1]].some(e=>e.to===p)));
const g2=E.use(Store.parse(JSON.stringify(g),E,D));assert.deepEqual(E.supplyRoute(pos),route);
assert.equal(OP.find(g2,plan2.id).status,'active');
assert.equal(E.ops.exec(g2,a2.id,0),undefined);assert.equal(OP.find(g2,plan2.id).status,'stopped');
assert.ok(CAM.renderReport(g2,E,R,OP).includes('検証作戦2'));assert.ok(CAM.exportReport(g2,E,R,OP).startsWith('<!doctype html>'));
assert.ok(!CAM.exportReport(g2,E,R,OP).includes('data-a='));
assert.ok(CAM.hierarchy(g2,E,D,'').includes('戦闘序列'));
const d2=g2.divs[a2.divs[0]], b2=g2.bns[d2.regs[0].bns[0]];
assert.ok(CAM.hierarchy(g2,E,D,E.bnName(b2)).includes('unitgo|'+b2.id));
assert.ok(CAM.hierarchy(g2,E,D,'存在しない部隊abcdef').includes('該当する部隊はない'));
const older=copy(g2);delete older.operations;delete older.daily.parent;E.use(Store.parse(JSON.stringify(older),E,D));
assert.deepEqual(OP.list(older),[]);
console.log('OK 作戦・戦史・戦闘序列・補給経路');

/* 本国軍と派遣 */
{
  const s=E.create(5,1), O=E.ops, H=E.HOME, port=E.sendPorts()[0], free=H.corps.flatMap(c=>c.u).filter(k=>!E.sendBlock(k));
  assert.ok(free.length>30); for(const k of D.FIRST) assert.equal(E.sendBlock(k),'派遣ずみ');
  for(const c of H.corps) for(const k of c.u) { assert.ok(D.UNITS[k],k); assert.equal(H.of[k],c); if(c.lock) assert.equal(E.sendBlock(k),c.lock); }
  assert.ok(O.dispatch(s,[],port,'')); assert.ok(O.dispatch(s,['wald'],port,'')); assert.ok(O.dispatch(s,['davi'],port,'')); assert.ok(O.dispatch(s,['held'],port,''));
  assert.ok(O.dispatch(s,free.slice(0,E.lift()+1),port,'')); assert.ok(O.dispatch(s,['walt'],E.PN['グルーギャ'],''));
  const used=E.capUsed(), sup=s.pol.sup; assert.equal(O.dispatch(s,['walt','juse'],port,s.armies[0].id),undefined);
  assert.equal(E.capUsed(),used+E.unitCap('walt')+E.unitCap('juse')); assert.ok(s.pol.sup<sup); assert.ok(E.inConvoy()===2); assert.equal(E.sendBlock('walt'),'派遣ずみ');
  const d=s.divs[s.sent.walt]; assert.ok(d.sea&&d.sea.need/24>12&&d.sea.need/24<22); assert.equal(d.army,s.armies[0].id);
  while(d.sea) E.tick(s); assert.equal(d.p,port); E.use(Store.parse(JSON.stringify(s),E,D)); E.use(s);
  assert.equal(O.recall(s,[d.id]),undefined); assert.equal(d.army,''); while(!E.atHome(d)) E.tick(s);
  const now=E.capUsed(); assert.equal(O.dispatch(s,[d.id],port,'new'),undefined); assert.equal(E.capUsed(),now+E.unitCap('walt')); assert.equal(d.home,0); assert.equal(s.armies.at(-1).divs[0],d.id);
  /* 旧政権の国は1つの大陸。王国とは外洋で隔てられている */
  const lm=new Set(E.P.slice(1).filter(p=>p.nat==='PR').map(p=>E.LM[p.id])); assert.equal(lm.size,1); assert.ok(E.seaRoute(E.PN['アゼミナ'],port).len>1800);
  assert.equal(new Set(E.P.slice(1).map(p=>p.n)).size,E.NP);
  console.log('OK 本国軍、派遣、帰還、地図');
}
