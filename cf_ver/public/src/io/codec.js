(function (root) {
  "use strict";
  const ns = (root.EnspLab = root.EnspLab || {});

  // M1.7 文件文本编码识别与路径辅助（纯函数，零全局 state 依赖）
  function decodeConfigText(bytes) {
    try {
      return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    } catch {
      return new TextDecoder("gb18030").decode(bytes);
    }
  }

  function decodeSmartText(bytes) {
    const inputBytes = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes || []);
    if (inputBytes[0] === 0xff && inputBytes[1] === 0xfe) return new TextDecoder("utf-16le").decode(inputBytes);
    if (inputBytes[0] === 0xfe && inputBytes[1] === 0xff) return new TextDecoder("utf-16be").decode(inputBytes);
    const zeroCount = inputBytes.slice(0, Math.min(inputBytes.length, 80)).filter((value) => value === 0).length;
    if (zeroCount > 8) return new TextDecoder("utf-16le").decode(inputBytes);
    return decodeConfigText(inputBytes);
  }

  async function readFileTextSmart(file) {
    return decodeSmartText(new Uint8Array(await file.arrayBuffer()));
  }

  function parentFolderNameFromPath(path) {
    const parts = String(path || "").split(/[\\/]/);
    return parts.length >= 2 ? parts[parts.length - 2] : "";
  }

  function parentFolderName(file) {
    const path = file?.webkitRelativePath || file?.name || "";
    return parentFolderNameFromPath(path);
  }

  function attr(element, name) {
    if (!element) return "";
    const direct = element.getAttribute(name);
    if (direct !== null) return direct;
    const lowerName = String(name || "").toLowerCase();
    const found = Array.from(element.attributes || []).find((a) => a.name.toLowerCase() === lowerName);
    return found?.value || "";
  }

  ns.IO = ns.IO || {};
  ns.IO.Codec = {
    decodeConfigText,
    decodeSmartText,
    readFileTextSmart,
    parentFolderNameFromPath,
    parentFolderName,
    attr
  };
})(typeof globalThis !== "undefined" ? globalThis : window);
