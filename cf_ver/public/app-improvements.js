// ===================================================================
// eNSP Web Lab - 改进增强模块
// ===================================================================

// -------------------- 本地 HTML 转义（防 XSS） --------------------
// 本文件先于 app.js 加载，不能依赖全局 escapeHtml，故本地实现
const escapeDialogHtml = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
}[c]));

// -------------------- 错误处理增强 --------------------

/**
 * 全局错误处理器
 * @param {Error} error - 错误对象
 * @param {string} context - 错误上下文描述
 * @param {boolean} silent - 是否静默处理
 */
function handleError(error, context = '操作', silent = false) {
  const errorMessage = error?.message || String(error);
  const fullMessage = `${context}失败: ${errorMessage}`;

  // 此脚本早于主入口加载；初始化失败时也不能让日志函数掩盖原异常。
  if (typeof globalThis.log === 'function') globalThis.log('bad', 'ERROR', fullMessage);
  else console.error(fullMessage);

  // 显示用户提示
  if (!silent && typeof globalThis.toast === 'function') {
    globalThis.toast(`❌ ${fullMessage}`, 'error');
  }

  // 开发环境详细日志
  if (globalThis.DEBUG) {
    console.error(`[${context}]`, error);
  }

  return null;
}

/**
 * 异步操作包装器，统一错误处理
 * @param {Function} callback - 异步函数
 * @param {string} context - 操作描述
 * @returns {Promise<any>}
 */
async function safeAsync(callback, context = '操作') {
  try {
    return await callback();
  } catch (error) {
    return handleError(error, context);
  }
}

// -------------------- 加载状态管理 --------------------

const loadingState = {
  active: false,
  message: '',
  overlay: null
};

// 关闭动画只回收发起关闭的那一层，不能在计时器中读取可能已更换的活动引用。
function fadeOutOverlay(overlay) {
  if (!overlay) return;
  overlay.dataset.closing = 'true';
  overlay.style.pointerEvents = 'none';
  overlay.style.opacity = '0';
  setTimeout(() => overlay.remove(), 200);
}

/**
 * 显示加载状态
 * @param {string} message - 加载提示信息
 */
function showLoading(message = '加载中...') {
  hideLoading(); // 先清除旧的

  loadingState.active = true;
  loadingState.message = message;

  const overlay = document.createElement('div');
  overlay.className = 'loading-overlay';
  overlay.innerHTML = `
    <div class="loading-spinner">
      <div class="spinner-ring"></div>
      <div class="loading-text">${escapeDialogHtml(message)}</div>
    </div>
  `;

  document.body.appendChild(overlay);
  loadingState.overlay = overlay;

  // 防止过度渲染
  requestAnimationFrame(() => {
    if (overlay === loadingState.overlay) overlay.style.opacity = '1';
  });
}

/**
 * 隐藏加载状态
 */
function hideLoading() {
  fadeOutOverlay(loadingState.overlay);
  loadingState.overlay = null;
  loadingState.active = false;
  loadingState.message = '';
}

/**
 * 带加载状态的异步操作
 * @param {Function} callback - 异步函数
 * @param {string} loadingMessage - 加载提示
 * @param {string} context - 操作上下文
 */
async function withLoading(callback, loadingMessage, context) {
  showLoading(loadingMessage);
  const overlay = loadingState.overlay;
  try {
    return await callback();
  } catch (error) {
    return handleError(error, context);
  } finally {
    if (overlay === loadingState.overlay) hideLoading();
  }
}

// -------------------- 确认对话框 --------------------

/**
 * 显示确认对话框
 * @param {Object} options - 对话框选项
 * @returns {Promise<boolean>}
 */
