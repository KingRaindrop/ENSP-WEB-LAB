import { copy, monitor, points, quiet, startMeter } from './gates-r9.mjs';

const judge = (rows, valid) => ({ rows, verdict: rows.every((row,i)=>valid(row,points[i])) ? 'PASS' : 'FAIL' });
const missing = reason => ({ rows:null, verdict:'PRE', reason });
const silent = row => Object.entries(quiet).every(([key,value])=>row[key]===null || row[key]===value);

export function inspectorName(lab, imported = true) {
  lab.startLab('lab-static');
  const data = copy(lab.serialize());
  const raw = 'SYSNAME    Router\r\n! keep\r\nreturn';
  Object.assign(data.nodes[1],{ name:'Router', rawConfig:imported ? raw : '' });
  lab.hydrate(data);
  lab.startSimulation();
  lab.addAnnotationAt({x:70,y:90});
  lab.undoTopology();
  lab.startSimulation();
  const node = lab.state.nodes[1];
  if (node.name !== 'Router' || (imported && node.rawConfig !== raw)) return null;
  // 每次重建属性栏都会生成新控件，不在模拟 DOM 中复用旧监听。
  const input = lab.createMockElement('input');
  const get = lab.document.getElementById;
  let initial = true;
  lab.document.getElementById = id => id === 'nodeName' && initial ? input : get(id);
  lab.handleNodeClick(node.id);
  initial = false;
  if (!input.listenerCount('input')) return null;
  const type = value => { input.value = value; input.emit('input'); };
  return {node, raw:node.rawConfig, input, type};
}

function restoreName(lab, imported) {
  const ready = inspectorName(lab,imported);
  if (!ready) return missing('撤销后无法保留设备名、原文或打开属性栏');
  const {node,raw,type} = ready;
  let leaked = 0, rewritten = 0;
  const rows = monitor(lab,i=>{
    type('TEMP'+i);
    leaked += Number(lab.serialize().nodes[1].name !== 'Router');
    type('Router'); // 失焦前改回初值，浏览器不会再派发 change。
    rewritten += Number(node.rawConfig !== raw);
  },()=>({leaked,rewritten,name:node.name,running:node.running,redoCount:lab.state.redoHistory.length}));
  return judge(rows,r=>silent(r) && !r.leaked && !r.rewritten && r.name==='Router' && r.running);
}

export function folderPanel(lab,key) {
  lab.startLab('lab-acl');
  lab.addAnnotationAt({x:60,y:70});
  lab.undoTopology();
  lab.startSimulation();
  const server = lab.state.nodes[4];
  const {http,ftp,dns} = server.services;
  const fields = { HttpEnabled:http.enabled, HttpPort:http.port, HttpRoot:http.root, HttpIndex:http.index,
    FtpEnabled:ftp.enabled, FtpPort:ftp.port, FtpRoot:ftp.root, FtpUser:ftp.user, FtpPassword:ftp.password,
    DnsEnabled:dns.enabled, DnsRecords:Object.entries(dns.records).map(pair=>pair.join(' ')).join('\n') };
  const controls = new Map(Object.entries(fields).map(([name,value])=>['#srv'+name+'-'+server.id,{value:String(value??''),checked:Boolean(value),focus(){}}]));
  const win = {querySelector:name=>controls.get(name)??null};
  function open() {
    lab.pickServerFolder(win,server,key);
    return lab.document.body.children.at(-1);
  }
  const count = () => lab.document.body.children.filter(el=>el.type==='file').length;
  function choose(folder,read=async()=>folder) {
    const input = open();
    input.files = [{name:'index.html',type:'text/html',size:32,lastModified:100,webkitRelativePath:folder+'/index.html',slice:()=>({text:read})}];
    return input.emit('change');
  }
  return {server,win,open,count,choose};
}

function cancelFolder(lab,key) {
  const {server,open,count} = folderPanel(lab,key);
  const service = server.services[key], files = service.files;
  const rows = monitor(lab,()=>open().emit('cancel'),()=>({
    pending:count(),same:service===server.services[key] && files===service.files,running:server.running,redoCount:lab.state.redoHistory.length
  }));
  return judge(rows,r=>silent(r) && !r.pending && r.same && r.running);
}

