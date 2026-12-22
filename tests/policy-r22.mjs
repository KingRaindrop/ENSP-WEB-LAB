import {copy,monitor,points} from './gates-r9.mjs';

const pre=reason=>({verdict:'PRE',rows:null,reason});
function measure(lab,step){
  let correct=0;
  const rows=monitor(lab,()=>{correct+=Number(step());},()=>({correct}));
  return {verdict:rows.every((r,i)=>r.correct===points[i])?'PASS':'FAIL',rows};
}

function reserved(lab,direction,control=false){
  const [,router]=lab.startLab('lab-static');
  lab.cli(router,'sys','acl number number');
  if(Object.hasOwn(router.acls||{},'number'))return pre('该版本允许创建名为 number 的 ACL');
  lab.cli(router,'return','sys','acl 3000','rule 5 deny ip','quit','int g0/0/0','traffic-filter '+direction+' acl 3000');
  const port=router.interfaces[0];
  if(String(port.trafficFilters?.[direction])!=='3000'||router.acls?.[3000]?.rules?.[0]?.action!=='deny')
    return pre('未绑定有拒绝规则的 3000 表');
  const name=control?'3000':direction==='inbound'?'number':'NuMbEr';
  return measure(lab,()=>{
    lab.runCommand('traffic-filter '+direction+' acl '+name);
    return String(port.trafficFilters?.[direction])==='3000'&&router.acls[3000].rules[0]?.action==='deny'
      &&(control||!Object.hasOwn(router.acls,name));
  });
}

// 检验读取接口直接收到旧格式对象时的判定。工程加载可能已经预先归一化旧表。
function legacy(lab,kind){
  const [,router]=lab.startLab('lab-static');
  lab.cli(router,'sys','acl 3000','rule 5 permit ip','quit','int g0/0/1','nat outbound 3000');
  const port=router.interfaces[1],binding=port.natOutbound?.[0];
  const reason=lab.EnspLab?.Config?.natInactiveReason||lab.natInactiveReason;
  const display=lab.EnspLab?.Engine?.Policy?.displayAclText||lab.displayAclText;
  if(!binding||!display||!reason||reason(router,port,binding))return pre('正常 Easy IP 绑定或 ACL 查询不可用');
  if(kind==='legacy'){
    router.aclRules=['rule 5 permit ip'];
    router.acls={};
  }
  if(kind==='broken')router.acls[3000].rules=[{seq:5,raw:'rule 5 deny tcp destination-port eq 65536'}];
  const text=display(copy(router),'3000');
  if(kind==='broken'?!text.includes('<empty>'):!text.includes('permit ip'))return pre('该版本对旧 ACL 的解析前提不同');
  return measure(lab,()=>Boolean(reason(router,port,binding))===(kind==='broken'));
}

export const probes={
  '152-1':lab=>reserved(lab,'inbound'),
  '152-1:out':lab=>reserved(lab,'outbound'),
  '152:control':lab=>reserved(lab,'inbound',true),
  '153-1':lab=>legacy(lab,'legacy'),
  '153-1:broken':lab=>legacy(lab,'broken'),
  '153:control':lab=>legacy(lab,'normal')
};
