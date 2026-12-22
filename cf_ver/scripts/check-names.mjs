// 仅开发时使用。读取源码而非 CF 生成的镜像；字符串、正则、XML、DOM ID 不是绑定名。
import { readFileSync, readdirSync } from 'node:fs';
import { parse } from 'acorn';
import { simple } from 'acorn-walk';
import { compatibilityNames } from '../../tests/naming-contract.mjs';

const root = new URL('../../', import.meta.url);
const files = ['app.js', 'app-improvements.js', 'command-autocomplete.js', 'cf_ver/public/cf-sync.js', 'cf_ver/src/worker.js'];
for (const file of readdirSync(new URL('src/', root), { recursive: true })) {
  if (file.endsWith('.js')) files.push(`src/${file.replaceAll('\\', '/')}`);
}

const exceptions = new Set(['$', 'EnspLab', 'CommandAutocomplete', 'XmlParser', 'DecompressionStreamClass']);
const shorthand = new Map(Object.entries({
  cmd: 'command', ctx: 'context', deps: 'dependencies', cfg: 'configText', opts: 'options',
  idx: 'index', snap: 'snapshot', res: 'result / response', el: 'element', btn: 'button',
  win: 'deviceWindow', fn: 'callback', msg: 'message', diag: 'diagnostic', err: 'error',
  e: 'event / error / entry / edge', ev: 'event / eventType',
  reg: 'commandRegistry', evalRes: 'evaluation', saveRes: 'saveResult', argErr: 'argumentError',
  rawCmd: 'rawCommand', expandedCmd: 'expandedCommand', pos: 'position'
}));
const legacy = new Map(Object.values(compatibilityNames).flatMap(names => Object.entries(names)));
// 常用动词可能是标准库 API 或合法的状态字段，只能在已知模块上判断。
const scoped = new Set(['replace', 'remove', 'paste', 'connect', 'runtimeChanged', 'build', 'execute', 'edited']);
const owners = { workspaceService: 'workspace', lifecycle: 'lifecycleManager', cliModule: 'CLI' };

function checkSource(file, code) {
  const issues = [];
  function report(node, message) {
    issues.push(`${file}:${node.loc.start.line}:${node.loc.start.column + 1} ${message}`);
  }
  function binding(node, allowConstant = false) {
    if (!node) return;
    switch (node.type) {
      case 'RestElement': return binding(node.argument, allowConstant);
      case 'AssignmentPattern': return binding(node.left, allowConstant);
      case 'ArrayPattern': return node.elements.forEach(item => binding(item, allowConstant));
      case 'ObjectPattern': return node.properties.forEach(item => {
        if (item.key && !item.computed && legacy.has(item.key.name) && !scoped.has(item.key.name)) {
          report(item.key, `请直接解构规范名称 ${legacy.get(item.key.name)}`);
        }
        binding(item.value ?? item, allowConstant);
      });
      case 'Identifier': break;
      default: return;
    }
    const { name } = node;
    if (exceptions.has(name) || name === '_') return;
    if (allowConstant && /^[A-Z][A-Z0-9]*(?:_[A-Z0-9]+)*$/.test(name)) return;
    const replacement = shorthand.get(name) ?? (!scoped.has(name) && legacy.get(name));
    if (replacement) report(node, `${name} → ${replacement}`);
    else if (!/^_?[a-z][a-zA-Z0-9]*$/.test(name) || /[Ee]nsP|[A-Z]{2,}/.test(name)) {
      report(node, `${name} 应使用 lowerCamelCase，缩写按单词书写（Ensp / Ip / Cli）`);
    }
  }
  const ast = parse(code, { ecmaVersion: 'latest', sourceType: file === 'cf_ver/src/worker.js' ? 'module' : 'script', locations: true });
  simple(ast, {
    VariableDeclaration(node) { node.declarations.forEach(item => binding(item.id, node.kind === 'const')); },
    Function(node) { binding(node.id); node.params.forEach(param => binding(param)); },
    CatchClause(node) { binding(node.param); },
    Property(node) { if (node.method && !node.computed) binding(node.key); },
    MemberExpression(node) {
      if (node.computed) return;
      const key = node.property.name;
      if (!legacy.has(key)) return;
      const target = node.object.name ?? node.object.property?.name;
      const owner = owners[target] ?? target;
      if (scoped.has(key) && !Object.hasOwn(compatibilityNames[owner] ?? {}, key)) return;
      report(node.property, `${key} 只用于兼容导出，请改用 ${legacy.get(key)}`);
    }
  });
  return issues;
}

const issues = files.sort().flatMap(file => checkSource(file, readFileSync(new URL(file, root), 'utf8')));
if (issues.length) {
  console.error(issues.join('\n'));
  process.exitCode = 1;
} else console.log(`check:names OK (${files.length} source files)`);
