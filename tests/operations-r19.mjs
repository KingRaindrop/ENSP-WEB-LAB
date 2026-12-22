import {monitor,points} from './gates-r9.mjs';

function observe(lab,run,accept) {
  let correct=0;
  const rows=monitor(lab,()=>{if(accept(run())) correct++;},()=>({correct}));
  return {rows,verdict:rows.every((r,i)=>r.correct===points[i])?'PASS':'FAIL'};
}

function inspect(lab,commands,query,accept,switched=false,switchTarget=false) {
  const [from,second,sw,router]=lab.startLab(switched?'lab-trunk-stick':'lab-static');
  if(switched && lab.runPing(from.id,second.id).result!=='Success') return {verdict:'PRE',rows:null,reason:'跨 VLAN 路径未打通'};
  const target=switched?(switchTarget?sw:router):second;
  lab.handleNodeClick(target.id);
  const send=command=>{
    const result=lab.runCommand(command);
    return result?.outputs[0]?.text ?? lab.document.getElementById('terminal').children.at(-1)?.textContent ?? '';
  };
  for(const command of commands) {
    const output=send(command);
    if(/Error:|Unrecognized|not found/i.test(output)) return {verdict:'PRE',rows:null,reason:command+' 未生效'};
  }
  if(commands.includes('aaa') && Number(target.users.find(u=>u.name==='Demo')?.privilege)!==0) return {verdict:'PRE',rows:null,reason:'未配置权限'};
  if(switched && switchTarget && !/PC_VLAN20/.test(send('display mac-address'))) return {verdict:'PRE',rows:null,reason:'未学习第二个 VLAN'};
  if(switched && !switchTarget && !/PC_VLAN10/.test(send('display arp'))) return {verdict:'PRE',rows:null,reason:'未学习 ARP'};
  return observe(lab,()=>send(query),accept);
}

const aaa=['system-view','aaa','local-user Demo privilege level 0'];
const rejects=text=>/^Error:/.test(text);
const arp=text=>/192\.168\.10\.10.*PC_VLAN10/.test(text)&&/192\.168\.20\.10.*PC_VLAN20/.test(text);
export const probes={
  '124-1':lab=>inspect(lab,aaa,'display this',s=>/Demo privilege level 0/.test(s)&&!s.includes('service-type -')),
  '124-1:service':lab=>inspect(lab,[...aaa,'local-user Demo service-type ssh'],'dis this',s=>s.includes('Demo privilege level 0')&&s.includes('Demo service-type ssh')),
  '124-2':lab=>inspect(lab,['system-view','interface GE0/0/0'],'display this',s=>s.includes('ip address 192.168.1.1')&&!/port link-type access|port default vlan/.test(s)),
  '124-3':lab=>inspect(lab,[],'display interface g0/0/0.1 0',rejects,true),
  '124-3:ip':lab=>inspect(lab,[],'display ip interface g0/0/0.1 0',rejects,true),
  '124-3:alias':lab=>inspect(lab,[],'dis g0/0/ 1',rejects),
  '124-3:nat':lab=>inspect(lab,[],'display nat outbound interface g0/0/ 1',rejects),
  '124:control':lab=>inspect(lab,[],'display interface GigabitEthernet 0/0/1',s=>s.includes('10.0.0.1')),
  '125-1':lab=>inspect(lab,[],'display arp all',arp,true),
  '125-1:short':lab=>inspect(lab,[],'dis arp all',arp,true),
  '125:control':lab=>inspect(lab,[],'display arp',arp,true),
  '125:mac':lab=>inspect(lab,[],'display mac-address vlan 10',s=>/VLAN 10.*PC_VLAN10/.test(s)&&!/VLAN 20/.test(s),true,true),
  '125:vlan':lab=>inspect(lab,[],'display vlan 10',s=>/UT:.*GE0\/0\/1/.test(s)&&/TG:.*GE0\/0\/3/.test(s)&&!s.includes('GE0/0/2'),true,true),
  '125:brief':lab=>inspect(lab,[],'display vlan brief',s=>/^10\s.*GE0\/0\/1/m.test(s)&&/^20\s.*GE0\/0\/2/m.test(s),true,true),
  '125:port':lab=>inspect(lab,[],'display current-configuration interface GigabitEthernet 0/0/0',s=>s.includes('ip address 192.168.1.1')&&!s.includes('interface GE0/0/1')),
  '125:static':lab=>inspect(lab,[],'display ip routing-table protocol static',s=>/192\.168\.2\.0\/24.*Static/.test(s)&&!s.includes('Direct'))
};
// 这五种筛选从未正确限定结果范围，单列兼容扩展，不能仅凭旧版回显非空判定回归。
export const extensions=['125:mac','125:vlan','125:brief','125:port','125:static'];
