import {copy,monitor,points,quiet} from './gates-r9.mjs';

const pre=reason=>({verdict:'PRE',rows:null,reason});
const result=(rows,check)=>({verdict:rows.every((r,i)=>check(r,points[i]))?'PASS':'FAIL',rows});
const unchanged=r=>Object.entries(quiet).every(([key,value])=>r[key]==null||r[key]===value);

function samePort(lab,type,link=false){
  const [,,sw]=lab.startLab('lab-trunk-stick');
  const name=type==='trunk'?'GE0/0/3':'GE0/0/5';
  if (type==='hybrid') {
    lab.cli(sw,'sys','int '+name,'port link-type hybrid');
    const data=copy(lab.serialize());
    data.nodes[2].interfaces[4].pvid='';
    lab.hydrate(data);
    lab.startSimulation();
  }
  const node=lab.getNode(sw.id),port=node.interfaces.find(p=>p.name===name);
  const field=type==='access'?'vlan':'pvid';
  if (!port||port.linkType!==type||port[field]!=='') return pre('隐含 VLAN 1 前提不成立');
  const command=link?'port link-type '+type:type==='access'?'port default vlan 1':'port '+type+' pvid vlan 1';
  lab.cli(node,'sys','int '+name);
  let preserved=0;
  const rows=monitor(lab,()=>{
    lab.runCommand(command);
    preserved+=Number(port[field]==='');
  },()=>({preserved}));
  return result(rows,(r,n)=>r.preserved===n&&unchanged(r));
}

function interVlan(lab){
  const [left,right,sw]=lab.startLab('lab-trunk-stick');
  const ping=()=>lab.runPing(left.id,right.id).result==='Success';
  if (!ping()) return pre('单臂路由未建立');
  lab.cli(sw,'sys','int g0/0/3');
  let lost=0,restored=0;
  const rows=monitor(lab,()=>{
    lab.runCommand('undo port trunk allow-pass vlan 20');
    lab.clock.tick(700);
    lost+=Number(!ping());
    lab.runCommand('port trunk allow-pass vlan 20');
    restored+=Number(ping());
  },()=>({lost,restored}));
  return result(rows,(r,n)=>r.lost===n&&r.restored===n);
}

function wrongMode(lab,type,undo=false) {
  const [,,sw]=lab.startLab('lab-trunk-stick');
  lab.cli(sw,'sys','int g0/0/1','port link-type '+type);
  const iface=sw.interfaces[0];
  if (iface.linkType!==type) return pre('未进入目标端口类型');
  // 模拟旧 v2 的隐藏 Access 值，撤销不能在其他模式下清除它。
  if (undo) iface.vlan='10';
  const original=iface.vlan;
  let preserved=0;
  const rows=monitor(lab,()=>{
    lab.runCommand(undo?'undo port default vlan':'port default vlan 20');
    preserved+=Number(iface.vlan===original);
  },()=>({preserved}));
  return result(rows,(r,n)=>r.preserved===n&&unchanged(r));
}

function resetAccess(lab,type){
  const [left,right,sw]=lab.startLab('lab-trunk-stick');
  const ping=()=>lab.runPing(left.id,right.id).result==='Success';
  if (!ping()||String(sw.interfaces[0].vlan)!=='10') return pre('初始 VLAN 10 未连通');
  lab.cli(sw,'sys','int g0/0/1','port link-type '+type);
  if(sw.interfaces[0].linkType!==type||ping()) return pre('未切断原路径');
  lab.runCommand('undo port link-type');
  if(sw.interfaces[0].linkType!=='access') return pre('端口类型未恢复 Access');
  let defaulted=0,leaked=0;
  const rows=monitor(lab,()=>{
    defaulted+=Number(String(sw.interfaces[0].vlan||'1')==='1');
    leaked+=Number(ping());
  },()=>({defaulted,leaked}));
  return result(rows,(r,n)=>r.defaulted===n&&r.leaked===0);
}

function serial(lab,kind){
  const [,router]=lab.startLab('lab-static');
  lab.cli(router,'sys','interface Serial0/0/0','link-protocol ppp','ppp authentication-mode chap','ppp chap user SiteA');
  const port=router.interfaces.find(p=>/^serial0\/0\/0$/i.test(p.name));
  if (port?.linkProtocol!=='ppp'||port.ppp?.length!==2) return pre('串口或 PPP 配置不完整');
  let correct=0;
  const rows=monitor(lab,i=>{
    const mode=kind==='mode'&&i%2?'pap':'chap';
    const user=kind==='user'&&i%2?'SiteB':'SiteA';
    const command={
      missing:'ppp authentication-mode',incomplete:'ppp chap user',repeat:'PPP CHAP USER SiteA',
      mode:'ppp authentication-mode '+mode,user:'ppp chap user '+user
    }[kind];
    if(command) lab.runCommand(command);
    correct+=Number(port.ppp.length===2&&port.ppp.includes('ppp authentication-mode '+mode)
      &&port.ppp.includes('ppp chap user '+user)&&lab.buildConfig(router).includes('ppp chap user '+user));
  },()=>({correct,count:port.ppp.length}));
  return result(rows,(r,n)=>r.correct===n&&(['user','mode'].includes(kind)||unchanged(r)));
}

export const probes={
  '116:control':interVlan,
  '116-1':lab=>samePort(lab,'access'),
  '116-1:trunk':lab=>samePort(lab,'trunk'),
  '116-1:hybrid':lab=>samePort(lab,'hybrid'),
  '116-1:link':lab=>samePort(lab,'trunk',true),
  '116-1:hlink':lab=>samePort(lab,'hybrid',true),
  '117-1':lab=>wrongMode(lab,'trunk'),
  '117-1:hybrid':lab=>wrongMode(lab,'hybrid'),
  '117-1:undo':lab=>wrongMode(lab,'hybrid',true),
  '117-2':lab=>resetAccess(lab,'trunk'),
  '117-2:hybrid':lab=>resetAccess(lab,'hybrid'),
  '118:control':lab=>serial(lab,'control'),
  '118-1':lab=>serial(lab,'missing'),
  '118-1:user':lab=>serial(lab,'incomplete'),
  '118-2':lab=>serial(lab,'repeat'),
  '118-3':lab=>serial(lab,'mode'),
  '118-3:user':lab=>serial(lab,'user')
};
