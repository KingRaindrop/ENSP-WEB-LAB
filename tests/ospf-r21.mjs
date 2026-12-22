import assert from 'node:assert/strict';
import {monitor,points} from './gates-r9.mjs';

const pre=reason=>({verdict:'PRE',reason,rows:null});
function observe(lab,check) {
  let correct=0;
  const rows=monitor(lab,()=>{if(check())correct++;},()=>({correct}));
  return {verdict:rows.every((r,i)=>r.correct===points[i])?'PASS':'FAIL',rows};
}
export const remote=(lab,node)=>lab.displayRoutingTableText(node).split('\n').filter(line=>line.startsWith('192.168.2.0/24 OSPF '));

// 两个出口 A、B 竞争。A 可直达 D 所在区域 2，也可经骨干到 Z 再入区域 2。
// A 必须选自己的区内路径，S 只能收到 A 实际选中的开销。
export function threeBorders(lab,alternative=8,direct=20,backbone=1,depth=0) {
  lab.loadTemplate('empty');
  const [client,s,a,b,z,d,target]=['pc','router','router','router','router','router','pc'].map(t=>lab.addDevice(t));
  const counters=new Map(),setup=[];
  const join=(x,y,prefix,area,cost=1)=>{
    lab.addLink(x.id,y.id);
    for(const [node,ip] of [[x,prefix+'.1'],[y,prefix+'.2']]) {
      const i=counters.get(node)||0;
      counters.set(node,i+1);
      Object.assign(node.interfaces[i],{ip,mask:'24'});
      if(!area)continue;
      const commands=['int '+node.interfaces[i].name,'ospf enable 1 area '+area];
      if(node===x&&cost!==1)commands.push('ospf cost '+cost);
      setup.push([node,'sys',...commands,'return']);
    }
  };
  join(s,a,'10.1.1','1');
  join(s,b,'10.1.2','1');
  join(a,d,'10.2.1','2',direct);
  join(a,z,'10.0.1','0',backbone);
  join(b,z,'10.0.2','0',alternative-1);
  join(z,d,'10.2.2','2');
  const branch=[];
  let end=s;
  for(let i=1;i<=depth;i++) {
    const next=lab.addDevice('router');
    join(end,next,'172.19.'+i,'1');
    branch.push(next);
    end=next;
  }
  join(end,client,'192.168.1');
  join(d,target,'192.168.2');
  client.gateway='192.168.1.1';
  target.gateway='192.168.2.1';
  lab.startSimulation();
  for(const commands of setup)lab.cli(...commands);
  for(const [node,area] of [[end,1],[d,2]])lab.cli(node,'sys','int '+node.interfaces[counters.get(node)-1].name,'ospf enable 1 area '+area,'return');
  return {client,s,a,b,z,d,target,branch};
}
function advertised(lab,alternative,backbone=1) {
  const direct=20;
  const {client,s,a,b,d,target}=threeBorders(lab,alternative,direct,backbone);
  if(!remote(lab,a).some(l=>l.includes('Cost 21 via 10.2.1.2'))||!remote(lab,b).some(l=>l.includes('Cost '+(alternative+1)+' via 10.0.2.2')))return pre('边界自身尚未选中预期路径');
  const expected=Math.min(alternative,direct)+2;
  return observe(lab,()=>{
    const lines=remote(lab,s), packet=lab.runPing(client.id,target.id);
    return lines.length===(alternative===direct?2:1)&&lines.every(l=>l.includes('Cost '+expected+' via '))&&
      (alternative<direct||lines.some(l=>l.includes('10.1.1.2')))&&(alternative>direct||lines.some(l=>l.includes('10.1.2.2')))&&
      packet.result==='Success'&&packet.pathIds.includes(d.id)&&(alternative===direct||packet.pathIds.includes(alternative<direct?b.id:a.id));
  });
}

export function offices(lab) {
  const [client,left,right,target]=lab.startLab('lab-static');
  left.routes=[];right.routes=[];
  lab.cli(right,'sys','ospf 1','area 0','network 0.0.0.0 255.255.255.255','return');
  return {client,left,right,target};
}
function activation(lab,wildcard,expected) {
  const {client,left,right,target}=offices(lab);
  const ip=wildcard==='0'||wildcard==='0.0.0.0'?'192.168.1.1':'192.168.1.0';
  lab.cli(left,'sys','ospf 1','area 0','network 10.0.0.0 0.0.0.3','area 1','network '+ip+' '+wildcard,'return');
  if(!remote(lab,left).length||left.ospf.networks.length<2)return pre('互联未通或未建立声明');
  return observe(lab,()=>lab.displayRoutingTableText(right).includes('192.168.1.0/24 OSPF')===expected&&
    (lab.runPing(target.id,client.id).result==='Success')===expected);
}

