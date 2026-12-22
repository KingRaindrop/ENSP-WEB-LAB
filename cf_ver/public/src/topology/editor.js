(function (root) {
  "use strict";
  const ns = root.EnspLab;
  const { planLink, addLink } = ns.Graph;
  const { fakeMac } = ns.Utils;
  const { createDeviceObject, cloneDevice, uniqueName, allocateMac } = ns.Devices;

  // 以下操作只修改显式传入的拓扑。先完成校验再分配 ID，不读视口、不发通知。
  function addDevice(project, type, position, options = {}) {
    const id = `n${project.counters.node}`;
    const node = createDeviceObject(type, position, options, id, project.nodes);
    if (!options.name) node.name = uniqueName(project.nodes, node.name);
    if (!node.mac && !node.systemMac) {
      const mac = allocateMac(project.nodes, id);
      if (mac !== fakeMac(id)) node.mac = mac;
    }
    project.nodes.push(node);
    project.counters.node++;
    return node;
  }

  // 浅复制容器，旧对象只读；即使最后一根线失败也不会消耗活动项目的计数或留下半份粘贴。
  function pasteSelection(project, clipboard, { resetPorts = false } = {}) {
    if (!clipboard.nodes.length && !clipboard.links.length) return [];
    const draft = { ...project, counters: { ...project.counters }, nodes: [...project.nodes], links: [...project.links] };
    const ids = new Map();
    for (const source of clipboard.nodes) {
      if (ids.has(source.id)) throw new Error("剪贴板设备 ID 重复");
      const id = `n${draft.counters.node++}`;
      draft.nodes.push(cloneDevice(source, id, draft.nodes, project.stage, resetPorts));
      ids.set(source.id, id);
    }
    for (const link of clipboard.links) addLink(draft, ids.get(link.a), ids.get(link.b), link);
    project.nodes = draft.nodes;
    project.links = draft.links;
    project.counters = draft.counters;
    return [...ids.values()];
  }

  function removeItems(project, { nodes = new Set(), links = new Set(), annotations = new Set() }) {
    const removed = project.nodes.filter(node => nodes.has(node.id));
    const keepLinks = project.links.filter(l => !links.has(l.id) && !nodes.has(l.a) && !nodes.has(l.b));
    const keepNotes = project.annotations.filter(note => !annotations.has(note.id));
    const network = removed.length > 0 || keepLinks.length !== project.links.length;
    if (!network && keepNotes.length === project.annotations.length) return null;
    if (removed.length) project.nodes = project.nodes.filter(node => !nodes.has(node.id));
    project.links = keepLinks;
    project.annotations = keepNotes;
    return { removed, network };
  }

  ns.Topology = {
    addDevice, planLink, addLink, pasteSelection, removeItems,
    connect: addLink, paste: pasteSelection, remove: removeItems
  };
})(globalThis);
