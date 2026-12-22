import assert from 'node:assert/strict';
import test from 'node:test';
import { createLab } from './lab.mjs';
import { monitor, startMeter, assertQuiet, quiet, valuesAt, copy, points, series } from './gates-r9.mjs';
import { networkWindow } from './edges-r10.mjs';
import { bulkCase, windowCase, immediateUndoCase, leaseCase, exportCase, directory, downloadCase, partialUndoCase, staleCase,
  staleWarningCase, fillCase, portCase, endpointWindow } from './state-r12.mjs';

const modes = [false,true];
const pass = result => { assert.equal(result.verdict, 'PASS', result.reason || JSON.stringify(result.rows)); return result; };

function withRedo(lab) {
  lab.addAnnotationAt({x:200,y:240});
  lab.undoTopology();
  lab.clock.tick(850);
  assert.equal(lab.state.redoHistory.length, 1);
  return lab.state.redoHistory[0];
}

test('QA46 | 批量与顶部电源同值不提交、混合状态仅改一次，纯标注选区不启动所有设备', () => {
  for (const cloud of modes) for (const power of modes) {
    const lab = createLab({ cloud });
    pass(bulkCase(lab,power,true));
    const redo = withRedo(lab);
    lab.selectAllDevices();
    assertQuiet(monitor(lab, () => {
      lab.bulkPower(power);
      if (power) lab.startSimulation(); else lab.pauseSimulation();
      lab.setNodePower(lab.state.nodes[0],power);
    }));
    assert.equal(lab.state.redoHistory[0],redo);
    lab.setNodePower(lab.state.nodes[1],!power);
    const read = startMeter(lab);
    lab.bulkPower(power);
    assert.deepEqual([read().network,read().runtime,read().events,read().history],[1,1,1,0]);
    assert.ok(lab.state.nodes.every(n=>n.running===power));
    lab.state.multiSelected=[];
    lab.state.multiAnnotations=['t1','t2'];
    assertQuiet(monitor(lab,()=>lab.bulkPower(!power)));
    assert.ok(lab.state.nodes.every(n=>n.running===power));
  }
});

test('QA46 | 无关历史切换保留 PC、Server 草稿；真实修改仍写当前对象，撤销与重做仍刷新变更字段', () => {
  for (const cloud of modes) for (const address of modes) for (const manualRaf of modes) {
    const lab = createLab({ cloud, manualRaf });
    const { a,b,pc,server,rows } = pass(windowCase(lab,address));
    assert.deepEqual(rows,valuesAt(n=>({ ...quiet, edits:2*n, network:2*n, writes:2*n, undoRetained:n, redoRetained:n, valid:n })));
    if (address) {
      a.field('[data-apply-pc]').click(); lab.clock.flushRaf();
      assert.equal(lab.getNode(pc.id).dns,'10.10.10.55');
      assert.notEqual(lab.getNode(server.id).dns,'10.10.10.66');
      lab.undoTopology(); lab.clock.flushRaf();
      assert.equal(a.input('pcDns').value,pc.dns);
      assert.equal(b.input('pcDns').value,'10.10.10.66');
    } else {
      b.field('[data-apply-services]').click(); lab.clock.flushRaf();
      assert.equal(lab.getNode(server.id).services.http.port,8099);
      assert.equal(server.services.http.port,80);
      lab.undoTopology(); lab.clock.flushRaf();
      assert.equal(b.input('srvHttpPort').value,'80');
      lab.redoTopology(); lab.clock.flushRaf();
      assert.equal(b.input('srvHttpPort').value,'8099');
    }
  }
});

test('QA46 | 同一帧内应用并撤销，地址和服务窗口要立即区分真修改和草稿，重做仍有效', () => {
  for (const cloud of modes) {
    const lab=createLab({cloud});
    const {rows}=pass(immediateUndoCase(lab));
    for(const field of ['http','dns']) for(const [i,n] of points.entries()) {
      const r=rows[i][field];
      assert.deepEqual([r.applied,r.restored,r.displayed,r.history,r.redo,r.writes],[n,n,n,0,1,0]);
    }
    lab.redoTopology();
    assert.equal(lab.state.nodes[0].dns,'10.10.10.90');
  }
});

