import assert from 'node:assert/strict';
import test from 'node:test';
import { createLab } from './lab.mjs';
import { assertQuiet, monitor, points, quiet, startMeter } from './gates-r9.mjs';
import { folderPanel, inspectorName, menus, probes } from './state-r15.mjs';

for (const cloud of [false,true]) {
  const entry = cloud ? 'CF' : '根版';
  const fresh = () => createLab({cloud});
  const reload = lab => createLab({cloud,initialStorage:Object.fromEntries(lab.rawStorage)});
  for (const [key,probe] of Object.entries(probes)) {
    test('QA'+key+' '+entry+' | 跨过保存防抖，检查六点轨迹与实际副作用',async()=>{
      const {verdict,rows,reason}=await probe(fresh());
      assert.equal(verdict,'PASS',reason || JSON.stringify(rows?.at(-1)));
      if (key.startsWith('77-2')) {
        assert.deepEqual(rows,points.map(n=>({...quiet,history:n,redo:-1,writes:n,events:n,edits:n,network:n,
          unchanged:false,latest:n,pending:0,running:true})));
      } else if (key.startsWith('78-1')) {
        assert.deepEqual(rows,points.map(n=>({...quiet,writes:n*2,edits:n*2,network:n*2,visible:0,restored:2*n})));
      } else for(const row of rows) {
        for (const [metric,expected] of Object.entries(quiet)) assert.equal(row[metric],expected,metric);
        assert.equal(row.redoCount,1);
      }
    });
  }

  test('QA76 '+entry+' | 未确认名不进入待写备份，改回原名不重排原文，真改可恢复',()=>{
    const lab=fresh();
    const {node,input,type,raw}=inspectorName(lab);
    const redo=lab.state.redoHistory[0];
    type('Unfinished');
    lab.clock.tick(900);
    assert.equal(reload(lab).getNode(node.id).name,'Router');
    type('Router');
    input.emit('change');
    assertQuiet(monitor(lab,()=>{
      type(''); input.emit('change');
      assert.equal(input.value,'Router');
      assert.equal(node.rawConfig,raw);
      assert.equal(lab.state.redoHistory[0],redo);
    }));
    const read=startMeter(lab);
    type('Router02'); input.emit('change');
    lab.clock.tick(750);
    assert.deepEqual(read(),{...quiet,history:1,redo:-1,edits:1,writes:1,unchanged:false});
    assert.equal(node.name,'Router02');
    assert.match(node.rawConfig,/sysname Router02\r\n! keep/);
    assert.match(lab.document.getElementById('configEditor').value,/sysname Router02/);
    assert.equal(reload(lab).getNode(node.id).rawConfig,node.rawConfig);
    lab.undoTopology();
    assert.equal(lab.getNode(node.id).rawConfig,raw);
    lab.redoTopology();
    assert.equal(lab.getNode(node.id).name,'Router02');
    assert.equal(lab.getNode(node.id).running,true);
  });

  test('QA76 '+entry+' | 真实改名保留未应用的配置草稿，过期控件不能修改已恢复对象',()=>{
    const lab=fresh();
    const {node,input,type}=inspectorName(lab,false);
    const editor=lab.document.getElementById('configEditor');
    editor.value='sysname DRAFT';
    type('Active'); input.emit('change');
    assert.equal(node.name,'Active');
    assert.equal(editor.value,'sysname DRAFT');
    assert.ok(lab.EnspLab.lifecycleManager.hasCurrentConfigDraft());
    lab.undoTopology();
    const live=lab.getNode(node.id);
    assert.notEqual(node,live);
    const before=lab.state.redoHistory[0];
    const read=startMeter(lab);
    // 只触发被替换的表单，不复用新绑定的监听。
    type('Stale'); input.emit('change');
    lab.clock.tick(750);
    assert.equal(node.name,'Active');
    assert.equal(live.name,'Router');
    assert.equal(editor.value,'sysname DRAFT');
    assert.equal(before,lab.state.redoHistory[0]);
    assert.deepEqual(read(),quiet);
    assert.equal(lab.applyConfig(),true);
    assert.equal(live.name,'DRAFT');
  });

  for(const key of ['http','ftp']) {
    test('QA77 '+entry+' '+key+' | 后一次取消不覆盖有效读取，空选、失败和过期回执不提交',async()=>{
      const lab=fresh(), {server,win,open,count,choose}=folderPanel(lab,key);
      const pending=Promise.withResolvers();
      const selected=choose('pending',()=>pending.promise);
      const read=startMeter(lab);
      open().emit('cancel');
      const empty=open(); empty.files=[]; await empty.emit('change');
      lab.clock.tick(750);
      assert.equal(count(),0);
      assert.deepEqual(read(),quiet);
      pending.resolve('first');
      await selected;
      lab.clock.tick(750);
      assert.equal(server.services[key].files[0].content,'first');
      assert.equal(reload(lab).getNode(server.id).services[key].files[0].content,'first');
      assert.equal(read().writes,1);
      const saved=server.services[key];
      const observe=startMeter(lab);
      await choose('error',async()=>{throw new Error('read failed')});
      win.isConnected=false;
      await choose('closed');
      lab.clock.tick(750);
      assert.equal(count(),0);
      assert.equal(server.services[key],saved);
      assert.deepEqual(observe(),quiet);
      win.isConnected=true;
      await choose('real');
      lab.clock.tick(750);
      assert.equal(observe().writes,1);
      assert.equal(server.services[key].root,'real');
      lab.undoTopology();
      assert.equal(lab.getNode(server.id).services[key].root,'pending');
      lab.redoTopology();
      assert.equal(lab.getNode(server.id).services[key].root,'real');
    });

    test('QA77 '+entry+' '+key+' | 后一次重选已用目录，不允许慢回执改掉旧值或重做',async()=>{
      const lab=fresh(), panel=folderPanel(lab,key);
      await panel.choose('kept');
      lab.addAnnotationAt({x:100,y:200}); lab.undoTopology();
      const live=lab.getNode(panel.server.id), files=live.services[key].files;
      const read=startMeter(lab);
      const open = text => {
        lab.pickServerFolder(panel.win,live,key);
        const input=lab.document.body.children.at(-1);
        input.files=[{name:'index.html',type:'text/html',size:32,lastModified:100,webkitRelativePath:'kept/index.html',slice:()=>({text})}];
        return input.emit('change');
      };
      for(let i=1;i<=points.at(-1);i++){
        const older=Promise.withResolvers(), first=open(()=>older.promise);
        await open(async()=>'kept');
        older.resolve('rejected');
        await first;
        lab.clock.tick(750);
        if(points.includes(i)){
          assert.equal(files,live.services[key].files);
          assert.equal(files[0].content,'kept');
          assert.equal(lab.state.redoHistory.length,1);
          assert.deepEqual(read(),quiet);
        }
      }
    });
  }

  for(const kind of ['node','link']) {
    test('QA78 '+entry+' '+kind+' | 旧菜单不可跨项目删除同号对象，新菜单能操作和撤销',()=>{
      const lab=fresh(), {open,current,click,escape}=menus(lab);
      lab.startLab('lab-static');
      const target=()=>kind==='node'?lab.state.nodes[0]:lab.state.links[0];
      const id=target().id;
      open(kind,id);
      const stale=current();
      lab.startLab('campus');
      const active=target();
      assert.equal(active.id,id);
      assert.equal(current(),null);
      const read=startMeter(lab);
      click(stale,'delete');
      lab.clock.tick(750);
      assert.equal(target(),active);
      assert.deepEqual(read(),quiet);
      open(kind,id);
      click(current(),'select');
      assert.equal(lab.state.selected.id,id);
      open(kind,id); escape();
      assert.equal(lab.state.selected.id,id);
      escape();
      assert.equal(lab.state.selected,null);
      open(kind,id);
      click(current(),'delete');
      lab.clock.tick(750);
      assert.notEqual(target().id,id);
      assert.equal(read().edits,1);
      assert.equal(read().writes,1);
      lab.undoTopology();
      assert.equal(target().id,id);
    });
  }
}
