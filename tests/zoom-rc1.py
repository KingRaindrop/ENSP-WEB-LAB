"""RC1 browser-level zoom via Chromium's native chrome.tabs API in a temporary profile.

python -X utf8 tests/zoom-rc1.py
Uses the Playwright Chromium build. No user profile, extension installation, page CSS
or viewport/device-scale emulation. Only local project assets are served.
"""
import asyncio
import base64
import json
import runpy
import tempfile
from pathlib import Path

from playwright.async_api import async_playwright

ROOT=Path(__file__).resolve().parents[1]
WORK=ROOT/'tmp'/'rc1'
helpers=runpy.run_path(str(ROOT/'tests'/'firefox-rc1.py'))
LAYOUT=helpers['LAYOUT']
METER=helpers['METER']
ZOOM="""async ratio=>{
  const [tab]=await chrome.tabs.query({active:true,currentWindow:true});
  await chrome.tabs.setZoom(tab.id,ratio);
  return chrome.tabs.getZoom(tab.id);
}"""
STATS="""() => ({
  ratio:devicePixelRatio, outerWidth,innerWidth,innerHeight,
  visualScale:window.visualViewport.scale,
  toolbarHits:[...document.querySelectorAll('.toolbar button')].length,
  propertyRight:document.querySelector('.right-panel').getBoundingClientRect().right
})"""