async function overlap(lab,key,reverse=false) {
  const {server,choose,count} = folderPanel(lab,key);
  const read = startMeter(lab), rows = [];
  let latest = 0;
  for (let i=1;i<=points.at(-1);i++) {
    const earlier = Promise.withResolvers(), later = Promise.withResolvers();
    const old = choose('old'+i,()=>earlier.promise), fresh = choose('new'+i,()=>later.promise);
    const settleOld = async () => { earlier.resolve('old'+i); await old; };
    const settleNew = async () => { later.resolve('new'+i); await fresh; };
    if (reverse) { await settleNew(); await settleOld(); }
    else { await settleOld(); await settleNew(); }
    lab.clock.tick(750);
    const service = server.services[key];
    latest += Number(service.root==='new'+i && service.files?.[0]?.content==='new'+i);
    if (points.includes(i)) rows.push({...read(),latest,pending:count(),running:server.running});
  }
  return judge(rows,(r,n)=>r.latest===n && !r.pending);
}

// 模拟原生选择器取当前挂在 body 上的菜单，不调用已移除控件的事件。
export function menus(lab) {
  const doc = lab.document;
  const query = doc.querySelector;
  const current = () => doc.body.children.find(child=>child.className.split(' ').includes('context-menu'))??null;
  doc.querySelector = name => name==='.context-menu' ? current() : query(name);
  const event = {clientX:20,clientY:30,preventDefault(){},stopPropagation(){},currentTarget:lab.createMockElement()};
  const open = (kind,id) => kind==='import' ? lab.showImportMenu(event) : lab.showContextMenu(event,kind,id);
  const click = (menu,action) => menu.emit('click',{target:{closest:()=>({dataset:{action}})}});
  const escape = () => lab.handleGlobalHotkeys({key:'Escape',target:doc.body,preventDefault(){}});
  return {open,current,click,escape};
}

function historyMenu(lab,kind) {
  lab.startLab('lab-static');
  lab.addAnnotationAt({x:150,y:170});
  const id = (kind==='node'?lab.state.nodes:lab.state.links)[0].id;
  const {open,current} = menus(lab);
  let visible=0, restored=0;
  const notes=lab.state.annotations.length;
  const measure=startMeter(lab), rows=[];
  for(let i=1;i<=points.at(-1);i++) {
    open(kind,id);
    if (!current()) return missing('无法打开对象菜单');
    lab.undoTopology();
    lab.clock.tick(750);
    restored+=Number(lab.state.annotations.length===notes-1);
    visible+=Number(!!current());
    open(kind,id);
    lab.redoTopology();
    lab.clock.tick(750);
    restored+=Number(lab.state.annotations.length===notes);
    visible+=Number(!!current());
    if (points.includes(i)) rows.push({...measure(),visible,restored});
  }
  if(restored!==2*points.at(-1)) return missing('标注撤销或重做不完整');
  return judge(rows,r=>r.visible===0);
}

function escapeMenu(lab,kind) {
  lab.startLab('lab-static');
  lab.addAnnotationAt({x:150,y:170});
  lab.undoTopology();
  lab.startSimulation();
  const id=lab.state.nodes[0].id;
  lab.handleNodeClick(id);
  const {open,current,escape} = menus(lab);
  let visible=0, retained=0;
  const rows=monitor(lab,()=>{
    open(kind,id);
    escape();
    visible+=Number(!!current());
    retained+=Number(lab.state.selected?.id===id);
  },()=>({visible,retained,running:lab.state.running,redoCount:lab.state.redoHistory.length}));
  return judge(rows,(r,n)=>silent(r) && r.visible===0 && r.retained===n && r.running);
}

export const probes = {
  '76-1': lab=>restoreName(lab,true), '76-1:generated': lab=>restoreName(lab,false),
  '77-1': lab=>cancelFolder(lab,'http'), '77-1:ftp': lab=>cancelFolder(lab,'ftp'),
  '77-2': lab=>overlap(lab,'http'), '77-2:ftp': lab=>overlap(lab,'ftp'),
  '77-2:reverse': lab=>overlap(lab,'http',true), '77-2:reverseFtp': lab=>overlap(lab,'ftp',true),
  '78-1': lab=>historyMenu(lab,'node'), '78-1:link': lab=>historyMenu(lab,'link'),
  '78-2': lab=>escapeMenu(lab,'node'), '78-2:import': lab=>escapeMenu(lab,'import')
};