function showConfirmDialog(options) {
  const {
    title = '确认操作',
    message = '确定要执行此操作吗？',
    confirmText = '确定',
    cancelText = '取消',
    dangerous = false
  } = options;

  return new Promise((resolve) => {
    const dialog = document.createElement('div');
    dialog.className = 'confirm-dialog-overlay';
    dialog.innerHTML = `
      <div class="confirm-dialog">
        <div class="confirm-header ${dangerous ? 'dangerous' : ''}">
          <strong>${escapeDialogHtml(title)}</strong>
        </div>
        <div class="confirm-body">
          <p>${escapeDialogHtml(message)}</p>
        </div>
        <div class="confirm-actions">
          <button class="dialog-btn cancel-btn">${escapeDialogHtml(cancelText)}</button>
          <button class="dialog-btn confirm-btn ${dangerous ? 'danger-btn' : 'primary-btn'}">${escapeDialogHtml(confirmText)}</button>
        </div>
      </div>
    `;

    document.body.appendChild(dialog);

    const confirmButton = dialog.querySelector('.confirm-btn');
    const cancelButton = dialog.querySelector('.cancel-btn');

    const cleanup = (result) => {
      document.removeEventListener('keydown', handleEscape);
      dialog.style.opacity = '0';
      setTimeout(() => dialog.remove(), 200);
      resolve(result);
    };

    confirmButton.addEventListener('click', () => cleanup(true));
    cancelButton.addEventListener('click', () => cleanup(false));
    dialog.addEventListener('click', (event) => {
      if (event.target === dialog) cleanup(false);
    });

    // ESC 键取消
    const handleEscape = (event) => {
      if (event.key === 'Escape') {
        cleanup(false);
      }
    };
    document.addEventListener('keydown', handleEscape);

    // 渐入动画
    requestAnimationFrame(() => {
      dialog.style.opacity = '1';
      confirmButton.focus();
    });
  });
}

/**
 * F04.3 / F04.5 项目切换三选一确认弹窗
 * 返回值: 'save' | 'apply-and-save' | 'review-drafts' | 'discard' | 'cancel'
 */
function showProjectSwitchDialog(options = {}) {
  const {
    projectName = 'Untitled.lab',
    actionLabel = '切换实验',
    hasUnsavedProjectEdits = true,
    hasDraft = false,
    otherDraftNames = [],
    corruptBackupActive = false
  } = options;

  return new Promise((resolve) => {
    const dialog = document.createElement('div');
    dialog.className = 'confirm-dialog-overlay project-switch-dialog';
    const title = hasDraft ? '存在未应用的配置草稿' : '当前实验尚未保存';
    const details = [];
    if (hasUnsavedProjectEdits) {
      details.push(`当前实验「${projectName}」存在尚未保存到历史项目的修改。${actionLabel}后，原有自动存档可能被新项目覆盖。`);
    }
    if (otherDraftNames.length) {
      details.push(`其他未应用草稿：${otherDraftNames.join("、")}。请逐份检查并应用；选择放弃会清除本项目的全部草稿。`);
    } else if (hasDraft) {
      details.push('配置编辑器中还有未点击“应用配置”的草稿内容；直接保存不会包含未应用草稿。');
    }
    if (corruptBackupActive) {
      details.push('提示：上次损坏的自动存档仍受保护，保存将写入历史项目列表而不会覆盖原损坏存档。');
    }
    const primaryAction = otherDraftNames.length ? 'review-drafts' : hasDraft ? 'apply-and-save' : 'save';
    const primaryLabel = otherDraftNames.length ? '返回查看草稿' : hasDraft ? '应用草稿并保存后继续' : '保存并继续';
    const discardLabel = hasDraft ? '放弃草稿与修改，继续' : '不保存，继续';

    dialog.innerHTML = `
      <div class="confirm-dialog">
        <div class="confirm-header dangerous">
          <strong>${escapeDialogHtml(title)}</strong>
        </div>
        <div class="confirm-body">
          ${details.map((line) => `<p>${escapeDialogHtml(line)}</p>`).join('')}
        </div>
        <div class="confirm-actions">
          <button class="dialog-btn cancel-btn" data-choice="cancel">取消</button>
          <button class="dialog-btn discard-btn" data-choice="discard">${escapeDialogHtml(discardLabel)}</button>
          <button class="dialog-btn confirm-btn primary-btn" data-choice="${primaryAction}">${escapeDialogHtml(primaryLabel)}</button>
        </div>
      </div>
    `;

    document.body.appendChild(dialog);

    const cancelButton = dialog.querySelector('[data-choice="cancel"]');
    const discardButton = dialog.querySelector('[data-choice="discard"]');
    const primaryButton = dialog.querySelector(`[data-choice="${primaryAction}"]`);
    let settled = false;

    const cleanup = (choice) => {
      if (settled) return;
      settled = true;
      document.removeEventListener('keydown', handleEscape);
      dialog.style.opacity = '0';
      setTimeout(() => dialog.remove(), 200);
      resolve(choice);
    };

    const handleEscape = (event) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        cleanup('cancel');
      }
    };

    cancelButton?.addEventListener('click', () => cleanup('cancel'));
    discardButton?.addEventListener('click', () => cleanup('discard'));
    primaryButton?.addEventListener('click', () => cleanup(primaryAction));
    dialog.addEventListener('click', (event) => {
      if (event.target === dialog) cleanup('cancel');
    });
    document.addEventListener('keydown', handleEscape);

    requestAnimationFrame(() => {
      dialog.style.opacity = '1';
      primaryButton?.focus?.();
    });
  });
}

