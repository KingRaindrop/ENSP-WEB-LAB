import test from 'node:test';
import assert from 'node:assert/strict';
import { createLab } from './lab.mjs';
import { scenarios } from './command-scenarios.mjs';
import { copy, startMeter, quiet, series, assertQuiet } from './gates-r9.mjs';

// 每个输入都从独立的已知设备和会话执行。跨视图不复用上一个输入留下的副作用。
const enter = {
  user:[], system:[], interface:['interface GE0/0/2'], vlan:['vlan 40'], ospf:['ospf 1'],
  'ospf-area':['ospf 1','area 7'],rip:['rip 1'],acl:['acl 3000'],'ip-pool':['ip pool Test'],
  aaa:['aaa'],'user-interface':['user-interface vty 0 4']
};
const network = {'ospf.network':'network 192.168.1.0 0.0.0.255','rip.network':'network 10.0.0.0','pool.network':'network 192.168.50.0 mask 24'};
const commands = scenarios.flat();
function sample(registry,entry) {
  if (entry.category==='display') return entry.command;
  if (network[entry.id]) return network[entry.id];
  const view = entry.views[0]==='*'?'user':entry.views[0];
  const text = commands.find(c=>registry.matchCommand(registry.expandCliCommand(c),view).entry?.id===entry.id);
  assert.ok(text,entry.id);
  assert.ok(text.startsWith(entry.command),text);
  return text;
}

