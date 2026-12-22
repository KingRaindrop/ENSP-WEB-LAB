import test from 'node:test';
import assert from 'node:assert/strict';
import { createLab } from './lab.mjs';
import { monitor, assertQuiet, quiet, points, startMeter } from './gates-r9.mjs';
import { probes, clearCase, linkCase, releaseCase, firstHistoryCase } from './state-r13.mjs';
import { endpointWindow } from './state-r12.mjs';

function pass(result) {
  assert.equal(result.verdict,'PASS',result.reason || JSON.stringify(result.rows?.at(-1)));
  assert.equal(result.rows.length,points.length);
  return result;
}

for (const cloud of [false,true]) {
  const label=cloud?'CF':'root';
  const create=()=>createLab({cloud});

  test(`QA56 [${label}] | 另一页首次保存，手动、定时、删除不能按空基线回滚，另存与重读可继续`,async()=>{
    for (const action of ['save','edit','delete']) {
      const lab=create();
      pass(firstHistoryCase(lab,action));
      const {PROJECTS_KEY,STORAGE_KEY}=lab.EnspLab.Constants;
      const original=lab.state.project.id;
      assert.equal(lab.EnspLab.lifecycleManager.getUnsavedState().needsUnloadWarning,true);
      lab.EnspEnhancements.showProjectSwitchDialog=async()=>'save';
      assert.equal(await lab.requestProjectSwitch(()=>lab.loadTemplate('empty')),false);
      assert.equal(lab.storageStats.sets,0);
      assert.ok(lab.saveProjectCopy().ok);
      const entries=JSON.parse(lab.localStorage.getItem(PROJECTS_KEY));
      assert.equal(entries.length,2);
      assert.equal(entries.find(item=>item.id===original).data.nodes[0].name,'OTHER_PAGE');
      assert.equal(JSON.parse(lab.localStorage.getItem(STORAGE_KEY)).annotations.length,action==='edit'?32:0);
      lab.document.getElementById('projectSelect').value=original;
      assert.ok(await lab.requestLoadSelectedProject());
      assert.equal(lab.state.nodes[0].name,'OTHER_PAGE');
      lab.addAnnotationAt({x:170,y:170});
      assert.ok(lab.saveProject().projectsWritten);
      assert.equal(lab.savedProjects()[0].data.annotations.length,1);
    }
  });

  test(`QA56 [${label}] | 旧列表中的非活动项目不能误删新内容，刷新列表后可删除`,()=>{
    const lab=create();
    pass(probes['56-1:other'](lab));
    const id=lab.savedProjects()[0].id;
    const button=lab.createMockElement('button');
    const get=lab.document.getElementById;
    lab.document.getElementById=key=>key==='deleteNamedProject'?button:get(key);
    lab.renderInspector();
    get('projectSelect').value=id;
    button.click();
    assert.equal(lab.savedProjects().length,0);
    assert.equal(lab.storageStats.sets,1);
    assert.equal(lab.state.nodes.length,0);
  });

  test(`QA56 [${label}] | 两页存入相同内容不冲突，外部清除后可显式重建历史`,()=>{
    const lab=create();
    lab.startLab('lab-static');
    lab.clock.tick(850);
    const data=lab.serialize();
    const {PROJECTS_KEY,STORAGE_KEY}=lab.EnspLab.Constants;
    lab.rawStorage.set(PROJECTS_KEY,JSON.stringify([{...data.project,data}]));
    lab.rawStorage.set(STORAGE_KEY,JSON.stringify(data));
    assertQuiet(monitor(lab,()=>assert.ok(lab.saveProject().unchanged)));
    lab.rawStorage.delete(PROJECTS_KEY);
    assert.ok(lab.saveProject().projectsWritten);
    assert.equal(lab.savedProjects().length,1);
  });

  test(`QA57 [${label}] | 同一失败继续尝试但不挤掉业务事件，空间恢复后补写，失败种类改变仍有反馈`,()=>{
    for (const key of ['57-1','57-1:history','57-1:copy']) {
      const lab=create();
      pass(probes[key](lab));
      assert.equal(lab.state.events[0].source,'SAVE');
      const {STORAGE_KEY,PROJECTS_KEY}=lab.EnspLab.Constants;
      const save=()=>key.endsWith(':copy')?lab.saveProjectCopy():lab.saveProject();
      const before=lab.state.events.length;
      lab.storageStats.setWriteHook(()=>{throw Error('different failure');});
      assert.equal(save().ok,false);
      assert.equal(lab.state.events.length,before+1);
      assert.match(lab.state.events[0].message,/different failure/);
      lab.storageStats.setWriteHook(null);
      assert.ok(save().ok);
      assert.equal(lab.storageStats.byKey[STORAGE_KEY],1);
      assert.equal(lab.storageStats.byKey[PROJECTS_KEY]||0,key==='57-1'?0:1);
      assertQuiet(monitor(lab,()=>assert.ok(lab.saveProject().unchanged)));
      lab.addAnnotationAt({x:180,y:210});
      assert.ok(lab.saveProject().ok);
      assert.equal(lab.savedProjects()[0].data.annotations.length,1);
    }
  });

  test(`QA57 [${label}] | 保护损坏自动存档，重复确认失败只记首次，恢复后可替换`,async()=>{
    const lab=create();
    const {STORAGE_KEY}=lab.EnspLab.Constants;
    lab.rawStorage.set(STORAGE_KEY,'{bad');
    lab.loadSaved();
    let attempts=0;
    lab.storageStats.setWriteHook(()=>{ attempts++;throw Error('quota'); });
    assert.equal((await lab.confirmReplaceCorruptBackup(true)).ok,false);
    const events=lab.state.events.length;
    const read=startMeter(lab);
    for(let i=1;i<=points.at(-1);i++) {
      assert.equal((await lab.confirmReplaceCorruptBackup(true)).ok,false);
      lab.clock.tick(700);
      if (points.includes(i)) {
        assert.deepEqual(read(),quiet);
        assert.equal(lab.state.events.length,events);
        assert.equal(attempts,i+1);
        assert.equal(lab.localStorage.getItem(STORAGE_KEY),'{bad');
      }
    }
    lab.storageStats.setWriteHook(null);
    assert.ok((await lab.confirmReplaceCorruptBackup(true)).ok);
    assert.equal(JSON.parse(lab.localStorage.getItem(STORAGE_KEY)).project.id,lab.state.project.id);
  });

  test(`QA58 [${label}] | 保留自定带宽、端口别名、运行和重做，真正换线和换口仍校验、生效、保存及恢复`,()=>{
    for (const key of ['cable','aPort','bPort','bandwidth','latency','loss']) {
      const lab=create();
      const {link,change}=pass(linkCase(lab,key));
      assert.equal(lab.state.redoHistory.length,1);
      assert.equal(lab.runPing('n1','n4').result,'Success');
      if (key==='aPort') {
        change('not-a-port');
        assert.equal(link.aPort,'eth0/0/1');
        lab.redoTopology();
        assert.equal(lab.state.annotations.length,1);
        continue;
      }
      const original=link[key];
      const next={cable:'Fiber',bPort:'GE0/0/2',bandwidth:111,latency:2.5,loss:100}[key];
      const count=lab.state.history.length;
      change(String(next));
      lab.clock.tick(700);
      assert.equal(link[key],next,key);
      assert.equal(lab.state.history.length,count+1);
      assert.equal(lab.state.redoHistory.length,0);
      const saved=JSON.parse(lab.localStorage.getItem(lab.EnspLab.Constants.STORAGE_KEY)).links[0];
      assert.equal(saved[key],next);
      if (key==='cable') assert.equal(saved.bandwidth,10000);
      else assert.equal(saved.aPort,'eth0/0/1');
      if (key==='loss') assert.equal(lab.runPing('n1','n4').result,'Failed');
      lab.undoTopology();
      assert.equal(lab.state.links[0][key],original);
      assert.equal(lab.runPing('n1','n4').result,'Success');
      lab.redoTopology();
      assert.equal(lab.state.links[0][key],next);
    }
  });

  test(`QA59 [${label}] | 地址已清空时不提交 MAC，实际应用可保存、撤销、重做`,()=>{
    for(const type of ['pc','client','server']) {
      const lab=create();
      const {node,field,input}=pass(clearCase(lab,type));
      const original=node.mac, draft=input('pcMac').value;
      assert.equal(lab.state.redoHistory.length,1);
      field('[data-apply-pc]').click();
      lab.clock.tick(700);
      assert.equal(node.mac,draft);
      assert.equal(JSON.parse(lab.localStorage.getItem(lab.EnspLab.Constants.STORAGE_KEY)).nodes[0].mac,draft);
      lab.undoTopology();
      assert.equal(lab.getNode(node.id).mac,original);
      lab.redoTopology();
      assert.equal(lab.getNode(node.id).mac,draft);
    }
    pass(clearCase(create(),'pc',false));
  });

  test(`QA59 [${label}] | 清空真实静态地址不接管未提交的 MAC，撤销恢复可达`,()=>{
    const lab=create();
    const [pc]=lab.startLab('lab-static');
    const {field,input}=endpointWindow(lab,pc);
    const old=pc.mac;
    input('pcMac').value='02-11-22-33-44-55';
    field('[data-clear-pc]').click();
    assert.equal(pc.mac,old);
    assert.equal(pc.interfaces[0].ip,'');
    assert.equal(lab.runPing('n1','n4').result,'Failed');
    assertQuiet(monitor(lab,()=>field('[data-clear-pc]').click()));
    lab.undoTopology();
    assert.equal(lab.runPing('n1','n4').result,'Success');
    assert.equal(input('pcMac').value,'02-11-22-33-44-55');
  });

  test(`QA59 [${label}] | 真正释放租约仅更新运行和网络状态，再次清空无副作用，取址恢复`,()=>{
    for (const action of ['clear','apply','command']) {
      const lab=create();
      const {rows}=pass(releaseCase(lab,action));
      rows.forEach((row,i)=>assert.deepEqual(row,{...quiet,leased:points[i],released:points[i],propagated:points[i],
        network:points[i],runtime:points[i],events:action==='command'?0:points[i]}));
      const [pc,router]=lab.state.nodes;
      const {field,win}=endpointWindow(lab,pc);
      assertQuiet(monitor(lab,()=>action==='command'?lab.runEndpointCommand(win,pc,'ipconfig /release'):field('[data-'+action+'-pc]').click()));
      field('[data-dhcp-pc]').click();
      assert.equal(pc.interfaces[0].ip,'192.168.55.2');
      assert.equal(lab.runPing(pc.id,router.id).result,'Success');
    }
  });
}