test('QA46 | 保留未改字段不妨碍目录摘要恢复，真实项目替换丢弃旧表单，不跨项目复用', () => {
  const lab = createLab();
  const server = lab.startLab('lab-acl').at(-1);
  const { field,input,win } = endpointWindow(lab,server);
  input('srvHttpPort').value='8111';
  Object.assign(server.services.ftp, {folderName:'books', files:[{path:'a.txt',name:'a.txt',size:1,content:'a'}]});
  lab.commitProjectEdit();
  lab.undoTopology();
  const summary = field('[data-server-folder-summary="ftp"]');
  assert.doesNotMatch(summary.innerHTML,/books/);
  lab.redoTopology();
  assert.match(summary.innerHTML,/books/);
  assert.equal(input('srvHttpPort').value,'8111');
  lab.loadTemplate('lab-acl');
  assert.ok(!lab.collectOpenWindows().some(item=>item.id===server.id));
  assert.equal(lab.getNode(server.id).services.http.port,80);
  win._cleanup?.();
});

test('QA47 | 手工覆盖 DNS 或网关后无关撤销仍保留租约、回程和实际存档；释放后不复活', () => {
  for (const cloud of modes) for (const [key, value] of [['Dns','192.168.55.8'],['Gateway','192.168.55.10'],['Dns',''],['Gateway','']]) {
    const lab = createLab({ cloud });
    const {current,rows} = pass(leaseCase(lab,key,value));
    assert.deepEqual(rows,valuesAt(n=>({before:n,live:n,reachableAfter:n,saved:n,explicit:n,redone:n})));
    const property = key.toLowerCase();
    assert.equal(lab.serialize().nodes[0][property],value);
    assert.ok(lab.releaseDhcpLease(current()));
    assert.equal(current()[property],value);
    lab.undoTopology(); lab.redoTopology();
    assert.ok(!current().dhcpLease);
    assert.equal(current().interfaces[0].ip,'');
    assert.ok(lab.requestDhcpLease(current()).ok);
    assert.equal(current().dns,'192.168.55.53');
    assert.equal(current().gateway,'192.168.55.1');
  }
});

test('QA47 | 真实地撤销手工 DNS 修改要退回地址池，重做清空生效，修改 IP 后静态地址优先', () => {
  const lab=createLab();
  const {current}=pass(leaseCase(lab));
  const {input,field}=endpointWindow(lab,current());
  const apply=()=>field('[data-apply-pc]').click();
  input('pcDns').value='192.168.55.53'; apply();
  input('pcDns').value=''; apply();
  lab.undoTopology();
  assert.equal(current().dns,'192.168.55.53');
  assert.ok(current().dhcpLease);
  lab.redoTopology();
  assert.equal(current().dns,'');
  assert.ok(current().dhcpLease);
  input('pcIp').value='192.168.55.90'; apply();
  withRedo(lab);
  assert.equal(current().interfaces[0].ip,'192.168.55.90');
  assert.equal(lab.releaseDhcpLease(current()),false);
});

test('QA47 | v2 重载后默认池和自定义 DNS 都能保留，不能用窗口先决条件掩盖更早的丢失', () => {
  for (const cloud of modes) for (const value of ['192.168.55.8','192.168.55.53']) {
    const { current, rows } = pass(leaseCase(createLab({cloud}), 'Dns', value, true));
    assert.equal(current().dns, value);
    assert.deepEqual(rows.map(r => r.saved), points);
  }
});

