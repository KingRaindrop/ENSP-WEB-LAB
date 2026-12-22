import {monitor,points} from './gates-r9.mjs';
import {pair} from './routes-r18.mjs';

const blocked=reason=>({rows:null,verdict:'PRE',reason});
function observe(lab,step,details) {
  let good=0;
  const rows=monitor(lab,i=>{if (step(i)) good++;},()=>({good,...details?.()}));
  return {rows,verdict:rows.every((r,i)=>r.good===points[i])?'PASS':'FAIL'};
}

export const route='ip route-static 192.168.2.0 24 10.0.0.2';
function staticProbe(shape,operation) {
  return lab=>{
    const [pc,left,,target]=lab.startLab('lab-static');
    const reaches=()=>lab.findPath(pc.id,target.id).length>0;
    if (!reaches()) return blocked('标准 /24 不能传递报文');
    const original=left.routes[0];
    if(shape==='host') original.dest='192.168.2.77';
    if(shape==='empty') original.mask='';
    if(shape==='missing') delete original.mask;
    const malformed=shape==='empty'||shape==='missing';
    if(reaches()===malformed) return blocked('输入路由转发状态与前提不符');
    lab.cli(left,'sys');
    return observe(lab,i=>{
      if(operation==='display') {
        const table=lab.displayRoutingTableText(left);
        return malformed ? !table.includes('192.168.2.0/24 Static') : table.includes('192.168.2.0/24 Static');
      }
      if (operation==='undo') {
        lab.runCommand('undo '+route);
        return left.routes.length===0&&!reaches();
      }
      lab.runCommand(i%2?route:'ip route-static 192.168.2.19 255.255.255.0 10.0.0.2 preference 60');
      return left.routes.length===1 && reaches() && (malformed || left.routes[0]===original);
    },()=>({size:left.routes.length}));
  };
}

function silence(target,reissue=false) {
  return lab=>{
    const {left,right}=pair(lab);
    const advertises=()=>lab.displayRoutingTableText(left).includes('192.168.2.0/24 RIP');
    const learns=()=>lab.displayRoutingTableText(right).includes('192.168.1.0/24 RIP');
    if(!advertises()||!learns()) return blocked('未配置静默口时没有双向学习');
    right.rip.silentInterfaces=[target];
    return observe(lab,()=>{
      if(reissue) lab.runCommand('silent-interface all');
      return !advertises();
    },()=>({size:right.rip.silentInterfaces.length,receives:learns()}));
  };
}

export const indirect='ip route-static 192.168.2.0 24 172.20.1.1';
export const hostRoute='ip route-static 172.20.1.1 32 10.0.0.2';
export function gateway(lab,source) {
  const [client,left,right,target]=lab.startLab('lab-static');
  lab.cli(right,'sys','interface loopback 0','ip address 172.20.1.1 32','return');
  lab.cli(left,'sys','undo '+route,indirect,'return');
  if(source==='static') lab.cli(left,'sys',hostRoute,'return');
  if(source==='rip') {
    lab.cli(right,'sys','rip 1','version 2','network 10.0.0.0','network 172.20.0.0','return');
    lab.cli(left,'sys','rip 1','version 2','network 10.0.0.0','return');
  }
  if(source==='ospf') {
    lab.cli(right,'sys','ospf 1','area 0','network 10.0.0.0 0.0.0.3','network 172.20.1.1 0.0.0.0','return');
    lab.cli(left,'sys','ospf 1','area 0','network 10.0.0.0 0.0.0.3','return');
  }
  const hops=()=>[...lab.bestRouteNextHops(left,'192.168.2.10',null,{forwarding:true})].join();
  const ping=()=>lab.runPing(client.id,target.id).result;
  return {client,left,right,target,hops,ping};
}

function recursion(source) {
  return lab=>{
    const {left,hops,client,target}=gateway(lab,source);
    if(!lab.bestRouteNextHops(left,'172.20.1.1').has('10.0.0.2')) return blocked('无直连邻接指向递归网关');
    if(hops()!=='10.0.0.2') return blocked('未支持该协议的非直连网关迭代');
    return observe(lab,()=>hops()==='10.0.0.2'&&lab.findPath(client.id,target.id).length===4);
  };
}
export const extensions=['143:static','143:rip','143:ospf'];
export const probes={
  '142-1':staticProbe('host','add'),
  '142-1:undo':staticProbe('host','undo'),
  '142-1:display':staticProbe('host','display'),
  '142-2':staticProbe('empty','add'),
  '142-2:missing':staticProbe('missing','add'),
  '142-2:display':staticProbe('empty','display'),
  '142:control':staticProbe('valid','display'),
  '143-1':silence('ALL'),
  '143-1:reissue':silence('ALL',true),
  '143:control':silence('all'),
  '143:static':recursion('static'),
  '143:rip':recursion('rip'),
  '143:ospf':recursion('ospf')
};