// -------------------- Toast 消息增强 --------------------

const toastQueue = [];
let currentToast = null;

/**
 * 增强版 Toast 消息
 * @param {string} message - 消息内容
 * @param {string} type - 消息类型: success/info/warning/error
 * @param {number} duration - 显示时长(ms)
 */
function toastEnhanced(message, type = 'info', duration = 3000) {
  const toast = { message, type, duration };

  // 如果有正在显示的 toast，加入队列
  if (currentToast) {
    toastQueue.push(toast);
    return;
  }

  showToast(toast);
}

function showToast(toast) {
  const { message, type, duration } = toast;

  // 清除旧的
  const old = document.querySelector('.toast-enhanced');
  old?.remove();

  const icons = {
    success: '✓',
    info: 'ℹ',
    warning: '⚠',
    error: '✗'
  };

  const element = document.createElement('div');
  element.className = `toast-enhanced toast-${type}`;
  element.innerHTML = `
    <span class="toast-icon">${icons[type] || icons.info}</span>
    <span class="toast-message">${escapeDialogHtml(message)}</span>
  `;

  document.body.appendChild(element);
  currentToast = element;

  // 渐入
  requestAnimationFrame(() => {
    element.style.opacity = '1';
    element.style.transform = 'translateY(0)';
  });

  // 自动移除
  setTimeout(() => {
    element.style.opacity = '0';
    element.style.transform = 'translateY(-10px)';
    setTimeout(() => {
      element.remove();
      currentToast = null;

      // 显示队列中的下一个
      if (toastQueue.length > 0) {
        showToast(toastQueue.shift());
      }
    }, 200);
  }, duration);
}

// -------------------- 快捷键帮助面板 --------------------

const shortcuts = [
  { category: '通用', keys: 'Ctrl + S', desc: '保存项目' },
  { category: '通用', keys: 'Ctrl + Z', desc: '撤销' },
  { category: '通用', keys: 'Ctrl + Y', desc: '重做' },
  { category: '通用', keys: 'Esc', desc: '取消操作' },
  { category: '选择', keys: 'Ctrl + A', desc: '全选设备' },
  { category: '选择', keys: 'Ctrl + 左键', desc: '多选设备' },
  { category: '选择', keys: 'Delete', desc: '删除选中项' },
  { category: '编辑', keys: 'Ctrl + C', desc: '复制选中设备' },
  { category: '编辑', keys: 'Ctrl + V', desc: '粘贴设备' },
  { category: '画布', keys: 'Ctrl + 0', desc: '适配画布' },
  { category: '画布', keys: 'Ctrl + =', desc: '放大' },
  { category: '画布', keys: 'Ctrl + -', desc: '缩小' },
  { category: '画布', keys: '鼠标中键拖动', desc: '平移画布' },
  { category: '画布', keys: '鼠标滚轮', desc: '缩放画布' },
];

let shortcutsPanel = null;

/**
 * 显示快捷键帮助面板
 */