test('QA48 | 首个写入、设备写入、关闭流失败或取消均不制造 GUID/修改/写盘，正常导出每次都生成完整文件', async () => {
  for (const cloud of modes) for (const fault of ['first','device','close','']) {
    const lab=createLab({cloud});
    pass(await exportCase(lab,fault));
    const redo=withRedo(lab);
    const read=startMeter(lab);
    const before=copy(lab.serialize().nodes);
    lab.showDirectoryPicker=async()=>{ throw Object.assign(Error('cancel'),{name:'AbortError'}); };
    await lab.exportEnsPFolder();
    lab.clock.tick(700);
    assert.deepEqual(read(),quiet);
    const files=new Map();
    lab.showDirectoryPicker=async()=>directory('',files);
    await lab.exportEnspFolder();
    lab.clock.tick(700);
    assert.equal(files.size,5);
    assert.deepEqual(copy(lab.serialize().nodes),before);
    assert.ok(lab.saveProject().unchanged);
    assert.deepEqual(read(),quiet);
    assert.equal(lab.state.redoHistory[0],redo);
    const ids=lab.state.nodes.map(node=>node.enspId);
    assert.equal(new Set(ids).size,4);
    lab.redoTopology();
    assert.deepEqual(lab.state.nodes.map(n=>n.enspId),ids);
  }
});

test('QA48 | 等待目录期间同 ID 重载只写出冻结内容，不能回填新设备；已有导入 GUID 和真实 JSON 保留', async () => {
  const lab=createLab();
  const [pc]=lab.startLab('lab-static');
  pc.enspId='AAAAAAAA-BBBB-CCCC-DDDD-EEEEEEEEEEEE';
  lab.saveProjectCopy();
  const data=copy(lab.serialize());
  const files=new Map();
  lab.showDirectoryPicker=async()=>{
    data.nodes[0].name='NEW_ACTIVE';
    lab.hydrate(data);
    return directory('',files);
  };
  await lab.exportEnspFolder();
  assert.ok([...files.keys()].some(k=>k.includes(pc.enspId)));
  assert.doesNotMatch(await [...files.values()][0].text(),/NEW_ACTIVE/);
  assert.equal(lab.state.nodes[0].name,'NEW_ACTIVE');
  assert.equal(lab.serialize().nodes[0].enspId,pc.enspId);
  assert.ok(!lab.state.nodes[1].enspId);
  assert.equal(lab.state.events.some(e=>e.source==='EXPORT'),false);
});

test('QA48 | JSON 与配置下载不推进时间、触发后续保存或消耗重做；真实修改仍入历史', () => {
  for (const cloud of modes) {
    const lab=createLab({cloud});
    pass(downloadCase(lab));
    const redo=withRedo(lab);
    assertQuiet(monitor(lab,()=>{lab.downloadConfig();lab.exportProject();lab.saveProject();}));
    assert.equal(lab.state.redoHistory[0],redo);
    lab.addDevice('router');
    assert.ok(lab.saveProject().projectsWritten);
    assert.equal(lab.savedProjects()[0].data.nodes.length,5);
  }
});

test('QA48 | 部分另存期间添加标注又撤销不会分裂副本；生效修改、同名重载与外部改写必须另存', () => {
  for (const cloud of modes) for (const change of ['unchanged','edit','reload','external']) {
    const lab=createLab({cloud});
    const {id}=pass(partialUndoCase(lab));
    const { PROJECTS_KEY }=lab.EnspLab.Constants;
    if (change==='edit') lab.redoTopology();
    if (change==='reload') lab.hydrate(lab.serialize(),{keepRunning:true});
    if (change==='external') {
      const list=lab.savedProjects();
      list[0].data.nodes[0].name='OTHER';
      lab.rawStorage.set(PROJECTS_KEY,JSON.stringify(list));
    }
    lab.storageStats.reset();
    const saved=lab.saveProjectCopy();
    assert.ok(saved.ok);
    assert.equal(saved.copyId===id,change==='unchanged');
    assert.equal(lab.storageStats.sets,change==='unchanged'?1:2);
    assert.equal(lab.savedProjects().length,change==='unchanged'?2:3);
  }
});