function suite(cloud,source) {
  const lab=createLab({cloud});
  const [,router]=lab.startLab('lab-static');
  const cli=lab.EnspLab.CLI, registry=cli.Registry;
  const samples=new Map(registry.COMMANDS.map(entry=>[entry,sample(registry,entry)]));
  lab.cli(router,'sys','vlan batch 10 20 30 40','acl 3000','rule 5 permit ip','acl 3100','quit',
    'nat address-group 1 203.0.113.2 203.0.113.8','ospf 1','area 7','quit','quit','rip 1','quit',
    'ip route-static 172.16.0.0 16 10.0.0.2','return');
  const base=copy(router);
  const session=source==='bottom'?lab.EnspLab.appStore.domains.bottomSession:
    cli.createSession({nodeId:router.id,projectId:lab.state.project.id,terminalId:'r16'});
  const out=lab.createMockElement(), win={querySelector:()=>out};
  const send=c=>source==='bottom'?lab.runCommand(c):lab.runVrpWindowCommand(win,lab.state.nodes[1],session,c);
  const restore=(node,view)=>{
    lab.state.nodes[1]=copy(node);
    cli.resetSession(session);
    if(view) Object.assign(session,view);
    out.textContent='';
  };
  let allowed=0,aliased=0,denied=0,invalid=0;
  const errors=[];
  for(const view of registry.ALL_VIEWS) {
    restore(base);
    for(const cmd of view==='user'?[]:['system-view',...enter[view]]) assert.ok(send(cmd).ok,view+'/'+cmd);
    assert.equal(session.mode,view);
    const seed=copy(lab.state.nodes[1]), initial=copy(cli.snapshotView(session));
    const available=registry.getCommandsForView(view,source);
    const syntax=registry.formatHelpLines(source,view).join(' | ');
    const completion=registry.getAutocompleteCommands(view);
    for(const entry of available) {
      assert.ok(syntax.includes(entry.syntax),view+'/'+entry.id);
      assert.ok(completion.includes(entry.command),view+'/'+entry.id);
      const standard=samples.get(entry);
      let expected;
      for(const head of [entry.command,...entry.aliases]) {
        const input=head+standard.slice(entry.command.length);
        const match=registry.matchCommand(registry.expandCliCommand(input),view);
        assert.equal(match.entry?.id,entry.id,view+'/'+input);
        assert.ok(!match.illegalView);
        restore(seed,initial);
        // NAT 解绑要求现有绑定。为每项恢复相同的合法前置状态。
        if (entry.id==='interface.undo-nat-outbound') assert.ok(send('nat outbound 3000 address-group 1').ok);
        if (entry.id==='interface.undo-port-trunk-allow-pass-vlan') {
          assert.ok(send('port link-type trunk').ok);
          assert.ok(send('port trunk allow-pass vlan 10').ok);
        }
        if (entry.id==='interface.undo-port-hybrid-vlan') {
          assert.ok(send('port link-type hybrid').ok);
          assert.ok(send('port hybrid tagged vlan 30').ok);
        }
        const before=lab.EnspLab.lifecycleManager.editProbe();
        const result=send(input);
        if (!result.ok || result.stale) { errors.push([view,input,result.error||result.warning]); continue; }
        const changed=before!==lab.EnspLab.lifecycleManager.editProbe();
        assert.equal(result.mutated,changed,view+'/'+input);
        const after=copy(cli.snapshotView(session));
        assert.deepEqual(copy(result.nextView),after,input);
        assert.equal(result.viewChanged,JSON.stringify(initial)!==JSON.stringify(after),view+'/'+input);
        if(entry.effect==='readonly') {
          assert.ok(!changed&&!result.runtimeChanged,view+'/'+input);
          assert.deepEqual(after,initial);
          if(entry.command==='clear') assert.equal(result.action,'clear');
          else assert.ok(result.outputs.some(item=>item.text.trim()),entry.command);
        }
        if(entry.command==='save') assert.equal(result.action,'save');
        const observed={after,config:lab.buildConfig(lab.state.nodes[1]),mutated:result.mutated,
          output:entry.effect==='readonly'?copy(result.outputs):null};
        if(head===entry.command) {expected=observed;allowed++;}
        else { assert.deepEqual(observed,expected,view+'/'+input); aliased++; }
      }
    }
    // 正常输入切到错误视图。三个 network 的参数不同，必须同时验证实际分派结果。
    restore(seed,initial);
    const read=startMeter(lab);
    const original=lab.state.nodes[1];
    // 通用命令没有非法视图，必须对已经成功的同一命令检查非法参数。
    // 特别防止清屏、保存、清零和发包在报错的同时执行。
    const packets=lab.state.packets.length;
    for (const entry of registry.getCommandsForView('user')) {
      const input=entry.command+' BadToken another';
      const match=registry.matchCommand(registry.expandCliCommand(input),view);
      assert.equal(match.entry?.id,entry.id);
      assert.equal(match.illegalView,false);
      const result=send(input);
      assert.ok(!result.ok&&!result.stale&&!result.action&&(result.error||result.warning),view+'/'+input);
      assert.ok(!result.mutated&&!result.runtimeChanged&&!result.viewChanged);
      lab.clock.tick(700);
      assert.equal(lab.state.packets.length,packets);
      assert.deepEqual(copy(cli.snapshotView(session)),initial);
      assert.deepEqual(read(),quiet,view+'/'+input);
      invalid++;
    }
    for (const [entry,input] of samples) {
      if (available.includes(entry)) continue;
      const result=send(input);
      if (result.ok||result.stale||result.mutated||result.runtimeChanged) errors.push([view,'illegal',input,result.error]);
      else denied++;
      assert.deepEqual(copy(cli.snapshotView(session)),initial,view+'/'+input);
      assert.equal(lab.state.nodes[1],original);
      lab.clock.tick(700);
      assert.deepEqual(read(),quiet,view+'/'+input);
    }
    // 独立的六点只读和错误参数交替，检查两个终端的视图、配置对象和运行态。
    const references=[original.interfaces,original.acls,original.ospf,original.rip];
    assertQuiet(series(i=>{
      assert.ok(send(i%2?'?':'help').ok);
      assert.ok(send('display this').ok);
      assert.equal(send('clear extra').ok,false);
      assert.equal(send('save extra').ok,false);
      lab.clock.tick(700);
    },()=>{
      assert.deepEqual(copy(cli.snapshotView(session)),initial);
      ['interfaces','acls','ospf','rip'].forEach((k,i)=>assert.equal(original[k],references[i]));
      return read();
    }));
  }
  assert.deepEqual(errors,[]);
  assert.deepEqual([allowed,aliased,denied,invalid],[635,521,718,385]);
}
for(const cloud of [false,true]) for(const source of ['bottom','popup']) {
  test('QA95 '+(cloud?'CF':'根版')+' '+source+' | 635 个合法组合、521 个别名、718 个视图外输入和 385 个非法参数，核对六点副作用',()=>suite(cloud,source));
}