function withdraw(lab,mode) {
  const {client,left,right,target}=offices(lab);
  if(mode==='global')lab.cli(left,'sys','ospf 7','area 0','network 0.0.0.0 255.255.255.255','return');
  lab.cli(left,'sys','int GE0/0/1','ospf enable 7 area 0','return');
  if(!remote(lab,left).length)return pre('接口未建邻');
  if(mode==='config')lab.applyVrpConfig(left,'interface GE0/0/0\n ip address 192.168.1.1 24\n#\ninterface GE0/0/1\n ip address 10.0.0.1 30\n ospf enable 7 area 0\n undo ospf enable\n#\nreturn');
  else lab.cli(left,'sys','int GE0/0/1','undo ospf enable','return');
  if(left.interfaces[1].ospf||left.interfaces[1].ip!=='10.0.0.1')return pre('未完成接口撤销');
  const up=mode==='global';
  return observe(lab,()=>Boolean(remote(lab,left).length)===up&&
    lab.displayRoutingTableText(right).includes('192.168.1.0/24 OSPF')===up&&
    (lab.runPing(client.id,target.id).result==='Success')===up);
}
export const probes={
  '136-1':lab=>advertised(lab,8),
  '136-1:tie':lab=>advertised(lab,20),
  '136-1:single':lab=>advertised(lab,50),
  '136:control':lab=>advertised(lab,8,50),
  '137-1':lab=>activation(lab,'0.0.0.127',false),
  '137-1:small':lab=>activation(lab,'0.0.0.3',false),
  '137:control':lab=>activation(lab,'0.0.0.255',true),
  '137:host':lab=>activation(lab,'0.0.0.0',true),
  '138-1':lab=>withdraw(lab,'cli'),
  '138-1:config':lab=>withdraw(lab,'config'),
  '138:control':lab=>withdraw(lab,'global')
};

// 用真实导入工程复核两个方向的路径和开销，避免测试夹具与随包实验漂移。
export function exerciseAbr(lab,text) {
  const project=lab.parseImportedTopology(text,'abr-r21.json');
  assert.equal(project.mode,'native');
  assert.ok(lab.hydrate(project.data));
  lab.startSimulation();
  const {PC1,PC2,'AR-S':s,'AR-D':d,'ABR-A':a,'ABR-B':b,'ABR-Z':z}=
    Object.fromEntries(lab.state.nodes.map(node=>[node.name,node]));
  assert.equal(lab.state.nodes.length,7);
  assert.equal(lab.state.links.length,8);
  const back=()=>lab.displayRoutingTableText(d).split('\n').filter(line=>line.startsWith('192.168.1.0/24 OSPF '));
  const path=(source,dest,routers)=>{
    assert.equal(lab.runPing(source.id,dest.id).result,routers?'Success':'Failed');
    if(!routers)return;
    const trace=lab.runTracert(source.id,dest.id);
    assert.equal(trace.result,'Success');
    assert.equal(trace.pathIds.join(),[source,...routers,dest].map(n=>n.id).join());
  };
  const phase=step=>{
    const expected=[
      [10,'10.1.2.2',[s,b,z,d],3,'10.2.1.1',[d,a,s]],
      [22,'10.1.1.2',[s,a,d],3,'10.2.1.1',[d,a,s]],
      [4,'10.1.1.2',[s,a,z,d],4,'10.2.2.1',[d,z,a,s]]
    ][step];
    const forward=remote(lab,s),reverse=back();
    assert.equal(forward.length,expected?1:0);
    assert.equal(reverse.length,expected?1:0);
    if(expected) {
      assert.ok(forward[0].includes('Cost '+expected[0]+' via '+expected[1]+' '));
      assert.ok(reverse[0].includes('Cost '+expected[3]+' via '+expected[4]+' '));
    }
    path(PC1,PC2,expected?.[2]);
    path(PC2,PC1,expected?.[5]);
  };
  phase(0);
  assert.match(remote(lab,a).join(),/Cost 21 via 10\.2\.1\.2/);
  assert.match(remote(lab,b).join(),/Cost 9 via 10\.0\.2\.2/);
  lab.cli(b,'sys','int g0/0/1','ospf cost 19','return');
  const tie=remote(lab,s);
  assert.equal(tie.length,2);
  for(const ip of ['10.1.1.2','10.1.2.2'])assert.ok(tie.some(line=>line.includes('Cost 22 via '+ip+' ')));
  lab.cli(b,'sys','int g0/0/1','ospf cost 7','return');
  phase(0);
  const toggle=(router,index,up,step)=>{
    lab.cli(router,'sys','int g0/0/'+index,up?'undo shutdown':'shutdown','return');
    phase(step);
    lab.clock.tick(700);
  };
  const rows=monitor(lab,()=>{
    toggle(b,1,false,1);toggle(a,1,false,2);toggle(a,2,false,3);
    toggle(a,2,true,2);toggle(a,1,true,1);toggle(b,1,true,0);
  });
  assert.deepEqual(rows.map(r=>[r.edits,r.network,r.writes]),points.map(n=>[6*n,6*n,6*n]));
}