test('QA49 | 旧页不能从按钮、底部、弹窗、定时器或切换确认覆盖外部更新，另存后保留两个版本', async () => {
  for (const cloud of modes) for (const method of ['save','edit']) {
    const lab=createLab({cloud});
    const {h,a}=pass(staleCase(lab,method));
    const {PROJECTS_KEY, STORAGE_KEY}=lab.EnspLab.Constants;
    const id=lab.state.project.id;
    const r=lab.state.nodes[1];
    lab.handleNodeClick(r.id);
    const ui=networkWindow(lab,r);
    const read=startMeter(lab);
    const status=lab.EnspLab.lifecycleManager.getUnsavedState();
    assert.ok(!status.savedToHistory && status.needsSwitchConfirm && status.needsUnloadWarning);
    assert.equal(lab.runCommand('save').ok,false);
    ui.submit('save');
    assert.match(ui.output.textContent,/another tab/);
    lab.EnspEnhancements.showProjectSwitchDialog=async()=>'save';
    assert.equal(await lab.requestProjectSwitch(()=>lab.loadTemplate('empty')),false);
    lab.clock.tick(700);
    assert.deepEqual(read(),quiet);
    assert.equal(lab.localStorage.getItem(PROJECTS_KEY),h);
    assert.equal(lab.localStorage.getItem(STORAGE_KEY),a);
    assert.ok(lab.saveProjectCopy().ok);
    assert.notEqual(lab.state.project.id,id);
    assert.equal(lab.savedProjects().find(p=>p.id===id).data.nodes[0].name,'EXTERNAL');
    assert.equal(lab.savedProjects()[0].data.annotations.length,method==='edit'?32:0);
    assert.ok(lab.saveProject().unchanged);
  }
});

test('QA49 | 明确重开外部历史才更新保存基线；其他项目和仅更新时间变化不误拦截', async () => {
  const lab=createLab();
  pass(staleCase(lab));
  lab.document.getElementById('projectSelect').value=lab.state.project.id;
  lab.EnspEnhancements.showProjectSwitchDialog=async()=>'discard';
  assert.ok(await lab.requestLoadSelectedProject());
  assert.equal(lab.state.nodes[0].name,'EXTERNAL');
  const list=lab.savedProjects();
  list[0].data.project.updatedAt='2026-01-01T00:00:00Z';
  list.push({...list[0],id:'OTHER'});
  lab.rawStorage.set(lab.EnspLab.Constants.PROJECTS_KEY,JSON.stringify(list));
  lab.addAnnotationAt({x:100,y:200});
  assert.ok(lab.saveProject().projectsWritten);
  assert.equal(lab.savedProjects().length,2);
  assert.equal(lab.savedProjects()[0].data.annotations.length,1);
});

test('QA49 | 未重读前禁止按旧身份删除新历史版本，重新打开后显式删除仍只影响目标项目', async () => {
  for (const cloud of modes) {
    const lab=createLab({cloud});
    pass(staleCase(lab,'delete'));
    const id = lab.state.project.id;
    lab.EnspEnhancements.showProjectSwitchDialog=async()=>'discard';
    assert.ok(await lab.requestLoadSelectedProject());
    assert.equal(lab.state.nodes[0].name,'EXTERNAL');
    lab.document.getElementById('projectSelect').value=id;
    lab.deleteSelectedProject();
    assert.equal(lab.savedProjects().length,0);
    assert.ok(lab.EnspLab.lifecycleManager.getUnsavedState().needsSwitchConfirm);
  }
});

test('QA49 | 外部移除或覆盖唯一自动存档后恢复关闭警告；同内容和完整历史仍可离开', () => {
  for (const cloud of modes) for (const mode of ['missing','overwrite']) {
    const lab=createLab({cloud});
    const { activate,saved }=pass(staleWarningCase(lab,mode));
    const { STORAGE_KEY }=lab.EnspLab.Constants;
    const status=()=>lab.EnspLab.lifecycleManager.getUnsavedState();
    activate();
    assert.equal(status().needsUnloadWarning,true);
    const same=JSON.parse(saved);
    same.project.updatedAt='2026-02-01T00:00:00Z';
    lab.rawStorage.set(STORAGE_KEY,JSON.stringify(same));
    assert.equal(status().needsUnloadWarning,false);
    assert.ok(lab.saveProject().ok);
    activate();
    assert.equal(status().needsUnloadWarning,false);
    assert.equal(status().savedToHistory,true);
  }
});

