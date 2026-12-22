import assert from 'node:assert/strict';

export function terminal(lab,id,popup) {
  lab.handleNodeClick(id);
  const session=lab.EnspLab.CLI.createSession({projectId:lab.state.project.id,nodeId:id,terminalId:'branch'});
  const output=lab.createMockElement(),win={querySelector:()=>output};
  const send=c=>popup?lab.runVrpWindowCommand(win,lab.getNode(id),session,c):lab.runCommand(c);
  const run=command=>{
    const result=send(command);
    assert.ok(result.ok&&!result.stale,command+' '+(result.error||result.warning));
    return result;
  };
  const reject=command=>{
    const r=send(command);
    assert.ok(!r.ok&&!r.stale&&(r.error||r.warning)&&!r.action&&!r.mutated&&!r.viewChanged&&!r.runtimeChanged,command);
  };
  const show=(command,pattern)=>{
    const r=run(command);
    assert.equal(r.effect,'readonly',command);
    assert.ok(!r.viewChanged&&!r.mutated&&!r.runtimeChanged);
    const text=r.outputs.map(o=>o.text).join('\n');
    assert.match(text,pattern,command+': '+text);
    return text;
  };
  return {run,reject,show,send};
}

export function checkpoint(lab,id,popup) {
  lab.saveProjectCopy();
  lab.addAnnotationAt({x:110,y:380});
  lab.undoTopology();
  lab.startSimulation();
  const redo=lab.state.redoHistory[0];
  assert.ok(redo);
  const node=lab.getNode(id);
  const refs=[node.interfaces,node.users,node.userInterfaces,node.acls,node.routes];
  const stable=()=>{
    assert.equal(lab.state.redoHistory[0],redo);
    assert.equal(lab.getNode(id),node);
    assert.ok(node.running);
    ['interfaces','users','userInterfaces','acls','routes'].forEach((k,i)=>assert.equal(node[k],refs[i],k));
  };
  return {...terminal(lab,id,popup),stable,node};
}
