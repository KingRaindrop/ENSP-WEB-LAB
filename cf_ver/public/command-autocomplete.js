// ===================================================================
// eNSP Web Lab - 命令自动补全模块
// ===================================================================

/**
 * VRP 命令字典和自动补全引擎
 */
const CommandAutocomplete = (function() {

  // M3.5 单一数据源：实时读取 EnspLab.CLI.Registry，避免补全词表与执行器漂移
  function getRegistry() {
    return (typeof globalThis !== "undefined" ? globalThis.EnspLab : window?.EnspLab)?.CLI?.Registry || null;
  }

  function getCommandsForMode(mode) {
    const commandRegistry = getRegistry();
    if (commandRegistry) return commandRegistry.getAutocompleteCommands(mode);
    return ["help", "clear", "system-view", "quit", "return", "display current-configuration", "display version", "ping", "tracert"];
  }

  function getAbbreviationsForMode(mode) {
    const commandRegistry = getRegistry();
    if (commandRegistry) return commandRegistry.getAbbreviationsForView(mode);
    return { sys: "system-view", dis: "display", q: "quit", ret: "return" };
  }

  function getInterfaceTypes() {
    const commandRegistry = getRegistry();
    return commandRegistry ? commandRegistry.INTERFACE_TYPES : ["GigabitEthernet", "Ethernet", "Serial", "Vlanif", "LoopBack", "Eth-Trunk", "NULL"];
  }

  function getParameterSuggestions() {
    const commandRegistry = getRegistry();
    return commandRegistry ? commandRegistry.PARAM_SUGGESTIONS : {};
  }

  function expandAbbreviation(input) {
    const commandRegistry = getRegistry();
    if (commandRegistry) return commandRegistry.expandCliCommand(input);
    return String(input || "").trim();
  }

  /**
   * 获取命令补全建议（仅返回当前视图下真实可执行的命令/参数文本，绝不含 <> / [] / | 占位符）
   */
  function getSuggestions(input, mode = "user") {
    if (!input || input.trim() === "") return [];

    const inputLower = input.toLowerCase().trim().replace(/\s+/g, " ");
    const parts = inputLower.split(" ");
    const firstWord = parts[0];

    const availableCommands = getCommandsForMode(mode);
    const availableSet = new Set(availableCommands.map((c) => c.toLowerCase()));
    const abbreviations = getAbbreviationsForMode(mode);
    const suggestions = [];
    const seen = new Set();
    const pushUnique = (item) => {
      if (seen.has(item.text)) return;
      seen.add(item.text);
      suggestions.push(item);
    };

    // 1. 完整命令匹配
    availableCommands.forEach((command) => {
      const lowerCommand = command.toLowerCase();
      if (lowerCommand.startsWith(inputLower)) {
        pushUnique({ text: command, display: command, type: "command", match: "prefix" });
      } else if (lowerCommand.includes(inputLower) && suggestions.length < 10) {
        pushUnique({ text: command, display: command, type: "command", match: "contains" });
      }
    });

    // 2. 当前视图有效缩写匹配
    Object.keys(abbreviations).forEach((abbreviation) => {
      const matches = parts.length === 1 ? abbreviation.startsWith(firstWord) : abbreviation.startsWith(inputLower);
      if (matches) {
        const fullCommand = abbreviations[abbreviation];
        if (!seen.has(fullCommand)) {
          pushUnique({ text: fullCommand, display: `${abbreviation} → ${fullCommand}`, type: "abbreviation", match: "abbr" });
        }
      }
    });

    // 3. 接口类型补全（仅当当前视图允许 interface 命令时）
    if ((firstWord === "interface" || firstWord === "int") && availableSet.has("interface")) {
      if (parts.length === 1 || parts.length === 2) {
        getInterfaceTypes().forEach((type) => {
          if (parts.length === 1 || type.toLowerCase().startsWith(parts[1])) {
            pushUnique({ text: `interface ${type}`, display: `interface ${type}`, type: "interface", match: "type" });
          }
        });
      }
    }

    // 4. 参数补全（仅当基础命令在当前视图可用时）
    const parameterSuggestions = getParameterSuggestions();
    const commandKey = parts.slice(0, -1).join(" ");
    const baseAllowed = availableSet.has(commandKey) || availableCommands.some((c) => c.toLowerCase().startsWith(`${commandKey} `));
    if (parameterSuggestions[commandKey] && parts.length > 1 && baseAllowed) {
      const lastWord = parts[parts.length - 1];
      parameterSuggestions[commandKey].forEach((parameter) => {
        if (parameter.toLowerCase().startsWith(lastWord)) {
          pushUnique({ text: `${commandKey} ${parameter}`, display: parameter, type: "parameter", match: "param" });
        }
      });
    }

    suggestions.sort((a, b) => {
      const order = { prefix: 0, abbr: 1, type: 2, param: 3, contains: 4 };
      return order[a.match] - order[b.match];
    });

    return suggestions.slice(0, 8);
  }

  /**
   * 创建补全UI
   * @param {HTMLElement} inputElement - 输入框元素
   * @param {Function} getModeCallback - 获取当前模式的回调
   */
  function attachAutocomplete(inputElement, getMode) {
    if (inputElement?._enspAutocomplete?.destroy) {
      inputElement._enspAutocomplete.destroy();
    }
    let suggestionsBox = null;
    let currentSuggestions = [];
    let selectedIndex = -1;
    let suppressInputSearch = false;
    let blurTimer = 0;
    const ownerForm = inputElement.form || inputElement.closest?.('form') || null;

    // 创建建议框
    function createSuggestionsBox() {
      if (suggestionsBox) return suggestionsBox;

      const box = document.createElement('div');
      box.className = 'cli-suggestions';
      box.style.display = 'none';
      inputElement.parentElement.appendChild(box);
      suggestionsBox = box;
      return box;
    }

    // 显示建议
    function showSuggestions(suggestions) {
      if (suggestions.length === 0) {
        hideSuggestions();
        return;
      }

      const box = createSuggestionsBox();
      currentSuggestions = suggestions;
      selectedIndex = -1;

      box.innerHTML = suggestions.map((suggestion, index) => {
        const typeClass = `sug-${suggestion.type}`;
        return `<div class="cli-suggestion ${typeClass}" data-index="${index}">
          <span class="sug-text">${highlightMatch(suggestion.display, inputElement.value)}</span>
          <span class="sug-type">${suggestion.type}</span>
        </div>`;
      }).join('');

      box.style.display = 'block';

      // 点击选择
      box.querySelectorAll('.cli-suggestion').forEach(item => {
        item.addEventListener('click', () => {
          const index = parseInt(item.dataset.index);
          selectSuggestion(index);
        });
      });
    }

    // 隐藏建议
    function hideSuggestions() {
      if (suggestionsBox) {
        suggestionsBox.style.display = 'none';
      }
      currentSuggestions = [];
      selectedIndex = -1;
    }

    // 高亮匹配部分
    function highlightMatch(text, input) {
      const inputLower = input.toLowerCase();
      const textLower = text.toLowerCase();
      const index = textLower.indexOf(inputLower);

      if (index === -1) return text;

      return text.slice(0, index) +
             '<strong>' + text.slice(index, index + input.length) + '</strong>' +
             text.slice(index + input.length);
    }

    // 选择建议
    function selectSuggestion(index) {
      if (index < 0 || index >= currentSuggestions.length) return;

      const suggestion = currentSuggestions[index];
      suppressInputSearch = true;
      try {
        inputElement.value = suggestion.text;
        hideSuggestions();
        inputElement.focus();
        if (typeof inputElement.setSelectionRange === 'function') {
          inputElement.setSelectionRange(suggestion.text.length, suggestion.text.length);
        }
        if (typeof Event === 'function' && typeof inputElement.dispatchEvent === 'function') {
          inputElement.dispatchEvent(new Event('input', { bubbles: true }));
        }
      } finally {
        suppressInputSearch = false;
      }
    }

    function hasVisibleSuggestions() {
      return currentSuggestions.length > 0 && Boolean(suggestionsBox) && suggestionsBox.style.display !== 'none';
    }

    // 更新选中状态
    function updateSelection() {
      if (!suggestionsBox) return;

      const items = suggestionsBox.querySelectorAll('.cli-suggestion');
      items.forEach((item, index) => {
        if (index === selectedIndex) {
          item.classList.add('selected');
          item.scrollIntoView({ block: 'nearest' });
        } else {
          item.classList.remove('selected');
        }
      });
    }

    // 输入事件
    function onInput(event) {
      if (suppressInputSearch) return;
      const input = event.target.value;
      const mode = getMode();
      const suggestions = getSuggestions(input, mode);
      showSuggestions(suggestions);
    }

    // 键盘事件
    function onKeydown(event) {
      if (event.isComposing || event.keyCode === 229) return;

      // Tab 键补全
      if (event.key === 'Tab') {
        event.preventDefault();
        event.stopImmediatePropagation();

        const raw = String(inputElement.value || '');
        if (!raw.trim()) {
          hideSuggestions();
          return;
        }
        if (hasVisibleSuggestions()) {
          const index = selectedIndex >= 0 ? selectedIndex : 0;
          selectSuggestion(index);
        } else {
          // 尝试扩展缩写
          const expanded = expandAbbreviation(raw);
          if (expanded !== raw) {
            suppressInputSearch = true;
            try {
              inputElement.value = expanded;
              if (typeof inputElement.setSelectionRange === 'function') {
                inputElement.setSelectionRange(expanded.length, expanded.length);
              }
              if (typeof Event === 'function' && typeof inputElement.dispatchEvent === 'function') {
                inputElement.dispatchEvent(new Event('input', { bubbles: true }));
              }
            } finally {
              suppressInputSearch = false;
            }
          }
        }
        return;
      }

      // 上下箭头选择
      if (event.key === 'ArrowDown') {
        if (hasVisibleSuggestions()) {
          event.preventDefault();
          event.stopImmediatePropagation();
          selectedIndex = (selectedIndex + 1) % currentSuggestions.length;
          updateSelection();
          return;
        }
      }

      if (event.key === 'ArrowUp') {
        if (hasVisibleSuggestions()) {
          event.preventDefault();
          event.stopImmediatePropagation();
          selectedIndex = selectedIndex <= 0 ? currentSuggestions.length - 1 : selectedIndex - 1;
          updateSelection();
          return;
        }
      }

      // Enter 确认
      if (event.key === 'Enter') {
        if (selectedIndex >= 0 && hasVisibleSuggestions()) {
          event.preventDefault();
          event.stopImmediatePropagation();
          selectSuggestion(selectedIndex);
          return;
        }
        hideSuggestions();
      }

      // Esc 取消
      if (event.key === 'Escape') {
        if (hasVisibleSuggestions()) {
          event.preventDefault();
          event.stopImmediatePropagation();
          hideSuggestions();
          return;
        }
      }
    }

    // 失去焦点时隐藏
    function onBlur() {
      clearTimeout(blurTimer);
      blurTimer = setTimeout(hideSuggestions, 200); // 延迟以允许点击选择
    }

    function onSubmit() {
      hideSuggestions();
    }

    inputElement.addEventListener('input', onInput);
    inputElement.addEventListener('keydown', onKeydown);
    inputElement.addEventListener('blur', onBlur);
    ownerForm?.addEventListener('submit', onSubmit);

    const api = {
      clear: hideSuggestions,
      isOpen: hasVisibleSuggestions,
      destroy: () => {
        clearTimeout(blurTimer);
        hideSuggestions();
        inputElement.removeEventListener('input', onInput);
        inputElement.removeEventListener('keydown', onKeydown);
        inputElement.removeEventListener('blur', onBlur);
        ownerForm?.removeEventListener('submit', onSubmit);
        suggestionsBox?.remove();
        suggestionsBox = null;
        if (inputElement._enspAutocomplete === api) {
          delete inputElement._enspAutocomplete;
        }
      }
    };
    inputElement._enspAutocomplete = api;
    return api;
  }

  // 公开 API
  return {
    getSuggestions,
    expandAbbreviation,
    attachAutocomplete,
    get commands() { const commandRegistry = getRegistry(); if (!commandRegistry) return {}; return Object.fromEntries(commandRegistry.ALL_VIEWS.map((v) => [v, commandRegistry.getAutocompleteCommands(v)])); }
  };
})();

// 导出到全局
if (typeof window !== 'undefined') {
  window.CommandAutocomplete = CommandAutocomplete;
}