test('QA55 | 示例只填 DNS 输入框，不提交其他服务；用户明确应用后端口和解析一起生效，可撤销', () => {
  for (const cloud of modes) for (const vary of modes) {
    const lab=createLab({cloud});
    const {field,input,client,server}=pass(fillCase(lab,vary));
    const address=server.interfaces[0].ip;
    const port=Number(input('srvHttpPort').value);
    const before=lab.state.history.length;
    input('srvFtpPort').value='0';
    input('srvDnsRecords').value='';
    field('[data-fill-services]').click();
    assert.ok(input('srvDnsRecords').value.includes(`www.lab.local ${address}`));
    field('[data-apply-services]').click();
    assert.equal(lab.state.history.length,before);
    input('srvFtpPort').value='2121';
    input('srvDnsRecords').value+=`\nnew.lab.local ${address}`;
    field('[data-apply-services]').click();
    assert.equal(lab.state.history.length,before+1);
    assert.equal(server.services.ftp.port,2121);
    assert.match(lab.simulateHttpRequest(client,address,port),/200 OK/);
    assert.doesNotMatch(lab.simulateHttpRequest(client,address,80),/200 OK/);
    assert.equal(server.services.dns.records['new.lab.local'],address);
    assert.match(lab.buildConfig(server),new RegExp(`http server enable port ${port}`));
    lab.undoTopology();
    assert.equal(lab.getNode(server.id).services.http.port,80);
    assert.equal(lab.getNode(server.id).services.dns.records['new.lab.local'],undefined);
    lab.redoTopology();
    assert.equal(lab.getNode(server.id).services.http.port,port);
  }
});

test('QA55 | 非法 HTTP 端口在域名和地址解析之前拒绝：无 DNS、ACL、学习及偏好写入，合法访问仍计数', () => {
  for (const cloud of modes) for (const mode of ['panel','http','curl','direct']) {
    for (const [value,dns] of [['0',false],['abc',false],['65536',true],['80x',true]]) {
      const lab=createLab({cloud});
      const {client,router,server}=pass(portCase(lab,mode,value,dns));
      const ip=server.interfaces[0].ip;
      assert.equal(router.acls[3000].rules[0].matches,0);
      assert.match(lab.simulateHttpRequest(client,ip,80),/200 OK/);
      assert.doesNotMatch(lab.simulateHttpRequest(client,ip,8099),/200 OK/);
      assert.equal(router.acls[3000].rules[0].matches,2);
      server.services.http.port=8099;
      assert.match(lab.simulateHttpRequest(client,ip,8099),/200 OK/);
      assert.equal(router.acls[3000].rules[0].matches,3);
    }
  }
});

test('QA55 | HTTP 省略端口、合法前导零、边界端口与路径中的冒号；FTP 不被改动，错误不截断重做', () => {
  const lab=createLab();
  const [first]=lab.startLab('lab-acl');
  first.type='client';
  lab.saveProjectCopy();
  const redo=withRedo(lab);
  const client=lab.getNode(first.id), server=lab.state.nodes.at(-1);
  const {win,field}=endpointWindow(lab,client);
  const out=field('[data-pc-output]');
  const command=text=>{out.textContent='';lab.runEndpointCommand(win,client,text);return out.textContent;};
  const host=server.interfaces[0].ip;
  const bad=[':0',':',':+80',':80.0',':65536',':0x50',':80:20',':xyz'];
  assertQuiet(monitor(lab,i=>assert.match(command(`http ${host}${bad[(i-1)%bad.length]}`),/invalid HTTP port/)));
  assert.equal(lab.state.redoHistory[0],redo);
  assert.match(command(`ftp ${host}:0`),/invalid/);
  const samples=series(i=>assert.match(command(i%2?`http ${host}/a:b`:`curl http://${host}:0080/?x=4:2`),/200 OK/),
    ()=>lab.state.nodes[3].acls[3000].rules[0].matches);
  assert.deepEqual(samples,points);
  for (const port of [1,65535]) {
    server.services.http.port=port;
    assert.match(command(`http ${host}:${port}`),/200 OK/);
  }
});
