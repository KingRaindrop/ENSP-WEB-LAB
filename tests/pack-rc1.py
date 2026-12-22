"""Build the frozen offline candidate from the verified r22 manifest. Never replace an existing package."""
from hashlib import sha256
from pathlib import Path, PurePosixPath
from zipfile import ZipFile, ZIP_DEFLATED

root = Path(__file__).resolve().parents[1]
old = root / "dist/eNSP-Web-Lab-v1.2.0-offline-r22.zip"
out = root / "dist/eNSP-Web-Lab-v1.2.0-offline-rc.1.zip"
prefix = "eNSP-Web-Lab-v1.2.0-rc.1/"
base = "eNSP-Web-Lab-v1.2.0-r22/"
if sha256(old.read_bytes()).hexdigest() != "77b2fcec04cb77f4bad75899d2f0596f5997adc8f1cf28cbe8ddb2b139bf5561":
    raise ValueError("r22 包与冻结摘要不一致")
with ZipFile(old) as archive:
    names = [str(PurePosixPath(name).relative_to(base)) for name in archive.namelist()]
names.remove("开始使用.txt")
names.extend(["docs/RELEASE-v1.2.0-RC1.md", "docs/RELEASE-v1.2.0-RC1.samples.json"])
assert len(set(names)) == len(names) == 93
files = {name:(root / name).read_bytes() for name in names}
files["开始使用.txt"] = """eNSP Web Lab v1.2.0 RC1 · 冻结 r22 功能 · 离线试用

1. 在旧版先下载重要实验的原生 JSON，保留原件。将本包完整解压到新目录，保留 src 和其他子目录。
2. 用 Chrome 或 Edge 双击打开 index.html，点击“启动”。离线使用无需安装 Node.js 或启动服务器。
3. 关闭前先应用草稿，确认已保存。刚编辑就发生异常中断可能丢失最后的修改。浏览器、文件位置与站点之间的本地存储可能相互独立。
4. 演练回退时用副本导入旧版，核对接口、路由、连通性和访问控制。不要让新旧版本共用唯一的工程副本。
5. examples 文件夹有五份实验。使用说明见 docs/USAGE.md。工程互通只完成文件格式和本平台回读测试，未在华为 eNSP 客户端或镜像上实测。
6. 验收范围和已知限制见 docs/RELEASE-v1.2.0-RC1.md。该版本未部署，仍为候选版。
""".encode("utf-8")
with ZipFile(out, "x", ZIP_DEFLATED) as archive:
    for name, data in files.items():
        archive.writestr(prefix + name, data)
with ZipFile(out) as archive:
    assert archive.testzip() is None and len(archive.namelist()) == 94
    for name, data in files.items():
        assert archive.read(prefix + name) == data
print(sha256(out.read_bytes()).hexdigest(), out.stat().st_size, "bytes")
