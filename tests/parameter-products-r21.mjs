// 选取值域的笛卡尔积。预期与输入由独立数据表描述，不调用产品校验器。
import assert from 'node:assert/strict';
import {createLab} from './lab.mjs';
import {checkpoint} from './terminal-session.mjs';
import {monitor,points,assertQuiet} from './gates-r9.mjs';

const grids=[];
const port='int g0/0/2';
const processIds=[0,1,65535,65536];
const ruleIds=[-1,0,1,4294967294,4294967295];
const grid=(id,setup,x,y,command,valid,check)=>grids.push({id,setup,x,y,command,valid,check});
grid('interface.ospf-enable',port,processIds,[-1,0,1,4294967295,4294967296],
  (p,a)=>'ospf enable '+p+' area '+a,
  (p,a)=>p>0&&p<65536&&a>=0&&a<4294967296,
  (r,p,a)=>Number(r.interfaces[2].ospf.process)===p&&Number(r.interfaces[2].ospf.area)===a);
grid('system.ospf','',processIds,['0.0.0.0','1.1.1.1','255.255.255.255','1.1.1.256'],
  (p,a)=>'ospf '+p+' router-id '+a,
  (p,a)=>p>0&&p<65536&&(a==='1.1.1.1'||a==='255.255.255.255'),
  (r,p,a)=>Number(r.ospf.process)===p&&r.ospf.routerId===a);
grid('interface.vrrp-vrid',port,[0,1,2,254,255,256],[0,1,100,254,255],
  (id,p)=>'vrrp vrid '+id+' priority '+p,
  (id,p)=>id>=1&&id<=255&&p>=1&&p<=254,
  (r,id,p)=>Number(r.interfaces[2].vrrp.vrid)===id&&Number(r.interfaces[2].vrrp.priority)===p);
grid('system.ip-route-static','',[-1,0,1,24,31,32,33],[0,1,60,255,256],
  (mask,p)=>'ip route-static 0.0.0.0 '+mask+' 10.0.0.2 preference '+p,
  (mask,p)=>mask>=0&&mask<=32&&p>=1&&p<=255,
  (r,mask,p)=>r.routes.some(item=>item.dest==='0.0.0.0'&&item.mask===Array.from({length:4},(_,i)=>
    256-2**(8-Math.max(0,Math.min(8,mask-8*i)))).join('.')&&Number(item.preference??60)===p));
grid('interface.ip-address',port,[0,1,2,3,254,255],[0,24,30,31,32,33],
  (host,mask)=>'ip address 198.51.100.'+host+' '+mask,
  (host,mask)=>mask===31||mask===32||(mask===24&&host>0&&host<255)||(mask===30&&[1,2].includes(host%4)),
  (r,host,mask)=>r.interfaces[2].ip==='198.51.100.'+host&&Number(r.interfaces[2].mask)===mask);
grid('acl.rule','acl 3100',ruleIds,[-1,0,1,65534,65535,65536],
  (id,p)=>'rule '+id+' permit tcp destination-port eq '+p,
  (id,p)=>id>=0&&id<=4294967294&&p>=0&&p<=65535,
  (r,id,p)=>r.acls['3100'].rules.some(item=>item.seq===id&&item.destinationPort===String(p)));
grid('acl.range','acl 3100',[-1,0,1,80,65535],[0,1,80,65535,65536],
  (lo,hi)=>'rule 5 deny udp source-port range '+lo+' '+hi,
  (lo,hi)=>lo>=0&&lo<=hi&&hi<=65535,
  (r,lo,hi)=>{const x=r.acls['3100'].rules[0].sourcePort;return x.op==='range'&&Number(x.lo)===lo&&Number(x.hi)===hi;});
grid('vlan.mac-vlan-mac-address','vlan 100',['0000-0000-0000','0100-0000-0001','5489-9801-0001','5489-9801-0002'],[-1,0,1,7,8],
  (m,p)=>'mac-vlan mac-address '+m+' priority '+p,
  (m,p)=>m.startsWith('5489-')&&p>=0&&p<=7,
  (r,m,p)=>r.macVlans.some(b=>b.mac===m&&Number(b.priority)===p&&Number(b.vlan)===100));
grid('system.user-interface','',[-1,0,1,19,20,21],[0,1,19,20,21],
  (a,b)=>'user-interface vty '+a+' '+b,
  (a,b)=>a>=0&&a<=b&&b<=20,
  (r,a,b,reply)=>reply.nextView.mode==='user-interface'&&reply.nextView.userInterface==='vty '+a+' '+b);
grid('aaa.local-user','aaa',['Ops','ops','East - QA','East-QA'],[-1,0,1,14,15,16],
  (name,p)=>'local-user '+name+' privilege level '+p,
  (name,p)=>!name.includes(' ')&&p>=0&&p<=15,
  (r,name,p)=>r.users.some(u=>u.name===name&&Number(u.privilege)===p));
grid('interface.port-security',port,['port-security','PORT-SECURITY','port-sercurity'],[0,1,2,1023,1024,1025],
  (head,n)=>head+' max-mac-num '+n,
  (head,n)=>n>=1&&n<=1024,
  (r,head,n)=>Number(r.interfaces[2].portSecurity.split(' ').at(-1))===n);
grid('system.stp-priority','',[0,4096,8192,28672,32768,57344,61440],[-1,0,1],
  (p,delta)=>'stp priority '+(p+delta),
  (p,delta)=>delta===0,
  (r,p)=>Number(r.stp.priority)===p);
const samples=[];
for(const {id,setup,x,y,command,valid,check} of grids) {
  const scenarios=x.flatMap(a=>y.map(b=>({a,b,expected:valid(a,b)})));
  const seen=new Set(scenarios.map(({a,b})=>command(a,b)));
  assert.equal(seen.size,scenarios.length,id);
  const results=[];
  for(const cloud of [false,true])for(const popup of [false,true]) {
    const lab=createLab({cloud});
    const [,r]=lab.startLab('lab-static');
    lab.cli(r,'sys',...(setup?[setup]:[]),'return');
    const {run,reject,node,stable}=checkpoint(lab,r.id,popup);
    run('sys');
    if(setup)run(setup);
    const rows=[];
    // 先验证整个拒绝面，再改变有效字段。让拒绝样本都能观察非空的重做栈。
    for(const expected of [false,true])for(const row of scenarios.filter(s=>s.expected===expected)){
      const {a,b}=row;
      const input=command(a,b);
      try {
        if(expected)assert.ok(check(node,a,b,run(input)),'未落实正向字段');
        let correct=0;
        const curve=monitor(lab,()=>{
          if(expected){
            const reply=run(input);
            assert.ok(!reply.mutated&&!reply.runtimeChanged&&!reply.viewChanged&&check(node,a,b,reply),input);
          }else{reject(input);stable();}
          correct++;
        });
        assertQuiet(curve);
        rows.push({a,b,expected,correct});
      }catch(e){throw Error(id+' '+input+' '+e.message.slice(0,170),{cause:e});}
    }
    assert.equal(rows.length,scenarios.length);
    if(results.length)assert.deepEqual(results[0],rows);
    results.push(rows);
  }
  const positive=scenarios.filter(s=>s.expected).length;
  samples.push({id,x,y,positive,negative:scenarios.length-positive,runs:results.length,rows:results[0]});
  console.error(id,positive,scenarios.length-positive);
}
console.log(JSON.stringify({points,samples}));
