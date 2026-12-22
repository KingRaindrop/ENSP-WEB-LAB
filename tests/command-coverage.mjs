// node --import ./tests/command-coverage.mjs tests/run-all.mjs
// 仅在显式要求时观察当前执行器的返回结果。保留别名身份，不采集原始命令、参数、密码或输出。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { createLab } from './lab.mjs';

const api = createLab().EnspLab.CLI;
const registry = api.Registry;
// 专项测试可在加载用例前选择逐次观察，避免由独立的视图集和来源集推断交集。
let witness;
export function observeSuccessfulCommands(callback) {
  assert.equal(typeof callback,'function');
  assert.equal(witness,undefined);
  witness = callback;
}
const source = readFileSync(new URL('../src/cli/executor.js',import.meta.url),'utf8');
const records = new Map(registry.COMMANDS.map(({id,handler,category,effect,command})=>[id,{
  id,category,effect,command,handler:typeof api.HANDLERS[handler]==='function',
  success:0,rejected:0,changed:0,views:new Set(),sources:new Set()
}]));
assert.equal(records.size,registry.COMMANDS.length);
// 终端分派没有结构化的成功标记。单独数已进入的分支，回显正确性由 command-matrix.mjs 校验。
const app = readFileSync(new URL('../app.js',import.meta.url),'utf8');
const endpointCalls = Object.fromEntries([
  'help','clear','ipconfig','ipconfig /renew','ipconfig /release','ping','tracert',
  'nslookup','services','http','ftp','arp -a','route print'
].map(name=>[name,0]));
const aliases = new Map([['?','help'],['ipconfig /all','ipconfig'],['traceroute','tracert'],['curl','http']]);
const evaluate = vm.runInContext;
vm.runInContext = function(code,context,...rest) {
  const result = evaluate.call(this,code,context,...rest);
  if (code === app) {
    const run = context.runEndpointCommand;
    context.runEndpointCommand = function(win,node,command) {
      const output = run.apply(this,arguments);
      const input = command.toLowerCase();
      const key = /^(ping|tracert|traceroute|nslookup|http|curl|ftp) /.exec(input)?.[1] || input;
      const name = aliases.get(key) || key;
      if (Object.hasOwn(endpointCalls,name) && (input.includes(' ') || !['ping','tracert','nslookup','http','ftp'].includes(name))) {
        endpointCalls[name]++;
      }
      return output;
    };
  }
  if (code !== source) return result;
  const cli = context.EnspLab.CLI;
  const execute = cli.executeCommand;
  cli.execute = cli.executeCommand = function(context,session,rawCommand) {
    const view = registry.normalizeView(session?.mode);
    const outcome = execute.apply(this,arguments);
    const match = registry.matchCommand(registry.expandCliCommand(rawCommand),view);
    const item = records.get(match.entry?.id);
    if (item && !outcome.stale) {
      if (outcome.ok && !match.illegalView) {
        item.success++;
        // 没有指定入口的直接调用只能证明命令可执行，不能用来证明经过浮窗。
        item.sources.add(context?.source || 'headless');
        item.views.add(view);
        witness?.(item.id,view,context?.source || 'headless');
        if (outcome.mutated) item.changed++;
      } else if (!outcome.ok) item.rejected++;
    }
    return outcome;
  };
  return result;
};

process.once('exit',()=>{
  if (witness) return;
  const all = [...records.values()];
  const count = predicate => all.filter(predicate).length;
  const views = Object.fromEntries(registry.ALL_VIEWS.map(view=>{
    const entries = registry.getCommandsForView(view);
    return [view,{hit:entries.filter(entry=>records.get(entry.id).views.has(view)).length,total:entries.length}];
  }));
  const coverage = {total:all.length,handlers:count(r=>r.handler),success:count(r=>r.success),rejected:count(r=>r.rejected),
    bothOutcomes:count(r=>r.success && r.rejected),bothSources:count(r=>r.sources.has('bottom') && r.sources.has('popup')),
    bottom:count(r=>r.sources.has('bottom')),popup:count(r=>r.sources.has('popup')),views,endpointCalls,
    commands:all.map(r=>({...r,views:[...r.views].sort(),sources:[...r.sources].sort()}))};
  process.stdout.write('CLI_COVERAGE '+JSON.stringify(coverage)+'\n');
});
