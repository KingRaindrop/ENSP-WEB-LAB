import { deflateRawSync } from 'node:zlib';
import { copy, points, quiet, startMeter } from './gates-r9.mjs';
import { folderFiles, pendingRedo, TransferXml } from './transfer-r12.mjs';

export const topology = `<topo><devices>
  <dev id="pc" model="PC" name="PC1" settings="-eth 0000-0000-ff01 -ipaddr 192.0.2.2 -ipmask 255.255.255.0 -gateway 192.0.2.1 -ipv4dns 192.0.2.9"/>
</devices><txttips>
  <txttip left="0" top="51" content="Y"/>
  <txttip left="48" top="0" content="X"/>
  <txttip left="0" top="0" content="Origin"/>
  <txttip content="Default"/>
</txttips></topo>`;

export function pcXml(address) {
  const fields = address ? `<gateway>${address}</gateway><ipv4dns>${address}</ipv4dns>` : '';
  return `<PC><FrameCfg><NetCardNode><ipaddr>192.0.2.2</ipaddr><ipmask>255.255.255.0</ipmask>${fields}</NetCardNode></FrameCfg></PC>`;
}

const unavailable = reason => ({ verdict: 'PRE', reason, rows: null });

// 所有版本都保留一条真实重做记录和活动对象。历史版本没有的修订号保留 null。
async function sample(lab, action) {
  lab.DOMParser = TransferXml;
  lab.loadTemplate('empty');
  lab.addDevice('pc', null, { running: true });
  lab.startSimulation();
  const redo = pendingRedo(lab), active = lab.state.nodes[0];
  const measure = startMeter(lab), running = active.running, before = JSON.stringify(active);
  const rows = [], totals = {};
  for (let i = 1; i <= points.at(-1); i++) {
    const checks = await action(active);
    for (const [key, ok] of Object.entries(checks)) totals[key] = (totals[key] ?? 0) + Number(ok);
    lab.clock.tick(700);
    if (points.includes(i)) rows.push({ ...measure(), ...totals,
      kept: !!redo && lab.state.redoHistory[0] === redo && lab.state.nodes[0] === active &&
        active.running === running && JSON.stringify(active) === before });
  }
  const passed = rows.every((row, i) => row.kept && Object.keys(totals).every(key => row[key] === points[i]) &&
    Object.entries(quiet).every(([key, value]) => row[key] === null || row[key] === value));
  return { verdict: passed ? 'PASS' : 'FAIL', rows };
}

async function topologyFields(lab, coordinates) {
  lab.DOMParser = TransferXml;
  const parse = text => lab.parseImportedTopology(text, 'lab.topo');
  const parsed = parse(topology);
  if (parsed.nodes[0]?.gateway !== '192.0.2.1' || parsed.nodes[0]?.ip !== '192.0.2.2/255.255.255.0') {
    return unavailable('基础地址或网关解析已失败');
  }
  if (coordinates && parsed.annotations?.length !== 4) return unavailable('未能解析四条标注');
  return sample(lab, () => {
    const imported = parse(topology);
    if (coordinates) {
      const [left, top, origin, fallback] = imported.annotations;
      return { left: left.x === 0 && left.y === 51, top: top.x === 48 && top.y === 0,
        origin: origin.x === 0 && origin.y === 0, fallback: fallback.x === 80 && fallback.y === 80 };
    }
    const preferred = parse(topology.replace('id="pc"', 'id="pc" system_mac="0000-0000-ff02"'));
    const node = imported.nodes[0];
    return { dns: node.dns === '192.0.2.9', fallbackMac: node.systemMac === '0000-0000-ff01',
      explicitMac: preferred.nodes[0].systemMac === '0000-0000-ff02' };
  });
}

