// RC1 独立格式预检。使用 Python 3 标准库校验保存到磁盘的 XML、ZIP 与 CRC。
// 仅生成内置模板及随附示例的脱敏样本，不接触用户工程，不能替代官方客户端实测。
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createLab } from './lab.mjs';
import { ALL_TEMPLATES } from './fixtures.mjs';
import { assertQuiet, copy, monitor, points } from './gates-r9.mjs';
import { pendingRedo, TransferXml } from './transfer-r12.mjs';

const dir = new URL('../tmp/rc1/interop/', import.meta.url);
mkdirSync(dir, { recursive: true });
const samples = ['vrp-r18', 'failover-r19', 'ospf-r20', 'abr-r21', 'handover-r22'];
const pairs = {
  campus: [[0,6]], datacenter: [[6,7],[0,7]], wlan: [[6,8],[7,8]],
  'lab-ospf': [[0,1]], 'lab-acl': [[0,4],[1,4,false]], 'lab-trunk-stick': [[0,1]],
  'lab-static': [[0,3]], 'vrp-r18': [[0,4],[0,5,false]], 'failover-r19': [[3,4]],
  'ospf-r20': [[0,4],[4,0]], 'abr-r21': [[0,6],[6,0]], 'handover-r22': [[0,4],[1,4]]
};

function prepare(lab, name) {
  if (name === 'catalog') {
    lab.loadTemplate('empty');
    const catalog = lab.EnspLab.Constants.catalog;
    assert.equal(catalog.length, 31);
    catalog.forEach(({ type, model }, index) => lab.addDevice(type,
      { x: 80 + (index % 6)*160, y: 80 + Math.floor(index/6)*120 }, { name: model, model }));
  } else if (samples.includes(name)) {
    const file = name + '.json';
    const raw = readFileSync(new URL(`../examples/${file}`, import.meta.url), 'utf8');
    const project = lab.parseImportedTopology(raw, file);
    assert.equal(project.mode, 'native');
    assert.ok(lab.hydrate(project.data));
  } else lab.loadTemplate(name);
  pendingRedo(lab);
  assert.ok(lab.state.redoHistory.length);
  lab.startSimulation();
}

function business(lab, name) {
  const n = lab.state.nodes;
  const result = [];
  if (name === 'handover-r22') {
    for (const i of [0,1]) {
      assert.ok(lab.requestDhcpLease(n[i]).ok);
      assert.equal(n[i].interfaces[0].ip, '192.0.2.' + (i+2));
      const response = lab.simulateHttpRequest(n[i], 'hq.test', 80, '/');
      assert.match(response, i ? /200 OK[\s\S]*HQ online/ : /ACL 3100/);
      result.push(i ? 'HTTP 200' : 'ACL 3100');
    }
  }
  if (name === 'failover-r19') {
    assert.match(lab.simulateHttpRequest(n[3], 'rail.test', 80, '/'), /branch online/);
    result.push('rail.test OK');
  }
  for (const [a,b,ok=true] of pairs[name] ?? []) {
    const packet = lab.runPing(n[a].id,n[b].id);
    assert.equal(packet.result, ok ? 'Success' : 'Failed', `${name} ${a}→${b}`);
    result.push({ from:n[a].name, to:n[b].name, ping:packet.result,
      path:packet.pathIds?.map(id=>lab.getNode(id).name),
      hops:ok ? lab.runTracert(n[a].id,n[b].id).hops.map(h=>h.ip) : [] });
  }
  return copy(result);
}

function topology(lab, ids) {
  const guid = node => ids ? ids.get(node.id) : node.enspId;
  const nodes = lab.state.nodes.map(node => ({
    guid:guid(node), name:node.name, model:node.model, type:node.type,
    ports:node.interfaces.filter(p=>lab.isPhysicalPort(p)).map(p=>p.name)
  }));
  const links = lab.state.links.map(l=>[guid(lab.getNode(l.a)),guid(lab.getNode(l.b)),l.aPort,l.bPort,l.cable]);
  return copy({nodes,links});
}

const results = [];
const seen = [];
for (const cloud of [false,true]) {
  for (const name of [...ALL_TEMPLATES,...samples,'catalog']) {
    const lab = createLab({ cloud });
    prepare(lab,name);
    let plan;
    const redo = lab.state.redoHistory[0];
    const rows = monitor(lab, () => {
      plan = lab.buildEnspExportPlan(lab.serialize(), { redactPasswords:true });
    }, () => ({ sameRedo: !!redo && redo === lab.state.redoHistory[0] }));
    assertQuiet(rows,{sameRedo:true});
    const source = topology(lab,plan.idMap);
    const entries = [{ name: name+'/'+name+'.topo', content:plan.topoXml }];
    for (const f of plan.deviceFiles) {
      entries.push({ name: `${name}/${f.dirId}/${f.fileName}`,
        content:f.kind === 'text' ? f.content : new Uint8Array(await f.content.arrayBuffer()) });
    }
    const archive = lab.createStoredZip(entries);
    const filename = (cloud ? 'cf-' : 'root-') + name + '.zip';
    const path = new URL(filename, dir);
    writeFileSync(path,new Uint8Array(await archive.arrayBuffer()));
    const bytes = readFileSync(path);
    const target = createLab({ cloud:!cloud });
    target.DOMParser = target.window.DOMParser = TransferXml;
    await target.importProject({target:{ files:[new File([bytes],filename)] }});
    target.startSimulation();
    assert.deepEqual(topology(target),source,filename);
    const before = business(lab,name);
    assert.deepEqual(business(target,name),before,filename);
    const hash = createHash('sha256').update(bytes).digest('hex');
    results.push({filename, hash, curve:rows, business:before, warnings:plan.warnings});
    seen.push({filename, name, ...source});
    console.log(filename, source.nodes.length,source.links.length,before.length);
  }
}

