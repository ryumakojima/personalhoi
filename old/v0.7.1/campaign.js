/* 作戦・戦史・戦闘序列の読み取り専用表示と書き出し。 */
(function(root){
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const n=x=>Number(x||0).toLocaleString('ja-JP');
const links=(a,t,on=true)=>on?'<button class="lnk" data-a="'+esc(a)+'">'+esc(t)+'</button>':esc(t);
const table=(head,rows)=>'<div class="scroll"><table><thead><tr>'+head.map(x=>'<th>'+esc(x)+'</th>').join('')+'</tr></thead><tbody>'+rows.map(r=>'<tr>'+r.map(x=>'<td>'+x+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>';
const zero=()=>({st:0,kia:0,wia:0,mia:0,sick:0});
function operationStats(S,R){
 const map=new Map();
 for(const B of S.battles) for(const [,p] of R.entries(B)) if(p.opId){
  if(!map.has(p.opId)) map.set(p.opId,{...zero(),battles:new Set()});
  const t=map.get(p.opId);t.battles.add(B.id);for(const k of Object.keys(zero()))t[k]+=p[k];
 }
 return map;
}
function warSummary(S,E){
 const annual=new Map(), battles=S.battles.map(B=>({B,t:E.sumPart(B)}));
 for(const {B,t} of battles){const y=E.dateOf(B.start)[0];if(!annual.has(y))annual.set(y,{year:y,count:0,...zero()});const v=annual.get(y);v.count++;for(const k of Object.keys(zero()))v[k]+=t[k];}
 const honors=Object.values(S.bns).flatMap(b=>(b.hon||[]).map(h=>({...h,id:b.id,unit:E.bnName(b)}))).sort((a,b)=>b.h-a.h);
 return {totals:E.totals(),annual:[...annual.values()].sort((a,b)=>a.year-b.year),major:battles.slice().sort((a,b)=>(b.t.kia+b.t.wia+b.t.mia)-(a.t.kia+a.t.wia+a.t.mia)).slice(0,10),honors,count:battles.length,closed:battles.filter(x=>x.B.end!==null).length};
}
function operationRows(S,E,R,OP,interactive){
 const stats=operationStats(S,R);
 return OP.list(S).slice().reverse().map(o=>{
  const t=stats.get(o.id)||{...zero(),battles:new Set()};
  return [links('operation|'+o.id,o.name,interactive),esc(o.armyName),esc(E.P[o.goal]?.n||'不明'),esc(OP.labels[o.status]),esc(E.jdate(o.planned)),o.start===null?'—':esc(E.jdate(o.start)),n(t.battles.size),n(t.kia),n(t.wia),n(t.mia)];
 });
}
function renderReport(S,E,R,OP,interactive=true){
 const w=warSummary(S,E),t=w.totals, result={peace:'講和成立',won:'勝利',lost:'敗北',end:'期限終了'}[S.over]||'戦時中・中間報告';
 const kpis=[['戦死・戦傷死',t.kia+t.dow],['戦病死',t.dsick],['行方不明',t.mia],['戦傷（延べ）',t.wia],['戦闘詳報',w.count],['感状授与',w.honors.length]];
 const rows=operationRows(S,E,R,OP,interactive), timeline=S.chronicle||S.news.slice().reverse(), shown=interactive?timeline.slice(-100):timeline;
 return '<article class="paper campaign-report"><p class="sub">'+esc(E.jdate(0))+' — '+esc(E.jdate(S.h))+' ／ '+esc(result)+'</p><h2>プリューラ内戦　'+(S.over?'戦後報告書':'中間報告書')+'</h2><p>王立軍の記録。解放率 '+n(Math.round(E.vpShare()*100))+'%、終了した詳報 '+n(w.closed)+' 件。</p><div class="big4">'+kpis.map(([k,v])=>'<div><b>'+n(v)+'</b>'+esc(k)+'</div>').join('')+'</div>'+
 '<h3>年別戦闘記録</h3><p class="sub">戦闘開始年別の詳報集計。年をまたぐ戦闘も開始年にまとめる。累計の傷病統計とは範囲が異なる。</p>'+
 table(['年','戦闘数','延べ参加','戦死','戦傷','行方不明','戦病'],w.annual.map(a=>[a.year+' AIY',n(a.count),n(a.st),n(a.kia),n(a.wia),n(a.mia),n(a.sick)]))+
 '<h3>主な戦闘</h3><p class="sub">戦死・戦傷・行方不明の計が大きい上位10件。</p>'+table(['戦闘','開始日','結果','戦闘損害'],w.major.map(({B,t})=>[links('rep|'+B.id,B.name,interactive),esc(E.jdate(B.start)),esc(B.end===null?'継続中':E.RES[B.res]),n(t.kia+t.wia+t.mia)]))+
 '<h3>作戦一覧</h3><p class="sub">作戦記録は0.6以降。損害は作戦IDの付いた参加行の合計。</p>'+table(['作戦','軍','目標','状態','予定','開始','戦闘','戦死','戦傷','不明'],rows)+
 '<h3>感状授与記録</h3><p class="sub">既存の感状制度に基づく記録（氏名ではなく大隊単位）。</p>'+table(['日付','大隊（現在・最終名）','感状','戦闘'],w.honors.map(h=>[esc(E.jdate(h.h)),links('unitgo|'+h.id,h.unit,interactive),esc(h.n),esc(h.b)]))+
 '<h3>戦史年表</h3><p class="sub">記録範囲 '+esc(E.jdate(S.chronicleFrom??(S.news.at(-1)?.h||0)))+' 以降。'+n(timeline.length)+'件'+(interactive&&timeline.length>100?'（画面は直近100件、HTML・印刷は全件）':'')+'。旧版で失われた通知は復元しない。</p>'+table(['日付','出来事'],shown.map(x=>[esc(E.jdate(x.h)),esc(x.x)+(x.b?'<p>'+esc(x.b)+'</p>':'')]))+'</article>';
}
function exportReport(S,E,R,OP){
 return '<!doctype html><html lang="ja"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>戦史編纂室・報告書</title><style>body{font:16px/1.65 sans-serif;max-width:1050px;margin:2rem auto;padding:1rem;color:#27291f;background:#fff}h2,h3{border-bottom:1px solid #999}table{width:100%;border-collapse:collapse;font-size:12px}th,td{padding:6px;border-bottom:1px solid #ccc;text-align:left;overflow-wrap:anywhere}.big4{display:grid;grid-template-columns:repeat(3,1fr);gap:12px}.big4 b{display:block;font-size:24px}.sub{color:#555;font-size:13px}@media print{body{margin:0;padding:0;font-size:11pt}tr{break-inside:avoid}thead{display:table-header-group}h3{break-after:avoid}}</style><body>'+renderReport(S,E,R,OP,false)+'</body></html>';
}
function hierarchy(S,E,D,query=''){
 const words=query.trim().normalize('NFKC').toLowerCase().split(/\s+/).filter(Boolean), matches=parts=>words.every(w=>parts.join(' ').normalize('NFKC').toLowerCase().includes(w));
 const ds=Object.values(S.divs).filter(E.isBL), assigned=new Set(), groups=S.armies.map(a=>({name:a.name,army:a,divs:a.divs.map(id=>S.divs[id]).filter(d=>d&&E.isBL(d))}));
 for(const g of groups)for(const d of g.divs)assigned.add(d.id);
 groups.push({name:'未配属',divs:ds.filter(d=>!assigned.has(d.id))});
 let count=0;
 const body=groups.map(g=>{
  const commander=g.army&&D.GENERALS[g.army.gen]?.n||'';
  const children=g.divs.map(d=>{
   const dpath=[g.name,commander,d.name], all=matches(dpath);
   const regs=d.regs.map(r=>{
    const rp=[...dpath,r.name],whole=all||matches(rp);
    const bns=r.bns.map(id=>S.bns[id]).filter(Boolean).filter(b=>whole||matches([...rp,E.bnName(b),D.TYPES[b.type]?.n,b.cmd?.n]));
    if(!bns.length&&!whole)return '';
    return '<details '+(words.length?'open':'')+'><summary>'+esc(r.name)+' <span class="sub">'+r.bns.length+'個大隊</span></summary><ul>'+bns.map(b=>{count++;return '<li>'+links('unitgo|'+b.id,E.bnName(b))+' <span class="sub">'+esc(D.TYPES[b.type]?.n)+'・現員 '+n(b.str)+'名</span>'+(b.co?' '+links('co|'+b.id,'第'+b.co.no+'中隊名簿'):'')+'</li>';}).join('')+'</ul></details>';
   }).join('');
   if(!regs&&!all)return '';
   return '<details '+(words.length?'open':'')+'><summary>'+esc(d.name)+' <span class="sub">'+n(E.menOf(d))+'名</span></summary><div class="row">'+links('dhist|'+d.id,'師団史')+' '+links('editdiv|'+d.id,'編制を開く')+'</div>'+regs+'</details>';
  }).join('');
  if(!children)return '';
  return '<details open><summary><b>'+esc(g.name)+'</b> <span class="sub">'+esc(commander)+'・'+g.divs.length+'個師団</span></summary>'+children+'</details>';
 }).join('');
 return '<div class="sec hierarchy"><h2>戦闘序列</h2><p class="sub">現在の王立軍の所属。名簿がある中隊は直接開ける。</p><div class="row"><label>部隊・指揮官検索 <input id="hierarchy-query" type="search" value="'+esc(query)+'"></label><button data-a="hierarchySearch">検索</button><button data-a="hierarchyClear">解除</button></div><p class="sub">'+n(count)+'個大隊'+(words.length?'が該当':'')+'</p>'+ (body||'<p>該当する部隊はない。</p>')+'</div>';
}
const api={operationStats,warSummary,operationRows,renderReport,exportReport,hierarchy,esc,table,links};
root.CAMPAIGN=api;if(typeof module!=='undefined')module.exports=api;
})(typeof window!=='undefined'?window:globalThis);