async function pcOverrides(lab) {
  lab.DOMParser = TransferXml;
  const apply = (base, address) => {
    const node = copy(base);
    lab.applyPcConfig(node, lab.parsePcXml(pcXml(address)));
    return node;
  };
  const blank = { type: 'pc', interfaces: [{ name: 'Ethernet0/0/1' }], gateway: '', dns: '' };
  const zero = apply(blank, '0.0.0.0');
  if (zero.gateway || zero.dns) return unavailable('空白设备上 0.0.0.0 就没有转为空值，不能判断是否回退旧值');
  return sample(lab, active => {
    const base = { ...active, gateway: '192.0.2.1', dns: '192.0.2.9' };
    const cleared = apply(base, '0.0.0.0'), inherited = apply(base), edited = apply(base, '192.0.2.8');
    return { cleared: cleared.gateway === '' && cleared.dns === '', inherited: inherited.gateway === base.gateway && inherited.dns === base.dns,
      edited: edited.gateway === '192.0.2.8' && edited.dns === '192.0.2.8' };
  });
}

function corruptAddress(input) {
  const bytes = input.slice();
  const pos = Buffer.from(bytes).indexOf('192.0.2.2');
  if (pos < 0) throw Error('样本缺少待校验的地址');
  bytes[pos + 8] = '3'.charCodeAt(0);
  return bytes;
}

export async function archives(lab) {
  const name = 'Lab/test.topo';
  const files = [{ name, content: topology }, { name: 'Lab/pc/PC.xml', content: pcXml('192.0.2.8') }];
  const complete = new Uint8Array(await lab.createStoredZip(files).arrayBuffer());
  // 第一项文件数据完整、第二项和中央目录都缺失。另一个样本只改变一字节，XML 仍可解析。
  const partial = complete.slice(0, 30 + new TextEncoder().encode(name + topology).length);
  return { complete, partial, altered: corruptAddress(complete) };
}

async function archiveIntegrity(lab, kind) {
  const bytes = await archives(lab);
  const read = data => lab.readZipEntries(new File([data], 'test.zip'));
  const valid = await read(bytes.complete);
  if (valid.length !== 2 || new TextDecoder().decode(valid[0].data) !== topology) return unavailable('完整双文件 ZIP 未正确读取');
  return sample(lab, async () => {
    let rejected = false;
    try { await read(bytes[kind]); } catch (error) { rejected = /ZIP/.test(error.message); }
    const entries = await read(bytes.complete);
    return { rejected, intact: entries.length === 2 && new TextDecoder().decode(entries[1].data) === pcXml('192.0.2.8') };
  });
}

export const importZip = (lab, data) => lab.importProject({ target: { files: [new File([data], 'lab.zip')] } });
export const importFolder = (lab, entries) => (lab.importEnspFolder ?? lab.importEnsPFolder)({ target: { files: folderFiles(entries) } });

// 以真实导出器的 CRC 与文件名为基础，改为 deflate + 数据描述符，另加归档注释。
export async function streamedConfig(lab, text, signature) {
  const storedBytes = Buffer.from(await lab.createStoredZip([{ name: 'vrpcfg.cfg', content: text }]).arrayBuffer());
  const directory = storedBytes.readUInt32LE(storedBytes.length - 6);
  const local = storedBytes.subarray(0, 30 + storedBytes.readUInt16LE(26));
  const central = storedBytes.subarray(directory, -22);
  const end = storedBytes.subarray(-22);
  const compressed = deflateRawSync(text);
  const comment = Buffer.from('test archive');
  local.writeUInt16LE(0x0808, 6);
  local.writeUInt16LE(8, 8);
  local.fill(0, 14, 26);
  central.writeUInt16LE(0x0808, 8);
  central.writeUInt16LE(8, 10);
  central.writeUInt32LE(compressed.length, 20);
  const descriptor = Buffer.concat([Buffer.from(signature ? [0x50, 0x4b, 0x07, 0x08] : []), central.subarray(16, 28)]);
  end.writeUInt32LE(local.length + compressed.length + descriptor.length, 16);
  end.writeUInt16LE(comment.length, 20);
  return Buffer.concat([local, compressed, descriptor, central, end, comment]);
}

