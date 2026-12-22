import { copy, points, quiet, startMeter } from './gates-r9.mjs';
import { pendingRedo, TransferXml, folderFiles } from './transfer-r12.mjs';

const unavailable = reason => ({ verdict: 'N/A', rows: null, reason });
const blocked = reason => ({ verdict: 'PRE', rows: null, reason });
const parse = (lab, text) => lab.parseImportedTopology(text, 'graph.xml');
const rejected = action => {
  try { action(); } catch { return true; }
  return false;
};

// 同一条输入用于 v1.1.2、冻结版和两份当前入口，保留真实重做项与活动对象作对照。
async function inspect(lab, action, setup) {
  lab.DOMParser = TransferXml;
  lab.loadTemplate('empty');
  lab.addDevice('server', null, { running: true });
  lab.startSimulation();
  const redo = pendingRedo(lab), active = lab.state.nodes[0];
  if (setup) await setup(active);
  const meter = startMeter(lab), before = JSON.stringify(active), running = lab.state.running;
  const rows = [], total = {};
  for (let i = 1; i <= points.at(-1); i++) {
    const checks = await action(active);
    for (const [key, value] of Object.entries(checks)) total[key] = (total[key] ?? 0) + Number(value);
    lab.clock.tick(700);
    if (points.includes(i)) rows.push({ ...meter(), ...total, kept: !!redo && lab.state.redoHistory[0] === redo &&
      lab.state.nodes[0] === active && running === lab.state.running && JSON.stringify(active) === before });
  }
  const pass = rows.every((row, i) => row.kept && Object.keys(total).every(key => row[key] === points[i]) &&
    Object.entries(quiet).every(([key, value]) => row[key] === null || row[key] === value));
  return { verdict: pass ? 'PASS' : 'FAIL', rows };
}

const pair = '<node id="a" type="pc"/><node id="b" type="pc"/>';
const edge = '<link source="a" target="b"/>';
const fault = { status: 'down', bandwidth: 100, latency: 0, loss: 12 };
const preserved = link => Object.entries(fault).every(([field, value]) => link?.[field] === value);

function genericXml(lab, kind) {
  lab.DOMParser = TransferXml;
  const valid = text => {
    try {
      const data = parse(lab, text);
      return data.nodes.length === 2 && data.nodes[0].id === 'a' && data.nodes[1].id === 'b' &&
        data.links.length === 1 && data.links[0].source === 'a' && data.links[0].target === 'b';
    } catch { return false; }
  };
  if (!valid('<graph>' + pair + edge + '</graph>')) return blocked('普通 XML 双节点连线未解析');
  if (kind === 'fault') {
    const json = lab.parseImportedTopology(JSON.stringify({ nodes: [{ id: 'a' }, { id: 'b' }],
      links: [{ source: 'a', target: 'b', ...fault }] }), 'graph.json');
    if (!preserved(json.links[0])) return unavailable('通用拓扑尚未建模链路故障字段');
  }
  return inspect(lab, () => {
    if (kind === 'wrapper') {
      const wrapped = tag => valid('<graph><nodes>' + pair + '</nodes><' + tag + 's><' + tag +
        ' source="a" target="b"/></' + tag + 's></graph>');
      return { links: wrapped('link'), edges: wrapped('edge'), cables: wrapped('cable'),
        lines: wrapped('line'), connections: wrapped('connection'), flat: valid('<graph>' + pair + edge + '</graph>') };
    }
    if (kind === 'named') {
      return { graph: valid('<graph id="G">' + pair + edge + '</graph>'),
        port: valid('<network>' + nested('<interface name="GE0/0/1"/>') + '</network>'),
        style: valid('<network>' + nested('<graphics id="style"/>') + '</network>'),
        group: valid('<network><nodes name="Group">' + pair + '</nodes>' + edge + '</network>') };
    }
    if (kind === 'metadata') {
      return { interface: valid('<network>' + nested('<interface uuid="p1"/>') + '</network>'),
        graphics: valid('<network>' + nested('<graphics uuid="style"/>') + '</network>'),
        flat: valid('<network>' + pair + edge + '</network>') };
    }
    if (kind === 'uuid') {
      const raw = '<graph>' + pair + edge + '</graph>';
      return { uuid: valid(raw.replaceAll('id=', 'uuid=')), mixed: valid(raw.replace('id=', 'uuid=')),
        priority: valid(raw.replace('id="a"', 'id="a" uuid="different"')) };
    }
    if (kind === 'fault') {
      const link = fields => parse(lab, '<graph>' + pair + '<link source="a" target="b" ' + fields + '/></graph>').links[0];
      const normal = link('');
      return { fault: preserved(link('status="down" bandwidth="100" latency="0" loss="12"')),
        normal: normal.status === 'up' && normal.latency === 1 && normal.bandwidth === 1000 && normal.loss === 0 };
    }
    const layout = raw => lab.layoutImportedNodes(lab.parseImportedTopology(raw, 'sample.lab').nodes);
    const spaced = raw => {
      const [a, b] = layout(raw);
      return a.x !== b.x && a.y === b.y && a.y > 0;
    };
    const [a, b] = layout('<graph><node id="a" x="0"/><node id="b" y="0"/></graph>');
    return { xml: spaced('<graph>' + pair + '</graph>'),
      ensp: spaced('<topo><devices><dev id="a" model="PC"/><dev id="b" model="PC"/></devices></topo>'),
      csv: spaced('node,a,pc,,,192.0.2.1/24\nnode,b,pc,,,192.0.2.2/24'),
      json: spaced('{"nodes":[{"id":"a","x":" ","y":""},{"id":"b","x":"","y":""}]}'),
      zero: a.x === 0 && b.y === 0 && a.y > 0 && b.x > 0 };
  });
}

