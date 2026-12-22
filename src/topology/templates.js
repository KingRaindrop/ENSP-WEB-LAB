(function (root) {
  "use strict";
  const ns = (root.EnspLab = root.EnspLab || {});
  const { defaultProtocols } = ns.Constants;
  const { normalizeStageSize } = ns.Utils;
  const { ensureInterface } = ns.Graph;
  const { ensureServerServices } = ns.Services;
  const { ensureAclStore } = ns.Engine.Policy;
  const titles = Object.freeze({
    campus: "EnterpriseCampus.lab",
    datacenter: "DataCenter.lab",
    wlan: "WLAN.lab",
    empty: "Untitled.lab",
    "lab-ospf": "OSPF实验.lab",
    "lab-acl": "ACL实验.lab",
    "lab-trunk-stick": "Trunk和单臂路由实验.lab",
    "lab-static": "静态路由实验.lab"
  });

  // 模板只构造临时候选；任何接线失败都不得替换当前项目。
  function buildTemplate(name, project, running) {
    if (!Object.hasOwn(titles, name)) throw new Error('未知实验模板：' + name);
    const draft = {
      project, nodes: [], links: [], annotations: [], stage: normalizeStageSize(),
      packets: [], events: [], seconds: 0, counters: { node: 1, link: 1, packet: 1, text: 1 }
    };
    const add = (type, x, y, options) => ns.Topology.addDevice(draft, type, { x, y }, { ...options, running });
    const addLink = (aId, bId, options) => ns.Topology.addLink(draft, aId, bId, options);
    const setIp = (node, ifaceName, ip, mask = "24", extra = {}) => Object.assign(ensureInterface(node, ifaceName), { ip, mask, ...extra });
    const addRoute = (node, dest, mask, nextHop) => node.routes.push({ dest, mask, nextHop });
    if (name === "campus") {
      const pc1 = add("pc", 180, 250, { name: "PC1" });
      const pc2 = add("pc", 180, 420, { name: "PC2" });
      const sw = add("switch", 420, 335, { name: "Access_SW" });
      const core = add("l3switch", 690, 335, { name: "Core_SW", protocols: { ...defaultProtocols("l3switch"), VLAN: true, OSPF: true, STP: true } });
      const ar = add("router", 950, 335, { name: "AR_Border", protocols: { ...defaultProtocols("router"), OSPF: true } });
      const fw = add("firewall", 1210, 335, { name: "USG_FW", protocols: { ...defaultProtocols("firewall"), ACL: true } });
      const sv = add("server", 690, 545, { name: "Server1" });
      sw.protocols.VLAN = true;
      sw.vlans = ["10", "20"];
      core.vlans = ["10", "20", "100"];
      sw.interfaces[0].vlan = "10";
      sw.interfaces[1].vlan = "20";
      core.interfaces[2].vlan = "100";
      for (const port of [sw.interfaces[2], core.interfaces[0]]) {
        Object.assign(port, { linkType: "trunk", trunkAllow: ["10", "20"] });
      }
      for (const [host, vlan, prefix] of [[pc1, "10", "192.168.10"], [pc2, "20", "192.168.20"], [sv, "100", "10.10.100"]]) {
        setIp(host, "Ethernet0/0/1", `${prefix}.10`);
        host.gateway = `${prefix}.1`;
        setIp(core, `Vlanif${vlan}`, host.gateway);
      }
      addLink(pc1.id, sw.id); addLink(pc2.id, sw.id); addLink(sw.id, core.id); addLink(core.id, ar.id); addLink(ar.id, fw.id); addLink(core.id, sv.id);
    }
    if (name === "datacenter") {
      const border = add("router", 1040, 250, { name: "DC_Border" });
      const fw = add("firewall", 800, 250, { name: "DC_FW" });
      const spine1 = add("l3switch", 560, 180, { name: "Spine1" });
      const spine2 = add("l3switch", 560, 320, { name: "Spine2" });
      const leaf1 = add("switch", 320, 180, { name: "Leaf1" });
      const leaf2 = add("switch", 320, 320, { name: "Leaf2" });
      const app = add("server", 120, 160, { name: "AppSrv" });
      const db = add("server", 120, 340, { name: "DbSrv" });
      [spine1, spine2, leaf1, leaf2].forEach((n) => { n.protocols.VLAN = true; n.protocols.STP = true; });
      setIp(border, "GE0/0/0", "172.20.0.1", "30");
      setIp(fw, "GE0/0/0", "172.20.0.2", "30");
      addRoute(border, "10.20.0.0", "24", "172.20.0.2");
      for (const [i, spine, server] of [[1, spine1, app], [2, spine2, db]]) {
        // 独立的上联和服务器网段，避免把两条防火墙链路桥进服务器 VLAN。
        spine.interfaces[0].vlan = String(100 + i);
        spine.vlans = ["1", String(100 + i)];
        setIp(fw, `GE1/0/${i - 1}`, `172.20.${i}.1`, "30");
        setIp(spine, `Vlanif${100 + i}`, `172.20.${i}.2`, "30");
        setIp(spine, "Vlanif1", `10.20.0.${i}`);
        setIp(server, "Ethernet0/0/1", `10.20.0.${i * 10}`);
        server.gateway = `10.20.0.${i}`;
        addRoute(spine, "0.0.0.0", "0", `172.20.${i}.1`);
        addRoute(fw, "10.20.0.0", "24", `172.20.${i}.2`);
      }
      ensureServerServices(app).http.enabled = true;
      app.protocols.HTTP = true;
      addLink(border.id, fw.id); addLink(fw.id, spine1.id); addLink(fw.id, spine2.id); addLink(spine1.id, leaf1.id); addLink(spine1.id, leaf2.id); addLink(spine2.id, leaf1.id); addLink(spine2.id, leaf2.id); addLink(leaf1.id, app.id); addLink(leaf2.id, db.id);
    }
    if (name === "wlan") {
      const cloud = add("cloud", 1160, 300, { name: "Internet" });
      const ar = add("router", 930, 300, { name: "AR_WAN" });
      const ac = add("ac", 680, 300, { name: "AC6605", protocols: { ...defaultProtocols("ac"), CAPWAP: true, WLAN: true, VLAN: true } });
      const sw = add("switch", 430, 300, { name: "PoE_SW", protocols: { ...defaultProtocols("switch"), VLAN: true, STP: true } });
      const ap1 = add("ap", 190, 190, { name: "AP_Office" });
      const ap2 = add("ap", 190, 420, { name: "AP_Guest" });
      const pc = add("pc", 150, 65, { name: "Wireless_Client", model: "STA" });
      const guest = add("pc", 150, 555, { name: "Guest_Client", model: "STA" });
      const web = add("server", 1410, 300, { name: "WLAN_Server" });
      setIp(ar, "GE0/0/0", "203.0.113.1");
      setIp(ar, "GE0/0/1", "192.168.50.1");
      setIp(web, "Ethernet0/0/1", "203.0.113.10");
      web.gateway = "203.0.113.1";
      ensureServerServices(web).http.enabled = true;
      web.protocols.HTTP = true;
      addLink(cloud.id, ar.id); addLink(ar.id, ac.id); addLink(ac.id, sw.id);
      for (const [ap, host, suffix] of [[ap1, pc, 10], [ap2, guest, 20]]) {
        setIp(host, "WLAN0", `192.168.50.${suffix}`);
        host.gateway = "192.168.50.1";
        host.notes = "无线接入按二层桥接模拟；可 ping 203.0.113.10 验证完整路径。";
        addLink(sw.id, ap.id, { bPort: "GE0/0/0" });
        addLink(ap.id, host.id, { aPort: "WLAN-Radio0", bPort: "WLAN0", cable: "Wireless" });
      }
      addLink(cloud.id, web.id);
    }
    if (name === "lab-ospf") {
      draft.stage = normalizeStageSize({ width: 2200, height: 1300 });
      const pc1 = add("pc", 120, 260, { name: "PC_A" });
      const pc2 = add("pc", 1780, 260, { name: "PC_B" });
      const r1 = add("router", 430, 250, { name: "AR1", protocols: { ...defaultProtocols("router"), OSPF: true } });
      const r2 = add("router", 860, 250, { name: "AR2", protocols: { ...defaultProtocols("router"), OSPF: true } });
      const r3 = add("router", 1290, 250, { name: "AR3", protocols: { ...defaultProtocols("router"), OSPF: true } });
      setIp(pc1, "Ethernet0/0/1", "192.168.10.10", "24"); pc1.gateway = "192.168.10.1";
      setIp(pc2, "Ethernet0/0/1", "192.168.30.10", "24"); pc2.gateway = "192.168.30.1";
      setIp(r1, "GE0/0/0", "192.168.10.1", "24"); setIp(r1, "GE0/0/1", "10.0.12.1", "30");
      setIp(r2, "GE0/0/0", "10.0.12.2", "30"); setIp(r2, "GE0/0/1", "10.0.23.1", "30");
      setIp(r3, "GE0/0/0", "10.0.23.2", "30"); setIp(r3, "GE0/0/1", "192.168.30.1", "24");
      [r1, r2, r3].forEach((r, index) => {
        r.ospf.process = "1";
        r.ospf.routerId = `1.1.1.${index + 1}`;
        r.ospf.areas = ["0.0.0.0"];
        r.ospf.networks = r.interfaces.filter((i) => i.ip).map((i) => ({ area: "0.0.0.0", network: i.ip, wildcard: "0.0.0.0" }));
        r.notes = "已预配置 OSPF area 0；验证 PC_A ping PC_B。";
      });
      addLink(pc1.id, r1.id, { aPort: "Ethernet0/0/1", bPort: "GE0/0/0", cable: "Copper" });
      addLink(r1.id, r2.id, { aPort: "GE0/0/1", bPort: "GE0/0/0", cable: "Copper" });
      addLink(r2.id, r3.id, { aPort: "GE0/0/1", bPort: "GE0/0/0", cable: "Copper" });
      addLink(r3.id, pc2.id, { aPort: "GE0/0/1", bPort: "Ethernet0/0/1", cable: "Copper" });
    }
    if (name === "lab-acl") {
      draft.stage = normalizeStageSize({ width: 2000, height: 1200 });
      const pcAllow = add("pc", 120, 220, { name: "PC_Allow" });
      const pcBlock = add("pc", 120, 420, { name: "PC_Block" });
      const sw = add("switch", 390, 320, { name: "Access_SW", protocols: { ...defaultProtocols("switch"), VLAN: true } });
      const ar = add("router", 760, 320, { name: "AR_ACL", protocols: { ...defaultProtocols("router"), ACL: true, Static: true } });
      const server = add("server", 1180, 320, { name: "Web_Server" });
      setIp(pcAllow, "Ethernet0/0/1", "192.168.10.10", "24"); pcAllow.gateway = "192.168.10.1";
      setIp(pcBlock, "Ethernet0/0/1", "192.168.10.20", "24"); pcBlock.gateway = "192.168.10.1";
      setIp(ar, "GE0/0/0", "192.168.10.1", "24"); setIp(ar, "GE0/0/1", "10.10.10.1", "24");
      setIp(server, "Ethernet0/0/1", "10.10.10.10", "24"); server.gateway = "10.10.10.1";
      ensureServerServices(server).http.enabled = true; server.protocols.HTTP = true;
      ar.notes = "ACL 3000 样板：允许 192.168.10.10 访问服务器，拒绝 192.168.10.20。可在 AR_ACL 上继续补充 acl/traffic-filter。";
      ar.aclRules = ["rule permit ip source 192.168.10.10 0 destination 10.10.10.10 0", "rule deny ip source 192.168.10.20 0 destination 10.10.10.10 0"];
      ensureAclStore(ar);
      ensureInterface(ar, "GE0/0/1").trafficFilters = { outbound: "3000" };
      addLink(pcAllow.id, sw.id, { cable: "Copper" }); addLink(pcBlock.id, sw.id, { cable: "Copper" });
      addLink(sw.id, ar.id, { aPort: "GE0/0/3", bPort: "GE0/0/0", cable: "Copper" });
      addLink(ar.id, server.id, { aPort: "GE0/0/1", bPort: "Ethernet0/0/1", cable: "Copper" });
    }
    if (name === "lab-trunk-stick") {
      draft.stage = normalizeStageSize({ width: 1900, height: 1200 });
      const pc10 = add("pc", 120, 210, { name: "PC_VLAN10" });
      const pc20 = add("pc", 120, 430, { name: "PC_VLAN20" });
      const sw = add("switch", 480, 320, { name: "S5700", protocols: { ...defaultProtocols("switch"), VLAN: true, STP: true } });
      const ar = add("router", 860, 320, { name: "AR_Stick", protocols: { ...defaultProtocols("router"), Static: true } });
      setIp(pc10, "Ethernet0/0/1", "192.168.10.10", "24"); pc10.gateway = "192.168.10.1";
      setIp(pc20, "Ethernet0/0/1", "192.168.20.10", "24"); pc20.gateway = "192.168.20.1";
      sw.vlans = ["10", "20"];
      ensureInterface(sw, "GE0/0/1").vlan = "10";
      ensureInterface(sw, "GE0/0/2").vlan = "20";
      Object.assign(ensureInterface(sw, "GE0/0/3"), { linkType: "trunk", trunkAllow: ["10", "20"] });
      setIp(ar, "GE0/0/0.10", "192.168.10.1", "24", { dot1q: "10" });
      setIp(ar, "GE0/0/0.20", "192.168.20.1", "24", { dot1q: "20" });
      sw.notes = "GE0/0/1 access VLAN10，GE0/0/2 access VLAN20，GE0/0/3 trunk allow-pass vlan 10 20。";
      ar.notes = "单臂路由子接口已预置：GE0/0/0.10 dot1q 10、GE0/0/0.20 dot1q 20。";
      addLink(pc10.id, sw.id, { aPort: "Ethernet0/0/1", bPort: "GE0/0/1", cable: "Copper" });
      addLink(pc20.id, sw.id, { aPort: "Ethernet0/0/1", bPort: "GE0/0/2", cable: "Copper" });
      addLink(sw.id, ar.id, { aPort: "GE0/0/3", bPort: "GE0/0/0", cable: "Copper" });
    }
    if (name === "lab-static") {
      draft.stage = normalizeStageSize({ width: 2100, height: 1200 });
      const pc1 = add("pc", 120, 320, { name: "PC_Left" });
      const r1 = add("router", 430, 320, { name: "AR_Left", protocols: { ...defaultProtocols("router"), Static: true } });
      const r2 = add("router", 860, 320, { name: "AR_Right", protocols: { ...defaultProtocols("router"), Static: true } });
      const pc2 = add("pc", 1230, 320, { name: "PC_Right" });
      setIp(pc1, "Ethernet0/0/1", "192.168.1.10", "24"); pc1.gateway = "192.168.1.1";
      setIp(pc2, "Ethernet0/0/1", "192.168.2.10", "24"); pc2.gateway = "192.168.2.1";
      setIp(r1, "GE0/0/0", "192.168.1.1", "24"); setIp(r1, "GE0/0/1", "10.0.0.1", "30");
      setIp(r2, "GE0/0/0", "10.0.0.2", "30"); setIp(r2, "GE0/0/1", "192.168.2.1", "24");
      addRoute(r1, "192.168.2.0", "255.255.255.0", "10.0.0.2");
      addRoute(r2, "192.168.1.0", "255.255.255.0", "10.0.0.1");
      r1.notes = "已配置到 192.168.2.0/24 的静态路由，验证 PC_Left ping PC_Right。";
      r2.notes = "已配置到 192.168.1.0/24 的静态路由，验证 PC_Right ping PC_Left。";
      addLink(pc1.id, r1.id, { cable: "Copper" }); addLink(r1.id, r2.id, { cable: "Copper" }); addLink(r2.id, pc2.id, { cable: "Copper" });
    }
    return draft;
  }

  ns.Templates = { titles, buildTemplate, build: buildTemplate };
})(globalThis);
