import { copy, monitor, quiet, points } from './gates-r9.mjs';
import { endpointWindow } from './state-r12.mjs';

const HISTORY = 'ensp-web-lab-projects-v2';
const AUTO = 'ensp-web-lab-autosave-v2';
const silent = row => Object.entries(quiet).every(([key,value]) => row[key] === null || row[key] === value);
const missing = reason => ({rows:null,reason,verdict:'PRE'});
const judge = (rows,accept) => ({rows,verdict:rows.every((row,i)=>accept(row,points[i]))?'PASS':'FAIL'});

// 让重做栈中确实有一条可恢复内容。各版以操作开始时的实际电源为准。
function prepareRedo(lab) {
  lab.addAnnotationAt({x:210,y:110});
  lab.undoTopology();
  lab.clock.tick(850);
  return !lab.state.annotations.length && lab.state.redoHistory.length === 1;
}

export function firstHistoryCase(lab, action='save') {
  lab.startLab('lab-static');
  lab.addDevice('router',null,{running:true}); // 已有未入历史的本地编辑，不能套用未改模板的离开规则。
  if (!prepareRedo(lab) || lab.savedProjects().length) return missing('不能建立无历史记录且可重做的工作区');
  // v1.1.2 的 serialize 返回活动节点引用。模拟另一页前必须像真实存储那样断开全部引用。
  const data=copy(lab.serialize());
  data.nodes[0].name='OTHER_PAGE';
  if (lab.state.nodes[0].name===data.nodes[0].name) return missing('外部编辑与本页未隔离');
  const history=JSON.stringify([{...data.project,data}]), auto=JSON.stringify(data);
  const id=data.project.id;
  let kept=0, blocked=0;
  const running=lab.state.nodes.map(node=>node.running);
  const rows=monitor(lab,i=>{
    lab.rawStorage.set(HISTORY,history);
    lab.rawStorage.set(AUTO,auto);
    if (action==='edit') lab.addAnnotationAt({x:120+i,y:105});
    else if (action==='delete') {
      lab.document.getElementById('projectSelect').value=id;
      lab.deleteSelectedProject();
      blocked+=Number(/其他页面/.test(lab.document.lastToast));
    } else blocked+=Number(lab.saveProject()?.ok===false);
    lab.clock.tick(700);
    kept+=Number(lab.localStorage.getItem(HISTORY)===history && lab.localStorage.getItem(AUTO)===auto);
  },()=>({kept,blocked,power:lab.state.nodes.every((node,i)=>node.running===running[i]),notes:lab.state.annotations.length}));
  return judge(rows,(row,n)=>row.power && row.kept===n && !row.writes &&
    (action==='edit'?row.notes===n:row.blocked===n && silent(row)));
}

export function otherHistoryCase(lab) {
  lab.startLab('lab-static');
  lab.saveProject();
  const original=lab.savedProjects()[0];
  lab.loadTemplate('empty');
  lab.clock.tick(850);
  if (!original || lab.state.project.id===original.id) return missing('未切换到另一个项目');
  // 捕获该次绘制的按钮，模拟浏览器重绘后丢弃旧元素及其监听器。
  const previous=lab.document.getElementById;
  const button=lab.createMockElement('button');
  lab.document.getElementById=key=>key==='deleteNamedProject'?button:previous(key);
  lab.renderInspector();
  lab.document.getElementById=previous;
  if (!button.listenerCount('click')) return missing('未绑定历史删除按钮');
  original.data.nodes[0].name='OTHER_PAGE';
  const newer=JSON.stringify([original]);
  let kept=0;
  const rows=monitor(lab,()=>{
    lab.rawStorage.set(HISTORY,newer);
    previous('projectSelect').value=original.id;
    button.click();
    kept+=Number(lab.localStorage.getItem(HISTORY)===newer);
  },()=>({kept}));
  return judge(rows,(row,n)=>silent(row) && row.kept===n);
}

export function retryCase(lab, key=AUTO, copying=false) {
  lab.startLab('lab-static');
  if (!prepareRedo(lab)) return missing('未形成可重做的标注');
  lab.rawStorage.delete(AUTO);
  let attempts=0;
  lab.storageStats.setWriteHook(name=>{ if (name===key) { attempts++; throw Error('synthetic full'); } });
  const save=()=>copying?lab.saveProjectCopy():lab.saveProject();
  const first=save();
  if (!attempts || (key===AUTO && !first?.partial)) return missing('无法建立部分成功或失败状态');
  const original=lab.localStorage.getItem(HISTORY);
  const nodes=[...lab.state.nodes];
  attempts=0;
  let errors=0;
  const rows=monitor(lab,()=>{errors+=Number(save()?.ok===false);},()=>({
    attempts,errors,same:lab.localStorage.getItem(HISTORY)===original,
    live:nodes.every(node=>lab.getNode(node.id)===node)
  }));
  lab.storageStats.setWriteHook(null);
  return judge(rows,(row,n)=>silent(row) && row.attempts===n && row.errors===n && row.same && row.live);
}

