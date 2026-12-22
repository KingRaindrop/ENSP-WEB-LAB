"""Firefox RC1 acceptance. Run python tests/firefox-rc1.py [--history path/to/b2332a0/cf_ver/public].

Use the Playwright Python package and its own Firefox runtime. No dependencies in
the application. A temporary ASCII-path runtime avoids a startup crash on Windows
with some non-ASCII Firefox executable paths. All browser profiles are ephemeral.
"""
import argparse
import asyncio
import hashlib
import io
import json
import mimetypes
import os
import re
import shutil
import tempfile
import threading
import zipfile
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit

from playwright.async_api import async_playwright

ROOT = Path(__file__).resolve().parents[1]
WORK = ROOT / 'tmp' / 'rc1'
POINTS = (1, 2, 4, 8, 16, 32)
SIZES = ((800, 600), (900, 720), (940, 640), (941, 640), (1024, 768), (1152, 864), (1280, 720), (1281, 720), (1366, 768), (1440, 900),
         (1536, 864), (1600, 900), (1601, 900), (1920, 1080))
LAYOUT = """() => {
  const rect = s=>document.querySelector(s).getBoundingClientRect();
  const buttons = [...document.querySelectorAll('.toolbar .action')];
  const tall = buttons.filter(b => b.scrollHeight > b.clientHeight + 1).map(b=>b.id);
  const over = buttons.filter(b => b.scrollWidth > b.clientWidth + 1).map(b=>b.id);
  const unreachable = [...document.querySelectorAll('.toolbar button')].filter(b=>{
    const r=b.getBoundingClientRect(), el=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);
    return !el || !b.contains(el) || r.left<0 || r.right>innerWidth;
  }).map(b=>b.id);
  const right = Math.ceil(rect('.right-panel').right);
  const bar = Math.ceil(rect('.topbar').right);
  const status = Math.ceil(rect('#stateBadge').right);
  const body = document.documentElement.scrollWidth;
  const canvas = rect('.canvas-region');
  return {width:innerWidth,height:innerHeight,body,bar,right,status,tall,over,unreachable,
    outside:Math.max(0,right-innerWidth,bar-innerWidth,status-innerWidth,body-innerWidth),
    canvas:[Math.round(canvas.width),Math.round(canvas.height)]};
}"""


def frozen(tag, base):
    manifest = (ROOT / 'tests' / 'release-assets.mjs').read_text(encoding='utf8')
    if tag == 'v1.1.2':
        files = {}
        for name, sha in re.findall(r"'([^']+\.(?:html|js|css))': '([a-f0-9]{64})'", manifest):
            raw = (base / name).read_bytes().replace(b'\r\n', b'\n')
            assert hashlib.sha256(raw).hexdigest() == sha, name
            files[name] = raw
        assert len(files) == 6
        return files
    suffix = '' if tag == 'r1' else '-' + tag
    archive = (ROOT / ('dist/eNSP-Web-Lab-v1.2.0-offline' + suffix + '.zip')).read_bytes()
    expected = dict(re.findall(r"\['(r\d+)', '([a-f0-9]{64})'\]", manifest))
    assert hashlib.sha256(archive).hexdigest() == expected[tag]
    with zipfile.ZipFile(io.BytesIO(archive)) as bundle:
        return {name.split('/', 1)[1]: bundle.read(name) for name in bundle.namelist()
                if name.endswith(('.js', '.html', '.css'))}


def current(directory):
    html = (directory / 'index.html').read_bytes()
    names = re.findall(r'(?:src|href)="\./([^"]+\.(?:css|js))"', html.decode('utf8'))
    return {'index.html': html, **{name: (directory / name).read_bytes() for name in names}}


