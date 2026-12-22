import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createLab} from './lab.mjs';
import {monitor,points,copy} from './gates-r9.mjs';
import {terminal} from './terminal-session.mjs';

const sample=readFileSync(new URL('../examples/abr-r21.json',import.meta.url),'utf8');
// 在三台 ABR 两端各接入一个园区，保留原路由器、两端管理 PC 和骨干连接。
function metro(cloud){
  const lab=createLab({cloud});
  assert.ok(lab.hydrate(lab.parseImportedTopology(sample,'abr.json').data));
  const [left,s,a,b,z,d,right]=lab.state.nodes;
  const {Topology,appStore}=lab.EnspLab,project=appStore.domains.project;
  const add=type=>Topology.addDevice(project,type,null,{running:true});
  const connect=(x,y)=>Topology.addLink(project,x.id,y.id);
  const extend=upstream=>{const sw=add('switch');connect(upstream,sw);return sw;};
  assert.equal(project.links.splice(6,2).length,2);
  const sites=[s,d].map((router,index)=>{
    const prefix='192.168.'+(index+1)+'.',access=extend(router),server=add('server');
    connect(access,index?right:left);connect(access,server);
    Object.assign(server.interfaces[0],{ip:prefix+'254',mask:'24'});
    server.gateway=prefix+'1';server.services.http.enabled=true;
    Object.assign(server.services.dns,{enabled:true,records:{'metro.test':prefix+'254'}});
    return {prefix,server,access};
  });
  // 每个园区的核心交换机留出一口给管理终端和一口给服务器。两组各带 8 栋。
  const buildings=Array.from({length:32},(_,i)=>{
    const side=i%2,site=sites[side],buildingIndex=i>>1;
    if(buildingIndex%8===0) site.group=extend(site.access);
    if(buildingIndex%4===0) site.distribution=extend(site.group);
    const building=extend(site.distribution);
    const clients=Array.from({length:3},(_,floorIndex)=>{
      const floor=extend(building);
      return Array.from({length:4},(_,k)=>{
        const user=add('client');connect(floor,user);
        Object.assign(user.interfaces[0],{ip:site.prefix+(10+12*buildingIndex+4*floorIndex+k),mask:'24'});
        user.gateway=site.prefix+'1';user.dns=sites[1-side].server.interfaces[0].ip;
        return user;
      });
    }).flat();
    return {clients,server:sites[1-side].server,side};
  });
  lab.startSimulation();
  return {lab,buildings,s,a,b,z,d};
}

for(const cloud of [false,true])test((cloud?'CF':'根版')+' QA155 | 双园区 32 栋跨区转发、出口竞争与三段中断恢复',()=>{
  const {lab,buildings,s,a,b,z,d}=metro(cloud);
  const {L2,Diagnostics}=lab.EnspLab.Engine;
  assert.equal(lab.state.nodes.length,535);assert.equal(lab.state.links.length,536);
  const ids=new Set(lab.state.nodes.map(n=>n.id));
  assert.equal(ids.size,535);
  const route=path=>Array.from(path,id=>lab.getNode(id)).filter(n=>n.type==='router').map(n=>n.name).join('/');
  const via=(...routers)=>routers.map(n=>n.name).join('/');
  const forward=via(s,b,z,d),back=via(d,a,s);
  const graph=L2.createContext(lab.currentComputeSnapshot());
  let echo=0,web=0;
  const counts=monitor(lab,n=>{
    const {clients,server,side}=buildings[n-1];
    for(const user of clients) {
      const reply=Diagnostics.evaluatePing(graph,user.id,server.id);
      assert.equal(reply.result,'Success',user.name+' '+reply.reason);
      assert.equal(route(reply.path),side?back:forward);
      assert.equal(route(reply.status.returnPath),side?forward:back);
      echo++;
    }
    assert.match(lab.EnspLab.Services.simulateHttpRequest(graph,clients[0],'metro.test',80,'/'),/200 OK/);
    web++;
  },()=>({echo,web}));
  counts.forEach((r,i)=>assert.deepEqual([r.echo,r.web,r.history,r.writes,r.edits],[12*points[i],points[i],0,0,0]));
  const phase=(eastbound,westbound)=>{
    for(const {clients,server,side} of [buildings[0],buildings.at(-1)]){
      const user=lab.getNode(clients.at(-1).id);
      const packet=lab.runPing(user.id,server.id);
      assert.equal(packet.result,eastbound?'Success':'Failed');
      if(eastbound)assert.equal(route(packet.pathIds),side?westbound:eastbound);
      assert.equal(lab.simulateHttpRequest(user,'metro.test',80,'/').includes('200 OK'),!!eastbound);
    }
  };
  const toggle=(router,index,online)=>{
    const {run}=terminal(lab,router.id,cloud);
    run('sys');run('int g0/0/'+index);assert.ok(run(online?'undo shutdown':'shutdown').mutated);run('return');
  };
  phase(forward,back);
  toggle(b,1,false);phase(via(s,a,d),back);
  toggle(a,1,false);phase(via(s,a,z,d),via(d,z,a,s));
  toggle(a,2,false);phase(null,null);
  toggle(a,2,true);phase(via(s,a,z,d),via(d,z,a,s));
  toggle(a,1,true);phase(via(s,a,d),back);
  toggle(b,1,true);phase(forward,back);
  assert.ok(lab.hydrate(copy(lab.serialize())));lab.startSimulation();
  phase(forward,back);
});
