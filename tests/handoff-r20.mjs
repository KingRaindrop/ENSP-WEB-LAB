import {monitor,points} from './gates-r9.mjs';

const pre=reason=>({verdict:'PRE',rows:null,reason});
function measure(lab,test) {
  let correct=0;
  const rows=monitor(lab,i=>{if(test(i))correct++;},()=>({correct}));
  return {rows,verdict:rows.every((row,i)=>row.correct===points[i])?'PASS':'FAIL'};
}
function run(lab,c) {
  return lab.runCommand(c)?.outputs[0]?.text??lab.document.getElementById('terminal').children.at(-1)?.textContent??'';
}

function services(lab,change=false) {
  const [,node]=lab.startLab('lab-static');
  lab.cli(node,'sys','aaa','local-user Demo service-type ssh ftp');
  const user=node.users[0];
  if(user?.serviceType!=='ssh ftp')return pre('未创建多服务用户');
  return measure(lab,i=>{
    const desired=change?(i%2?'ftp':'ssh ftp'):'ftp ssh';
    run(lab,'local-user Demo service-type '+desired);
    return user.serviceType===(change?desired:'ssh ftp')&&node.users.length===1;
  });
}

function lines(lab,scope) {
  const [,node]=lab.startLab('lab-static');
  lab.cli(node,'sys','user-interface vty 0 4','authentication-mode aaa');
  if(!run(lab,'display this').includes('authentication-mode aaa'))return pre('整段认证配置未成功');
  return measure(lab,()=>{
    run(lab,'user-interface vty '+scope);
    const visible=run(lab,'display this').includes('authentication-mode aaa');
    run(lab,'authentication-mode aaa');
    return visible&&node.userInterfaces.length===1;
  });
}

export function interfacePair(lab,pid=7) {
  const [client,left,right,server]=lab.startLab('lab-static');
  for(const [router,id] of [[right,9],[left,pid]]) {
    router.routes=[];
    lab.cli(router,'sys','int g0/0/0','ospf enable '+id+' area 0','int g0/0/1','ospf enable '+id+' area 0','return');
  }
  lab.handleNodeClick(left.id);
  return {client,left,right,server};
}

function query(lab,command,pattern,pid=7,extension=false) {
  const {left}=interfacePair(lab,pid);
  if(!run(lab,'display ospf peer').includes('Full')||!lab.displayRoutingTableText(left).includes('192.168.2.0/24 OSPF'))return pre('未形成邻居或未学习目的 LAN');
  if(extension&&!pattern.test(run(lab,command)))return pre('缺少对应摘要格式');
  return measure(lab,()=>pattern.test(run(lab,command)));
}

function numeric(lab,process) {
  const {left}=interfacePair(lab);
  lab.cli(left,'sys',process?'ospf 7':'int g0/0/1');
  const get=()=>process?left.ospf:left.interfaces[1].ospf;
  const selected=get();
  if(Number(selected?.process)!==7)return pre('未建进程或绑定');
  selected.process=7;
  return measure(lab,()=>{
    run(lab,process?'ospf 7':'ospf enable 7 area 0');
    return get()===selected&&get().process===7&&lab.displayRoutingTableText(left).includes('192.168.2.0/24 OSPF');
  });
}

export const probes={
  '134-1':lab=>services(lab),
  '134:service':lab=>services(lab,true),
  '134-2':lab=>lines(lab,'2'),
  '134-2:subset':lab=>lines(lab,'1 3'),
  '134:range':lab=>lines(lab,'0 4'),
  '135-1':lab=>query(lab,'display ospf peer',/OSPF Process 7[\s\S]*Full/),
  '135-1:local':lab=>query(lab,'display ospf 7 peer',/OSPF Process 7[\s\S]*Full/),
  '135-1:foreign':lab=>query(lab,'display ospf 1 peer',/Error:|Unrecognized/i),
  '135-1:route':lab=>query(lab,'display ospf 7 routing',/192\.168\.2\.0\/24 OSPF/),
  '135:default':lab=>query(lab,'display ospf peer',/OSPF Process 1[\s\S]*Full/,1),
  '135:interfaces':lab=>query(lab,'display ospf interface brief',/GE0\/0\/1.*Peers 1/,7,true),
  '135:peers':lab=>query(lab,'display ospf peer brief',/GE0\/0\/1.*192\.168\.2\.1.*Full/,7,true),
  '135-2':lab=>numeric(lab,false),
  '135-2:process':lab=>numeric(lab,true)
};
export const extensions=['135:interfaces','135:peers'];
