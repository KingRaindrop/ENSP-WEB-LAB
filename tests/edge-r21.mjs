import {monitor,points} from './gates-r9.mjs';

const pre=reason=>({verdict:'PRE',rows:null,reason});
function check(lab,action,read=()=>({})){
  let correct=0;
  const rows=monitor(lab,()=>{correct+=Number(action())},()=>({correct,...read()}));
  const ok=rows.every((r,i)=>r.correct===points[i]);
  return {verdict:ok?'PASS':'FAIL',rows};
}

function device(lab,type){
  lab.loadTemplate('empty');
  const node=lab.addDevice(type,null,{running:true});
  lab.startSimulation();
  return node;
}

function stage(mode){
  return lab=>{
    const sw=device(lab,'switch');
    lab.cli(sw,'sys','int g0/0/1','port link-type '+mode,'mac-vlan enable');
    const port=sw.interfaces[0];
    if(!port.macVlanEnabled||port.linkType!==mode)return pre('未能先暂存 MAC-VLAN 开关');
    return check(lab,()=>{
      lab.runCommand('port link-type '+mode);
      return port.macVlanEnabled&&port.linkType===mode;
    });
  };
}

function baseline(lab){
  const node=device(lab,'router');
  lab.cli(node,'sys','acl number 3100','rule 0 permit icmp','rule deny tcp destination-port eq 80');
  return node.acls?.[3100]?.rules?.length===2?node:null;
}

function limits(lab,automatic=false){
  const node=baseline(lab);
  if(!node)return pre('无法建立两条对照规则');
  lab.runCommand('rule 4294967294 permit udp');
  const rules=()=>node.acls[3100].rules;
  if(rules().length!==3||rules()[2].seq!==4294967294)return pre('无法建立最大编号规则');
  return check(lab,()=>{
    lab.runCommand(automatic?'rule deny ip':'rule 4294967295 deny ip');
    return rules().length===3&&rules()[2].seq===4294967294;
  },()=>({count:rules().length}));
}

function duplicate(lab,alias=false){
  const node=baseline(lab);
  if(!node)return pre('不能通过自动编号建立基线');
  const acl=node.acls[3100],rules=acl.rules,deny=rules[1];
  deny.matches=7;
  return check(lab,()=>{
    lab.runCommand('rule deny tcp destination-port eq '+(alias?'www':'80'));
    return acl.rules===rules&&rules.length===2&&rules[1]===deny&&deny.matches===7;
  },()=>({count:acl.rules.length}));
}

function ordered(lab){
  const node=baseline(lab);
  if(!node)return pre('缺少规则对照');
  return check(lab,()=>{
    lab.runCommand('rule 9 permit tcp destination-port eq 80');
    lab.clock.tick(700);
    const added=node.acls[3100].rules[2]?.seq===9;
    lab.runCommand('undo rule 9');
    return added&&node.acls[3100].rules.length===2;
  });
}

function notEqual(lab){
  const node=baseline(lab);
  if(!node)return pre('缺少规则对照');
  lab.runCommand('rule 10 deny udp destination-port neq 53');
  if(!node.acls[3100].rules.some(rule=>rule.seq===10))return pre('未接纳带 neq 的 ACL 规则');
  const evaluate=lab.EnspLab?.Engine?.Policy?.evaluateAcl||lab.evaluateAcl;
  if(!evaluate)return pre('缺少流量匹配入口');
  const action=destinationPort=>evaluate(node,'3100','10.0.0.1','10.0.0.2',{protocol:'udp',destinationPort});
  return check(lab,()=>action(53)==='permit'&&action(54)==='deny'&&action(0)==='deny');
}

function pool(lab){
  const node=device(lab,'router');
  const line='nat outbound 3100 address-group 0';
  lab.cli(node,'sys','acl number 3100','rule 5 permit ip','quit','nat address-group 0 203.0.113.4 203.0.113.9',
    'int g0/0/0','ip address 10.0.0.1 24',line);
  const port=node.interfaces[0];
  if(String(port.natOutbound?.[0]?.group)!=='0')return pre('无地址池 0 绑定');
  return check(lab,()=>{
    lab.runCommand(line);
    return port.natOutbound.length===1&&String(port.natOutbound[0].group)==='0';
  });
}

export const extensions=['140:neq'];
export const probes={
  '139-1':stage('access'),
  '139-1:trunk':stage('trunk'),
  '139:control':stage('hybrid'),
  '140-1':lab=>limits(lab),
  '140-1:auto':lab=>limits(lab,true),
  '140-2':lab=>duplicate(lab),
  '140-2:alias':lab=>duplicate(lab,true),
  '140:control':ordered,
  '140:neq':notEqual,
  '141:control':pool
};
