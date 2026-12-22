import { monitor, points, quiet } from './gates-r9.mjs';

const unavailable = (reason, verdict='PRE') => ({verdict,reason,rows:null});
const outcome = (rows,check) => ({verdict:rows.every((row,i)=>check(row,points[i]))?'PASS':'FAIL',rows});
const clean = row => Object.entries(quiet).every(([k,v])=>row[k]==null || row[k]===v);

function setup(lab,...commands) {
  const [,router]=lab.startLab('lab-static');
  lab.cli(router,'system-view',...commands);
  return router;
}

function portCase(lab,invalid=false) {
  const router=setup(lab,'interface GE0/0/2','port-security enable');
  const iface=router.interfaces[2];
  if (iface.portSecurity!=='port-security enable') return unavailable('缺少启用端口安全的前置配置');
  let changed=0, rejected=0;
  const rows=monitor(lab,i=>{
    const answer=lab.runCommand(invalid?'port-securityX invalid':(i%2?'PORT-SECURITY ENABLE':'port-security enable'));
    changed+=Number(iface.portSecurity!=='port-security enable');
    rejected+=Number(answer?.ok===false);
  },()=>({changed,rejected}));
  return outcome(rows,(row,n)=>clean(row)&&!row.changed&&row.rejected===(invalid?n:0));
}

function readConfig(lab,wlan) {
  const router=setup(lab);
  const text=extra=>['interface GE0/0/2',' port-security enable',...(!wlan&&extra?[' port-securityX unknown']:[]),'#',
    ...(wlan?[extra?'wlanExtra bogus':'wlan']:[]),'#','return'].join('\n');
  const apply=extra=>{
    const copy=structuredClone(router);
    lab.applyVrpConfig(copy,text(extra));
    return wlan?copy.protocols.WLAN:copy.interfaces[2].portSecurity;
  };
  if (apply(false)!==(wlan?true:'port-security enable')) return unavailable('未能解析对照配置');
  let wrong=0;
  const rows=monitor(lab,()=>{wrong+=Number(apply(true)!==(wlan?false:'port-security enable'));},()=>({wrong}));
  return outcome(rows,row=>clean(row)&&!row.wrong);
}

function reset(lab,target,unknown=false) {
  const router=setup(lab,'acl Lab','rule permit ip','acl lab','rule deny tcp');
  const upper=router.acls?.Lab?.rules[0], lower=router.acls?.lab?.rules[0];
  if (!upper || !lower) return unavailable('没有建立大小写不同的两张表');
  const terminal=lab.document.getElementById('terminal');
  let intended=0,other=0,reports=0;
  const rows=monitor(lab,()=>{
    upper.matches=9;
    lower.matches=7;
    const reply=lab.runCommand('reset acl counter '+target);
    intended+=Number(upper.matches===(unknown?9:0));
    other+=Number(lower.matches!==7);
    reports+=Number(reply ? reply.ok : /ACL counter reset/i.test(terminal.children.at(-1)?.textContent||''));
  },()=>({intended,other,reports}));
  return outcome(rows,(row,n)=>row.intended===n&&!row.other&&row.reports===(unknown?0:n));
}

function processArea(lab,intermediate) {
  const router=setup(lab,'ospf 1','area 7');
  if (!router.ospf?.areas?.includes('7')) return unavailable('无法建立 OSPF 区域 7');
  let correct=0,wrong=0;
  const rows=monitor(lab,i=>{
    lab.runCommand('area 7');
    if (intermediate) lab.runCommand(intermediate);
    lab.runCommand('ospf 1');
    const network='10.55.'+i+'.0';
    lab.runCommand('network '+network+' 0.0.0.255');
    const saved=router.ospf.networks.find(item=>item.network===network);
    correct+=Number(saved?.area==='0');
    wrong+=Number(saved?.area==='7');
  },()=>({correct,wrong}));
  return outcome(rows,(row,n)=>row.correct===n&&!row.wrong);
}

function viewChange(lab,command) {
  if (!lab.EnspLab?.CLI?.snapshotView) return unavailable('尚未提供结构化视图变化标识','N/A');
  const [,router]=lab.startLab('lab-static');
  lab.handleNodeClick(router.id);
  if (command==='system-view') lab.runCommand(command);
  let wrong=0;
  const rows=monitor(lab,()=>{
    const result=lab.runCommand(command);
    wrong+=Number(!result.ok || result.viewChanged!==false);
  },()=>({wrong}));
  return outcome(rows,row=>clean(row)&&!row.wrong);
}

function help(lab) {
  const [,router]=lab.startLab('lab-static');
  lab.handleNodeClick(router.id);
  const terminal=lab.document.getElementById('terminal');
  let wrong=0,valid=0;
  const rows=monitor(lab,()=>{
    const count=terminal.children.length;
    const result=lab.runCommand('help');
    const lines=result?.outputs?.map(entry=>entry.text) || Array.from(terminal.children).slice(count).map(e=>e.textContent);
    wrong+=Number(lines.some(line=>/(?:^|\| )nat address-group /.test(line)));
    valid+=Number(lines.some(line=>line.includes('display this')));
  },()=>({wrong,valid}));
  return outcome(rows,(row,n)=>clean(row)&&!row.wrong&&row.valid===n);
}

function legacyReset(lab) {
  if (!lab.EnspLab?.CLI?.HANDLERS?.resetAclCounter) return unavailable('无独立公开处理器','N/A');
  const node=setup(lab,'acl Lab','rule permit ip','acl lab','rule deny tcp');
  const first=node.acls.Lab.rules[0],second=node.acls.lab.rules[0];
  let correct=0,errors=0;
  const rows=monitor(lab,()=>{
    first.matches=9;second.matches=7;
    try {
      const response=lab.EnspLab.CLI.HANDLERS.resetAclCounter({node,snap:lab.serialize(),lower:'reset acl counter lab',session:{}});
      correct+=Number(response.ok&&first.matches===9&&!second.matches);
    } catch(error) {
      if (!/replace/.test(error.message)) throw error;
      errors++;
    }
  },()=>({correct,errors}));
  return outcome(rows,(row,n)=>row.correct===n&&!row.errors);
}

export const probes={
  '92-1':lab=>portCase(lab),
  '92-2':lab=>portCase(lab,true),
  '92-2:import':lab=>readConfig(lab,false),
  '92-3':lab=>readConfig(lab,true),
  '93-1':lab=>reset(lab,'Lab'),
  '93-1:number':lab=>reset(lab,'number Lab'),
  '93-1:acl':lab=>reset(lab,'acl number Lab'),
  '93-1:handler':legacyReset,
  '93-2':lab=>reset(lab,'Missing',true),
  '93-2:extra':lab=>reset(lab,'Lab extra',true),
  '93-2:twice':lab=>reset(lab,'acl number number Lab',true),
  '94-1':lab=>processArea(lab,''),
  '94-1:viaAcl':lab=>processArea(lab,'acl 3100'),
  '94-2':lab=>viewChange(lab,'quit'),
  '94-2:return':lab=>viewChange(lab,'return'),
  '94-2:system':lab=>viewChange(lab,'system-view'),
  '95-1':help
};
