// 历史包和当前两入口使用同一份内存工程。只读候选和跳过备份文件都必须跨过自动保存防抖。
import { points, quiet, startMeter } from './gates-r9.mjs';

// Node 无 DOMParser；只处理本测试导出器产生的元素、双引号属性和文本，不构造任何设备或链路。
export class TransferXml {
  parseFromString(xml) {
    const decode = text => text.replace(/&(amp|lt|gt|quot|apos);/g, (_, key) =>
      ({ amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" })[key]);
    function element(tagName, attributes = []) {
      return { tagName, attributes, children: [], text: '',
        getAttribute(key) { return attributes.find(item => item.name === key)?.value ?? null; },
        get textContent() { return this.text + this.children.map(item => item.textContent).join(''); },
        getElementsByTagName(tag) {
          return this.children.flatMap(item => [...(tag === '*' || item.tagName === tag ? [item] : []), ...item.getElementsByTagName(tag)]);
        }
      };
    }
    const doc = element('#document'), stack = [doc];
    const fail = () => { doc.children = [element('parsererror')]; return doc; };
    for (const token of xml.replace(/^<\?xml[^>]*\?>/, '').match(/<[^>]*>|[^<]+/g) || []) {
      if (!token.startsWith('<')) { stack.at(-1).text += decode(token); continue; }
      if (token.startsWith('</')) {
        if (stack.length < 2 || stack.pop().tagName !== token.slice(2, -1)) return fail();
        continue;
      }
      const name = token.match(/^<([\w.-]+)/)?.[1];
      if (!name) return fail();
      const attributes = Array.from(token.matchAll(/([\w.-]+)="([^"]*)"/g), match => ({ name: match[1], value: decode(match[2]) }));
      const child = element(name, attributes);
      stack.at(-1).children.push(child);
      if (!token.endsWith('/>')) stack.push(child);
    }
    if (stack.length !== 1 || doc.children.length !== 1) return fail();
    doc.documentElement = doc.children[0];
    return doc;
  }
}

export function folderFiles(entries) {
  return entries.map(({ name, content }) => {
    const file = new File([content], name.split(/[\\/]/).at(-1));
    Object.defineProperty(file, 'webkitRelativePath', { value: name });
    return file;
  });
}

export function pendingRedo(lab) {
  lab.addAnnotationAt({ x: 120, y: 90 });
  lab.undoTopology();
  lab.clock.tick(850);
  return lab.state.redoHistory[0];
}

async function sample(lab, action, read) {
  const measure = startMeter(lab), rows = [];
  for (let i = 1; i <= points.at(-1); i++) {
    await action(i);
    lab.clock.tick(700);
    if (points.includes(i)) rows.push({ ...measure(), ...read() });
  }
  return rows;
}

function result(rows, checks) {
  const passed = rows.every((row, i) => checks(row, points[i]) &&
    Object.entries(quiet).every(([key, value]) => row[key] === null || row[key] === value));
  return { verdict: passed ? 'PASS' : 'FAIL', rows };
}

async function extraCard(lab) {
  lab.DOMParser = TransferXml;
  lab.loadTemplate('empty');
  const id = lab.addDevice('server').id;
  const redo = pendingRedo(lab);
  const server = lab.getNode(id);
  server.enspId = '00000000-0000-4000-8000-000000000001';
  Object.assign(server.interfaces[1], { ip: '192.168.2.2', mask: '24' });
  server.interfaces.push({ ...server.interfaces[1], name: 'Ethernet0/0/3', ip: '192.168.3.2' });
  const xml = lab.buildPcXml(server);
  if (!lab.parsePcXml(xml).cards?.some(card => card.portName === 'Ethernet0/0/3')) {
    return { verdict: 'N/A', rows: null, reason: '不具备带端口名的第三张网卡导出和解析能力' };
  }
  const plan = lab.buildEnsPExportPlan(lab.serialize());
  const entry = plan.deviceFiles[0];
  if (!entry?.content.includes('192.168.3.2')) return { verdict: 'PRE', rows: null, reason: '候选前已丢失第三口配置' };
  const files = [{ name: `Lab/${entry.dirId}/PC.xml`, content: entry.content }];
  const folder = folderFiles(files), entries = await lab.readZipEntries(lab.createStoredZip(files));
  const imported = lab.parseImportedTopology(plan.topoXml, plan.topoFileName);
  let fromFolder = 0, fromZip = 0, ordinary = 0, exported = 0;
  const rows = await sample(lab, async () => {
    const directory = lab.buildImportedTopologyCandidate(imported, plan.topoFileName);
    const archive = lab.buildImportedTopologyCandidate(imported, plan.topoFileName);
    const a = await lab.applyEnsPDeviceConfigsToCandidate(folder, directory.idMap, directory.candidate);
    const b = await lab.applyEnsPZipConfigsToCandidate(entries, archive.idMap, archive.candidate);
    const nodes = [directory.candidate.nodes[0], archive.candidate.nodes[0]];
    const extra = node => node.interfaces.length === 3 && node.interfaces.some(port =>
      port.name === 'Ethernet0/0/3' && port.ip === '192.168.3.2' && port.mask === '255.255.255.0');
    fromFolder += Number(extra(nodes[0]));
    fromZip += Number(extra(nodes[1]));
    ordinary += Number(a.pc === 1 && b.pc === 1 && nodes.every(node => !node.interfaces[0].ip && node.interfaces[1].ip === '192.168.2.2'));
    exported += Number(nodes.every(node => lab.buildPcXml(node).includes('192.168.3.2')));
  }, () => ({ fromFolder, fromZip, ordinary, exported, keptRedo: !!redo && lab.state.redoHistory[0] === redo }));
  if (rows.some((row, i) => row.ordinary !== points[i])) return { verdict: 'PRE', rows: null, reason: '未能正常读取标准双口表' };
  return result(rows, (r, n) => r.keptRedo && r.fromFolder === n && r.fromZip === n && r.exported === n);
}

export const config = (name, last) => `sysname ${name}\ninterface GE0/0/0\n ip address 10.0.0.${last} 24\n#\nreturn`;

async function exactNames(lab) {
  lab.loadTemplate('empty');
  const router = lab.addDevice('router');
  const redo = pendingRedo(lab);
  const active = config('Active', 1), old = config('Old', 2);
  const ids = new Map([['device', router.id]]);
  const extract = files => lab.readZipEntries(lab.createStoredZip(files));
  const real = await extract([{ name: 'Lab/device/vrpcfg.cfg', content: active }]);
  const applied = await lab.applyEnsPZipConfigs(real, ids);
  const current = () => lab.getNode(router.id).interfaces[0].ip === '10.0.0.1' && lab.getNode(router.id).rawConfig === active;
  if (applied.vrp !== 1 || !current()) return { verdict: 'PRE', rows: null, reason: '正本 VRP 导入前置失败' };
  const backups = [{ name: 'Lab/device/old-vrpcfg.cfg', content: old }];
  const entries = await extract(backups), folder = folderFiles(backups);
  const nested = lab.createStoredZip([{ name: 'old-vrpcfg.cfg', content: old }, { name: 'vrpcfg.cfg', content: active }]);
  let folderSkipped = 0, zipSkipped = 0, preserved = 0, innerCorrect = 0;
  const rows = await sample(lab, async () => {
    folderSkipped += Number((await lab.applyEnsPDeviceConfigs(folder, ids)).vrp === 0);
    zipSkipped += Number((await lab.applyEnsPZipConfigs(entries, ids)).vrp === 0);
    preserved += Number(current());
    innerCorrect += Number(await lab.readZipEntryText(nested, 'vrpcfg.cfg') === active);
  }, () => ({ folderSkipped, zipSkipped, preserved, innerCorrect, keptRedo: !!redo && lab.state.redoHistory[0] === redo }));
  return result(rows, (r, n) => r.keptRedo && r.folderSkipped === n && r.zipSkipped === n && r.preserved === n && r.innerCorrect === n);
}

export const probes = { '54-1': extraCard, '54-2': exactNames };
