(function (root) {
  "use strict";
  const ns = (root.EnspLab = root.EnspLab || {});
  if (!ns.IO?.Codec) throw new Error("EnspLab.IO.Archive 依赖 EnspLab.IO.Codec。");
  const { decodeSmartText } = ns.IO.Codec;

  // M1.7 ZIP 编解码与目录句柄安全写入（纯适配器，不读写全局 state）
  function crc32Table() {
    if (crc32Table.cache) return crc32Table.cache;
    crc32Table.cache = Array.from({ length: 256 }, (_, index) => {
      let value = index;
      for (let bit = 0; bit < 8; bit += 1) value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
      return value >>> 0;
    });
    return crc32Table.cache;
  }

  function crc32(bytes) {
    let crc = 0xffffffff;
    const table = crc32Table();
    for (let index = 0; index < bytes.length; index += 1) {
      crc = (crc >>> 8) ^ table[(crc ^ bytes[index]) & 0xff];
    }
    return (crc ^ 0xffffffff) >>> 0;
  }

  function createStoredZip(files) {
    const encoder = new TextEncoder();
    const localParts = [];
    const centralParts = [];
    let offset = 0;
    (files || []).forEach((file) => {
      const nameBytes = encoder.encode(file.name);
      const data = typeof file.content === "string" ? encoder.encode(file.content) : file.content;
      const crc = crc32(data);
      const local = new Uint8Array(30 + nameBytes.length);
      const localView = new DataView(local.buffer);
      localView.setUint32(0, 0x04034b50, true);
      localView.setUint16(4, 20, true);
      localView.setUint16(6, 0x0800, true);
      localView.setUint16(8, 0, true);
      localView.setUint32(14, crc, true);
      localView.setUint32(18, data.length, true);
      localView.setUint32(22, data.length, true);
      localView.setUint16(26, nameBytes.length, true);
      local.set(nameBytes, 30);
      const central = new Uint8Array(46 + nameBytes.length);
      const centralView = new DataView(central.buffer);
      centralView.setUint32(0, 0x02014b50, true);
      centralView.setUint16(4, 20, true);
      centralView.setUint16(6, 20, true);
      centralView.setUint16(8, 0x0800, true);
      centralView.setUint16(10, 0, true);
      centralView.setUint32(16, crc, true);
      centralView.setUint32(20, data.length, true);
      centralView.setUint32(24, data.length, true);
      centralView.setUint16(28, nameBytes.length, true);
      centralView.setUint32(42, offset, true);
      central.set(nameBytes, 46);
      localParts.push(local, data);
      centralParts.push(central);
      offset += local.length + data.length;
    });
    const centralSize = centralParts.reduce((sum, part) => sum + part.length, 0);
    const end = new Uint8Array(22);
    const endView = new DataView(end.buffer);
    endView.setUint32(0, 0x06054b50, true);
    endView.setUint16(8, (files || []).length, true);
    endView.setUint16(10, (files || []).length, true);
    endView.setUint32(12, centralSize, true);
    endView.setUint32(16, offset, true);
    return new Blob([...localParts, ...centralParts, end], { type: "application/zip" });
  }

  async function inflateDeflateRaw(data) {
    const DecompressionStreamClass = root.DecompressionStream;
    if (typeof DecompressionStreamClass !== "function") {
      throw new Error("This environment does not support zip deflate decompression.");
    }
    const stream = new Blob([data]).stream().pipeThrough(new DecompressionStreamClass("deflate-raw"));
    return new Uint8Array(await new Response(stream).arrayBuffer());
  }

  function requireZipStructure(valid) {
    if (!valid) throw new Error("ZIP 压缩条目或中央目录损坏或被截断");
  }

  // 从 ZIP32 的尾记录反查整个目录。仅有前几份完整本地文件，不能证明工程已读完。
  function readZipDirectory(view) {
    const earliest = Math.max(0, view.byteLength - 22 - 0xffff);
    let end = view.byteLength - 22;
    while (end >= earliest) {
      if (view.getUint32(end, true) === 0x06054b50 && end + 22 + view.getUint16(end + 20, true) === view.byteLength) break;
      end--;
    }
    requireZipStructure(end >= earliest);
    const count = view.getUint16(end + 10, true);
    const start = view.getUint32(end + 16, true);
    requireZipStructure(view.getUint32(end + 4, true) === 0 && view.getUint16(end + 8, true) === count &&
      start + view.getUint32(end + 12, true) === end);
    const records = [];
    let offset = start;
    for (let index = 0; index < count; index++) {
      requireZipStructure(offset + 46 <= end && view.getUint32(offset, true) === 0x02014b50 &&
        view.getUint16(offset + 34, true) === 0);
      const nameLength = view.getUint16(offset + 28, true);
      records.push({
        offset: view.getUint32(offset + 42, true),
        flags: view.getUint16(offset + 8, true),
        method: view.getUint16(offset + 10, true),
        crc: view.getUint32(offset + 16, true),
        compressedSize: view.getUint32(offset + 20, true),
        size: view.getUint32(offset + 24, true),
        nameStart: offset + 46,
        nameLength
      });
      offset += 46 + nameLength + view.getUint16(offset + 30, true) + view.getUint16(offset + 32, true);
    }
    requireZipStructure(offset === end);
    // 保持原本按本地文件顺序选取 .topo 与设备配置的语义。
    records.sort((a, b) => a.offset - b.offset);
    return { start, records };
  }

  async function readZipEntriesFromBytes(bytes) {
    const inputBytes = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes || []);
    const view = new DataView(inputBytes.buffer, inputBytes.byteOffset, inputBytes.byteLength);
    if (inputBytes.length < 30 || view.getUint32(0, true) !== 0x04034b50) {
      throw new Error("ZIP 文件头无效");
    }
    const { start, records } = readZipDirectory(view);
    const entries = [];
    let offset = 0;
    for (const record of records) {
      const { method, flags, crc, size, compressedSize, nameLength } = record;
      requireZipStructure(record.offset === offset && offset + 30 <= start && view.getUint32(offset, true) === 0x04034b50 &&
        view.getUint16(offset + 6, true) === flags && view.getUint16(offset + 8, true) === method &&
        view.getUint16(offset + 26, true) === nameLength);
      if (flags & 1) throw new Error("不支持加密 ZIP 条目");
      if (method !== 0 && method !== 8) {
        throw new Error(`不支持的 ZIP 压缩方式 (${method})`);
      }
      const nameStart = offset + 30;
      const dataStart = nameStart + nameLength + view.getUint16(offset + 28, true);
      const dataEnd = dataStart + compressedSize;
      requireZipStructure(dataEnd <= start);
      const nameBytes = inputBytes.subarray(nameStart, nameStart + nameLength);
      requireZipStructure(nameBytes.every((value, index) => value === inputBytes[record.nameStart + index]));
      const name = new TextDecoder().decode(nameBytes);
      // 流式 ZIP 的本地头可以没有长度和校验值；按中央目录定位数据后的描述符。
      const matches = position => position + 12 <= start && view.getUint32(position, true) === crc &&
        view.getUint32(position + 4, true) === compressedSize && view.getUint32(position + 8, true) === size;
      if (flags & 8) {
        const descriptor = matches(dataEnd) ? dataEnd : dataEnd + 4;
        requireZipStructure(matches(descriptor) && (descriptor === dataEnd || view.getUint32(dataEnd, true) === 0x08074b50));
        offset = descriptor + 12;
      } else {
        requireZipStructure(matches(offset + 14));
        offset = dataEnd;
      }
      const data = inputBytes.slice(dataStart, dataEnd);
      const content = method === 0 ? data : await inflateDeflateRaw(data);
      if (content.length !== size || crc32(content) !== crc) throw new Error(`ZIP 文件校验失败：${name}`);
      if (compressedSize && !name.endsWith("/")) entries.push({ name, data: content });
    }
    requireZipStructure(offset === start);
    if (!entries.length) {
      throw new Error("ZIP 归档为空或条目已截断");
    }
    return entries;
  }

  async function readZipEntries(file) {
    return readZipEntriesFromBytes(new Uint8Array(await file.arrayBuffer()));
  }

  async function readZipEntryTextFromBytes(bytes, entryName) {
    const entries = await readZipEntriesFromBytes(bytes);
    // 优先完整路径；兼容打包多一层目录的设备配置，但不能把 old-vrpcfg.cfg 当作 vrpcfg.cfg。
    const path = String(entryName).replace(/\\/g, "/");
    const key = path.toLowerCase();
    const normalized = item => item.name.replace(/\\/g, "/");
    const entry = entries.find(item => normalized(item) === path)
      || entries.find(item => normalized(item).toLowerCase() === key)
      || entries.find(item => normalized(item).toLowerCase().endsWith(`/${key}`));
    return entry ? decodeSmartText(entry.data) : "";
  }

  async function readZipEntryText(file, entryName) {
    return readZipEntryTextFromBytes(new Uint8Array(await file.arrayBuffer()), entryName);
  }

  async function requireEmptyExportDirectory(dirHandle) {
    if (!dirHandle || typeof dirHandle.keys !== "function") {
      throw new Error("无法确认目标目录为空，请更换导出目录。");
    }
    for await (const _entry of dirHandle.keys()) {
      throw new Error(`目录“${dirHandle.name}”非空，为避免覆盖已有文件，请选择空目录或更改项目名称。`);
    }
  }

  async function writeBlobFile(dirHandle, fileName, blob) {
    const fileHandle = await dirHandle.getFileHandle(fileName, { create: true });
    const writable = await fileHandle.createWritable();
    await writable.write(blob);
    await writable.close();
  }

  async function writeTextFile(dirHandle, fileName, text) {
    return writeBlobFile(dirHandle, fileName, new Blob([text], { type: "text/plain;charset=utf-8" }));
  }

  ns.IO = ns.IO || {};
  ns.IO.Archive = {
    crc32Table,
    crc32,
    createStoredZip,
    inflateDeflateRaw,
    readZipEntriesFromBytes,
    readZipEntries,
    readZipEntryTextFromBytes,
    readZipEntryText,
    requireEmptyExportDirectory,
    writeBlobFile,
    writeTextFile
  };
})(typeof globalThis !== "undefined" ? globalThis : window);
