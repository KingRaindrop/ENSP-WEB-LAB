import { monitor, points, quiet, copy, series } from './gates-r9.mjs';

const layout = lab => JSON.parse(lab.localStorage.getItem('ensp-web-lab-ui-v1'));
const missing = (reason, verdict = 'PRE') => ({ rows: null, verdict, reason });
const judge = (rows, test) => ({ rows, verdict: rows.every((row,i) => test(row,points[i])) ? 'PASS' : 'FAIL' });
const silent = row => Object.entries(quiet).every(([k,v]) => row[k] === null || row[k] === v);

export function edge(lab, kind = 'node', group = false) {
  lab.loadTemplate('lab-static');
  lab.addAnnotationAt({x:60,y:80});
  const data = copy(lab.serialize());
  data.nodes[0].x = 0;
  data.annotations.at(-1).x = 3.375;
  lab.hydrate(data);
  lab.startSimulation();
  lab.addAnnotationAt({x:100,y:100});
  lab.undoTopology();
  lab.startSimulation();
  lab.clearSelection();
  const node = lab.state.nodes[0], note = lab.state.annotations.at(-1);
  if (node.x !== 0 || note?.x !== 3.375) return null;
  if (group) {
    lab.state.multiSelected = [node.id];
    lab.state.multiAnnotations = [note.id];
  }
  const event = (x,y) => ({ clientX:50+x, clientY:110+y, button:0, currentTarget:lab.createMockElement(), stopPropagation(){} });
  const drag = (dx,dy,cancel=false) => {
    const isNode = kind === 'node';
    (isNode ? lab.startDrag : lab.startAnnotationDrag)(event(0,0),isNode ? node.id : note.id);
    const move = isNode ? lab.onDragMove : lab.onAnnotationDrag;
    move(event(80,40));
    move(event(dx,dy));
    if (cancel) {
      const c = lab.EnspLab.canvasController;
      (isNode ? c.cancelDrag : c.cancelAnnotationDrag)();
    } else (isNode ? lab.stopDrag : lab.stopAnnotationDrag)();
  };
  return { node, note, drag };
}

function returnToEdge(lab, kind, group) {
  const setup = edge(lab,kind,group);
  if (!setup) return missing('导入或撤销后无法保留原始边缘坐标');
  const {node,note,drag} = setup;
  const rows = monitor(lab,()=>drag(0,0),()=>({x:node.x,ax:note.x,running:lab.state.running,redoCount:lab.state.redoHistory.length}));
  return judge(rows,r=>silent(r) && r.x===0 && r.ax===3.375 && r.running);
}

export function cloneHits(lab, paste=false) {
  const [a,,,router,b] = lab.startLab('lab-acl');
  if (lab.runPing(a.id,b.id).result !== 'Success') return missing('ACL 对照流量不通');
  const hits = node => node.acls?.[3000]?.rules?.[0]?.matches;
  if (!(hits(router)>0)) return missing('原设备未记录命中');
  const initial = hits(router);
  lab.handleNodeClick(router.id);
  lab.copySelection();
  const original = JSON.stringify(lab.state.clipboard);
  const base = lab.state.nodes.length;
  let inherited = 0, configured = 0;
  const rows = monitor(lab,()=>{
    if (paste) lab.pasteSelection();
    else lab.duplicateDevice(router.id);
    const added = lab.state.nodes.at(-1);
    inherited += Number(hits(added)>0);
    configured += Number(added.id !== router.id && added.acls?.[3000]?.rules[0]?.action === router.acls[3000].rules[0].action);
  },()=>({inherited,configured,added:lab.state.nodes.length-base,source:hits(router)===initial,unchangedClipboard:JSON.stringify(lab.state.clipboard)===original}));
  return judge(rows,(r,n)=>!r.inherited && r.configured===n && r.added===n && r.source && r.unchangedClipboard);
}