const independent = String.raw`
import sys, zipfile, io, json, uuid
from xml.etree import ElementTree as ET
assert __debug__
out = []
with zipfile.ZipFile('../interop-samples.zip','w',compression=zipfile.ZIP_DEFLATED) as bundle:
  for case in json.load(sys.stdin):
    filename, name, nodes, links = (case[k] for k in ('filename','name','nodes','links'))
    with zipfile.ZipFile(filename) as archive:
      assert archive.testzip() is None, filename
      topo = name+'/'+name+'.topo'
      xml = ET.fromstring(archive.read(topo))
      assert xml.tag == 'topo' and xml.get('version') == '1.3.00.100'
      devs = xml.findall('devices/dev')
      wires = xml.findall('lines/line')
      assert len(devs)==len(nodes) and len(wires)==len(links)
      assert len(archive.namelist())==len(set(archive.namelist()))==len(nodes)+1
      ports, occupied = {}, set()
      pc = vrp = 0
      for d, ref in zip(devs,nodes):
        guid = d.get('id')
        assert str(uuid.UUID(guid)).upper()==guid.upper() and guid not in ports
        assert [guid,d.get('name'),d.get('model')]==[ref[k] for k in ('guid','name','model')]
        ports[guid] = ref['ports']
        assert sum(int(it.get('count')) for it in d.findall('slot/interface'))==len(ports[guid]), (filename,ref)
        prefix = name+'/'+guid+'/'
        if ref['type'] in ['pc','server','client']:
          assert d.get('com_port')=='0'
          settings = ET.fromstring(archive.read(prefix+'PC.xml'))
          cards=settings.findall('.//NetCardNode')
          assert [c.findtext('portName') for c in cards]==ports[guid]
          assert all(c.findtext('ipaddr') and c.findtext('ipmask') for c in cards)
          assert not any(item.get('password') for item in settings.iter())
          pc+=1
        else:
          assert int(d.get('com_port'))==2000+vrp
          with zipfile.ZipFile(io.BytesIO(archive.read(prefix+'vrpcfg.zip'))) as config:
            assert config.testzip() is None and config.namelist()==['vrpcfg.cfg']
            cfg=config.read('vrpcfg.cfg').decode('utf-8')
            assert 'sysname '+d.get('name') in cfg, (filename,d.get('name'),cfg[:150])
          vrp+=1
      for w, link in zip(wires,links):
        a,b = w.get('srcDeviceID'), w.get('destDeviceID')
        pair, = w.findall('interfacePair')
        assert pair.get('indexScheme')=='list'
        assert [a,b,pair.get('srcPort'),pair.get('tarPort'),pair.get('lineName')]==link
        for guid, side in ((a,'src'),(b,'tar')):
          idx=int(pair.get(side+'Index'))
          assert idx>=0 and ports[guid][idx]==pair.get(side+'Port'), (filename,link,idx)
          assert (guid,idx) not in occupied
          occupied.add((guid,idx))
      out.append(dict(filename=filename,devices=len(devs),links=len(wires),ports=sum(map(len,ports.values())),pc=pc,vrp=vrp))
      if filename.startswith('root-'):
        for entry in archive.namelist(): bundle.writestr(entry,archive.read(entry))
with zipfile.ZipFile('../interop-samples.zip') as bundle:
  assert bundle.testzip() is None
  assert len(bundle.namelist())==len(set(bundle.namelist()))
print(json.dumps(out))
`;
const check = spawnSync(process.platform==='win32'?'python':'python3',['-X','utf8','-c',independent],
  {cwd:fileURLToPath(dir),encoding:'utf8',input:JSON.stringify(seen)});
if (check.error) throw check.error;
assert.equal(check.status,0,check.stderr);
const rows = JSON.parse(check.stdout);
const totals = Object.fromEntries(['devices','links','ports','pc','vrp'].map(k=>[k,rows.reduce((s,r)=>s+r[k],0)]));
writeFileSync(new URL('../interop-results.json',dir),JSON.stringify({points,totals,rows,results},null,2));
console.log('Python XML + nested ZIP + cross-import PASS',rows.length,totals);
