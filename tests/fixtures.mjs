// B0.2 合成测试样本集：不含真实用户数据，用于回归、故障注入与对照测试。

export const NON_EMPTY_TEMPLATES = [
  'campus',
  'datacenter',
  'wlan',
  'lab-ospf',
  'lab-acl',
  'lab-trunk-stick',
  'lab-static'
];

export const ALL_TEMPLATES = [...NON_EMPTY_TEMPLATES, 'empty'];

/**
 * 构建最小直连主路 + RIP 备路拓扑：
 *   PC1 — AR1 —(直连主路 10.0.0.0/30)— AR2 — PC2
 *          └──── AR3 (RIP 备路) ──────┘
 */
export function buildDirectPrimaryRipBackupLab(lab) {
  lab.loadTemplate('empty');
  const [pc1, ar1, ar2, ar3, pc2] = ['pc', 'router', 'router', 'router', 'pc'].map((t, i) =>
    lab.addDevice(t, { x: 120 + i * 160, y: 200 })
  );
  Object.assign(pc1.interfaces[0], { ip: '192.168.1.10', mask: '24' });
  pc1.gateway = '192.168.1.1';
  Object.assign(pc2.interfaces[0], { ip: '192.168.2.10', mask: '24' });
  pc2.gateway = '192.168.2.1';
  Object.assign(ar1.interfaces[0], { ip: '192.168.1.1', mask: '24' });
  Object.assign(ar1.interfaces[1], { ip: '10.0.0.1', mask: '30' });
  Object.assign(ar1.interfaces[2], { ip: '10.0.1.1', mask: '30' });
  Object.assign(ar2.interfaces[0], { ip: '10.0.0.2', mask: '30' });
  Object.assign(ar2.interfaces[1], { ip: '192.168.2.1', mask: '24' });
  Object.assign(ar2.interfaces[2], { ip: '10.0.2.1', mask: '30' });
  Object.assign(ar3.interfaces[0], { ip: '10.0.1.2', mask: '30' });
  Object.assign(ar3.interfaces[1], { ip: '10.0.2.2', mask: '30' });
  const wire = (x, xi, y, yi) => lab.addLink(x.id, y.id, { aPort: x.interfaces[xi].name, bPort: y.interfaces[yi].name });
  const lPc1 = wire(pc1, 0, ar1, 0);
  const mainLink = wire(ar1, 1, ar2, 0);
  const lBackup1 = wire(ar1, 2, ar3, 0);
  const lBackup2 = wire(ar3, 1, ar2, 2);
  const lPc2 = wire(ar2, 1, pc2, 0);
  lab.startSimulation();
  lab.cli(ar1, 'sys', 'ip route-static 192.168.2.0 24 10.0.0.2', 'rip 1', 'version 2', 'undo summary', 'network 10.0.0.0', 'network 192.168.1.0');
  lab.cli(ar2, 'sys', 'ip route-static 192.168.1.0 24 10.0.0.1', 'rip 1', 'version 2', 'undo summary', 'network 10.0.0.0', 'network 192.168.2.0');
  lab.cli(ar3, 'sys', 'rip 1', 'version 2', 'undo summary', 'network 10.0.0.0');
  return { pc1, ar1, ar2, ar3, pc2, mainLink, links: { lPc1, mainLink, lBackup1, lBackup2, lPc2 } };
}

/**
 * 稀疏 ID + 旧版 Client 存档样本（合法，需无损迁移）。
 */
export function buildLegacySparseArchive() {
  return {
    version: 1,
    project: { id: 'legacy-sparse', name: 'LegacySparse.lab', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '' },
    nodes: [
      {
        id: 'n12',
        type: 'pc',
        model: 'Client',
        name: 'ClientLegacy',
        x: 120,
        y: 160,
        interfaces: [{ name: 'Ethernet0/0/1', ip: '192.168.10.10', mask: '24', status: 'up' }],
        gateway: '192.168.10.1'
      },
      {
        id: 'n30',
        type: 'router',
        model: 'AR2220',
        name: 'AR_Legacy',
        x: 340,
        y: 160,
        interfaces: [{ name: 'GE0/0/0', ip: '192.168.10.1', mask: '24', status: 'up' }]
      }
    ],
    links: [
      { id: 'l9', a: 'n12', b: 'n30', aPort: 'Ethernet0/0/1', bPort: 'GE0/0/0', status: 'up', cable: 'Auto' }
    ],
    annotations: [{ id: 't5', text: '旧存档标注', x: 100, y: 90 }],
    counters: { node: 2, link: 1, packet: 1, text: 1 }
  };
}

/**
 * 原始配置文本样本（含未识别扩展行）。
 */
export const RAW_CONFIG_SAMPLE = [
  '#',
  'sysname R_RawSample',
  '#',
  'custom-vendor-line keep-me',
  '#',
  'interface GE0/0/0',
  ' ip address 10.1.1.1 255.255.255.0',
  ' description uplink-keep',
  '#',
  'ip route-static 10.2.2.0 255.255.255.0 10.1.1.2',
  '#',
  'return'
].join('\n');

/**
 * 损坏文件样本集。
 */
export function buildCorruptedPayloads(validSnapshot) {
  const badRoutes = structuredClone(validSnapshot);
  badRoutes.nodes = badRoutes.nodes.slice(0, 1);
  badRoutes.nodes[0].routes = { broken: true };
  badRoutes.project = { ...(badRoutes.project || {}), name: 'bad-routes.lab' };
  badRoutes.links = [];

  const badProtocols = structuredClone(validSnapshot);
  badProtocols.nodes[0].protocols = 'not-an-object';

  const danglingLink = structuredClone(validSnapshot);
  danglingLink.links.push({ id: 'l999', a: 'n1', b: 'n_missing', aPort: 'GE0/0/0', bPort: 'GE0/0/0', status: 'up' });

  return {
    truncatedJsonText: '{"version":2,"project":{"name":"broken"},"nodes":[',
    badRoutesJson: JSON.stringify(badRoutes),
    badProtocolsJson: JSON.stringify(badProtocols),
    danglingLinkJson: JSON.stringify(danglingLink),
    badXmlText: '<topo><dev id="x" name="Broken"',
    badZipBytes: new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0xff, 0x00, 0x01])
  };
}
