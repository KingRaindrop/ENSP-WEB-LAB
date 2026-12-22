// 在冻结 r20 的复测目录预载。仅标记命中样例的索引，不保存任何输入、输出或参数。
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {parameterCases} from './parameter-cases-r21.mjs';
import {createLab} from './lab.mjs';
const registry=createLab().EnspLab.CLI.Registry;
const script=readFileSync(new URL('../src/cli/executor.js',import.meta.url),'utf8');
let observer;
export function observeParameterEvidence(callback) {
  if (observer) throw new Error('已在记录参数命中');
  observer=callback;
}
const marks=new Map();
const rows=parameterCases.map(({id,ok,bad})=>{
  const command=registry.COMMANDS.find(entry=>entry.id===id).command;
  const observed={id,positive:ok.map(()=>false),negative:bad.map(()=>false)};
  for(const [input,expected,key] of [[ok,true,'positive'],[bad,false,'negative']])input.forEach((tail,i)=>{
    marks.set((command+' '+tail).trim(),{observed,key,i,expected});
  });
  return observed;
});
const run=vm.runInContext;
vm.runInContext=function(code,sandbox,...rest){
  const result=run.apply(this,arguments);
  if(code!==script)return result;
  const cli=sandbox.EnspLab.CLI, execute=cli.executeCommand;
  cli.execute=cli.executeCommand=function(context,session,input) {
    const target=marks.get(String(input).trim().replace(/\s+/g,' '));
    const before=session?.mode;
    const outcome=execute.apply(this,arguments);
    if(target&&!outcome.stale&&outcome.ok===target.expected) {
      const match=registry.matchCommand(registry.expandCliCommand(input),before);
      if(match.entry?.id===target.observed.id&&!match.illegalView&&(outcome.ok||
        ((outcome.error||outcome.warning)&&!outcome.action&&!outcome.mutated&&!outcome.runtimeChanged&&!outcome.viewChanged))) {
        target.observed[target.key][target.i]=true;
        observer?.(sandbox,context?.source,target.observed.id,target.key,target.i);
      }
    }
    return outcome;
  };
  return result;
};
process.once('exit',()=>{ if(!observer)console.log('PARAMETER_BASELINE '+JSON.stringify(rows)); });