def server(sets):
    class Handler(BaseHTTPRequestHandler):
        def do_GET(self):
            tag, _, name = urlsplit(self.path).path.lstrip('/').partition('/')
            content = sets.get(tag, {}).get(name)
            if content is None:
                self.send_error(404)
                return
            self.send_response(200)
            self.send_header('Content-Type', mimetypes.guess_type(name)[0] + '; charset=utf-8')
            self.send_header('Content-Length', str(len(content)))
            self.end_headers()
            self.wfile.write(content)

        def log_message(self, *args):
            pass

    http = ThreadingHTTPServer(('127.0.0.1', 0), Handler)
    threading.Thread(target=http.serve_forever, daemon=True).start()
    return http


async def layouts(page):
    rows = []
    for w, h in SIZES:
        await page.set_viewport_size({'width': w, 'height': h})
        await page.evaluate('() => new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve(1))))')
        rows.append(await page.evaluate(LAYOUT))
    return rows


async def historic(browser, url, tags):
    results = {}
    sem = asyncio.Semaphore(3)

    async def profile(tag):
        async with sem:
            ctx = await browser.new_context()
            try:
                page = await ctx.new_page()
                await page.goto(url + tag + '/index.html')
                await page.wait_for_selector('.device', timeout=15000)
                rows = await layouts(page)
                results[tag] = rows
                print(tag, 'overflow', [r['outside'] for r in rows],
                      'wrapped', [len(r['tall']) for r in rows], flush=True)
            finally:
                await ctx.close()
    await asyncio.gather(*(profile(tag) for tag in tags))
    return {tag: results[tag] for tag in tags}


async def launch(browser, options):
    sets = {'root': current(ROOT), 'cf': current(ROOT / 'cf_ver' / 'public')}
    if options.history:
        tags = ['v1.1.2'] + ['r'+str(i) for i in range(1,23)]
        sets.update({tag:frozen(tag,options.history) for tag in tags})
    site = server(sets)
    try:
        url = 'http://127.0.0.1:' + str(site.server_port) + '/'
        if options.history:
            result = await historic(browser, url, tags)
            path = WORK / 'firefox-history.json'
        else:
            result = await accept(browser, url)
            path = WORK / 'firefox-results.json'
        path.write_text(json.dumps({'engine':'Firefox','version':browser.version, 'pages':result},
                                   ensure_ascii=False, indent=2)+'\n',encoding='utf8')
        if not options.history:
            assert not any('failure' in row for row in result.values()),'Firefox acceptance failed'
    finally:
        site.shutdown()
        site.server_close()


async def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--history', type=Path, help='verified v1.1.2 public assets')
    options = parser.parse_args()
    WORK.mkdir(parents=True, exist_ok=True)
    runtime = WORK / 'firefox-runtime'
    if runtime.is_dir():
        os.environ.setdefault('PLAYWRIGHT_BROWSERS_PATH', str(runtime))
    async with async_playwright() as pw:
        binary = Path(pw.firefox.executable_path)
        with tempfile.TemporaryDirectory(prefix='ensp-rc1-gecko-') as temp:
            if os.name=='nt' and not str(binary).isascii():
                assert Path(temp).resolve().parent == Path(tempfile.gettempdir()).resolve()
                dest = Path(temp) / 'runtime'
                shutil.copytree(binary.parent, dest)
                binary = dest / binary.name
            browser = await pw.firefox.launch(headless=True, executable_path=binary,
                firefox_user_prefs={'layers.acceleration.disabled':True, 'gfx.webrender.software':True})
            try:
                await launch(browser, options)
            finally:
                await browser.close()

async def cli(page, command, popup=False):
    field = '[data-vrp-form] input' if popup else '#cliInput'
    output = '[data-vrp-output]' if popup else '#terminal'
    target = page.locator(field)
    offset = await page.locator(output).evaluate("item=>item.textContent.length")
    await target.fill(command)
    await target.press('Enter')
    assert await target.input_value() == '', command
    return await page.locator(output).evaluate('(item,n)=>item.textContent.slice(n)',offset)


