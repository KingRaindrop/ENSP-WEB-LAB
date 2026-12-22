import assert from 'node:assert/strict';
import test from 'node:test';
import {createLab} from './lab.mjs';
import {monitor,copy,points,assertQuiet,quiet,startMeter} from './gates-r9.mjs';
import {readDeviceZip} from './cascade-probes.mjs';
import {probes,fields,services} from './workflow-r17.mjs';
import {switched} from './network-r17.mjs';

function sessions(lab, router) {
  const {id}=router;
  lab.saveProjectCopy();
  lab.addAnnotationAt({x:145,y:99});
  lab.undoTopology();
  lab.startSimulation();
  lab.handleNodeClick(id);
  const node=()=>lab.getNode(id);
  const redo=lab.state.redoHistory[0];
  assert.ok(redo);
  const other=lab.EnspLab.CLI.createSession({nodeId:id,terminalId:'r17',projectId:lab.state.project.id});
  const out=lab.createMockElement(), win={querySelector:()=>out};
  const send=[c=>lab.runCommand(c), c=>lab.runVrpWindowCommand(win,node(),other,c)];
  const stable=()=>{
    assert.equal(lab.state.redoHistory[0],redo);
    assert.ok(node().running);
  };
  return {node,send,stable};
}
function ok(send,c) {
  const r=send(c);
  assert.ok(r.ok&&!r.stale,c+' '+r.error);
  return r;
}
const setup=['aaa','local-user Alice privilege level 15','local-user Alice password simple A b',
  'local-user Alice service-type ssh ftp','user-interface vty 0 20','authentication-mode password',
  'ip pool LAN','network 192.168.1.0 mask 24','gateway-list 192.168.1.1','dns-list 192.168.2.10',
  'ospf 1','area 0','rip 1','interface GE0/0/2','acl 3100','vlan 10','return'];
const boundaries=[
  ['aaa',['local-user Alice privilege level 015','local-user Alice password SIMPLE A b','local-user Alice service-type SSH FTP'],
   ['local-user','local-user Alice','local-user Alice privilege level -1','local-user Alice privilege level 16',
    'local-user Alice privilege level 1.0','local-user Alice privilege level 1 x','local-user Alice password cipher',
    'local-user Alice password other Test','local-user Alice service-type','local-user Alice service-type ssh unknown','authentication-mode aaa']],
  ['user-interface vty 00 020',['authentication-mode PASSWORD'],
   ['user-interface vty -1','user-interface vty 20 19','user-interface vty 21','user-interface vty 0 20 extra',
    'user-interface console 1','user-interface aux 1','authentication-mode','authentication-mode aaa extra','local-user Alice service-type all']],
  ['ip pool LAN',['network 192.168.1.0 255.255.255.0','gateway-list 192.168.1.1','dns-list 192.168.2.10'],
   ['ip pool LAN extra','network 192.168.1.0 mask','network 192.168.1.0 mask 33','network 192.168.1.0 255.0.255.0',
    'network 192.168.1.0 mask 24 extra','gateway-list 0.0.0.0','gateway-list 224.0.0.1','gateway-list 1.1.1.1 extra',
    'dns-list 127.0.0.1','dns-list 1.1.1.256','dns-list 255.255.255.255','dns-list 1.1.1.1 extra','authentication-mode none']]
];