export function linkCase(lab, key='cable') {
  lab.startLab('lab-static');
  const data=copy(lab.serialize());
  Object.assign(data.links[0],{bandwidth:375,cable:'Copper'});
  if (key!=='cable') Object.assign(data.links[0],{aPort:'eth0/0/1',bPort:'GigabitEthernet0/0/0'});
  lab.hydrate(data);
  lab.startSimulation();
  if (!prepareRedo(lab)) return missing('当前版不能准备重做');
  const link=lab.state.links[0];
  const before=JSON.stringify(link);
  const input=lab.document.getElementById('link'+key[0].toUpperCase()+key.slice(1));
  lab.bindLinkInspector(link);
  if (!input.listenerCount('change') || link.bandwidth!==375 || (key!=='cable' && link.aPort!=='eth0/0/1')) return missing('旧存档未保留链路值或不能编辑');
  const change=value=>{ input.value=value; input.emit('change'); };
  const running=lab.state.nodes.map(node=>node.running);
  const values={aPort:'Ethernet0/0/1', bPort:'GE0/0/0', bandwidth:'375.0', latency:'1.0',loss:'0.0',cable:'Copper'};
  const rows=monitor(lab,()=>change(values[key]),()=>({
    same:before===JSON.stringify(link),live:link===lab.getLink(link.id),mbps:link.bandwidth,
    power:lab.state.nodes.every((node,i)=>node.running===running[i]),a:link.aPort,b:link.bPort
  }));
  return {...judge(rows,row=>silent(row) && row.same && row.live && row.power),link,change};
}

export function clearCase(lab, type='pc', vary=true) {
  lab.loadTemplate('empty');
  lab.addDevice(type);
  if (!prepareRedo(lab)) return missing('当前版不能准备重做');
  lab.startSimulation();
  const node=lab.state.nodes[0];
  const {field,input}=endpointWindow(lab,node);
  const clear=field('[data-clear-pc]');
  if (!clear.listenerCount('click')) return missing('无清空入口');
  if (node.interfaces[0].ip || node.interfaces[0].mask || node.gateway || node.dns) return missing('初始地址不为空');
  const original=node.mac;
  let retained=0, untouched=0;
  const rows=monitor(lab,i=>{
    const draft='02-11-22-33-44-'+(10+(vary?i:1));
    input('pcMac').value=draft;
    clear.click();
    retained+=Number(input('pcMac').value===draft);
    untouched+=Number(node.mac===original);
  },()=>({retained,untouched,power:node.running,live:lab.getNode(node.id)===node}));
  return {...judge(rows,(row,n)=>silent(row) && row.retained===n && row.untouched===n && row.power && row.live),node,field,input};
}

export function releaseCase(lab, action='clear') {
  if (!lab.EnspLab?.appStore?.revisions) return {rows:null,reason:'无运行与网络修订指标',verdict:'N/A'};
  lab.loadTemplate('empty');
  const pc=lab.addDevice('pc',null,{running:true}), router=lab.addDevice('router',null,{running:true});
  lab.addLink(pc.id,router.id);
  lab.cli(router,'sys','dhcp enable','ip pool LAB','network 192.168.55.0 mask 24','quit',
    'int g0/0/0','ip address 192.168.55.1 24','dhcp select global');
  lab.startSimulation();
  lab.saveProjectCopy();
  if (!lab.requestDhcpLease(pc).ok) return missing('未取得地址');
  const {field,win,input}=endpointWindow(lab,pc);
  let released=0, leased=0, propagated=0;
  const rows=monitor(lab,()=>{
    // 直接构建租约，计数器仅测被测释放动作。
    leased+=Number(lab.requestDhcpLease(pc).ok && pc.interfaces[0].ip==='192.168.55.2');
    const before=lab.EnspLab.appStore.revisions.networkRev;
    if (action==='command') lab.runEndpointCommand(win,pc,'ipconfig /release');
    else {
      if (action==='apply') for (const id of ['Ip','Mask','Gateway','Dns']) input('pc'+id).value='';
      field('[data-'+action+'-pc]').click();
    }
    released+=Number(!pc.dhcpLease && !pc.interfaces[0].ip && !pc.gateway);
    propagated+=Number(lab.EnspLab.appStore.revisions.networkRev===before+1);
  },()=>({leased,released,propagated}));
  if (leased!==32 || released!==32) return missing('取址或释放前置条件不成立');
  return judge(rows,(row,n)=>row.propagated===n);
}

export const probes={
  '56-1':firstHistoryCase, '56-1:delete':lab=>firstHistoryCase(lab,'delete'), '56-1:edit':lab=>firstHistoryCase(lab,'edit'),
  '56-1:other':otherHistoryCase,
  '57-1':retryCase, '57-1:history':lab=>retryCase(lab,HISTORY), '57-1:copy':lab=>retryCase(lab,HISTORY,true),
  '58-1':linkCase,'58-2':lab=>linkCase(lab,'aPort'),
  ...Object.fromEntries(['bandwidth','bPort','latency','loss'].map(key=>['58-2:'+key,lab=>linkCase(lab,key)])),
  '59-1':clearCase, '59-1:client':lab=>clearCase(lab,'client'), '59-1:server':lab=>clearCase(lab,'server'), '59-1:fixed':lab=>clearCase(lab,'pc',false),
  '59-2':releaseCase, '59-2:apply':lab=>releaseCase(lab,'apply'), '59-2:command':lab=>releaseCase(lab,'command')
};