METER = """() => {
  const r=EnspLab.appStore.revisions;
  return [state.history.length,state.redoHistory.length,r.editRev,r.networkRev,r.runtimeRev,
    state.events.length,state.packets.length,window.qaWrites,window.qaRemoves,
    state.running, state.redoHistory[0]===window.qaRedo,
    window.qaProbe===EnspLab.lifecycleManager.editProbe(),
    window.qaNodes.every((node,i)=>node===state.nodes[i]&&node.running)];
}"""


async def wait_for_state(page, predicate):
    end = asyncio.get_running_loop().time() + 10
    while not await page.evaluate(predicate):
        if asyncio.get_running_loop().time() >= end:
            raise AssertionError(predicate)
        await asyncio.sleep(0.04)


async def check_page(browser, name, target):
    ctx = await browser.new_context(viewport={'width':1366,'height':768}, accept_downloads=True)
    page = await ctx.new_page()
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)[:140]))
    page.set_default_timeout(10000)
    record = {}
    try:
        await page.goto(target)
        await page.wait_for_selector('.device[data-name="Access_SW"]')
        record['title'] = await page.title()
        assert 'RC1' in record['title'], record['title']
        assert await page.evaluate("!('showDirectoryPicker' in window)")
        assert await page.evaluate("[state.nodes.length,state.links.length]")==[7,6]
        record['layouts'] = await layouts(page)
        print(name, "layout", [(r["width"], r['outside'], r['tall']) for r in record['layouts']],flush=True)
        await page.set_viewport_size({'width':1366,'height':768})
        await page.screenshot(path=str(WORK / ('firefox-'+name+'.png')))
        await page.locator('#startBtn').click()
        await wait_for_state(page,"state.running && state.nodes.every(n=>n.running)")
        await page.locator('#fitBtn').click()
        await wait_for_state(page,"!uiRenderer.hasPendingFrame()")
        pc = page.locator('.device[data-name="PC1"]')
        switch = page.locator('.device[data-name="Access_SW"]')
        box = await pc.bounding_box()
        x, y = box['x']+box['width']/2, box['y']+box['height']/2
        old = await page.evaluate("getNode('n1').x")
        await page.mouse.move(x,y)
        await page.mouse.down()
        await page.mouse.move(x+42,y,steps=8)
        await page.mouse.up()
        moved = await page.evaluate("getNode('n1').x")
        assert moved>old, (old,moved)
        await page.keyboard.press('Control+z')
        await wait_for_state(page,"state.redoHistory.length===1")
        assert await page.evaluate("getNode('n1').x")==old
        await page.keyboard.press('Control+y')
        assert await page.evaluate("getNode('n1').x")==moved
        await switch.click()
        assert 'Enter system view' in await cli(page,'system-view')
        assert 'Error:' in await cli(page,'stp mode bogus')
        assert 'Error:' not in await cli(page,'stp mode rstp')
        await switch.dblclick()
        await page.locator('[data-window-tab="console"]').click()
        assert 'Enter system view' in await cli(page,'system-view',True)
        assert 'Error:' in await cli(page,'stp priority -1',True)
        assert 'stp mode rstp' in await cli(page,'display current-configuration',True)
        await page.locator('[data-vrp-window] [data-close-window]').click()
        await page.locator('[data-template="empty"]').click()
        await page.wait_for_selector('.project-switch-dialog')
        await page.keyboard.press('Escape')
        await page.wait_for_selector('.project-switch-dialog',state='detached')
        assert await page.evaluate('state.nodes.length')==7
        await page.evaluate("""() => {
          addAnnotationAt({x:90,y:60});undoTopology();clearSelection();
          window.qaRedo=state.redoHistory[0]; window.qaProbe=EnspLab.lifecycleManager.editProbe();
          window.qaNodes=state.nodes.slice();
          window.qaWrites=0;window.qaRemoves=0;
          const set=Storage.prototype.setItem,remove=Storage.prototype.removeItem;
          Storage.prototype.setItem=function(...args){window.qaWrites++; return set.apply(this,args)};
          Storage.prototype.removeItem=function(...args){window.qaRemoves++; return remove.apply(this,args)};
        }""")
        await wait_for_state(page,"!uiRenderer.hasPendingFrame()")
        await page.wait_for_timeout(850)
        start = await page.evaluate(METER)
        assert start[1]>0 and all(start[-4:]),start
        curve = []
        record['curve']=curve
        for i in range(1,33):
            width, height = SIZES[(i-1)%len(SIZES)]
            await page.set_viewport_size({'width':width, 'height':height})
            await page.locator('#exportEnsPBtn').click()
            assert '不支持直接写入文件夹' in await page.locator('.toast').inner_text()
            await page.locator('#exportEnsPNamedProject').click()
            assert '不支持直接写入文件夹' in await page.locator('.toast').inner_text()
            await page.wait_for_timeout(730)
            if i in POINTS:
                bounds = await page.evaluate(LAYOUT)
                assert bounds['outside']==0 and not bounds['unreachable'] and not bounds['tall'],bounds
                current = await page.evaluate(METER)
                curve.append([i]+[a-b for a,b in zip(current[:9],start[:9])])
                assert current==start,(i,current,start)
        await page.set_viewport_size({'width':1366,'height':768})
        async with page.expect_download() as notice:
            await page.locator('#exportBtn').click()
        download = await notice.value
        assert download.suggested_filename=='ensp-web-lab.json'
        raw = await download.path()
        data = json.loads(raw.read_text(encoding='utf8'))
        assert data['version']==2 and len(data['nodes'])==7 and len(data['links'])==6
        assert data['nodes'][0]['x']==moved
        assert data['nodes'][2]['stp']['mode']=='rstp'
        await page.locator('[data-template="empty"]').click()
        await page.locator('.project-switch-dialog [data-choice="save"]').click()
        await wait_for_state(page,"state.nodes.length===0")
        await page.locator('#importFile').set_input_files({'name':'test.json','mimeType':'application/json','buffer':raw.read_bytes()})
        await wait_for_state(page,'state.nodes.length===7')
        assert await page.evaluate("state.project.id")==data['project']['id']
        await wait_for_state(page,"JSON.parse(localStorage.getItem('ensp-web-lab-autosave-v2'))?.nodes.length===7")
        await page.reload()
        await page.wait_for_selector('.device[data-name="Access_SW"]')
        assert await page.evaluate("[state.project.id,getNode('n1').x,getNode('n3').stp.mode]")==[data['project']['id'],moved,'rstp']
        assert not errors, errors
        record['drag'] = [old,moved]
        record['downloadBytes'] = len(raw.read_bytes())
        record['directoryPicker'] = False
        record['errors']=errors
        assert all(r['outside']==0 and not r['tall'] and not r['over'] and not r['unreachable'] and min(r['canvas'])>0
                   for r in record['layouts']),record['layouts']
        print(name,'PASS',record['title'],flush=True)
    except Exception as error:
        record['failure'] = (type(error).__name__,str(error)[:650])
        record['errors']=errors
        await page.screenshot(path=str(WORK / ('firefox-'+name+'-error.png')))
        import traceback
        print(name,'FAIL',traceback.format_exc()[-650:],flush=True)
    finally:
        await ctx.close()
    return record


async def accept(browser,url):
    targets = {'root-file':(ROOT/'index.html').as_uri(),'cf-file':(ROOT/'cf_ver/public/index.html').as_uri(),
               'root-http':url+'root/index.html','cf-http':url+'cf/index.html'}
    outcomes=await asyncio.gather(*(check_page(browser,key,value) for key,value in targets.items()))
    return dict(zip(targets,outcomes))


if __name__ == '__main__':
    asyncio.run(main())
