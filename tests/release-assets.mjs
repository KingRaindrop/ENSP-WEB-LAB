// 仅允许固定指纹的本地离线包；读取后的同一份内存内容供 Node 和隔离浏览器使用。
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createLab } from './lab.mjs';

const hashes = new Map([
  ['r1', 'eb7221a6f03037a1be1b1d765235147f0f3707f5bc653c295449c1769ef180a9'],
  ['r2', 'af36713101e44117b21ec2fddc1ff37bcb901a7632ecc33fa0ca146e249f3147'],
  ['r3', '6e6e0330a03d24885594b75be8e820cc94947a22953a9ae2bf782d2e9897731d'],
  ['r4', '42f25dab2b52edb2304d0a75f4cd0bdcad6db125a8dc0670d431a02cf47ec3cb'],
  ['r5', '331a8653556227e9715a94a467a5e9c08d4fbd9ecf9bffe37bdb406eaba1bc3c'],
  ['r6', '730c9ab18c6ddfbd5740b5091d2e2579ec74f90c8454113fb4cbd0ea0f1d0515'],
  ['r7', '282b2a4a07897fd1c27b4f539a32046b0844327159871bdef3876050ab3b625b'],
  ['r8', '8ab65d02d30ab6c970624d2e1b132221e061a31bf58bb861906234548afbc4ed'],
  ['r9', '3f7b5a0a5b8a4951cd5e5274dd4ca4be7446ab48b903b2185af25439d7801c55'],
  ['r10', '8dd6251969bbc84681062f5c6935d138c961141881fdb0fe0d97cc213758870f'],
  ['r11', '0e05db8f9ee3bbeedffa0524d8a897cb7e0891e271a18a30cf44485699e84b91'],
  ['r12', '8e9738fc68655b39530b2f0c5c78e60d0a067ea6f2637c8ef510702be380b321'],
  ['r13', 'a8d9ea7c353d2e3051f2c25e5144917914603a05113198abb0fece19b00e143d'],
  ['r14', '5e5e199b4310dcf8738b348f4f9240d583ebdebe3c69100c73a26750814b6f0f'],
  ['r15', '67747444609314d4eb55d3c41def84a0214e3029f234a3349a940cae5fff8be1'],
  ['r16', 'eba0f8867c017af8975dd032a171cc41e62693760cf9dbd49fceb6939b984175'],
  ['r17', 'ed6e15060434a853acb5219d2bbccab5143a0ee0603063467fd130fa549b47cd'],
  ['r18', '701cf875223d26ff8aa2ba92e618c0dd228c46574057073f950c5eaa6cb0e58e'],
  ['r19', 'adbb679b7e8361f3384386c0a26fd827e722769a35ac551598819145b55c70c1'],
  ['r20', '1b873319a7a1e185faf2fd447f38f7d6742fe832f94957f86d94e75cc5d3df25'],
  ['r21', 'b4adf724a0ba7402373f6b13ffed73fa23da02165430d4d0d01a7d54efb3979b'],
  ['r22', '77b2fcec04cb77f4bad75899d2f0596f5997adc8f1cf28cbe8ddb2b139bf5561']
]);

export async function readFrozenAssets(tag, file) {
  assert.ok(hashes.has(tag), '未登记的基线');
  const suffix = tag === 'r1' ? '' : `-${tag}`;
  const root = ['r1', 'r2', 'r3'].includes(tag) ? 'eNSP-Web-Lab-v1.2.0' : `eNSP-Web-Lab-v1.2.0-${tag}`;
  const bytes = readFileSync(file || new URL(`../dist/eNSP-Web-Lab-v1.2.0-offline${suffix}.zip`, import.meta.url));
  assert.equal(createHash('sha256').update(bytes).digest('hex'), hashes.get(tag), `拒绝执行非指定 ${tag} 基线`);
  const entries = await createLab().readZipEntries(new File([bytes], `${tag}.zip`));
  const assets = new Map(entries.map(entry => [entry.name, entry.data]));
  return name => {
    const data = assets.get(`${root}/${name}`);
    assert.ok(data, `缺少 ${tag} 基线资源 ${name}`);
    return new TextDecoder().decode(data);
  };
}

// b2332a0:cf_ver/public 实际加载的六个资源，LF 归一化后的 SHA-256。
// 先完整验证，随后只把已验证的内存内容交给 VM；不回退到当前目录的资源。
export function verifiedRelease(dir) {
  if (!dir) throw new Error('请提供 b2332a0 解压后的 cf_ver/public 目录');
  const expectedHashes = {
    'index.html': '10bcc17dccf2a520a9546c5b4a2b05f25380e0a92efb9bdf6e16fb7de7f58679',
    'app.js': '59049f2150da115d10126fc2822cb17a2659f555d3dade1092fef9db2d9eee90',
    'app-improvements.js': '963c31e627c9e37f3aa00b6818ef263bb07f49e1136c90cc8c848eecbcc7bfc1',
    'command-autocomplete.js': '92d549054bd97077298bd3bf7912af8a1f154689e04c3826ef2faf0f2047a6cc',
    'styles.css': '73cd1a9fab46302e17217fc1af17f3dfef0b4cc266be78ec838c946e869df3e3',
    'styles-improvements.css': 'e5523ad1325e3406facfe5ad9ed328854504a311c65677328238a8ab51cdda0f'
  };
  const assets = new Map();
  for (const [file, expected] of Object.entries(expectedHashes)) {
    const text = readFileSync(join(dir, file), 'utf8').replace(/\r\n/g, '\n');
    assert.equal(createHash('sha256').update(text).digest('hex'), expected, `拒绝执行：${file} 与 b2332a0 不符`);
    assets.set(file, text);
  }
  return file => {
    assert.ok(assets.has(file), `未经校验的旧版资源：${file}`);
    return assets.get(file);
  };
}