function emptyPaste(lab, alias=false) {
  lab.startLab('lab-static');
  lab.addAnnotationAt({x:60,y:80});
  lab.undoTopology();
  lab.startSimulation();
  const project = lab.EnspLab?.appStore?.domains?.project;
  const paste = lab.EnspLab?.Topology?.[alias?'paste':'pasteSelection'];
  if (!paste || !project) return missing('缺少直接拓扑粘贴接口','N/A');
  const {nodes,links,counters} = project;
  const rows = monitor(lab,()=>paste(project,{nodes:[],links:[]}),()=>({
    sameNodes:nodes===project.nodes,sameLinks:links===project.links,sameCounters:counters===project.counters, running:lab.state.running, redoCount:lab.state.redoHistory.length
  }));
  return judge(rows,r=>silent(r) && r.sameNodes && r.sameLinks && r.sameCounters && r.running && r.redoCount===1);
}

// 仅补足 mock DOM 的浮窗控件与选择器。打开、绑定、定位、关闭和持久化仍走页面函数。
export function windowDom(lab) {
  const doc = lab.document;
  const {createElement,querySelector,querySelectorAll} = doc;
  lab.CSS ??= {escape:String};
  const windows = () => doc.body.children.filter(w=>w.dataset.endpointWindow || w.dataset.vrpWindow);
  doc.querySelectorAll = key => ['[data-endpoint-window], [data-vrp-window]','.device-window'].includes(key) ? windows() : querySelectorAll(key);
  doc.querySelector = key => {
    const match = key.match(/^\[data-(endpoint|vrp)-window="(.+)"\]$/);
    return match ? windows().find(w=>w.dataset[match[1]+'Window']===match[2]) ?? null : querySelector(key);
  };
  doc.createElement = tag => {
    const el = createElement(tag);
    if (tag==='div') {
      const controls = new Map();
      el.querySelector = key => {
        if (!controls.has(key)) {
          const control = createElement('input');
          control.querySelector = el.querySelector;
          controls.set(key,control);
        }
        return controls.get(key);
      };
    }
    return el;
  };
  return windows;
}

export function restoreLayout(lab, scroll=false) {
  const [pc,router] = lab.startLab('lab-static');
  const windows = windowDom(lab);
  lab.openEndpointWindow(pc.id);
  lab.openNetworkDeviceWindow(router.id);
  windows().forEach((win,i)=>{win.style.left=(55+i*100)+'px';win.style.top=(66+i*100)+'px';});
  lab.saveUiState();
  const view = lab.document.getElementById('stageViewport');
  if (scroll) {
    view.scrollLeft=150;
    view.scrollTop=80;
    lab.saveUiState();
    lab.clock.setManualRaf(true);
  }
  const before = layout(lab);
  if (before?.openWindows?.length!==2) return missing('未能建立两类可恢复浮窗');
  lab.state.pendingOpenWindows = copy(before.openWindows);
  const restore = () => {
    for (const win of windows()) { win._cleanup?.(); win.remove(); }
    if (scroll) {
      view.scrollLeft=view.scrollTop=0;
      lab.loadUiState();
    }
    lab.restoreOpenWindows();
    if (scroll) {
      lab.clock.flushRaf();
      view.emit('scroll');
    }
  };
  const rows = monitor(lab,restore,()=>({
    count:windows().length, same:JSON.stringify(before)===JSON.stringify(layout(lab)),
    positioned:windows().every((win,i)=>parseFloat(win.style.left)===55+i*100 && parseFloat(win.style.top)===66+i*100)
  }));
  return judge(rows,r=>silent(r) && r.same && r.positioned && r.count===2);
}