for(const cloud of [false,true]) {
  const page=cloud?'CF':'根版';
  for(const [id,probe] of Object.entries(probes)) test(page+' QA'+id+' | 六点业务结果',()=>{
    const {verdict,rows}=probe(createLab({cloud}));
    assert.equal(verdict,'PASS');
    assert.equal(rows.length,6);
    if(id==='105-1') rows.forEach((row,i)=>{
      const {rejected,hits,lease,...stats}=row;
      assert.deepEqual(stats,quiet);
      assert.equal(rejected,points[i]);
      assert.deepEqual(hits,[1,0,1,1,0]);
      assert.ok(lease);
    });
    else rows.forEach((row,i)=>assert.equal(row.success,points[i]));
  });
  for(const source of [0,1]) {
    const label=page+(source?' 浮窗':' 底栏');
    test(label+' QA103 | 恢复故障链路，撤销出向过滤，双端核对探测输出与实际报文',()=>{
      const lab=createLab({cloud}), [a,r,,b]=lab.startLab('lab-static');
      lab.cli(r,'sys','rip 1','version 2','acl 3100','rule 5 deny icmp','int g0/0/1','traffic-filter outbound acl 3100','shutdown');
      const {send,node}=sessions(lab,r);
      const run=c=>ok(send[source],c);
      const status=()=>lab.endpointReachabilityStatus(a.id,b.id,{protocol:'icmp',countAcl:false});
      assert.ok(!status().ok);
      run('sys');
      run('int g0/0/1');
      assert.ok(run('undo shutdown').mutated);
      assert.match(status().reason,/ACL 3100/);
      assert.ok(run('undo traffic-filter outbound').mutated);
      assert.ok(status().ok);
      run('quit');
      run('rip 1');
      assert.ok(run('undo version').mutated);
      assert.ok(!node().rip.version);
      const repeat=sessions(lab,node());
      const again=c=>ok(repeat.send[source],c);
      again('sys');
      assertQuiet(monitor(lab,()=>{
        for(const cmd of ['int g0/0/1','undo shutdown','undo traffic-filter outbound','quit','rip 1','undo version']) {
          assert.equal(again(cmd).mutated,false,cmd);
        }
        assert.ok(status().ok);
        repeat.stable();
      }));
      again('return');
      const start=lab.state.packets.length;
      const rows=monitor(lab,()=>{
        assert.match(again('ping 192.168.2.10').outputs[0].text,/5 packet\(s\) received/);
        assert.match(again('tracert 192.168.2.10').outputs[0].text,/1 10\.0\.0\.2.*\n\s*2 192\.168\.2\.10/);
        assert.equal(lab.state.packets.at(-1).result,'Success');
        repeat.stable();
      },()=>({packets:lab.state.packets.length-start}));
      rows.forEach((row,i)=>{
        assert.equal(row.packets,2*points[i]);
        assert.deepEqual([row.history,row.writes,row.edits,row.network,row.redo,row.unchanged],[0,0,0,0,0,true]);
      });
    });
    test(label+' QA104 | Hybrid 入站在 MAC 归类与 PVID 之间切换，检查两条互斥路径',()=>{
      const lab=createLab({cloud}), {first,server,client,other}=switched(lab);
      const {send,stable}=sessions(lab,first);
      const run=c=>ok(send[source],c);
      run('sys');
      run('int g0/0/1');
      const paths=()=>[server,other].map(dest=>lab.endpointReachabilityStatus(client.id,dest.id,{countAcl:false}).ok);
      assertQuiet(monitor(lab,()=>{
        assert.equal(run('mac-vlan enable').mutated,false);
        assert.deepEqual(paths(),[true,false]);
        stable();
      }));
      const rows=monitor(lab,()=>{
        assert.ok(run('undo mac-vlan enable').mutated);
        assert.deepEqual(paths(),[false,true]);
        lab.clock.tick(700);
        assert.ok(run('mac-vlan enable').mutated);
        assert.deepEqual(paths(),[true,false]);
      });
      rows.forEach((row,i)=>{
        const n=2*points[i];
        assert.deepEqual([row.edits,row.writes,row.history,row.redo],[n,n,n,-1]);
      });
    });
    test(label+' QA101 | 连续会话覆盖 121 种起止视图，逐条核对目标、另一终端和重做',()=>{
      const lab=createLab({cloud}), [,router]=lab.startLab('lab-static');
      lab.cli(router,'sys',...setup);
      const {node,send,stable}=sessions(lab,router);
      const active=send[source], peer=send[1-source];
      const enter={
        user:['return'],system:['system-view'],interface:['interface GE0/0/2'],vlan:['vlan 10'],
        ospf:['ospf 1'],'ospf-area':['ospf 1','area 0'],rip:['rip 1'],acl:['acl 3100'],
        'ip-pool':['ip pool LAN'],aaa:['aaa'],'user-interface':['user-interface vty 0 20']
      };
      const views=Object.keys(enter);
      assert.deepEqual(views,copy(lab.EnspLab.CLI.Registry.ALL_VIEWS));
      const base=lab.buildConfig(node());
      const reference={};
      for(const name of views) {
        ok(peer,'return');
        if(name!=='user'&&name!=='system') ok(peer,'sys');
        for(const c of enter[name]) ok(peer,c);
        reference[name]=copy(ok(peer,'display this').nextView);
        assert.equal(reference[name].mode,name);
      }
      let current='user';
      const counts=new Map();
      const transition=to=>{
        const from=current;
        let sequence=to==='system'&&!['system','user'].includes(from)
          ? (from==='ospf-area'?['quit','quit']:['quit'])
          : (from==='user'&&!['system','user'].includes(to)?['sys',...enter[to]]:enter[to]);
        if(from==='interface'&&['ospf','ospf-area','rip'].includes(to)) {
          const denied=active(enter[to][0]);
          assert.ok(!denied.ok&&!denied.mutated&&!denied.viewChanged);
          assert.deepEqual(copy(denied.nextView),reference[from]);
          sequence=['quit',...sequence];
        }
        let result;
        for(const command of sequence) {
          result=ok(active,command);
          assert.ok(!result.mutated&&!result.runtimeChanged,command);
        }
        assert.deepEqual(copy(result.nextView),reference[to],from+' → '+to);
        const pair=from+'/'+to;
        counts.set(pair,(counts.get(pair)||0)+1);
        current=to;
      };
      assertQuiet(monitor(lab,n=>{
        // 11 为素数，每个非零步长正好访问每个视图一次。步长 1 另含各视图的原地重入。
        for(let step=1;step<views.length;step++) {
          for(let i=1;i<=views.length;i++) {
            if(step===1) transition(current);
            transition(views[(step*i)%views.length]);
          }
          assert.deepEqual(copy(ok(peer,'display this').nextView),reference['user-interface']);
          stable();
          lab.clock.tick(700);
        }
        assert.equal(counts.size,121);
        assert.ok([...counts.values()].every(count=>count===n));
        assert.equal(lab.buildConfig(node()),base);
      }));
    });
    test(label+' QA101–102 | 双会话穿越视图，错参、同值和错误视图不污染另一会话和转发',()=>{
      const lab=createLab({cloud}), [a,router,,b]=lab.startLab('lab-static');
      lab.cli(router,'sys',...setup);
      const {node,send,stable}=sessions(lab,router);
      const active=send[source], peer=send[1-source];
      for(const terminal of send) ok(terminal,'system-view');
      ok(peer,'interface GE0/0/2');
      const raw=lab.buildConfig(node()),{users,userInterfaces,dhcpPools}=node();
      assertQuiet(monitor(lab,()=>{
        for(const c of ['ospf 1','area 0','rip 1','vlan 10','acl 3100','interface GE0/0/2']) assert.equal(ok(active,c).mutated,false,c);
        for(const [view,valid,invalid] of boundaries) {
          const {nextView}=ok(active,view);
          for(const c of valid) assert.equal(ok(active,c).mutated,false,c);
          for(const c of invalid) {
            const r=active(c);
            assert.equal(r.ok,false,c);
            assert.deepEqual(r.nextView,nextView,c);
          }
          assert.equal(ok(peer,'display this').nextView.iface,'GE0/0/2');
        }
        assert.equal(node().users,users);
        assert.equal(node().userInterfaces,userInterfaces);
        assert.equal(node().dhcpPools,dhcpPools);
        assert.equal(lab.buildConfig(node()),raw);
        assert.ok(lab.endpointReachabilityStatus(a.id,b.id,{countAcl:false}).ok);
        stable();
      }));
      const read=startMeter(lab);
      for(const [view,command] of [['aaa','local-user Alice privilege level 0'],['ip pool LAN','network 192.168.1.0 mask 25'],['user-interface vty 0 20','authentication-mode aaa']]) {
        ok(active,view);
        assert.equal(ok(active,command).mutated,true);
        lab.clock.tick(800);
      }
      const {history,redo,writes}=read();
      assert.deepEqual([history,redo,writes],[3,-1,3]);
      assert.equal(users[0].privilege,'0');
      assert.equal(dhcpPools[0].mask,'25');
      assert.equal(userInterfaces[0].authenticationMode,'aaa');
      lab.undoTopology();
      assert.equal(node().userInterfaces[0].authenticationMode,'password');
      lab.redoTopology();
      assert.equal(node().userInterfaces[0].authenticationMode,'aaa');
    });
    test(label+' QA101-3 | 配置重读后按范围定位，删除和相邻区间仍须拒绝',()=>{
      const lab=createLab({cloud}), [,router]=lab.startLab('lab-static');
      lab.cli(router,'sys','user-interface vty 2','authentication-mode aaa');
      const {node,send,stable}=sessions(lab,router);
      const active=send[source];
      ok(active,'sys');
      ok(active,'user-interface vty 2');
      lab.applyVrpConfig(node(),'user-interface vty 02 02\n authentication-mode aaa\n#');
      const original=node().userInterfaces[0];
      assertQuiet(monitor(lab,()=>{
        assert.match(ok(active,'display this').outputs[0].text,/vty 02 02\n authentication-mode aaa/);
        assert.equal(ok(active,'authentication-mode AAA').mutated,false);
        assert.equal(node().userInterfaces[0],original);
        stable();
      }));
      assert.equal(ok(active,'authentication-mode password').mutated,true);
      assert.equal(original.authenticationMode,'password');
      lab.applyVrpConfig(node(),'user-interface vty 2 3\n authentication-mode none\n#');
      const wrong=active('authentication-mode aaa');
      assert.ok(!wrong.ok&&wrong.stale&&wrong.nextView.mode==='system');
      assert.deepEqual(copy(node().userInterfaces),[{name:'vty 2 3',authenticationMode:'none'}]);
      ok(active,'user-interface vty 2 3');
      assert.ok(ok(active,'authentication-mode aaa').mutated);
    });
  }
  test(page+' QA101–102 | 合法字段可改，非法原文和大小写不同用户、池名在设备 ZIP 保留',async()=>{
    const lab=createLab({cloud}), [client,router]=lab.startLab('lab-static');
    const raw=['#','dhcp enable','interface GE0/0/0',' ip address 192.168.1.1 24',' dhcp select global','#',
      'aaa',' local-user alice privilege level 5',' local-user Bad privilege level -1',' local-user Bad password cipher',
      ' local-user Bad service-type telnet unknown',' local-user Alice password simple Case X',' local-user Alice privilege level 15',
      ' local-user Alice service-type ssh ftp',...Object.values(fields).slice(0,3).map(x=>' '+x[2]),'#',
      'ip pool lan',' dns-list 10.0.0.1','#','ip pool LAN',' network 192.168.1.0 24',' gateway-list 192.168.1.1',' dns-list 192.168.2.10',
      ...Object.values(fields).slice(3).map(x=>' '+x[2]),' network',' dns-list',' gateway-list','#','return'];
    lab.applyVrpConfig(router,raw.join('\r\n'));
    assert.equal(router.users.length,2);
    assert.equal(router.users[1].password,'Case X');
    assert.equal(lab.requestDhcpLease(client).ip,'192.168.1.2');
    assert.equal(client.dns,'192.168.2.10');
    lab.cli(router,'sys','aaa','local-user Alice privilege level 0','local-user Alice password irreversible-cipher A b',
      'local-user Alice service-type http','ip pool LAN','network 192.168.1.0 mask 25','gateway-list 192.168.1.3','dns-list 192.168.2.11');
    const expected=lab.buildConfig(router);
    let passes=0;
    for(let i=1;i<=32;i++) {
      const text=await readDeviceZip(lab,router);
      assert.equal(text,expected);
      for(const [, ,bad] of Object.values(fields)) assert.equal(text.split(bad).length,2);
      assert.deepEqual(copy(router.users.map(u=>[u.name,u.privilege])),[['alice','5'],['Alice','0']]);
      assert.equal(router.users[1].password,'A b');
      assert.equal(router.users[1].serviceType,'http');
      assert.equal(router.dhcpPools[0].dns,'10.0.0.1');
      const lease=lab.requestDhcpLease(client);
      assert.deepEqual([lease.mask,lease.gateway,lease.dns],['255.255.255.128','192.168.1.3','192.168.2.11']);
      passes++;
      if(points.includes(i)) assert.equal(passes,i);
    }
    lab.applyVrpConfig(router,'local-user Bad privilege level 16');
    assert.ok(!router.aaaEnabled&&!router.users.length);
  });
  test(page+' QA105 | DHCP、DNS、HTTP、FTP 控制和数据连接逐段断开、放行与恢复',()=>{
    const lab=createLab({cloud}), {client,right,server,send,hits,lease}=services(lab);
    assert.ok(lease.ok);
    const check=(number,action,port)=>{
      lab.cli(right,'sys','acl 3100','rule '+number+' '+action+' '+(port===53?'udp':'tcp')+' destination-port eq '+port,'return');
      assert.equal(right.acls['3100'].rules.find(rule=>Number(rule.seq)===number).action,action);
    };
    const phase=(expected,ftp,http)=>{
      const initial=hits();
      const rows=monitor(lab,()=>{
        assert.match(send('ftp lab.test:00021'),ftp);
        assert.match(send('http lab.test:80'),http);
      },()=>({hits:hits().map((n,i)=>n-initial[i])}));
      rows.forEach((r,i)=>{
        assert.deepEqual(r.hits,expected.map(n=>n*points[i]));
        assert.deepEqual([r.writes,r.history,r.redo,r.edits,r.network,r.unchanged],[0,0,0,0,0,true]);
      });
    };
    phase([2,1,1,1,0],/demo.txt/,/READY/);
    check(20,'deny',20);
    phase([2,1,1,1,0],/230 Login successful[\s\S]*425/,/READY/);
    check(15,'deny',21);
    phase([2,1,1,0,0],/unreachable/,/READY/);
    check(5,'deny',53);
    phase([2,0,0,0,0],/unknown host/,/Error|not found|resolve/i);
    assert.match(send('http 192.168.2.10'),/READY/);
    check(5,'permit',53);
    check(15,'permit',21);
    check(20,'permit',20);
    check(10,'deny',80);
    phase([2,1,1,1,0],/demo.txt/,/Error|unreachable/i);
    check(10,'permit',80);
    phase([2,1,1,1,0],/demo.txt/,/READY/);
    const before=hits(), original=client.dhcpLease;
    assertQuiet(monitor(lab,()=>{
      for(const port of ['0','65536','000021','-1','2.1','']) assert.match(send('ftp lab.test:'+port),/invalid host or port/);
      assert.ok(lab.requestDhcpLease(client).unchanged);
      assert.equal(client.dhcpLease,original);
      assert.deepEqual(hits(),before);
    }));
    for(const port of [1,65535]) {
      server.services.ftp.port=port;
      assert.match(send('ftp lab.test:'+port),/demo.txt/);
      assert.match(send('ftp lab.test:21'),/refused/);
    }
    assert.ok(lab.hydrate(copy(lab.serialize())));
    lab.startSimulation();
    const out=lab.createMockElement();
    lab.runEndpointCommand({querySelector:()=>out},lab.getNode(client.id),'ftp lab.test:65535');
    assert.match(out.textContent,/demo.txt/);
  });
}
