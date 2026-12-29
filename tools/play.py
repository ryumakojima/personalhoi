"""画面の操作だけで最後まで遊ぶ検査。上の札にしたがって前線、攻勢、本国からの派遣、動員、上陸を命じる。
使い方: リポジトリで python3 -m http.server 8123 を動かし、別の端末で python3 tools/play.py
要るもの: Playwright（python）と Chrome"""
import asyncio, sys
from playwright.async_api import async_playwright
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        pg = await b.new_page(viewport={'width':1440,'height':860}); errs=[]; toasts=set(); pops=[]
        pg.on('pageerror', lambda e: errs.append(str(e)+str(e.stack)[:300]))
        await pg.goto('http://localhost:8123/index.html', wait_until='commit'); await pg.wait_for_selector('#start button', timeout=30000); await pg.wait_for_timeout(300); await pg.click('[data-a=begin]'); await pg.wait_for_timeout(300)
        async def cp():
            for i in range(12):
                if await pg.evaluate("document.getElementById('pop').open"):
                    t=await pg.evaluate("(document.querySelector('#pop h2')||{}).textContent"); pops.append(t); await pg.click('#pop button'); await pg.wait_for_timeout(80)
                else: break
        async def note():
            t=await pg.evaluate("document.getElementById('toast').textContent"); 
            if t: toasts.add(t)
        async def clickprov(js):
            q = await pg.evaluate("()=>{const S=UI.S,E=ENGINE,V=VIEW,P=E.P,a=S.armies.find(a=>a.id===V.army);if(!a)return 0;const d=a.divs.map(i=>S.divs[i]).find(d=>d&&d.p);if(!d)return 0;const lm=E.LM[a.front||d.p];const r=("+js+");if(!r)return 0;V.cam.x=P[r].x-120;V.cam.y=P[r].y;V.cam.z=1.5;V.zoom(1,...V.mid());return r}")
            if not q: return False
            await pg.wait_for_timeout(120); x,y = await pg.evaluate("p=>{const q=ENGINE.P[p],V=VIEW;const W=innerWidth/2,H=innerHeight/2;const c=document.getElementById('map');return [(q.x-V.cam.x)*V.cam.z+c.clientWidth/2,(q.y-V.cam.y)*V.cam.z+c.clientHeight/2]}",q); await pg.mouse.click(x,y+6); await pg.wait_for_timeout(120); await note(); return True
        async def order():
            await pg.click('[data-a="cmd|front"]'); ok = await clickprov("E.frontProv(1,lm).slice().sort((x,y)=>Math.hypot(P[x].x-P[d.p].x,P[x].y-P[d.p].y)-Math.hypot(P[y].x-P[d.p].x,P[y].y-P[d.p].y))[0]")
            if not ok: await pg.keyboard.press('Escape'); return False
            await pg.click('[data-a="cmd|goal"]'); ok = await clickprov("P.slice(1).filter(q=>q.city&&q.nat==='PR'&&E.LM[q.id]===lm&&E.hostile(q.id)).sort((x,y)=>Math.hypot(x.x-P[d.p].x,x.y-P[d.p].y)-Math.hypot(y.x-P[d.p].x,y.y-P[d.p].y)).map(q=>q.id)[0]")
            if not ok: await pg.keyboard.press('Escape'); return False
            e=pg.locator('[data-a="exec|1"]'); 
            if await e.count() and await e.is_enabled(): await e.click(); return True
            return False
        await cp(); await pg.keyboard.press('5'); n=0; sent=0; log=[]
        for step in range(int(sys.argv[1]) if len(sys.argv)>1 else 110):
            for _ in range(8):   # 出来事の窓を閉じて、時間を止める
                await cp()
                if await pg.evaluate("VIEW.running"): await pg.evaluate("UI.act('play')")
                await pg.wait_for_timeout(60)
                if not await pg.evaluate("VIEW.running||document.getElementById('pop').open"): break
            for a in ('alert|idle','alert|goal','alert|goal'):
                e=pg.locator(f'#alerts [data-a="{a}"]')
                if await e.count():
                    await e.first.click(); await pg.wait_for_timeout(120)
                    if await order(): n+=1
            nx=pg.locator('#alerts [data-a="alert|next"]')
            if await nx.count():
                await nx.first.click(); await pg.wait_for_timeout(750); k=await pg.evaluate("VIEW.mode&&VIEW.mode.k"); print('次の戦場',k, await pg.evaluate("ENGINE.jdate(UI.S.h)"))
                if k:
                    q=await pg.evaluate("()=>{const V=VIEW,E=ENGINE,P=E.P;const c={x:V.cam.x,y:V.cam.y};const l=[];for(let p=1;p<=E.NP;p++)if(P[p].nat==='PR'&&(V.mode.k==='front'?E.friendly(p)&&E.ADJ[p].some(e=>E.hostile(e.to)):E.hostile(p)&&P[p].c))l.push(p);l.sort((a,b)=>Math.hypot(P[a].x-c.x,P[a].y-c.y)-Math.hypot(P[b].x-c.x,P[b].y-c.y));return V.at(l[0])}"); await pg.mouse.click(q[0],q[1]+6); await pg.wait_for_timeout(200); await note()
                    if await pg.evaluate("VIEW.mode"): await pg.keyboard.press('Escape')
            home=pg.locator('#alerts [data-a="big|home"]')
            if await home.count() and await pg.evaluate("UI.S.pol.sup>42"):
                await home.first.click(); await pg.wait_for_timeout(150)
                for _ in range(12):
                    q=pg.locator('#big .hm:not([disabled]):not(.on)')
                    if not await q.count(): break
                    k=await q.first.get_attribute('data-a'); await q.first.click(); await pg.wait_for_timeout(40)
                    if not await pg.locator('#big [data-a="send"]').is_enabled(): await pg.click(f'#big [data-a="{k}"]'); break
                q=pg.locator('#big [data-a="send"]')
                if await q.is_enabled(): await pg.select_option('#sendarmy', index=step%max(1,await pg.locator('#sendarmy option').count()-1)); await pg.wait_for_timeout(60); await q.click(); await pg.wait_for_timeout(120); sent+=1; await note()
                await pg.keyboard.press('Escape')
            mob=pg.locator('#alerts [data-a="big|pol"]')
            if await mob.count() and await pg.evaluate("UI.S.pol.sup>46"):
                await mob.first.click(); await pg.wait_for_timeout(120); q=pg.locator('#big [data-a="bill|mob"]')
                if await q.count() and await q.is_enabled(): await q.click(); await pg.wait_for_timeout(120); await note()
                await pg.keyboard.press('Escape')
            nd=pg.locator('#alerts .info[data-a="big|oob"]')
            if await nd.count() and await pg.evaluate("UI.S.pool>9000"):
                await nd.first.click(); await pg.wait_for_timeout(120); q=pg.locator('#big [data-a="adddiv"]')
                if await q.count() and await q.is_enabled(): await q.click(); await pg.wait_for_timeout(120); await note()
                await pg.keyboard.press('Escape')
            lone=pg.locator('#alerts [data-a="lone"]')
            if await lone.count():
                await lone.first.click(); await pg.wait_for_timeout(150); s=pg.locator('#toarmy')
                if await s.count():
                    o=await s.locator('option').all(); v=await o[-1].get_attribute('value'); await s.select_option(v); await pg.wait_for_timeout(100)
            await pg.evaluate("document.activeElement&&document.activeElement.blur()"); await pg.keyboard.press('Space'); await pg.wait_for_timeout(1300)
            if step%10==9: log.append(await pg.evaluate("ENGINE.jdate(UI.S.h)+' 解放'+Math.round(ENGINE.vpShare()*100)+'% 詳報'+UI.S.battles.length+' 師団'+Object.values(UI.S.divs).filter(ENGINE.isBL).length+' '+UI.S.over"))
        await cp(); print('\n'.join(log)); print('攻勢の命令',n,'回、派遣',sent,'回'); print('出た言葉',list(toasts)[:12]); print('出来事',[x for x in pops if x!='操作のしかた']); print(errs[:5] or 'no page errors'); await pg.screenshot(path='play.png'); await b.close()
asyncio.run(main())