export function removedWindow(lab, router=false) {
  lab.startLab('lab-static');
  const windows = windowDom(lab);
  const keep = lab.state.nodes[0];
  lab.openEndpointWindow(keep.id);
  let stale = 0, preserved = 0, closed = 0, opened = 0;
  const rows = series(()=>{
    lab.addDevice(router?'router':'pc');
    lab.clock.tick(850);
    const id = lab.state.nodes.at(-1).id;
    (router?lab.openNetworkDeviceWindow:lab.openEndpointWindow)(id);
    if (layout(lab).openWindows.some(item=>item.id===id)) opened++;
    lab.undoTopology();
    lab.clock.tick(850);
    if (!lab.getNode(id) && windows().length===1) closed++;
    const entries = layout(lab).openWindows;
    stale += Number(entries.some(item=>item.id===id));
    preserved += Number(entries.some(item=>item.id===keep.id));
  },()=>({opened,closed,stale,preserved}));
  if (rows.some((r,i)=>r.closed!==points[i] || r.opened!==points[i])) return missing('撤销前未打开浮窗或撤销后设备及浮窗未消失');
  return judge(rows,(r,n)=>!r.stale && r.preserved===n);
}

function batchClose(lab) {
  if (!lab.removeItems) return missing('缺少批量删除接口','N/A');
  lab.startLab('lab-static');
  const windows = windowDom(lab);
  lab.openEndpointWindow(lab.state.nodes[0].id);
  let writes=0, closed=0;
  const rows=series(()=>{
    const ids=lab.state.nodes.slice(1,3).map(n=>n.id);
    ids.forEach(id=>lab.openNetworkDeviceWindow(id));
    lab.clock.tick(850);
    lab.storageStats.reset();
    lab.removeItems({nodes:new Set(ids)},'batch');
    lab.clock.tick(850);
    writes+=lab.storageStats.byKey['ensp-web-lab-ui-v1'] || 0;
    closed+=Number(windows().length===1 && layout(lab).openWindows.length===1 && !ids.some(id=>lab.getNode(id)));
    lab.undoTopology();
    lab.clock.tick(850);
  },()=>({writes,closed}));
  if (rows.some((r,i)=>r.closed!==points[i])) return missing('未能批量删除并撤销');
  return judge(rows,(r,n)=>r.writes===n);
}

export function fit(lab, unchanged=false) {
  lab.startLab('lab-static');
  const view = lab.document.getElementById('stageViewport');
  view.scrollTo = ({left,top})=>{
    const scrolled = left!==view.scrollLeft || top!==view.scrollTop;
    view.scrollLeft=left; view.scrollTop=top;
    if (scrolled) view.emit('scroll');
  };
  const setup = () => { view.scrollLeft=55; view.scrollTop=33; lab.setZoom(1.5); lab.clock.tick(850); };
  setup();
  lab.fitStage();
  lab.clock.tick(850);
  const expected=lab.state.zoom;
  let writes=0,final=0;
  const rows=monitor(lab,()=>{
    if (!unchanged) setup();
    const before=lab.storageStats.sets;
    lab.fitStage();
    lab.clock.tick(850);
    writes+=lab.storageStats.sets-before;
    const saved=layout(lab);
    final+=Number(saved.zoom===expected && saved.stageScrollLeft===0 && saved.stageScrollTop===0);
  },()=>({fitWrites:writes,final}));
  return judge(rows,(r,n)=>r.final===n && (unchanged ? silent(r) : r.fitWrites===n));
}

export const probes = {
  '66-1': lab=>returnToEdge(lab,'node',false),
  '66-1:note': lab=>returnToEdge(lab,'note',false),
  '66-1:mixed': lab=>returnToEdge(lab,'node',true),
  '66-1:noteMixed': lab=>returnToEdge(lab,'note',true),
  '67-1': lab=>cloneHits(lab),
  '67-1:paste': lab=>cloneHits(lab,true),
  '67-2': lab=>emptyPaste(lab,true),
  '67-2:pasteSelection': lab=>emptyPaste(lab),
  '68-1': lab=>restoreLayout(lab),
  '68-1:scroll': lab=>restoreLayout(lab,true),
  '68-1:batch': batchClose,
  '68-2': lab=>removedWindow(lab),
  '68-2:vrp': lab=>removedWindow(lab,true),
  '69-1': lab=>fit(lab),
  '69-1:unchanged': lab=>fit(lab,true)
};