async def run(pw,key,url):
    with tempfile.TemporaryDirectory(prefix='zoom-session-',dir=WORK) as tmp:
        root=Path(tmp).resolve()
        assert root.parent==WORK.resolve()
        ext=root/'extension'
        ext.mkdir()
        (ext/'manifest.json').write_text(json.dumps({
            'manifest_version':3,'version':'1.0','name':'RC1 local zoom',
            'background':{'service_worker':'worker.js'}
        }),encoding='utf8')
        (ext/'worker.js').write_text('chrome.runtime.onInstalled.addListener(()=>{});',encoding='utf8')
        ctx=await pw.chromium.launch_persistent_context(str(root/'profile'),channel='chromium',
            no_viewport=True,headless=True,args=['--window-size=1536,900',
            '--disable-extensions-except='+str(ext),'--load-extension='+str(ext)])
        page=ctx.pages[0]
        outcome={'version':ctx.browser.version,'curve':[],'states':[]}
        try:
            worker=ctx.service_workers[0] if ctx.service_workers else await ctx.wait_for_event('serviceworker',timeout=10000)
            exceptions=[]
            page.on('pageerror',lambda err: exceptions.append(str(err)[:120]))
            await page.goto(url)
            await page.wait_for_selector('.device')
            assert 'RC1' in await page.title()
            await page.locator('#startBtn').click()
            await page.evaluate("""() => {
              addAnnotationAt({x:230,y:180});undoTopology();clearSelection();
              window.qaRedo=state.redoHistory[0];
              window.qaProbe=EnspLab.lifecycleManager.editProbe();
              window.qaNodes=state.nodes.slice();
              window.qaWrites=0;window.qaRemoves=0;
              const set=Storage.prototype.setItem, remove=Storage.prototype.removeItem;
              Storage.prototype.setItem=function(...args){window.qaWrites++; return set.apply(this,args)};
              Storage.prototype.removeItem=function(...args){window.qaRemoves++; return remove.apply(this,args)};
            }""")
            await page.wait_for_timeout(900)
            before=await page.evaluate(METER)
            assert before[1]>0 and all(before[-4:]),before
            initial=await page.evaluate(STATS)
            assert initial['outerWidth']==1536 and initial['ratio']==1,initial

            async def apply(ratio,count):
                zoom=await worker.evaluate(ZOOM,ratio)
                await page.wait_for_timeout(730)
                row=await page.evaluate(STATS)
                bounds=await page.evaluate(LAYOUT)
                assert abs(zoom-ratio)<0.001 and abs(row['ratio']-ratio)<0.001,row
                assert abs(row['innerWidth']*ratio-initial['innerWidth'])<=1.5,row
                assert abs(row['innerHeight']*ratio-initial['innerHeight'])<=1.5,row
                assert row['outerWidth']==initial['outerWidth'] and row['visualScale']==1,row
                assert row['toolbarHits']>=10 and row['propertyRight']<=row['innerWidth']+1,row
                assert abs(row['propertyRight']*ratio-initial['innerWidth'])<0.1,row
                assert bounds['body']==row['innerWidth'],bounds
                assert bounds['outside']<=1 and not any(bounds[k] for k in ('unreachable','over','tall')),bounds
                assert min(bounds['canvas'])>0,bounds
                now=await page.evaluate(METER)
                if count in helpers['POINTS']:
                    outcome['curve'].append([count]+[a-b for a,b in zip(now[:9],before[:9])])
                assert before==now,(count,before,now)
                if count<3:
                    outcome['states'].append({'zoom':zoom,**row,**bounds})
                    if key=='root-file':
                        # Playwright's clipped screenshot uses CSS pixels as physical pixels at native tab zoom.
                        # Ask Chromium to capture the entire visible surface directly.
                        cdp=await ctx.new_cdp_session(page)
                        png=await cdp.send('Page.captureScreenshot',{'format':'png','fromSurface':True})
                        await cdp.detach()
                        data=base64.b64decode(png['data'])
                        (WORK/('zoom-'+str(round(100*ratio))+'.png')).write_bytes(data)
                        assert int.from_bytes(data[16:20],'big')==initial['innerWidth']
                    print(key,count,zoom,row['innerWidth'],row['innerHeight'],bounds['outside'],flush=True)
            await apply(1,0)
            for i in range(1,33):
                await apply((1.25,1.5,1)[(i-1)%3],i)
            # The 32nd operation is 150%. Undo/redo must still act on the same pending edit.
            assert await page.evaluate('devicePixelRatio')==1.5
            await page.keyboard.press('Control+y')
            await page.wait_for_timeout(820)
            changed=await page.evaluate(METER)
            assert changed[0]==before[0]+1 and changed[1]==0 and changed[7]>before[7],(changed,before)
            await page.keyboard.press('Control+z')
            await page.wait_for_timeout(820)
            restored=await page.evaluate(METER)
            assert restored[:2]==before[:2] and restored[-2] and restored[7]>changed[7],(restored,changed)
            assert await worker.evaluate(ZOOM,1)==1
            await page.wait_for_timeout(730)
            final=await page.evaluate(STATS)
            assert initial==final,(initial,final)
            outcome['realEdits']=[changed[:2],restored[:2],changed[7]-before[7],restored[7]-changed[7]]
            assert not exceptions,exceptions
            print(key,'PASS',outcome['realEdits'],flush=True)
        except Exception as err:
            outcome['error']=repr(err)[:650]
            print(key,'FAIL',outcome['error'],flush=True)
        finally:
            await ctx.close()
        return outcome


async def main():
    WORK.mkdir(parents=True,exist_ok=True)
    current=helpers['current']
    server=helpers['server']({'root':current(ROOT),'cf':current(ROOT/'cf_ver'/'public')})
    base='http://127.0.0.1:'+str(server.server_port)+'/'
    targets={'root-file':(ROOT/'index.html').as_uri(),'cf-file':(ROOT/'cf_ver/public/index.html').as_uri(),
        'root-http':base+'root/index.html','cf-http':base+'cf/index.html'}
    try:
        async with async_playwright() as pw:
            rows=await asyncio.gather(*(run(pw,k,v) for k,v in targets.items()))
        output=dict(zip(targets,rows))
        (WORK/'zoom-results.json').write_text(json.dumps(output,indent=2)+'\n',encoding='utf8')
        assert all('error' not in row for row in rows)
    finally:
        server.shutdown()
        server.server_close()


if __name__=='__main__':
    asyncio.run(main())
