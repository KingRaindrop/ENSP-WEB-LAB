import {monitor,points} from './gates-r9.mjs';

const pre=reason=>({verdict:'PRE',reason,rows:null});
function exercise(setup,action,check) {
  return lab=>{
    const [,node]=lab.startLab('lab-static');
    lab.cli(node,'sys',...setup);
    const iface=node.interfaces[2];
    if(!check(node,iface,lab,0))return pre('未建立目标配置');
    let correct=0;
    const rows=monitor(lab,i=>{
      lab.runCommand(typeof action==='function'?action(i):action);
      if(check(node,iface,lab,i))correct++;
    },()=>({correct}));
    return {rows,verdict:rows.every((r,i)=>r.correct===points[i])?'PASS':'FAIL'};
  };
}
const port='interface GE0/0/2';
const enable='port-security enable';
const limit='port-security max-mac-num 5';
const action='port-security protect-action restrict';
const protect=bad=>exercise([port,enable],bad,(_,iface)=>iface.portSecurity===enable);
const replay=cmd=>exercise([port,cmd],i=>i%2?cmd.toUpperCase():cmd,(_,iface)=>iface.portSecurity===cmd);
function combined(command) {
  return exercise([port,enable],command,(node,iface,lab,i)=>{
    const lines=lab.buildConfig(node).split(/\r?\n/).map(line=>line.trim());
    return lines.includes(enable)&&(!i||lines.includes(command));
  });
}
export const probes={
  '144-1':exercise([port,'description Old'],'description West - desk',(_,p,l,i)=>p.desc===(i?'West - desk':'Old')),
  '144-1:name':exercise(['sysname Branch1'],'sysname Branch - 2',n=>n.name==='Branch1'),
  '144-1:pool':exercise(['ip pool Test','quit'],'ip pool Test - 2',n=>n.dhcpPools.length===1&&n.dhcpPools[0].name==='Test'),
  '144:compact':exercise(['sysname A-B'],'sysname A-B',n=>n.name==='A-B'),
  '144:range':exercise(['vlan batch 11 12 13'],'vlan batch 11 - 13',n=>[11,12,13].every(id=>n.vlans.map(String).includes(String(id)))),
  '145-1':protect('port-security enable extra'),
  '145-1:overflow':protect('port-security max-mac-num 1025'),
  '145-1:action':protect('port-security protect-action reset'),
  '145-2':replay(action),
  '145-2:limit':replay(limit),
  '145-3':combined(limit),
  '145-3:action':combined(action),
  '145:profile':exercise([port,'port-security profile Team'],i=>'port-security profile '+(i%2?'team':'Team'),
    (_,iface,lab,i)=>iface.portSecurity==='port-security profile '+(i%2?'team':'Team'))
};
