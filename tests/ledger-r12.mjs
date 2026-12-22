import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// 报告与机器对照共用一份永久编号。历史别名不可重新分配，后续批次追加而不重排。
export function registry(lastRound = 55) {
  const text = readFileSync(new URL('../docs/BUG-REGISTRY.md',import.meta.url),'utf8');
  const table = new Map(), seen = new Map();
  for (const line of text.split(/\r?\n/).filter(line=>/^\| QA\d+-\d+ \|/.test(line))) {
    const fields = line.split(' | ').map(value=>value.replace(/^\| | \|$/g,''));
    assert.equal(fields.length,8,line);
    const [key,id,relation,first,baseline,fixed,impact,evidence] = fields;
    const round = Number(key.slice(2).split('-')[0]);
    if (round > lastRound) continue;
    assert.match(id,/^BUG-[A-Z]+-\d{3}$/);
    assert.ok(!table.has(key),`重复观测 ${key}`);
    if (seen.has(id)) {
      assert.ok(['同根新症状','重复发现'].includes(relation),`${key} 旧号不得再当新号`);
      assert.ok(impact.includes(seen.get(id)),`${key} 应指回 ${seen.get(id)}`);
    } else {
      assert.ok(['首记','暂分'].includes(relation),`${key} 未找到原号 ${id}`);
      seen.set(id,key);
    }
    table.set(key,{round,id,relation,first,baseline,fixed,impact,evidence});
  }
  return table;
}

export function summarize(table, regressions, development, firstRound = 46, lastRound = 55) {
  const totals = {};
  for (let round=firstRound;round<=lastRound;round++) {
    const rows = [...table].filter(([,item])=>item.round===round);
    const count = label => new Set(rows.filter(([,item])=>item.relation===label).map(([,item])=>item.id)).size;
    const reverted = rows.filter(([key])=>regressions[key.slice(2)]?.length).length;
    totals[round]={newlyIdentified:count('首记'),inherited:rows.length-reverted,repeat:count('重复发现'),
      symptom:count('同根新症状'),regression:reverted,development:development.filter(d=>d.round===round).length};
  }
  return totals;
}
