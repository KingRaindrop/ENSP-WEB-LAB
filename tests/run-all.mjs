// 将本目录下所有内存测试纳入统一入口。外部基线和桌面浏览器需显式指定，不能静默跳过。
import { readdirSync } from 'node:fs';

const files = readdirSync(new URL('./', import.meta.url)).filter(file => file.endsWith('.test.mjs')).sort();
if (!files.length) throw new Error('未找到回归测试');
console.log(`加载 ${files.length} 套离线回归测试`);
for (const file of files) await import(new URL(file, import.meta.url));
