import test from 'node:test';
import assert from 'node:assert/strict';
import { createLab } from './lab.mjs';
import { monitor, assertQuiet, copy, startMeter, points, valuesAt } from './gates-r9.mjs';
import { probes, edge, windowDom } from './state-r14.mjs';

const uiKey='ensp-web-lab-ui-v1';
const layout=lab=>JSON.parse(lab.localStorage.getItem(uiKey));
const hotkey=(lab,key)=>lab.handleGlobalHotkeys({key,ctrlKey:true,preventDefault(){}});
const run=(lab,key)=>{
  const result=probes[key](lab);
  assert.equal(result.verdict,'PASS',result.reason || key+' '+JSON.stringify(result.rows?.at(-1)));
  assert.equal(result.rows.length,points.length);
  return result.rows;
};

for(const cloud of [false,true]) {
  const label=cloud?'CF':'根版';
  const create=()=>createLab({cloud});
  const reload=lab=>{
    lab.clock.tick(850);
    return createLab({cloud,initialStorage:Object.fromEntries(lab.rawStorage)});
  };

  test('QA66 '+label+' | 单选、混选原路回拖及取消不动坐标、重做、运行与学习项',()=>{
    for(const key of ['66-1','66-1:note','66-1:mixed','66-1:noteMixed']) {
      assertQuiet(run(create(),key),{x:0,ax:3.375,running:true,redoCount:1});
    }
    for(const kind of ['node','note']) for(const group of [false,true]) {
      const lab=create();
      const {node,note,drag}=edge(lab,kind,group);
      lab.setZoom(1.17);
      const redo=lab.state.redoHistory[0], links=lab.state.links;
      assert.ok(redo);
      assert.equal(lab.runPing(node.id,lab.state.nodes.at(-1).id).result,'Success');
      const arp=lab.arpTable(node);
      assert.ok(arp.length);
      assertQuiet(monitor(lab,i=>{
        drag(125,115,true);
        drag(0,0);
        assert.equal(lab.state.redoHistory[0],redo);
        assert.equal(lab.state.links,links);
        assert.equal(lab.getNode(node.id),node);
        assert.equal(lab.getAnnotation(note.id),note);
        assert.deepEqual(lab.arpTable(node),arp);
        assert.equal(lab.EnspLab.canvasController.isDragging(),false);
      }));
      lab.redoTopology();
      assert.equal(lab.state.annotations.length,2);
    }
  });

  test('QA66 '+label+' | 垂直真移动只改 Y，真实越界仍限位，撤销、重做与自动保存一致',()=>{
    for(const kind of ['node','note']) for(const group of [false,true]) {
      const lab=create();
      const {node,note,drag}=edge(lab,kind,group);
      const before=[node.y,note.y], meter=startMeter(lab);
      drag(0,41);
      lab.clock.tick(850);
      const after=[before[0]+(group||kind==='node'?41:0),before[1]+(group||kind==='note'?41:0)];
      assert.deepEqual([node.x,note.x,node.y,note.y],[0,3.375,...after]);
      assert.deepEqual(meter(),{history:1,edits:1,redo:-1,network:0,runtime:0,writes:1,events:0,unchanged:false});
      const positions=host=>[host.getNode(node.id).y,host.getAnnotation(note.id).y];
      assert.deepEqual(positions(reload(lab)),after);
      lab.undoTopology();
      assert.deepEqual(positions(lab),before);
      lab.redoTopology();
      assert.deepEqual(positions(lab),after);
      drag(100000,-100000);
      const current=kind==='node'?lab.getNode(node.id):lab.getAnnotation(note.id);
      assert.deepEqual([current.x,current.y],[lab.maxNodeX(),16]);
    }
  });

  test('QA67 '+label+' | 设备克隆与剪贴板粘贴独立记命中，正常配置、链路与源设备保留',()=>{
    for(const key of ['67-1','67-1:paste']) {
      const rows=run(create(),key);
      assert.deepEqual(rows.map(r=>[r.history,r.added,r.writes,r.network,r.inherited]),valuesAt(n=>[n,n,n,n,0]));
    }
    const lab=create();
    const [a,deny,,router,b]=lab.startLab('lab-acl');
    const hits=n=>n.acls[3000].rules.map(rule=>Number(rule.matches||0));
    assert.equal(lab.runPing(a.id,b.id).result,'Success');
    assert.notEqual(lab.runPing(deny.id,b.id).result,'Success');
    const initial=hits(router);
    assert.ok(initial.filter(n=>n>0).length>=2);
    const clone=lab.duplicateDevice(router.id);
    assert.ok(hits(clone).every(n=>n===0));
    assert.ok(clone.interfaces.every(port=>!port.ip));
    assert.notEqual(clone.acls,router.acls);
    assert.notEqual(clone.systemMac,router.systemMac);
    lab.undoTopology();
    assert.deepEqual(hits(lab.getNode(router.id)),initial);
    lab.redoTopology();
    assert.ok(hits(lab.getNode(clone.id)).every(n=>n===0));
    lab.undoTopology();
    const originals=lab.state.nodes.map(n=>n.id);
    lab.selectAllDevices();
    lab.copySelection();
    const clip=copy(lab.state.clipboard);
    assert.equal(lab.pasteSelection(),true);
    const [from,blocked,,copied,to]=lab.state.nodes.slice(-5);
    assert.equal(lab.state.links.length,clip.links.length*2);
    assert.ok(hits(copied).every(n=>n===0));
    assert.equal(copied.interfaces[0].ip,router.interfaces[0].ip);
    assert.deepEqual(hits(lab.getNode(router.id)),initial);
    assert.ok(hits(reload(lab).getNode(copied.id)).every(n=>n===0));
    lab.removeItems({nodes:new Set(originals)},'only copies');
    assert.equal(lab.runPing(from.id,to.id).result,'Success');
    assert.notEqual(lab.runPing(blocked.id,to.id).result,'Success');
    assert.deepEqual(hits(copied),initial);
    assert.deepEqual(copy(lab.state.clipboard),clip);
  });

  test('QA67 '+label+' | 空粘贴与无效连线不提交，失败后 ID 可用于真实粘贴',()=>{
    for(const key of ['67-2','67-2:pasteSelection']) run(create(),key);
    const lab=create();
    lab.startLab('lab-static');
    lab.addAnnotationAt({x:100,y:100});
    lab.undoTopology();
    const {Topology,appStore}=lab.EnspLab;
    const project=appStore.domains.project;
    const {nodes,links,counters}=project;
    lab.state.clipboard={nodes:[],links:[]};
    const next=counters.node;
    assertQuiet(monitor(lab,()=>{
      hotkey(lab,'v');
      assert.throws(()=>Topology.pasteSelection(project,{nodes:[],links:[links[0]]}),{code:'INVALID_ENDPOINT'});
      assert.equal(project.nodes,nodes);
      assert.equal(project.links,links);
      assert.equal(project.counters,counters);
      assert.equal(counters.node,next);
    }));
    lab.handleNodeClick(nodes[0].id);
    hotkey(lab,'c');
    hotkey(lab,'v');
    assert.equal(lab.state.nodes.at(-1).id,'n'+next);
    assert.equal(lab.state.redoHistory.length,0);
    assert.equal(reload(lab).state.nodes.length,nodes.length+1);
  });

  test('QA68 '+label+' | 两类浮窗恢复零写入，批量关闭只写最终布局，重新打开仍可移动',()=>{
    for(const key of ['68-1','68-1:scroll','68-1:batch']) run(create(),key);
    const lab=create();
    const [pc,router]=lab.startLab('lab-static');
    const windows=windowDom(lab);
    lab.openEndpointWindow(pc.id);
    lab.openNetworkDeviceWindow(router.id);
    const wins=windows();
    const manager=lab.EnspLab.windowManager;
    assert.equal(wins.length,2);
    assertQuiet(monitor(lab,()=>{
      lab.openEndpointWindow(pc.id);
      lab.openNetworkDeviceWindow(router.id);
      lab.closeNodeWindows('missing');
      lab.syncOpenWindows();
      assert.equal(manager.activeWindowCount(),2);
    }));
    const meter=startMeter(lab);
    manager.startWindowDrag({clientX:0,clientY:0,preventDefault(){}},wins[0]);
    manager.onWindowDrag({clientX:46,clientY:88});
    manager.stopWindowDrag();
    lab.clock.tick(850);
    assert.equal(meter().writes,1);
    assert.equal(layout(lab).openWindows[0].left,46);
    let late=false;
    manager.scheduleWindowTimeout(wins[0],()=>{late=true;},250);
    manager.startWindowDrag({clientX:0,clientY:0,preventDefault(){}},wins[0]);
    manager.onWindowDrag({clientX:270,clientY:150});
    lab.closeNodeWindows(pc.id);
    lab.clock.tick(850);
    assert.equal(late,false);
    assert.equal(meter().writes,2);
    assert.equal(meter().history,0);
    assert.deepEqual(layout(lab).openWindows.map(w=>w.id),[router.id]);
    lab.openEndpointWindow(pc.id);
    assert.equal(manager.activeWindowCount(),2);
    assert.equal(layout(lab).openWindows.length,2);
  });

  test('QA68 '+label+' | 撤销后复用设备编号不串窗，仍可显式重开，保留未删设备',()=>{
    for(const key of ['68-2','68-2:vrp']) run(create(),key);
    for(const type of ['pc','router']) {
      const lab=create();
      const [pc]=lab.startLab('lab-static');
      const windows=windowDom(lab);
      const open=type==='pc'?lab.openEndpointWindow:lab.openNetworkDeviceWindow;
      lab.openEndpointWindow(pc.id);
      const added=lab.addDevice(type);
      open(added.id);
      lab.clock.tick(850);
      lab.storageStats.reset();
      lab.undoTopology();
      lab.clock.tick(850);
      assert.equal(lab.storageStats.byKey[uiKey],1);
      const replacement=lab.addDevice(type);
      assert.equal(replacement.id,added.id);
      lab.clock.tick(850);
      const before=layout(lab);
      lab.EnspLab.windowManager.closeAllWindows();
      lab.state.pendingOpenWindows=before.openWindows;
      lab.restoreOpenWindows();
      assert.equal(windows().length,1);
      assert.equal(windows()[0].dataset.endpointWindow,pc.id);
      open(replacement.id);
      assert.equal(windows().length,2);
      assert.equal(layout(lab).openWindows.at(-1).id,replacement.id);
    }
  });

  test('QA69 '+label+' | 适配按钮、快捷键、普通变焦、滚动及重复适配分别核算',()=>{
    const rows=run(create(),'69-1');
    assert.deepEqual(rows.map(r=>r.fitWrites),points);
    const lab=create();
    run(lab,'69-1:unchanged');
    const view=lab.document.getElementById('stageViewport');
    const fitted=lab.state.zoom;
    lab.setZoom(1.4);
    view.scrollLeft=101;
    view.scrollTop=60;
    view.emit('scroll');
    const meter=startMeter(lab);
    hotkey(lab,'0');
    lab.clock.tick(850);
    assert.equal(meter().writes,1);
    assert.equal(lab.state.zoom,fitted);
    assert.deepEqual([layout(lab).stageScrollLeft,layout(lab).stageScrollTop],[0,0]);
    assertQuiet(monitor(lab,i=>i%2?hotkey(lab,'0'):lab.document.getElementById('fitBtn').click()));
    lab.zoomAtViewportPoint(1.3,80,70);
    lab.clock.tick(850);
    assert.equal(layout(lab).zoom,1.3);
    assert.equal(lab.storageStats.sets,1);
  });
}
