import assert from 'node:assert/strict';
import test from 'node:test';
import { createLab } from './lab.mjs';
import { compatibilityNames } from './naming-contract.mjs';

for (const cloud of [false, true]) {
  const scope = cloud ? 'CF' : 'root';
  test(`${scope} 规范方法和历史入口必须指向同一实现，不允许新旧代码分叉`, () => {
    const lab = createLab({ cloud });
    const api = lab.EnspLab;
    for (const [path, names] of Object.entries(compatibilityNames)) {
      const target = path === 'globalThis' ? lab : path.split('.').reduce((value, key) => value[key], api);
      for (const [legacy, current] of Object.entries(names)) {
        assert.equal(typeof target[current], 'function', `${path}.${current}`);
        assert.strictEqual(target[legacy], target[current], `${path}.${legacy} → ${current}`);
        if (['Utils', 'IO.Ensp', 'Config'].includes(path)) assert.strictEqual(lab[legacy], target[current], legacy);
      }
    }
    const old = api.CLI.HANDLERS.save({ session: {}, cmd: 'save' });
    const modern = api.CLI.HANDLERS.save({ session: {}, command: 'save' });
    assert.equal(modern.command, 'save');
    assert.deepEqual(old, modern);
  });

  test(`${scope} findInterface 只查，ensureInterface 幂等创建；旧名称和规范名称保持原语义`, () => {
    const lab = createLab({ cloud });
    const { Graph } = lab.EnspLab;
    const node = lab.state.nodes[0];
    const name = 'LoopBack42';
    const size = node.interfaces.length;
    assert.equal(Graph.findInterface(node, name), undefined);
    assert.equal(lab.findExistingInterface(node, name), undefined);
    assert.equal(node.interfaces.length, size);
    const created = Graph.ensureInterface(node, name);
    assert.strictEqual(Graph.findInterface(node, name), created);
    assert.strictEqual(lab.findInterfaceByName(node, name), created);
    assert.equal(node.interfaces.length, size + 1);
  });
}
