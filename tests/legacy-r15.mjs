import { copy, monitor, quiet } from './gates-r9.mjs';
import { pendingRedo, TransferXml } from './transfer-r12.mjs';

// 校验进入工作区的候选一定可以再次装载。允许旧版完整保留或新版在迁移前明确拒绝坏值。
export function portRoundTrip(lab) {
  if (!lab.prepareProjectCandidate) return {verdict:'N/A',rows:null,reason:'无独立项目候选校验'};
  lab.DOMParser=TransferXml;
  lab.loadTemplate('empty');
  lab.addDevice('server',null,{running:true});
  lab.startSimulation();
  const redo=pendingRedo(lab);
  const server=lab.state.nodes[0];
  const prepare=(version,key,port)=>{
    const node=copy(server);
    node.services[key].port=port;
    return lab.prepareProjectCandidate({ version,nodes:[node] });
  };
  let accepted=0, incompatible=0, valid=0;
  const rows=monitor(lab,()=>{
    for (const version of [1,undefined,'2',0]) for (const key of ['http','ftp']) {
      const good=prepare(version,key,65535);
      if (lab.prepareProjectCandidate({...good,version:2}).nodes[0].services[key].port===65535) valid++;
      let next;
      try { next=prepare(version,key,65536); } catch (error) {
        if (!error.message.includes(key+'.port')) throw error;
        continue;
      }
      accepted++;
      try {
        lab.prepareProjectCandidate({...next,version:2});
        lab.parsePcXml(lab.buildPcXml(next.nodes[0]));
      } catch { incompatible++; }
    }
  },()=>({accepted,incompatible,valid,kept:!!redo && lab.state.redoHistory[0]===redo && server===lab.state.nodes[0] && server.running}));
  return {rows, verdict:rows.every((row,i)=>row.kept && !row.incompatible && row.valid===8*(2**i) &&
    Object.entries(quiet).every(([k,v])=>row[k]===v))?'PASS':'FAIL'};
}