function nested(content) {
  return '<node id="a" type="router">' + content + '</node><node id="b" type="pc"/>' + edge;
}

function partialPc(lab, services = false) {
  lab.DOMParser = TransferXml;
  const xml = services
    ? '<PC><ServerServices><Http enabled="1" port="8080"><Index>new</Index></Http></ServerServices></PC>'
    : '<PC><gateway>10.10.10.88</gateway></PC>';
  if (services && !lab.parsePcXml(xml).services?.http) return unavailable('尚无 PC.xml 的服务扩展段');
  return inspect(lab, node => {
    const target = copy(node);
    Object.assign(target.interfaces[0], { ip: '10.10.10.10', mask: '24' });
    target.gateway = '10.10.10.1';
    lab.applyPcConfig(target, lab.parsePcXml(xml));
    const iface = target.interfaces[0];
    return { retained: iface.ip === '10.10.10.10' && iface.mask === '24',
      changed: services ? target.services.http.port === 8080 && target.services.http.index === 'new'
        : target.gateway === '10.10.10.88' };
  });
}

export function serverXml(http = '8080', ftp = '2121', index = 'home') {
  return '<PC><FrameCfg><NetCardNode><ipaddr>192.0.2.2</ipaddr><ipmask>255.255.255.0</ipmask></NetCardNode></FrameCfg>' +
    '<ServerServices><Http enabled="1" port="' + http + '"><Index>' + index + '</Index></Http>' +
    '<Ftp enabled="0" port="' + ftp + '"><File path="a.txt" name="a.txt">A</File></Ftp>' +
    '<Dns enabled="1"><Record host="site.lab" ip="192.0.2.2" /></Dns></ServerServices></PC>';
}

