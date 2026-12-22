// 把根目录受管前端文件与 src/ 模块递归同步到 cf_ver/public，避免两份代码漂移。
// index.html 与 cf-sync.js 为 CF 专属文件，不覆盖内容；但 --check 会核对两套入口的脚本加载顺序。
// 用法：
//   node cf_ver/scripts/sync-public.mjs          # 先核对入口，再同步；过期文件报告后交由维护者确认
//   node cf_ver/scripts/sync-public.mjs --check  # 只读核对（不写盘），有漂移或顺序不一致返回 1
import { createHash } from "node:crypto";
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "..", "..");
const target = join(here, "..", "public");
const checkOnly = process.argv.includes("--check");

const managedRootFiles = [
  "app.js",
  "app-improvements.js",
  "command-autocomplete.js",
  "styles.css",
  "styles-improvements.css",
  "sample-topology.txt"
];

function sha256File(filePath) {
  return createHash("sha256").update(readFileSync(filePath)).digest("hex");
}

function walkFiles(dir, base = dir) {
  if (!existsSync(dir)) return [];
  const out = [];
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    const st = statSync(full);
    if (st.isDirectory()) out.push(...walkFiles(full, base));
    else out.push(relative(base, full).replace(/\\/g, "/"));
  }
  return out.sort();
}

function extractScripts(htmlFile) {
  const html = readFileSync(htmlFile, "utf8").replace(/<!--[\s\S]*?-->/g, "");
  return Array.from(html.matchAll(/<script src="\.\/(.*?)"/g), (m) => m[1]);
}

const srcFiles = walkFiles(join(root, "src")).map((rel) => `src/${rel}`);
const allManaged = [...managedRootFiles, ...srcFiles];
const targetSrcFiles = walkFiles(join(target, "src")).map((rel) => `src/${rel}`);
const managedSet = new Set(allManaged);
const staleFiles = targetSrcFiles.filter((rel) => !managedSet.has(rel));

const rootScripts = extractScripts(join(root, "index.html"));
const cfScripts = extractScripts(join(target, "index.html"));
// 明确启用的自部署 KV 面板是唯一允许的附加脚本，且必须在 app.js 之后。
if (cfScripts.at(-1) === "cf-sync.js" && existsSync(join(target, "cf-sync.js"))) cfScripts.pop();
const scriptsOrderOk = JSON.stringify(rootScripts) === JSON.stringify(cfScripts);
const missingScripts = rootScripts.filter((rel) => !existsSync(join(root, rel)));

const issues = [];
if (!scriptsOrderOk) issues.push(`index.html 脚本顺序不一致：root=${JSON.stringify(rootScripts)} vs cf=${JSON.stringify(cfScripts)}`);
if (missingScripts.length) issues.push(`入口引用缺失文件：${missingScripts.join(", ")}`);
if (rootScripts.at(-1) !== "app.js" || new Set(rootScripts).size !== rootScripts.length) issues.push("脚本重复或 app.js 未最后加载");
for (const rel of allManaged.filter(name => name.endsWith(".js"))) {
  if (!rootScripts.includes(rel)) issues.push(`入口未加载：${rel}`);
}
for (const rel of staleFiles) issues.push(`发布副本存在待确认的过期文件：${rel}`);

if (checkOnly) {
  for (const rel of allManaged) {
    const srcPath = join(root, rel);
    const dstPath = join(target, rel);
    if (!existsSync(dstPath)) {
      issues.push(`发布副本缺少：${rel}`);
    } else if (sha256File(srcPath) !== sha256File(dstPath)) {
      issues.push(`内容漂移：${rel}`);
    }
  }
}
if (issues.length) {
  console.error("sync-public FAILED:\n" + issues.map((s) => `  - ${s}`).join("\n"));
  process.exit(1);
}
if (checkOnly) {
  console.log(`sync-public --check OK (${allManaged.length} files, ${rootScripts.length} scripts in order)`);
  process.exit(0);
}

for (const rel of allManaged) {
  const srcPath = join(root, rel);
  const dstPath = join(target, rel);
  if (existsSync(dstPath) && sha256File(srcPath) === sha256File(dstPath)) continue;
  mkdirSync(dirname(dstPath), { recursive: true });
  copyFileSync(srcPath, dstPath);
  console.log(`synced ${rel}`);
}