async function streamed(lab) {
  const content = 'sysname Test\n# 中文配置\nreturn';
  const signed = await streamedConfig(lab, content, true);
  const unsigned = await streamedConfig(lab, content, false);
  const correct = async bytes => {
    try { return await lab.readZipEntryTextFromBytes(bytes, 'vrpcfg.cfg') === content; }
    catch (error) {
      if (!/ZIP|zip/.test(error.message)) throw error;
      return false;
    }
  };
  return sample(lab, async () => ({ signed: await correct(signed), unsigned: await correct(unsigned) }));
}

async function rejectBeforeSwitch(lab, partialCase) {
  lab.DOMParser = TransferXml;
  lab.loadTemplate('empty');
  lab.addDevice('server', null, { running: true });
  lab.startSimulation();
  const redo = pendingRedo(lab), active = lab.state.nodes[0];
  const original = JSON.stringify(active);
  const { partial, altered } = await archives(lab);
  let prompts = 0, rejected = 0;
  lab.EnspEnhancements.showProjectSwitchDialog = async () => { prompts++; return 'discard'; };
  lab.console = { ...lab.console, error: error => { if (!/ZIP/.test(error.message)) throw error; } };
  const raw = 'sysname R1\ninterface GE0/0/0\n ip address 192.0.2.1 24\n#\nreturn';
  const valid = new Uint8Array(await lab.createStoredZip([{ name: 'vrpcfg.cfg', content: raw }]).arrayBuffer());
  const corrupt = corruptAddress(new Uint8Array(await lab.createStoredZip([{ name: 'vrpcfg.cfg', content: raw.replace('192.0.2.1', '192.0.2.2') }]).arrayBuffer()));
  const project = topology.replace('</devices>', '<dev id="r" model="AR2220" name="R1"/></devices><lines><line srcDeviceID="pc" destDeviceID="r"><interfacePair srcPort="Ethernet0/0/1" tarPort="GE0/0/0"/></line></lines>');
  const entries = content => [{ name: 'Lab/test.topo', content: project }, { name: 'Lab/r/vrpcfg.zip', content }];
  const broken = lab.createStoredZip(entries(corrupt));
  const read = startMeter(lab), rows = [];
  for (let i = 1; i <= points.at(-1); i++) {
    for (const data of partialCase ? [partial, null] : [altered, broken]) {
      if (data) await importZip(lab, data);
      else await importFolder(lab, entries(valid.slice(0, -22)));
      lab.clock.tick(700);
      rejected += Number(/ZIP/.test(lab.document.lastToast) && /截断|校验失败/.test(lab.document.lastToast));
    }
    if (points.includes(i)) rows.push({ ...read(), rejected,
      prompts: typeof lab.requestProjectSwitch === 'function' ? prompts : null,
      kept: JSON.stringify(active) === original && !!redo && lab.state.redoHistory[0] === redo && lab.state.nodes[0] === active });
  }
  const passed = rows.every((row, i) => row.kept && row.rejected === 2 * points[i] && !row.prompts &&
    Object.entries(quiet).every(([key, value]) => row[key] === null || row[key] === value));
  return { verdict: passed ? 'PASS' : 'FAIL', rows, raw, valid, entries, read, prompts: () => prompts };
}

export const probes = {
  '64-1': lab => topologyFields(lab, false),
  '64-2': lab => topologyFields(lab, true),
  '64-3': pcOverrides,
  '65-1': lab => archiveIntegrity(lab, 'partial'),
  '65-1:commit': lab => rejectBeforeSwitch(lab, true),
  '65-1:stream': streamed,
  '65-2': lab => archiveIntegrity(lab, 'altered'),
  '65-2:commit': lab => rejectBeforeSwitch(lab, false)
};