async function serverCase(lab, kind) {
  lab.DOMParser = TransferXml;
  if (kind === 'native') {
    if (!lab.prepareProjectCandidate) return unavailable('没有独立 v2 候选校验入口');
    return inspect(lab, node => {
      const check = (key, port) => {
        const saved = { version: 2, nodes: [copy(node)] };
        saved.nodes[0].services[key].port = port;
        return lab.prepareProjectCandidate(saved).nodes[0].services[key].port;
      };
      return { http: rejected(() => check('http', 65536)), ftp: rejected(() => check('ftp', -1)),
        valid: check('http', 1) === 1 && check('ftp', '65535') === '65535' };
    });
  }
  if (kind === 'warning' && !lab.buildEnsPExportPlan) return unavailable('没有独立导出计划及警告');
  const initial = lab.parsePcXml(serverXml());
  if (!initial.services?.http) return unavailable('尚无 PC.xml 的服务扩展段');
  if (initial.services.http.port !== 8080 || initial.services.ftp.port !== 2121) return blocked('普通服务端口未解析');
  if (kind === 'warning') {
    return inspect(lab, node => {
      const disabled = copy(node);
      Object.assign(disabled.services.ftp, { enabled: false, password: 'TEST-ONLY-85' });
      const plan = redactPasswords => lab.buildEnsPExportPlan({ nodes: [disabled] }, { redactPasswords });
      const plain = plan(false), hidden = plan(true);
      const warning = data => data.warnings.some(message => message.includes('明文 FTP 密码'));
      return { plain: plain.deviceFiles[0].content.includes('TEST-ONLY-85'), warned: warning(plain),
        redacted: !hidden.deviceFiles[0].content.includes('TEST-ONLY-85') && !warning(hidden) };
    });
  }
  if (kind === 'ports') {
    return inspect(lab, node => {
      const apply = xml => {
        const target = copy(node);
        lab.applyPcConfig(target, lab.parsePcXml(xml));
        return target.services;
      };
      const valid = apply(serverXml('65535', '1'));
      return { http: rejected(() => apply(serverXml('0'))), ftp: rejected(() => apply(serverXml('80', '65536'))),
        decimal: rejected(() => apply(serverXml('8.1'))), valid: valid.http.port === 65535 && valid.ftp.port === 1 };
    });
  }
  if (kind === 'index') {
    return inspect(lab, node => {
      const restore = index => {
        const source = copy(node), target = copy(node);
        source.services.http.index = index;
        lab.applyPcConfig(target, lab.parsePcXml(lab.buildPcXml(source)));
        return target.services.http.index === index;
      };
      return { empty: restore(''), regular: restore('Hello & <lab>') };
    });
  }
  const entries = [{ name: 'lab/server/PC.xml', content: serverXml() }];
  const files = folderFiles(entries), archive = await lab.readZipEntries(lab.createStoredZip(entries));
  const references = node => [node.services, node.services.http, node.services.ftp, node.services.ftp.files,
    node.services.ftp.files[0], node.services.dns.records];
  async function retained(node, apply) {
    const before = references(node);
    const result = await apply();
    return result?.pc !== 0 && references(node).every((item, i) => item && item === before[i]);
  }
  return inspect(lab, async node => {
    const ids = new Map([['server', node.id]]);
    return { direct: await retained(node, () => lab.applyPcConfig(node, lab.parsePcXml(serverXml()))),
      folder: await retained(node, () => lab.applyEnsPDeviceConfigs(files, ids)),
      zip: await retained(node, () => lab.applyEnsPZipConfigs(archive, ids)) };
  }, node => lab.applyPcConfig(node, initial));
}

export const probes = {
  '84-1': lab => genericXml(lab, 'wrapper'),
  '84-1:named': lab => genericXml(lab, 'named'),
  '84-1:metadata': lab => genericXml(lab, 'metadata'),
  '84-2': lab => genericXml(lab, 'position'),
  '84-3': lab => genericXml(lab, 'uuid'),
  '84-4': lab => genericXml(lab, 'fault'),
  '85-1': lab => serverCase(lab, 'same'),
  '85-2': lab => serverCase(lab, 'ports'),
  '85-2:native': lab => serverCase(lab, 'native'),
  '85-3': lab => serverCase(lab, 'warning'),
  '85-4': lab => serverCase(lab, 'index'),
  '85-5': lab => partialPc(lab),
  '85-5:service': lab => partialPc(lab, true)
};