function showShortcutsPanel() {
  if (shortcutsPanel) {
    hideShortcutsPanel();
    return;
  }

  const panel = document.createElement('div');
  panel.className = 'shortcuts-panel-overlay';

  const categories = [...new Set(shortcuts.map(s => s.category))];
  const categoriesHtml = categories.map(cat => {
    const items = shortcuts.filter(s => s.category === cat);
    return `
      <div class="shortcuts-category">
        <h4>${cat}</h4>
        <div class="shortcuts-list">
          ${items.map(item => `
            <div class="shortcut-item">
              <kbd>${item.keys}</kbd>
              <span>${item.desc}</span>
            </div>
          `).join('')}
        </div>
      </div>
    `;
  }).join('');

  panel.innerHTML = `
    <div class="shortcuts-panel">
      <div class="shortcuts-header">
        <h3>⌨️ 快捷键</h3>
        <button class="shortcuts-close">✕</button>
      </div>
      <div class="shortcuts-body">
        ${categoriesHtml}
      </div>
      <div class="shortcuts-footer">
        <small>按 <kbd>?</kbd> 或 <kbd>Shift + /</kbd> 切换此面板</small>
      </div>
    </div>
  `;

  document.body.appendChild(panel);
  shortcutsPanel = panel;

  panel.querySelector('.shortcuts-close').addEventListener('click', hideShortcutsPanel);
  panel.addEventListener('click', (event) => {
    if (event.target === panel) hideShortcutsPanel();
  });

  requestAnimationFrame(() => {
    if (panel === shortcutsPanel) panel.style.opacity = '1';
  });
}

/**
 * 隐藏快捷键帮助面板
 */
function hideShortcutsPanel() {
  fadeOutOverlay(shortcutsPanel);
  shortcutsPanel = null;
}

// -------------------- 进度条 --------------------

let progressBar = null;

/**
 * 显示进度条
 * @param {string} message - 进度提示
 */
function showProgress(message = '处理中...') {
  hideProgress();

  const bar = document.createElement('div');
  bar.className = 'progress-overlay';
  bar.innerHTML = `
    <div class="progress-container">
      <div class="progress-message">${escapeDialogHtml(message)}</div>
      <div class="progress-bar">
        <div class="progress-fill"></div>
      </div>
      <div class="progress-percent">0%</div>
    </div>
  `;

  document.body.appendChild(bar);
  progressBar = bar;

  requestAnimationFrame(() => {
    if (bar === progressBar) bar.style.opacity = '1';
  });
}

/**
 * 更新进度
 * @param {number} percent - 进度百分比 (0-100)
 * @param {string} message - 更新提示信息
 */
function updateProgress(percent, message = null) {
  if (!progressBar) return;

  const fill = progressBar.querySelector('.progress-fill');
  const percentText = progressBar.querySelector('.progress-percent');
  const messageElement = progressBar.querySelector('.progress-message');

  if (fill) fill.style.width = `${Math.min(100, Math.max(0, percent))}%`;
  if (percentText) percentText.textContent = `${Math.round(percent)}%`;
  if (message && messageElement) messageElement.textContent = message;
}

/**
 * 隐藏进度条
 */
function hideProgress() {
  fadeOutOverlay(progressBar);
  progressBar = null;
}

// -------------------- 批量操作确认 --------------------

/**
 * 批量删除前确认
 * @param {Array} items - 要删除的项目
 * @param {string} itemType - 项目类型
 * @returns {Promise<boolean>}
 */
async function confirmBatchDelete(items, itemType = '项') {
  if (items.length === 0) return false;

  if (items.length === 1) {
    return await showConfirmDialog({
      title: `删除${itemType}`,
      message: `确定要删除选中的 ${itemType} 吗？`,
      dangerous: true
    });
  }

  return await showConfirmDialog({
    title: `批量删除${itemType}`,
    message: `确定要删除选中的 ${items.length} 个${itemType}吗？此操作不可撤销。`,
    confirmText: `删除 ${items.length} 个`,
    dangerous: true
  });
}

// -------------------- 导出模块函数 --------------------

// 将这些函数添加到 window 对象，供主代码使用
if (typeof window !== 'undefined') {
  window.EnspEnhancements = {
    handleError,
    safeAsync,
    showLoading,
    hideLoading,
    withLoading,
    showConfirmDialog,
    showProjectSwitchDialog,
    toastEnhanced,
    showShortcutsPanel,
    hideShortcutsPanel,
    showProgress,
    updateProgress,
    hideProgress,
    confirmBatchDelete
  };
}
