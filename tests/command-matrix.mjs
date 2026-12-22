// 独立命令冒烟检查。显式运行，不混入 run-all 的自然执行覆盖率。
import assert from 'node:assert/strict';
import { endpointWindow } from './state-r12.mjs';
import { createLab } from './lab.mjs';

import { scenarios } from './command-scenarios.mjs';

for(const cloud of [false,true]) {
  const initial=createLab({cloud});
  const {Registry:registry,HANDLERS}=initial.EnspLab.CLI;
  let main=0, aliases=0;
  for (const view of registry.ALL_VIEWS) {
    const words=registry.getAutocompleteCommands(view);
    const help=registry.formatHelpLines('popup',view).join(' ');
    for(const item of registry.getCommandsForView(view)) {
      assert.equal(typeof HANDLERS[item.handler],'function');
      assert.ok(words.includes(item.command));
      assert.ok(help.includes(item.syntax));
      for(const word of [item.command,...item.aliases]) {
        const found=registry.matchCommand(registry.expandCliCommand(word),view);
        assert.equal(found.entry?.id,item.id,word+'/'+view);
        if(word===item.command) main++;
        else aliases++;
      }
    }
  }
  const queries=registry.COMMANDS.filter(item=>item.category==='display').map(item=>item.command);
  for(const source of ['bottom','popup']) {
    const passed=new Set();
    const errors=[];
    for(const sequence of [...scenarios,queries]) {
      const lab=createLab({cloud}), [,router]=lab.startLab('lab-static');
      lab.handleNodeClick(router.id);
      const session=source==='bottom'?lab.EnspLab.appStore.domains.bottomSession:
        lab.EnspLab.CLI.createSession({projectId:lab.state.project.id,nodeId:router.id,terminalId:'popup-1'});
      const output=lab.createMockElement(), win={querySelector:()=>output};
      for (const command of sequence) {
        const found=registry.matchCommand(registry.expandCliCommand(command),session.mode);
        const result=source==='bottom'?lab.runCommand(command):lab.runVrpWindowCommand(win,router,session,command);
        if (!found.entry || found.illegalView || !result.ok || result.stale) errors.push([command,result.error || result.warning]);
        else passed.add(found.entry.id);
      }
    }
    const missing=registry.COMMANDS.filter(item=>!passed.has(item.id)).map(item=>item.id);
    console.log({cloud,source,main,aliases,passed:passed.size,total:registry.COMMANDS.length,missing,errors});
    if(errors.length || missing.length) process.exitCode=1;
  }
}

// PC、Client 和 Server 走独立的 runEndpointCommand，以各分支实际回显和状态校验。
for (const cloud of [false,true]) {
  const lab=createLab({cloud});
  const [client,,,,server]=lab.startLab('lab-acl');
  const ip=server.interfaces[0].ip;
  client.type='client';
  client.dns=ip;
  server.services.ftp.enabled=true;
  server.services.dns.enabled=true;
  server.services.dns.records={'www.test.lab':ip};
  const checked=new Set();
  const terminal=(env,node)=>{
    const {win,field}=endpointWindow(env,node);
    const out=field('[data-pc-output]');
    return (command,expected,id=command)=>{
      out.textContent='previous output\n';
      env.runEndpointCommand(win,node,command);
      env.clock.tick(4000);
      assert.match(out.textContent,expected,command+': '+out.textContent);
      checked.add(id);
    };
  };
  const run=terminal(lab,client);
  run('help',/ipconfig/);
  run('?',/ipconfig/,'help');
  run('clear',/^$/);
  run('ipconfig',/IPv4 Address.*192\.168\.10\.10/);
  run('ipconfig /all',/IPv4 Address.*192\.168\.10\.10/,'ipconfig');
  run('ping '+ip,/Received = 4, Lost = 0/,'ping');
  run('tracert '+ip,/Trace complete/,'tracert');
  run('traceroute '+ip,/Trace complete/,'tracert');
  run('nslookup www.test.lab',/Address: 10\.10\.10\.10/,'nslookup');
  run('http '+ip,/200 OK/,'http');
  run('curl '+ip,/200 OK/,'http');
  run('ftp '+ip,/230 Login successful[\s\S]*Remote directory/,'ftp');
  run('arp -a',/192\.168\.10\.1\s+\S+/);
  run('route print',/0\.0\.0\.0\/0 via 192\.168\.10\.1/);
  terminal(lab,server)('services',/HTTP ON port 80[\s\S]*FTP\s+ON port 21/);
  const lease=createLab({cloud});
  lease.loadTemplate('empty');
  const pc=lease.addDevice('pc',null,{running:true});
  const router=lease.addDevice('router',null,{running:true});
  lease.addLink(pc.id,router.id);
  lease.cli(router,'sys','dhcp enable','ip pool LAN','network 192.168.50.0 mask 24','quit','int g0/0/0','ip address 192.168.50.1 24','dhcp select global');
  lease.startSimulation();
  const dhcp=terminal(lease,pc);
  dhcp('ipconfig /renew',/Assigned 192\.168\.50\.2/);
  assert.equal(pc.dhcpLease.ip,'192.168.50.2');
  dhcp('ipconfig /release',/DHCP lease released/);
  assert.ok(!pc.dhcpLease);
  assert.equal(checked.size,13);
  console.log(cloud?'CF':'Root',checked.size,'endpoint command branches passed');
}
