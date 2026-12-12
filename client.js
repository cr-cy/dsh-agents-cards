/**
 * dsh-agents-cards — browser half (v4).
 *
 * A native center-column page (sidebar row + `main` seat), not a settings
 * dialog: that is what gives the list room for a search box, a facet bar,
 * collapsible directory groups and row-level actions.
 */
window.__ModuleLoader__.load({
  id: 'dsh-agents-cards',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } = React

    const BASE = '/-/agents-cards'
    /** Set by the mounted panel so api() can surface "原文已备份" everywhere. */
    let notifyBackup = null
    /** Mirrors settings.confirm; a switch turned off skips that dialog. */
    const DEFAULT_CONFIRMS = { adopt: true, disable: true, overwrite: true, backups: true }
    let confirmPrefs = { ...DEFAULT_CONFIRMS }
    function askConfirm(kind, message) {
      if (confirmPrefs[kind] === false) return true
      return window.confirm(message)
    }
    const PANEL_ID = 'agents-cards'
    const STYLE_ID = 'dsh-agents-cards-styles'
    const PATH_KEY = 'dsh-agents-cards:path'
    const DEPTH_KEY = 'dsh-agents-cards:depth'
    const AUTO_KEY = 'dsh-agents-cards:autoscan'
    const PREFS_KEY = 'dsh-agents-cards:view'
    const DRAFTS_KEY = 'dsh-agents-cards:drafts'
    const EDITING_KEY = 'dsh-agents-cards:editing'

    const zh = (navigator.language || '').toLowerCase().startsWith('zh')
    const L = {
      entry: zh ? '指令卡' : 'Instruction cards',
      title: zh ? '指令卡' : 'Instruction cards',
      subtitle: zh ? '一张卡片就是一份 AGENTS.md；每个指令文件同时只放一张' : 'One card is one AGENTS.md; each instruction file holds one card at a time',
      tabCards: zh ? '卡片管理' : 'Cards',
      tabPlaces: zh ? '工作区管理' : 'Workspaces',
      tabHealth: zh ? '体检' : 'Health',
      tabSettings: zh ? '设置' : 'Settings',
      newCard: zh ? '新建卡片' : 'New card',
      searchCards: zh ? '搜索名称、描述或标签' : 'Search name, description or tag',
      searchPlaces: zh ? '过滤路径' : 'Filter paths',
      empty: zh ? '还没有卡片' : 'No cards yet',
      emptyHint: zh ? '新建一张，或到「工作区管理」把已有的 AGENTS.md 收编进来。' : 'Create one, or adopt an existing AGENTS.md under Workspaces.',
      emptyFiltered: zh ? '没有匹配的卡片' : 'No matching cards',
      name: zh ? '名称' : 'Name',
      description: zh ? '描述（可选）' : 'Description (optional)',
      tags: zh ? '标签（逗号分隔）' : 'Tags (comma separated)',
      body: zh ? '正文（Markdown，整份文件内容）' : 'Body (Markdown, the whole file)',
      save: zh ? '保存' : 'Save',
      cancel: zh ? '取消' : 'Cancel',
      remove: zh ? '删除' : 'Delete',
      duplicate: zh ? '复制' : 'Duplicate',
      back: zh ? '返回' : 'Back',
      pickWorkspace: zh ? '选择工作区' : 'Pick a workspace',
      searchWorkspaces: zh ? '搜索工作区名称或路径' : 'Search workspace name or path',
      noWorkspaceMatch: zh ? '没有匹配的工作区' : 'No matching workspace',
      workspacesCount: zh ? '个工作区' : 'workspaces',
      unregistered: zh ? '未登记' : 'unregistered',
      emptyLocation: zh ? '空' : 'empty',
      foreign: zh ? '外来内容' : 'hand-written',
      bound: zh ? '已绑定' : 'bound',
      diverged: zh ? '已改动' : 'changed',
      missingCard: zh ? '卡片缺失' : 'card missing',
      overwrite: zh ? '覆盖' : 'Overwrite',
      saveAsCard: zh ? '另存为卡' : 'Save as card',
      bind: zh ? '启用' : 'Bind',
      unbind: zh ? '停用' : 'Unbind',
      adopt: zh ? '收编' : 'Adopt',
      pick: zh ? '选择卡片' : 'Pick a card',
      global: zh ? '全局' : 'global',
      project: zh ? '项目' : 'project',
      dir: zh ? '目录' : 'dir',
      scan: zh ? '扫描' : 'Scan',
      scanning: zh ? '扫描中…' : 'Scanning…',
      autoScan: zh ? '自动扫描' : 'Auto scan',
      depth: zh ? '深度' : 'Depth',
      scanHint: zh ? '未扫描' : 'not scanned',
      truncated: zh ? '目录数达到上限，结果可能不完整' : 'Directory budget reached; results may be incomplete',
      dirsScanned: zh ? '个目录' : 'dirs',
      scannedDirs: zh ? '共扫描了' : 'scanned',
      maxDepthReached: zh ? '最大深度' : 'max depth',
      foundPlaces: zh ? '发现' : 'found',
      nestedNote: zh ? '子目录文件只在 agent 用到该目录时进入上下文' : 'Nested files load only when that directory is used',
      note: zh ? '新建的文件要新开会话才稳定生效' : 'A newly created file needs a new session to be sure',
      loading: zh ? '载入中…' : 'Loading…',
      noWorkspace: zh ? '先选择一个工作区' : 'Pick a workspace first',
      failed: zh ? '请求失败' : 'Request failed',
      unbindWarn: zh ? '停用：删除这个指令文件并解除绑定（原文进备份，位置保留）' : 'Disable: deletes this instruction file and drops the binding (a backup is kept, the row stays)',
      deleteFile: zh ? '删除文件' : 'Delete file',
      confirmDeleteFile: zh ? '删除这个文件？原文会先备份。' : 'Delete this file? Its bytes are backed up first.',
      merge: zh ? '合并' : 'Merge',
      mergeTitle: zh ? '合并重复卡' : 'Merge duplicate cards',
      mergeHint: zh ? '选择保留的主卡；其余卡片的绑定会重指到它，然后删除。' : 'Choose the card to keep; bindings move to it and the rest are deleted.',
      showRemoved: zh ? '显示已移除' : 'Show removed',
      confirmMerge: zh ? '把这些内容相同的卡片合并到第一张？绑定会重指到第一张，其余卡片删除。' : 'Merge these identical cards into the first one? Bindings move to it and the rest are deleted.',
      deleteEmpty: zh ? '删除空文件' : 'Delete empty file',
      pinned: zh ? '已移除，仍在列表' : 'Removed, still listed',
      unpin: zh ? '从列表移除' : 'Remove from list',
      foreignDoc: zh ? '（存在未登记文档）' : '(unregistered document)',
      dragHint: zh ? '拖动排序' : 'Drag to reorder',
      allTags: zh ? '全部' : 'All',
      resizeHint: zh ? '拖动调整列表宽度' : 'Drag to resize',
      importCards: zh ? '导入卡片' : 'Import cards',
      manageCards: zh ? '管理（批量操作）' : 'Manage (bulk actions)',
      bodySearch: zh ? '含正文' : 'Include body',
      tagAction: zh ? '标签' : 'Tags',
      tagAdd: zh ? '添加' : 'Add',
      tagRemove: zh ? '移除' : 'Remove',
      tagPlaceholder: zh ? '标签，逗号分隔' : 'Tags, comma separated',
      apply: zh ? '应用' : 'Apply',
      tagNeeded: zh ? '先填写标签' : 'Enter a tag first',
      confirmBatchDelete: (count) => (zh
        ? `删除选中的 ${count} 张卡片？绑定它们的文件会一起删除（原文先备份）。`
        : `Delete ${count} selected cards? Files bound to them are deleted too (their bytes are backed up first).`),
      batchDeleted: (count) => (zh ? `已删除 ${count} 张卡片` : `Deleted ${count} cards`),
      batchTagged: (count) => (zh ? `已更新 ${count} 张卡片的标签` : `Tags updated on ${count} cards`),
      exportSelected: zh ? '导出所选' : 'Export selected',
      exportDone: zh ? '已导出' : 'exported',
      exportCard: zh ? '导出这张卡片' : 'Export this card',
      importDone: zh ? '已导入' : 'imported',
      skipped: zh ? '跳过' : 'skipped',
      confirmDeleteEmpty: zh ? '删除这个空的指令文件？它仍会进入上下文。' : 'Delete this empty instruction file? It still enters the context.',
      healthClean: zh ? '没有发现问题' : 'No issues found',
      healthCleanHint: zh ? '卡片、绑定和备份都正常。随时可以重新检查。' : 'Cards, bindings and backups all look fine. Re-check any time.',
      adoptedFrom: zh ? '收编自' : 'Adopted from',
      healthRunning: zh ? '检查中…' : 'Checking…',
      refresh: zh ? '重新检查' : 'Re-check',
      resetDefault: zh ? '恢复默认' : 'Reset',
      dataSection: zh ? '数据' : 'Data',
      dataUnavailable: zh ? '数据接口不可用：重启 DSH 后可用。' : 'Storage API unavailable until DSH restarts.',
      dataRoot: zh ? '数据目录' : 'Data directory',
      scanSection: zh ? '扫描' : 'Scanning',
      backupSection: zh ? '备份' : 'Backups',
      viewSection: zh ? '视图' : 'View',
      promptSection: zh ? '提示' : 'Prompts',
      promptHint: zh ? '关掉的确认不再弹出；「原文已备份」那类提示始终显示。' : 'A switched-off confirmation stops asking; backup notices always show.',
      promptAdopt: zh ? '收编外来内容前确认' : 'Confirm before adopting hand-written content',
      promptDisable: zh ? '停用或删除指令文件前确认' : 'Confirm before disabling or deleting an instruction file',
      promptOverwrite: zh ? '覆盖已改动的文件前确认' : 'Confirm before overwriting an edited file',
      promptBackups: zh ? '还原或删除备份前确认' : 'Confirm before restoring or deleting backups',
      promptReset: zh ? '全部开启' : 'Turn all on',
      maxDirs: zh ? '扫描目录上限' : 'Scan directory budget',
      maxDirsHint: zh ? '一次扫描最多进入多少个目录；超出会标记为截断。' : 'Directories visited per scan; beyond this the result is marked truncated.',
      keepBackups: zh ? '每个文件保留备份数' : 'Backups kept per file',
      keepBackupsHint: zh ? '只保留不同内容的最多这么多份。' : 'At most this many distinct snapshots per file.',
      settingsHint: zh ? '参数保存在插件目录，对所有工作区生效' : 'Stored in the plugin directory; applies to every workspace',
      ignore: zh ? '额外忽略的目录名（一行一个）' : 'Extra ignored directory names (one per line)',
      saved: zh ? '已保存' : 'Saved',
      clear: zh ? '清除' : 'Clear',
      statusLabel: zh ? '状态' : 'Status',
      all: zh ? '全部' : 'All',
      counts: zh ? '个位置' : 'locations',
      selectFirst: zh ? '在左侧选择一张卡片查看详情' : 'Select a card on the left',
      unsaved: zh ? '未保存' : 'unsaved',
      sectionAgents: zh ? '~/.agents' : '~/.agents',
      sectionDsh: zh ? '~/.dsh' : '~/.dsh',
      sectionProject: zh ? '项目根' : 'Project root',
      sectionEmpty: zh ? '这里没有指令文件' : 'No instruction file here',
      cardsLabel: zh ? '卡片' : 'cards',
      legacyBackups: zh ? '旧备份（无清单）' : 'legacy backups',
      purgeLegacy: zh ? '清理旧备份' : 'Purge legacy',
      confirmPurge: zh ? '删除所有没有清单的旧备份？无法还原。' : 'Delete every backup without a manifest entry? This cannot be undone.',
      confirmDeleteBackup: zh ? '删除这份备份？' : 'Delete this backup?',
      removeConfirm: zh ? '确认删除' : 'Confirm delete',
      removeHint: zh ? '再点一次确认；绑定的文件会被清空（原文有备份）' : 'Click again to confirm; bound files are cleared (a backup is kept)',
      removeHintPlain: zh ? '再点一次确认删除' : 'Click again to confirm',
      matched: zh ? '匹配' : 'matched',
      totalCards: zh ? '共' : 'of',
      preview: zh ? '预览' : 'Preview',
      close: zh ? '关闭' : 'Close',
      selectAll: zh ? '全选' : 'Select all',
      clearSelection: zh ? '取消全选' : 'Clear selection',
      selectBackup: zh ? '选择这份备份' : 'Select this backup',
      deleteSelected: zh ? '批量删除' : 'Delete selected',
      confirmDeleteSelected: zh ? '删除选中的备份？' : 'Delete the selected backups?',
      truncatedPreview: zh ? '仅显示前 256 KiB' : 'first 256 KiB only',
      confirmAdopt: zh ? '这个位置有外来内容，会先把它收编为一张卡片，再用所选卡片替换。继续？' : 'This location has hand-written content. It will be adopted as a card first, then replaced. Continue?',
      confirmUnbind: zh ? '停用会删除这个指令文件（原文先备份，位置行保留）。继续？' : 'Disabling deletes this instruction file (its bytes are backed up first, the row stays). Continue?',
      backupNotice: (count) => {
        if (zh) return count === 1 ? '原文已备份，可在「设置 · 数据」查看' : `已备份 ${count} 个文件，可在「设置 · 数据」查看`
        return count === 1 ? 'Original backed up (see Settings · Data)' : `${count} files backed up (see Settings · Data)`
      },
      autoAdopted: zh ? '已把原内容收编为卡片' : 'Adopted the previous content as a card',
      removeBinding: zh ? '移除绑定' : 'Remove binding',
      openCard: zh ? '打开卡片' : 'Open card',
      backups: zh ? '备份' : 'Backups',
      restore: zh ? '还原' : 'Restore',
      noBackups: zh ? '还没有备份' : 'No backups yet',
      done: zh ? '已完成' : 'Done',
      confirmOverwrite: zh ? '用卡片内容覆盖这个文件？当前内容会先备份。' : 'Overwrite this file with the card? The current bytes are backed up first.',
      confirmDiverged: zh ? '这个文件在绑定后被改过。当前内容会先备份，然后覆盖并绑定到所选卡片。继续？' : 'This file changed after it was bound. Its current bytes are backed up, then it is overwritten and bound to the chosen card. Continue?',
      confirmRestore: zh ? '还原这个备份？当前内容会先备份。' : 'Restore this backup? The current bytes are backed up first.',
      crashed: zh ? '页面出错了' : 'This page crashed',
      retry: zh ? '重试' : 'Retry',
      discard: zh ? '放弃修改' : 'Discard changes',
    }

    const CSS = `
.ac-view { height: 100%; min-height: 0; overflow: hidden; background: var(--dsw-alias-bg-module-platform, var(--dsw-alias-bg-layer-1, #ffffff)); }
.ac-panel { --ac-1: 4px; --ac-2: 8px; --ac-3: 12px; --ac-4: 16px; --ac-row: 44px; --ac-radius: 10px; display: flex; flex-direction: column; gap: var(--ac-3); height: 100%; min-height: 0; padding: 16px 20px 18px; color: var(--dsw-alias-label-primary); font-family: var(--dsw-font-family); }
.ac-iconbtn { display: inline-flex; align-items: center; justify-content: center; width: 28px; height: 28px; flex: none; padding: 0; color: var(--dsw-alias-label-secondary); background: 0 0; border: 0; border-radius: 7px; cursor: pointer; transition: background-color .12s ease, color .12s ease; }
.ac-iconbtn:hover:not(:disabled) { background: var(--dsw-alias-interactive-bg-hover); color: var(--dsw-alias-label-primary); }
.ac-iconbtn.is-danger { color: var(--dsw-alias-state-error-primary); }
.ac-iconbtn.is-danger:hover:not(:disabled) { background: color-mix(in srgb, var(--dsw-alias-state-error-primary) 12%, transparent); }
.ac-iconbtn:disabled { opacity: .4; cursor: default; }
.ac-merge-list { display: flex; flex-direction: column; gap: 8px; max-height: 280px; overflow-y: auto; padding: 4px 2px; }
.ac-merge-list .ac-switch { padding: 6px 8px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 8px; }
.ac-merge-list .ac-switch:has(input:checked) { border-color: var(--dsw-alias-state-business-primary); background: color-mix(in srgb, var(--dsw-alias-state-business-primary) 8%, transparent); }
.ac-head { display: flex; align-items: baseline; gap: 10px; flex: none; min-width: 0; }
.ac-head-icon { display: inline-flex; align-items: center; justify-content: center; width: 36px; height: 36px; border-radius: 10px; color: var(--dsw-alias-label-primary-foreground); background: var(--dsw-alias-brand-primary); flex: none; }
.ac-title { margin: 0; font-size: 18px; font-weight: 700; white-space: nowrap; }
.ac-sub { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--dsw-alias-label-tertiary); font-size: 11.5px; }
.ac-tabs { display: flex; gap: 2px; border-bottom: 1px solid var(--dsw-alias-border-l1); flex: none; }
.ac-tabs > button { border: 0; border-bottom: 2px solid transparent; border-radius: 6px 6px 0 0; background: 0 0; color: var(--dsw-alias-label-secondary); font: inherit; font-size: 13.5px; padding: 7px 14px; cursor: pointer; white-space: nowrap; }
.ac-tabs > button:hover { color: var(--dsw-alias-label-primary); background: var(--dsw-alias-interactive-bg-hover); }
.ac-tabs > button.is-on { color: var(--dsw-alias-label-primary); border-bottom-color: var(--dsw-alias-state-business-primary); font-weight: 600; }
.ac-body { display: flex; flex-direction: column; flex: 1; min-height: 0; gap: 10px; overflow: hidden; container-type: inline-size; }
.ac-split2 { display: grid; grid-template-columns: var(--ac-master, 380px) 8px minmax(0, 1fr); gap: 0; flex: 1; min-height: 0; overflow: visible; }
.ac-divider { position: relative; width: 8px; cursor: col-resize; border-radius: 4px; }
.ac-divider::before { content: ''; position: absolute; top: 0; bottom: 0; left: 3px; width: 1px; background: var(--dsw-alias-border-l1); }
.ac-divider:hover::before { background: var(--dsw-alias-state-business-primary); width: 2px; left: 3px; }
.ac-tagbar { display: flex; flex-wrap: wrap; gap: 6px; flex: none; padding: 2px 0; }
.ac-item.is-checked { background: color-mix(in srgb, var(--dsw-alias-state-business-primary) 10%, transparent); }
.ac-master { display: flex; flex-direction: column; gap: 8px; min-height: 0; padding-right: 10px; }
.ac-master .ac-list { border: 0; padding: 0; }
.ac-master .ac-item { padding: 8px; border-radius: 6px; cursor: pointer; }
.ac-item.is-selected { background: var(--dsw-alias-interactive-bg-active); }
.ac-empty-state { display: flex; flex-direction: column; align-items: center; gap: 7px; padding: 30px 20px; margin: 6px 2px; border: 1px dashed var(--dsw-alias-border-l2); border-radius: var(--ac-radius); background: var(--dsw-alias-bg-layer-2); text-align: center; }
.ac-empty-mark { display: inline-flex; align-items: center; justify-content: center; width: 32px; height: 32px; border-radius: 50%; color: var(--dsw-alias-state-success-primary); background: color-mix(in srgb, var(--dsw-alias-state-success-primary) 12%, transparent); }
.ac-empty-title { font-size: 13px; font-weight: 600; color: var(--dsw-alias-label-primary); }
.ac-empty-note { font-size: 12px; color: var(--dsw-alias-label-secondary); }
.ac-detail { min-height: 0; overflow-y: auto; padding-left: 2px; }
.ac-detail .ac-editor { max-width: none; }
.ac-back { display: none; }
@container (max-width: 820px) {
  .ac-split2 { grid-template-columns: minmax(0, 1fr); }
  .ac-divider { display: none; }
  .ac-split2[data-selected=true] .ac-master { display: none; }
  .ac-split2[data-selected=false] .ac-detail { display: none; }
  .ac-back { display: inline-flex; }
  .ac-master { padding-right: 0; border-right: 0; }
}
.ac-scroll { display: flex; flex-direction: column; flex: 1; min-height: 0; overflow-y: auto; gap: 10px; }
.ac-toolbar { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; flex: none; }
.ac-searchrow { display: flex; align-items: center; gap: 10px; flex: 1 0 100%; }
.ac-bodytoggle { flex: none; white-space: nowrap; }
.ac-tagmenuwrap { position: relative; display: inline-flex; }
.ac-tagpanel { display: flex; flex-direction: column; gap: 8px; margin-top: 8px; padding: 10px; border: 1px solid var(--dsw-alias-border-l2); border-radius: 10px; background: var(--dsw-alias-bg-layer-2); }
.ac-tagpanel-head { display: flex; align-items: center; gap: 6px; }
.ac-tagpanel .ac-input { width: 100%; }
.ac-tagpanel-actions { display: flex; justify-content: flex-end; gap: 8px; }
.ac-snippet { font-family: var(--dsw-font-family-code); font-size: 11.5px; }
.ac-snippet mark { padding: 0 1px; border-radius: 3px; color: inherit; background: color-mix(in srgb, var(--dsw-alias-state-warn-primary) 30%, transparent); }
.ac-spacer { flex: 1 1 auto; }
.ac-search { flex: 0 280px; min-width: 120px; height: 34px; padding: 0 12px; font-size: 13px; color: var(--dsw-alias-label-primary); background: var(--dsw-specific-input-major); border: 1px solid var(--dsw-alias-border-l2); border-radius: 8px; }
.ac-search::placeholder { color: var(--dsw-alias-label-tertiary); }
.ac-select, .ac-input, .ac-area { box-sizing: border-box; padding: 6px 8px; font: inherit; font-size: 12.5px; color: var(--dsw-alias-label-primary); background: var(--dsw-specific-input-major); border: 1px solid var(--dsw-alias-border-l2); border-radius: 8px; }
.ac-depth { box-sizing: border-box; width: 56px; padding: 6px 8px; text-align: left; font-variant-numeric: tabular-nums; }
.ac-area { min-height: 220px; resize: vertical; font-family: var(--dsw-font-family-code, ui-monospace, monospace); line-height: 1.6; }
.ac-ghost { height: 32px; padding: 0 14px; font-size: 12.5px; color: var(--dsw-alias-label-primary); background: 0 0; border: 1px solid var(--dsw-alias-border-l2); border-radius: 8px; cursor: pointer; white-space: nowrap; }
.ac-ghost:hover:not(:disabled) { background: var(--dsw-alias-interactive-bg-hover); }
.ac-ghost.is-on { color: var(--dsw-alias-state-business-primary); border-color: var(--dsw-alias-state-business-primary); }
.ac-ghost:disabled { opacity: .45; cursor: default; }
.ac-primary { height: 32px; padding: 0 14px; font-size: 12.5px; font-weight: 600; color: var(--dsw-alias-label-primary-foreground); background: var(--dsw-alias-button-primary-fill); border: 0; border-radius: 8px; cursor: pointer; white-space: nowrap; }
.ac-primary:hover:not(:disabled) { background: var(--dsw-alias-button-primary-hover); }
.ac-primary:disabled { opacity: .5; cursor: default; }
.ac-link { padding: 0 2px; font-size: 12px; color: var(--dsw-alias-state-business-primary); background: 0 0; border: 0; cursor: pointer; white-space: nowrap; }
.ac-link:hover:not(:disabled) { text-decoration: underline; }
.ac-link.is-danger { color: var(--dsw-alias-state-error-primary); }
.ac-link:disabled { opacity: .45; cursor: default; }
.ac-chip { display: inline-flex; align-items: center; gap: 5px; padding: 2px 9px; font-size: 11.5px; line-height: 1.7; color: var(--dsw-alias-label-secondary); background: 0 0; border: 1px solid var(--dsw-alias-border-l2); border-radius: 999px; cursor: pointer; white-space: nowrap; }
.ac-chip:hover { color: var(--dsw-alias-label-primary); background: var(--dsw-alias-interactive-bg-hover); }
.ac-chip.is-on { color: var(--dsw-alias-state-business-primary); border-color: var(--dsw-alias-state-business-primary); background: var(--dsw-alias-interactive-bg-hover); }
.ac-chip-n { font-size: 10.5px; color: var(--dsw-alias-label-tertiary); }
.ac-chip.is-on .ac-chip-n { color: inherit; }
.ac-facets { display: flex; flex-direction: column; gap: 6px; padding: 8px 10px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 8px; flex: none; }
.ac-facet-row { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
.ac-facet-label { min-width: 34px; font-size: 11px; font-weight: 600; color: var(--dsw-alias-label-secondary); }
.ac-list { flex: 1; min-height: 0; overflow-y: auto; border: 1px solid var(--dsw-alias-border-l1); border-radius: var(--ac-radius); padding: 10px 12px 12px; }
.ac-list.is-static { flex: none; min-height: auto; overflow: visible; border: 0; padding: 0; }
.ac-group-toggle { display: flex; align-items: center; gap: 6px; width: 100%; padding: 4px 2px; font-size: 13px; font-weight: 600; color: var(--dsw-alias-label-primary); background: 0 0; border: 0; border-radius: 6px; text-align: left; cursor: pointer; }
.ac-group-toggle:hover { background: var(--dsw-alias-interactive-bg-hover); }
.ac-caret { width: 6px; height: 6px; flex: none; border-bottom: 1.5px solid; border-right: 1.5px solid; transform: rotate(-45deg); transition: transform .15s; }
.ac-group-toggle[aria-expanded=true] .ac-caret { transform: rotate(45deg); }
.ac-group-dir { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; direction: ltr; font-family: var(--dsw-font-family-code); font-size: 12px; }
.ac-item { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; min-height: var(--ac-row); padding: 9px 8px; border-bottom: 1px solid var(--dsw-alias-border-l1); border-radius: 8px; }
.ac-item:last-child { border-bottom: none; }
.ac-item { transition: background-color .12s ease, box-shadow .12s ease; }
.ac-item-main { display: flex; flex-direction: column; gap: 3px; flex: 1; min-width: 220px; }
.ac-item-name { font-size: 13.5px; font-weight: 600; color: var(--dsw-alias-label-primary); }
.ac-item-desc { font-size: 12px; line-height: 1.5; color: var(--dsw-alias-label-secondary); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ac-item-path { font-size: 10px; font-family: var(--dsw-font-family-code); color: var(--dsw-alias-label-tertiary); word-break: break-all; }
.ac-item-meta { font-size: 11px; color: var(--dsw-alias-label-tertiary); }
.ac-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; margin-left: auto; }
.ac-row-actions { width: 320px; max-width: 100%; flex: none; flex-wrap: nowrap; }
.ac-row-select { flex: 1 1 auto; width: auto; min-width: 140px; height: 30px; }
.ac-badge { display: inline-block; padding: 1px 8px; font-size: 11px; line-height: 1.6; color: var(--dsw-alias-label-secondary); background: var(--dsw-alias-bg-layer-3); border: 1px solid var(--dsw-alias-border-l2); border-radius: 999px; white-space: nowrap; }
.ac-badge.is-global, .ac-badge.is-project { color: var(--dsw-alias-state-business-primary); background: color-mix(in srgb, var(--dsw-alias-state-business-primary) 11%, transparent); border-color: color-mix(in srgb, var(--dsw-alias-state-business-primary) 42%, transparent); }
.ac-badge.is-dir { color: var(--dsw-alias-label-secondary); background: var(--dsw-alias-bg-layer-3); border-color: var(--dsw-alias-border-l2); }
.ac-badge.is-on { color: var(--dsw-alias-state-business-primary); border-color: var(--dsw-alias-state-business-primary); }
.ac-badge.is-warn { color: var(--dsw-alias-state-warn-primary); border-color: var(--dsw-alias-state-warn-primary); }
.ac-state { display: inline-flex; align-items: center; gap: 5px; padding: 1px 8px 1px 6px; font-size: 11px; line-height: 1.7; color: var(--dsw-alias-label-secondary); background: var(--dsw-alias-bg-layer-3); border: 1px solid transparent; border-radius: 999px; white-space: nowrap; }
.ac-state::before { content: ''; width: 6px; height: 6px; flex: none; border-radius: 50%; background: currentColor; }
.ac-state.is-bound { color: var(--dsw-alias-state-success-primary); background: color-mix(in srgb, var(--dsw-alias-state-success-primary) 10%, transparent); border-color: color-mix(in srgb, var(--dsw-alias-state-success-primary) 30%, transparent); }
.ac-state.is-foreign { color: var(--dsw-alias-state-warn-primary); background: color-mix(in srgb, var(--dsw-alias-state-warn-primary) 12%, transparent); border-color: color-mix(in srgb, var(--dsw-alias-state-warn-primary) 32%, transparent); }
.ac-state.is-empty { color: var(--dsw-alias-label-tertiary); background: var(--dsw-alias-bg-layer-3); }
.ac-state.is-missing { color: var(--dsw-alias-state-error-primary); background: color-mix(in srgb, var(--dsw-alias-state-error-primary) 10%, transparent); border-color: color-mix(in srgb, var(--dsw-alias-state-error-primary) 30%, transparent); }
.ac-state-detail { margin-left: 2px; font-size: 11px; color: var(--dsw-alias-label-secondary); }
.ac-tag { padding: 0 5px; font-size: 10px; line-height: 16px; color: var(--dsw-alias-label-tertiary); background: var(--dsw-alias-bg-layer-3); border-radius: 4px; }
.ac-tags { display: flex; flex-wrap: wrap; gap: 4px; }
.ac-banner { padding: 8px 12px; font-size: 12.5px; line-height: 1.5; color: var(--dsw-alias-label-secondary); border: 1px solid var(--dsw-alias-border-l2); border-radius: 8px; overflow-wrap: anywhere; }
.ac-banner.is-error { color: var(--dsw-alias-state-error-primary); border-color: var(--dsw-alias-state-error-primary); }
.ac-banner.is-warn { color: var(--dsw-alias-state-warn-primary); border-color: var(--dsw-alias-state-warn-primary); }
.ac-empty { padding: 28px 12px; text-align: center; color: var(--dsw-alias-label-tertiary); font-size: 12.5px; }
.ac-empty-hint { margin-top: 6px; font-size: 11.5px; }
.ac-editor { display: flex; flex-direction: column; gap: 14px; max-width: 720px; }
.ac-field { display: flex; flex-direction: column; gap: 8px; }
.ac-field + .ac-field { margin-top: 10px; }
.ac-field > label { font-size: 12px; font-weight: 600; color: var(--dsw-alias-label-secondary); }
.ac-meta { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
.ac-meta-chip { font-size: 11px; line-height: 18px; padding: 0 7px; border-radius: 999px; background: var(--dsw-alias-bg-layer-3); color: var(--dsw-alias-label-secondary); white-space: nowrap; }
.ac-note { font-size: 11.5px; line-height: 1.7; color: var(--dsw-alias-label-tertiary); }
.ac-section { border: 1px solid var(--dsw-alias-border-l1); border-radius: var(--ac-radius); padding: 14px 16px 16px; background: var(--dsw-alias-bg-layer-2); }
.ac-section + .ac-section { margin-top: 12px; }
.ac-section-body { max-height: 340px; overflow-y: auto; margin-top: 4px; }
.ac-field-head { display: flex; align-items: baseline; justify-content: flex-start; gap: 8px; }
.ac-data { display: flex; flex-direction: column; gap: 8px; padding: 2px 0 6px; }
.ac-data-row { display: flex; align-items: baseline; gap: 10px; font-size: 11.5px; }
.ac-data-label { flex: none; width: 86px; color: var(--dsw-alias-label-tertiary); }
.ac-data-value { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; direction: ltr; font-family: var(--dsw-font-family-code); color: var(--dsw-alias-label-secondary); }
.ac-bound-list { display: flex; flex-direction: column; gap: 2px; }
.ac-bound-row { font-family: var(--dsw-font-family-code); font-size: 10.5px; color: var(--dsw-alias-label-secondary); word-break: break-all; }
.ac-overlay { position: fixed; inset: 0; z-index: 1000; display: flex; align-items: center; justify-content: center; padding: 24px; background: var(--dsw-alias-bg-mask-1, rgba(15, 18, 25, .5)); backdrop-filter: blur(6px); }
.ac-modal { display: flex; flex-direction: column; gap: 10px; width: min(720px, 94vw); max-height: min(84vh, 100% - 32px); padding: 16px 18px; border: 1px solid var(--dsw-alias-border-l2); border-radius: 14px; background: var(--dsw-alias-bg-base, #fff); box-shadow: var(--dsw-shadow-lv3, 0 16px 48px rgba(0, 0, 0, .28)); overflow: hidden; }
.ac-modal-head { display: flex; align-items: baseline; gap: 10px; }
.ac-modal-title { font-size: 15px; font-weight: 700; white-space: nowrap; }
.ac-modal-path { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; direction: ltr; font-family: var(--dsw-font-family-code); font-size: 11px; color: var(--dsw-alias-label-tertiary); }
.ac-modal-pre { flex: 1; min-height: 0; overflow: auto; margin: 0; padding: 10px 12px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 8px; background: var(--dsw-alias-bg-layer-2); font-family: var(--dsw-font-family-code); font-size: 12px; line-height: 1.6; white-space: pre-wrap; word-break: break-word; }
.ac-modal-actions { display: flex; justify-content: flex-end; gap: 8px; }
.ac-check { width: 14px; height: 14px; margin: 2px 0 0; accent-color: var(--dsw-alias-state-business-primary); flex: none; }
.ac-toggle { position: relative; width: 38px; height: 22px; flex: none; padding: 0; border: 0; border-radius: 999px; background: var(--dsw-alias-bg-layer-3); box-shadow: inset 0 0 0 1px var(--dsw-alias-border-l2); cursor: pointer; transition: background-color .18s ease, box-shadow .18s ease; }
.ac-toggle.is-on { background: var(--dsw-alias-state-business-primary); box-shadow: none; }
.ac-toggle:hover:not(:disabled) { box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--dsw-alias-label-tertiary) 45%, transparent); }
.ac-toggle.is-on:hover:not(:disabled) { box-shadow: 0 0 0 3px color-mix(in srgb, var(--dsw-alias-state-business-primary) 16%, transparent); }
.ac-toggle:disabled { opacity: .4; cursor: default; }
.ac-toggle-thumb { position: absolute; top: 2px; left: 2px; width: 18px; height: 18px; border-radius: 50%; background: #fff; box-shadow: 0 1px 2px rgba(0, 0, 0, .22); transition: transform .18s cubic-bezier(.2, .8, .3, 1); }
.ac-toggle.is-on .ac-toggle-thumb { transform: translateX(16px); }
.ac-item[draggable=true] { cursor: grab; }
.ac-item.is-dragging { opacity: .5; box-shadow: 0 6px 18px rgba(0, 0, 0, .12); }
@keyframes ac-fade { from { opacity: 0 } to { opacity: 1 } }
@keyframes ac-rise { from { opacity: 0; transform: translateY(8px) scale(.985) } to { opacity: 1; transform: none } }
.ac-overlay { animation: ac-fade .14s ease both; }
.ac-modal { animation: ac-rise .18s cubic-bezier(.2, .8, .3, 1) both; }
.ac-banner { animation: ac-fade .18s ease both; }
.ac-tabs > button { transition: color .12s ease, background-color .12s ease, border-color .12s ease; }
.ac-primary:active:not(:disabled), .ac-ghost:active:not(:disabled), .ac-iconbtn:active:not(:disabled) { transform: translateY(1px); }
.ac-iconbtn { transition: background-color .12s ease, color .12s ease, transform .08s ease; }
@media (prefers-reduced-motion: reduce) {
  .ac-overlay, .ac-modal, .ac-banner { animation: none; }
  .ac-item, .ac-primary, .ac-ghost, .ac-iconbtn, .ac-toggle, .ac-toggle-thumb, .ac-tabs > button { transition: none; }
}
.ac-drag-handle { flex: none; width: 24px; height: 28px; display: inline-flex; align-items: center; justify-content: center; margin: 0 -4px; color: var(--dsw-alias-label-tertiary); cursor: grab; user-select: none; font-size: 13px; line-height: 1; letter-spacing: -1px; opacity: 0; transition: opacity .12s ease; }
.ac-item:hover .ac-drag-handle, .ac-item.is-selected .ac-drag-handle { opacity: 1; }
.ac-row-trailing { display: flex; align-items: center; justify-content: flex-start; gap: 2px; flex: none; }
.ac-section-head { display: flex; align-items: center; gap: 8px; padding: 2px 0 8px; margin-bottom: 14px; border-bottom: 1px solid var(--dsw-alias-border-l1); }
.ac-section-title { font-size: 13.5px; font-weight: 700; color: var(--dsw-alias-label-primary); white-space: nowrap; }
.ac-section-path { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; direction: ltr; font-family: var(--dsw-font-family-code); font-size: 10.5px; color: var(--dsw-alias-label-tertiary); }
.ac-tree-branch { border-left: 1px solid var(--dsw-alias-border-l1); margin-left: 6px; padding-left: 6px; }
.ac-issue { display: flex; flex-direction: column; gap: 6px; padding: 10px 12px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 8px; }
.ac-issue + .ac-issue { margin-top: 4px; }
.ac-issue-path { font-size: 10.5px; font-family: var(--dsw-font-family-code); color: var(--dsw-alias-label-tertiary); word-break: break-all; }
.ac-switch { display: inline-flex; align-items: center; gap: 6px; font-size: 12px; color: var(--dsw-alias-label-secondary); cursor: pointer; }
.ac-switch input[type="checkbox"] { width: 14px; height: 14px; margin: 0; accent-color: var(--dsw-alias-state-business-primary); }
.ac-picker { position: relative; display: flex; align-items: center; gap: 8px; flex: 0 1 460px; min-width: 260px; }
.ac-picker-btn { display: flex; align-items: center; gap: 8px; width: 100%; height: 32px; padding: 0 10px; font: inherit; font-size: 13px; color: var(--dsw-alias-label-primary); background: var(--dsw-specific-input-major); border: 1px solid var(--dsw-alias-border-l2); border-radius: 8px; cursor: pointer; text-align: left; }
.ac-picker-btn:hover { border-color: var(--dsw-alias-label-tertiary); }
.ac-picker-value { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ac-picker-btn .ac-caret { transform: rotate(45deg); }
.ac-picker-btn[aria-expanded=true] .ac-caret { transform: rotate(225deg); }
.ac-backdrop { position: fixed; inset: 0; z-index: 40; }
.ac-menu { position: absolute; top: 38px; left: 0; z-index: 41; display: flex; flex-direction: column; gap: 8px; width: min(560px, 92vw); max-height: 340px; padding: 10px; background: var(--dsw-alias-bg-overlay, var(--dsw-alias-bg-layer-1, #fff)); border: 1px solid var(--dsw-alias-border-l2); border-radius: 10px; box-shadow: 0 14px 44px rgba(0, 0, 0, .18); }
.ac-menu-list { display: flex; flex-direction: column; gap: 2px; overflow-y: auto; min-height: 0; }
.ac-menu-item { display: flex; flex-direction: column; gap: 2px; padding: 7px 9px; text-align: left; font: inherit; color: inherit; background: 0 0; border: 0; border-radius: 6px; cursor: pointer; }
.ac-menu-item:hover { background: var(--dsw-alias-interactive-bg-hover); }
.ac-menu-item.is-on { background: var(--dsw-alias-interactive-bg-active); }
.ac-menu-title { font-size: 13px; font-weight: 600; }
.ac-menu-path { font-size: 11px; font-family: var(--dsw-font-family-code); color: var(--dsw-alias-label-tertiary); word-break: break-all; }
`

    function ensureStyles() {
      let el = document.getElementById(STYLE_ID)
      if (el) return el
      el = document.createElement('style')
      el.id = STYLE_ID
      el.textContent = CSS
      document.head.appendChild(el)
      return el
    }

    function loadPrefs() {
      try {
        const raw = JSON.parse(window.localStorage.getItem(PREFS_KEY) || '{}')
        return {
          tab: typeof raw.tab === 'string' ? raw.tab : 'cards',
          status: typeof raw.status === 'string' ? raw.status : 'all',
          collapsed: Array.isArray(raw.collapsed) ? raw.collapsed : [],
          showRemoved: raw.showRemoved !== false,
        }
      } catch {
        return { tab: 'cards', status: 'all', collapsed: [], showRemoved: true }
      }
    }

    function loadDrafts() {
      try {
        const raw = JSON.parse(window.sessionStorage.getItem(DRAFTS_KEY) || '{}')
        return raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {}
      } catch {
        return {}
      }
    }

    function saveDrafts(drafts) {
      try {
        window.sessionStorage.setItem(DRAFTS_KEY, JSON.stringify(drafts))
      } catch {
        /* storage may be refused or full; drafts then live in memory only */
      }
    }

    function savePrefs(prefs) {
      try {
        window.localStorage.setItem(PREFS_KEY, JSON.stringify(prefs))
      } catch {
        /* storage may be refused; the panel still works */
      }
    }

    function downloadText(filename, text, mime) {
      const blob = new Blob([text], { type: `${mime || 'text/markdown'};charset=utf-8` })
      const url = URL.createObjectURL(blob)
      const anchor = document.createElement('a')
      anchor.href = url
      anchor.download = filename
      anchor.rel = 'noopener'
      document.body.appendChild(anchor)
      anchor.click()
      anchor.remove()
      window.setTimeout(() => URL.revokeObjectURL(url), 1000)
    }

    async function api(path, init) {
      const response = await fetch(`${BASE}${path}`, {
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        ...init,
      })
      let payload = null
      try {
        payload = await response.json()
      } catch {
        throw new Error(`${L.failed} (HTTP ${response.status})`)
      }
      if (!payload || payload.ok !== true) {
        const failure = new Error(payload?.error || `${L.failed} (HTTP ${response.status})`)
        failure.status = response.status
        failure.payload = payload
        throw failure
      }
      // The host counts the snapshots it wrote for this request; say so instead
      // of backing up silently.
      if (payload.backedUp > 0 && typeof notifyBackup === 'function') notifyBackup(payload.backedUp)
      return payload
    }

    function formatBytes(value) {
      const bytes = Number(value) || 0
      return bytes < 1024 ? `${bytes} B` : `${(bytes / 1024).toFixed(1)} KiB`
    }

    /** "Adopted from C:\a\b\AGENTS.md" → the path, so rows can show a short tail. */
    function sourceFromDescription(description) {
      const text = typeof description === 'string' ? description.trim() : ''
      const match = /^Adopted from (.+)$/i.exec(text)
      return match ? match[1].trim() : null
    }

    function shortPath(value) {
      const text = String(value || '')
      const sep = text.includes('\\') ? '\\' : '/'
      const parts = text.split(/[\\/]+/).filter(Boolean)
      return parts.length <= 2 ? text : `${parts[parts.length - 2]}${sep}${parts[parts.length - 1]}`
    }

    function normalizeState(payload) {
      const cards = (payload.cards || []).map((card) => ({
        ...card,
        name: card.name || card.title || card.id,
        description: card.description || '',
        tags: Array.isArray(card.tags) ? card.tags : Array.isArray(card.labels) ? card.labels : [],
        size: Number.isFinite(card.size) ? card.size : 0,
      }))
      return { ...payload, cards, locations: payload.locations || [] }
    }

    function normalizeCards(list) {
      return (list || []).map((card) => ({
        ...card,
        name: card.name || card.title || card.id,
        description: card.description || '',
        tags: Array.isArray(card.tags) ? card.tags : Array.isArray(card.labels) ? card.labels : [],
        size: Number.isFinite(card.size) ? card.size : 0,
        boundCount: Number.isFinite(card.boundCount) ? card.boundCount : 0,
      }))
    }

    function groupByDirectory(entries) {
      const groups = new Map()
      for (const entry of entries) {
        const key = entry.dir || entry.file
        if (!groups.has(key)) groups.set(key, [])
        groups.get(key).push(entry)
      }
      return [...groups.entries()]
        .map(([dir, list]) => ({
          dir,
          entries: list,
          bound: list.filter((entry) => entry.cardId !== null).length,
        }))
        .sort((left, right) => left.dir.toLowerCase().localeCompare(right.dir.toLowerCase()))
    }

    function CardEditor({ draft, dirty, boundFiles, onChange, onClose, onSaved, onDeleted, onDuplicated, onExport, onDiscard }) {
      const [busy, setBusy] = useState(false)
      const [error, setError] = useState(null)
      const [confirmDelete, setConfirmDelete] = useState(false)
      const cardId = draft?.cardId
      const bound = Array.isArray(boundFiles) ? boundFiles : []

      const save = async (event) => {
        if (event) event.preventDefault()
        if (busy || !draft) return
        setBusy(true)
        setError(null)
        try {
          const payload = await api('/card', {
            method: 'POST',
            body: JSON.stringify({ card: { id: cardId, name: draft.name, description: draft.description, tags: draft.tags, body: draft.body } }),
          })
          onSaved({ card: payload.card, body: draft.body })
        } catch (cause) {
          setError(cause.message)
        } finally {
          setBusy(false)
        }
      }

      const remove = async () => {
        if (!cardId) return
        if (!confirmDelete) {
          setConfirmDelete(true)
          return
        }
        setBusy(true)
        setError(null)
        try {
          await api('/card/delete', { method: 'POST', body: JSON.stringify({ id: cardId }) })
          onDeleted(cardId)
        } catch (cause) {
          setError(cause.message)
        } finally {
          setBusy(false)
        }
      }

      const duplicate = async () => {
        if (!cardId) return
        setBusy(true)
        setError(null)
        try {
          const payload = await api('/card/duplicate', { method: 'POST', body: JSON.stringify({ id: cardId }) })
          onDuplicated(payload.card)
        } catch (cause) {
          setError(cause.message)
        } finally {
          setBusy(false)
        }
      }

      if (!draft) return h('div', { className: 'ac-empty' }, L.loading)

      // Ctrl/⌘+S saves; plain Enter stays a newline everywhere.
      const onEditorKeyDown = (event) => {
        if (!(event.ctrlKey || event.metaKey) || event.altKey) return
        if (event.key.toLowerCase() !== 's') return
        event.preventDefault()
        if (dirty && !busy && draft.name.trim() !== '') save()
      }

      return h(
        'div',
        { className: 'ac-editor', onKeyDown: onEditorKeyDown },
        h(
          'div',
          { className: 'ac-actions' },
          h('button', { type: 'button', className: 'ac-link ac-back', onClick: onClose }, `← ${L.back}`),
          h('span', { className: 'ac-item-meta' }, cardId ? draft.name : L.newCard),
          dirty ? h('span', { className: 'ac-badge is-warn' }, L.unsaved) : null,
          dirty ? h('button', { type: 'button', className: 'ac-link', onClick: onDiscard }, L.discard) : null,
        ),
        error ? h('div', { className: 'ac-banner is-error' }, error) : null,
        h('div', { className: 'ac-field' }, h('label', null, L.name), h('input', {
          className: 'ac-input',
          value: draft.name,
          onChange: (event) => onChange({ name: event.target.value }),
        })),
        h('div', { className: 'ac-field' }, h('label', null, L.description), h('input', {
          className: 'ac-input',
          value: draft.description,
          onChange: (event) => onChange({ description: event.target.value }),
        })),
        h('div', { className: 'ac-field' }, h('label', null, L.tags), h('input', {
          className: 'ac-input',
          value: draft.tags,
          onChange: (event) => onChange({ tags: event.target.value }),
          placeholder: 'git, review',
        })),
        h('div', { className: 'ac-field' }, h('label', null, L.body), h('textarea', {
          className: 'ac-area',
          value: draft.body,
          onChange: (event) => onChange({ body: event.target.value }),
        })),
        bound.length > 0
          ? h(
              'div',
              { className: 'ac-field' },
              h('label', null, `${L.bound} (${bound.length})`),
              h('div', { className: 'ac-bound-list' }, bound.map((file) => h('div', { className: 'ac-bound-row', key: file, title: file }, file))),
            )
          : null,
        h(
          'div',
          { className: 'ac-actions' },
          h('button', { type: 'button', className: 'ac-primary', disabled: busy || !dirty || draft.name.trim() === '', onClick: save }, L.save),
          cardId ? h('button', { type: 'button', className: 'ac-ghost', disabled: busy, onClick: duplicate }, L.duplicate) : null,
          cardId ? h(ActionIcon, { name: 'upload', label: L.exportCard, disabled: busy, onClick: () => onExport(cardId) }) : null,
          cardId ? h('button', { type: 'button', className: 'ac-link is-danger', disabled: busy, onClick: remove }, confirmDelete ? L.removeConfirm : L.remove) : null,
          confirmDelete ? h('span', { className: 'ac-note' }, bound.length > 0 ? L.removeHint : L.removeHintPlain) : null,
          h('span', { className: 'ac-spacer' }),
          h('button', { type: 'button', className: 'ac-ghost', disabled: busy, onClick: onClose }, L.cancel),
        ),
      )
    }

    const ICON_PATHS = {
      adopt: 'M8 2.5v6.5M5 6l3 3 3-3M3.5 12.5h9',
      saveAsCard: 'M3 3.5h10v9H3zM6 3.5v9M3 8h3',
      overwrite: 'M3 8a5 5 0 1 1 1.6 3.7M3 4v4h4',
      trash: 'M3 5h10M6 5V3.2h4V5M4.8 5l.7 8h5l.7-8',
      unpin: 'M4.5 4.5l7 7M11.5 4.5l-7 7',
      restore: 'M4 7h6.2a2.8 2.8 0 0 1 0 5.6H7M4 7l3-3M4 7l3 3',
      preview: 'M1.8 8S4.7 4 8 4s6.2 4 6.2 4S11.3 12 8 12 1.8 8 1.8 8Z M9.3 8a1.3 1.3 0 1 1-2.6 0 1.3 1.3 0 0 1 2.6 0Z',
      merge: 'M8 2.2l5 2.4L8 7 3 4.6 8 2.2ZM3 8l5 2.4L13 8M3 11l5 2.4L13 11',
      open: 'M5.5 10.5l5-5M6.5 5.5h4v4',
      close: 'M4.5 4.5l7 7M11.5 4.5l-7 7',
      linkOff: 'M6.4 4.2 4.8 5.8a2.9 2.9 0 0 0 4.1 4.1l.8-.8M9.6 11.8l1.6-1.6a2.9 2.9 0 0 0-4.1-4.1l-.8.8M3 3l10 10',
      manage: 'M8 9.75012C8.9665 9.75012 9.75 8.96662 9.75 8.00012C9.75 7.03362 8.9665 6.25012 8 6.25012C7.0335 6.25012 6.25 7.03362 6.25 8.00012C6.25 8.96662 7.0335 9.75012 8 9.75012Z M13.0107 7.79377C12.9505 7.89401 12.9205 7.94413 12.9205 7.99951C12.9205 8.0549 12.9505 8.10502 13.0106 8.20528L13.9849 9.83006C14.045 9.93029 14.0751 9.9804 14.0751 10.0358C14.0751 10.0911 14.045 10.1413 13.9849 10.2415L13.0037 11.8777C12.9468 11.9726 12.9184 12.0201 12.8725 12.0461C12.8267 12.072 12.7713 12.072 12.6607 12.072H10.6704C10.5598 12.072 10.5045 12.072 10.4586 12.098C10.4128 12.1239 10.3843 12.1714 10.3274 12.2662L9.33825 13.9142C9.28133 14.009 9.25287 14.0564 9.20703 14.0823C9.16118 14.1083 9.10588 14.1083 8.99529 14.1083H7.00486C6.89426 14.1083 6.83896 14.1083 6.79312 14.0823C6.74727 14.0564 6.71881 14.009 6.6619 13.9142L5.67273 12.2662C5.61581 12.1714 5.58735 12.1239 5.54151 12.098C5.49566 12.072 5.44036 12.072 5.32977 12.072H3.33945C3.2288 12.072 3.17347 12.072 3.12761 12.0461C3.08176 12.0201 3.0533 11.9726 2.9964 11.8777L2.0152 10.2415C1.9551 10.1413 1.92505 10.0911 1.92505 10.0358C1.92505 9.9804 1.9551 9.93029 2.0152 9.83006L2.98951 8.20528C3.04963 8.10502 3.07969 8.0549 3.07969 7.99951C3.07968 7.94413 3.04961 7.89401 2.98946 7.79377L2.01529 6.17011C1.95514 6.06987 1.92507 6.01975 1.92507 5.96437C1.92506 5.90899 1.95512 5.85886 2.01524 5.7586L2.9964 4.1224C3.0533 4.0275 3.08176 3.98005 3.12761 3.95408C3.17347 3.92811 3.2288 3.92811 3.33945 3.92811H5.32977C5.44036 3.92811 5.49566 3.92811 5.54151 3.90216C5.58735 3.87621 5.61581 3.82879 5.67273 3.73397L6.6619 2.08599C6.71881 1.99116 6.74727 1.94375 6.79312 1.9178C6.83896 1.89185 6.89426 1.89185 7.00486 1.89185H8.99529C9.10588 1.89185 9.16118 1.89185 9.20703 1.9178C9.25287 1.94375 9.28133 1.99116 9.33825 2.08599L10.3274 3.73397C10.3843 3.82879 10.4128 3.87621 10.4586 3.90216C10.5045 3.92811 10.5598 3.92811 10.6704 3.92811H12.6607C12.7713 3.92811 12.8267 3.92811 12.8725 3.95408C12.9184 3.98005 12.9468 4.0275 13.0037 4.1224L13.9849 5.7586C14.045 5.85886 14.0751 5.90899 14.0751 5.96437C14.0751 6.01975 14.045 6.06987 13.9849 6.17011L13.0107 7.79377Z',
      tag: 'M3 3.2h4.6l5.2 5.2-4.6 4.6-5.2-5.2V3.2ZM5.5 5.5h.01',
      check: 'M3.4 8.3l3 3L12.6 4.7',
      // Import uses the same "arrow into the tray" glyph as 收编 (adopt); export
      // is its mirror — arrow floating above the same base line.
      download: 'M8 2.5v6.5M5 6l3 3 3-3M3.5 12.5h9',
      upload: 'M8 9V2.5M5 5.5l3-3 3 3M3.5 12.5h9',
    }

    const ACTION_ICONS = {
      overwrite: 'overwrite',
      saveAsCard: 'saveAsCard',
      removeBinding: 'linkOff',
      merge: 'merge',
      deleteEmpty: 'trash',
      openCard: 'open',
    }

    function Icon({ name, size = 15, style, strokeWidth = 1.5, linejoin = 'round' }) {
      return h(
        'svg',
        {
          width: size,
          height: size,
          viewBox: '0 0 16 16',
          fill: 'none',
          stroke: 'currentColor',
          strokeWidth,
          strokeLinecap: 'round',
          strokeLinejoin: linejoin,
          'aria-hidden': true,
          style,
        },
        h('path', { d: ICON_PATHS[name] || ICON_PATHS.close }),
      )
    }

    function ActionIcon({ name, label, onClick, disabled, danger, size = 15, offsetY = 0, strokeWidth, linejoin }) {
      return h(
        'button',
        {
          type: 'button',
          className: `ac-iconbtn${danger ? ' is-danger' : ''}`,
          title: label,
          'aria-label': label,
          disabled,
          onClick,
        },
        h(Icon, { name, size, strokeWidth, linejoin, style: offsetY ? { transform: `translateY(${offsetY}px)` } : undefined }),
      )
    }

    function LocationItem({ entry, state, busy, onAction }) {
      const [cardId, setCardId] = useState('')
      const bound = entry.cardId !== null && entry.cardName !== null
      const level = entry.kind === 'global' ? L.global : entry.level === 'project' ? L.project : L.dir
      const levelKey = entry.kind === 'global' ? 'global' : entry.level === 'project' ? 'project' : 'dir'
      const stateKey = bound ? 'bound' : entry.unresolvedCard ? 'missing' : entry.foreign ? 'foreign' : entry.pinned ? 'pinned' : 'empty'
      const stateLabel = bound
        ? L.bound
        : entry.pinned
          ? L.pinned
          : entry.unresolvedCard
            ? L.missingCard
            : entry.foreign
              ? L.foreign
              : L.emptyLocation
      return h(
        'div',
        { className: 'ac-item' },
        h('span', { className: `ac-badge is-${levelKey}` }, level),
        h(
          'div',
          { className: 'ac-item-main' },
          h('div', { className: 'ac-item-path', title: entry.file }, entry.file),
          h(
            'div',
            { className: 'ac-meta' },
            h('span', { className: `ac-state is-${stateKey}` }, stateLabel),
            bound ? h('span', { className: 'ac-state-detail', title: entry.cardName }, entry.cardName) : null,
            entry.exists ? h('span', { className: 'ac-meta-chip' }, formatBytes(entry.bytes)) : null,
            entry.diverged ? h('span', { className: 'ac-meta-chip is-warn' }, L.diverged) : null,
          ),
        ),
        h(
          'div',
          { className: 'ac-actions ac-row-actions' },
          h(
            'button',
            {
              type: 'button',
              role: 'switch',
              'aria-checked': bound,
              'aria-label': bound ? L.unbind : L.bind,
              title: bound ? L.unbindWarn : L.bind,
              className: `ac-toggle${bound ? ' is-on' : ''}`,
              disabled: busy || (!bound && !(cardId !== '' ? cardId : entry.cardId)),
              onClick: () => {
                if (bound) onAction('unbind', entry)
                else {
                  const chosen = cardId !== '' ? cardId : entry.cardId
                  if (chosen) onAction('bind', entry, chosen)
                }
              },
            },
            h('span', { className: 'ac-toggle-thumb', 'aria-hidden': true }),
          ),
          h(
            'select',
            {
              className: 'ac-select ac-row-select',
              value: cardId !== '' ? cardId : (entry.cardId || ''),
              onChange: (event) => {
                const next = event.target.value
                setCardId(next)
                if (bound && next !== '' && next !== entry.cardId) onAction('bind', entry, next)
              },
            },
            h('option', { value: '' }, entry.foreign ? L.foreignDoc : L.pick),
            state.cards.map((card) => h('option', { key: card.id, value: card.id }, card.name)),
          ),
          h(
            'div',
            { className: 'ac-row-trailing' },
            entry.foreign || entry.diverged
              ? h(ActionIcon, {
                  name: entry.diverged ? 'saveAsCard' : 'adopt',
                  label: entry.diverged ? L.saveAsCard : L.adopt,
                  disabled: busy,
                  onClick: () => onAction('adopt', entry),
                })
              : null,
            entry.diverged
              ? h(ActionIcon, {
                  name: 'overwrite',
                  label: L.overwrite,
                  disabled: busy,
                  onClick: () => onAction('bind', entry, entry.cardId, true),
                })
              : null,
            entry.pinned
              ? h(ActionIcon, { name: 'unpin', label: L.unpin, disabled: busy, onClick: () => onAction('unpin', entry) })
              : entry.exists
                ? h(ActionIcon, { name: 'trash', label: L.deleteFile, danger: true, disabled: busy, onClick: () => onAction('deleteLocation', entry) })
                : null,
          ),
        ),
      )
    }

    function Health({ onOpenCard, onMutated }) {
      const [report, setReport] = useState(null)
      const [backups, setBackups] = useState([])
      const [orphans, setOrphans] = useState({ orphans: [], totalBytes: 0 })
      const [busy, setBusy] = useState(false)
      const [error, setError] = useState(null)
      const [note, setNote] = useState(null)
      const [backupsOpen, setBackupsOpen] = useState(false)
      const [selected, setSelected] = useState(() => new Set())
      const [preview, setPreview] = useState(null)
      const [merge, setMerge] = useState(null)

      const run = useCallback(async () => {
        setBusy(true)
        setError(null)
        try {
          const diagnostics = await api('/diagnose')
          setReport(diagnostics)
        } catch (cause) {
          setError(cause.message)
        }
        const [list, orphanList] = await Promise.all([
          api('/backups').catch(() => ({ backups: [] })),
          api('/backup/orphans').catch(() => ({ orphans: [], totalBytes: 0 })),
        ])
        setBackups(list.backups || [])
        setOrphans({ orphans: orphanList.orphans || [], totalBytes: orphanList.totalBytes || 0 })
        setSelected((previous) => {
          const ids = new Set(previous)
          const alive = new Set((list.backups || []).map((entry) => entry.id))
          for (const id of ids) if (!alive.has(id)) ids.delete(id)
          return ids
        })
        setBusy(false)
      }, [])

      useEffect(() => {
        run()
      }, [run])

      useEffect(() => {
        if (!preview) return undefined
        const onKeyDown = (event) => {
          if (event.key === 'Escape') setPreview(null)
        }
        window.addEventListener('keydown', onKeyDown)
        return () => window.removeEventListener('keydown', onKeyDown)
      }, [preview])

      const act = async (path, payload, confirmText, kind = null) => {
        if (confirmText && !askConfirm(kind, confirmText)) return
        setBusy(true)
        setError(null)
        setNote(null)
        try {
          await api(path, { method: 'POST', body: JSON.stringify(payload) })
          setNote(L.done)
          await run()
          if (onMutated) onMutated()
        } catch (cause) {
          setError(cause.message)
          setBusy(false)
        }
      }

      const toggleSelected = (id) => {
        setSelected((previous) => {
          const next = new Set(previous)
          if (next.has(id)) next.delete(id)
          else next.add(id)
          return next
        })
      }

      const showPreview = async (entry) => {
        setBusy(true)
        setError(null)
        try {
          const payload = await api(`/backup/read?id=${encodeURIComponent(entry.id)}`)
          setPreview(payload)
        } catch (cause) {
          setError(cause.message)
        } finally {
          setBusy(false)
        }
      }

      const actionsFor = (issue) => {
        const items = []
        if (issue.kind === 'diverged') {
          items.push(['overwrite', () => act('/binding/overwrite', { file: issue.file }, L.confirmOverwrite, 'overwrite')])
          items.push(['saveAsCard', () => act('/binding/adopt', { file: issue.file })])
          items.push(['removeBinding', () => act('/binding/remove', { file: issue.file })])
        } else if (issue.kind === 'missing-file' || issue.kind === 'unresolved-card') {
          items.push(['removeBinding', () => act('/binding/remove', { file: issue.file })])
        }
        if (issue.kind === 'empty-file') {
          items.push(['deleteEmpty', () => act('/empty-file/delete', { file: issue.file }, L.confirmDeleteEmpty, 'disable')])
        }
        if (Array.isArray(issue.cardIds) && issue.cardIds.length > 1) {
          items.push(['merge', () => setMerge({
            ids: issue.cardIds,
            names: Array.isArray(issue.names) ? issue.names : [],
            primary: issue.cardIds[0],
          })])
        }
        if (issue.cardId && onOpenCard) items.push(['openCard', () => onOpenCard(issue.cardId)])
        return items
      }

      if (!report) return h('div', { className: 'ac-empty' }, busy ? L.healthRunning : L.healthClean)
      const { issues = [], stats = {} } = report
      const allSelected = backups.length > 0 && selected.size === backups.length

      const previewModal = preview
        ? h(
            'div',
            {
              className: 'ac-overlay',
              onMouseDown: (event) => {
                if (event.target === event.currentTarget) setPreview(null)
              },
            },
            h(
              'div',
              { className: 'ac-modal', role: 'dialog', 'aria-modal': 'true', 'aria-label': L.preview },
              h(
                'div',
                { className: 'ac-modal-head' },
                h('span', { className: 'ac-modal-title' }, L.preview),
                h('span', { className: 'ac-modal-path', title: preview.file }, preview.file),
                h('button', { type: 'button', className: 'ac-link', onClick: () => setPreview(null) }, L.close),
              ),
              h('div', { className: 'ac-meta' },
                h('span', { className: 'ac-meta-chip' }, new Date(preview.at).toLocaleString()),
                h('span', { className: 'ac-meta-chip' }, formatBytes(preview.size)),
                preview.truncated ? h('span', { className: 'ac-meta-chip' }, L.truncatedPreview) : null),
              h('pre', { className: 'ac-modal-pre' }, preview.text),
              h(
                'div',
                { className: 'ac-modal-actions' },
                h('button', { type: 'button', className: 'ac-ghost', onClick: () => setPreview(null) }, L.close),
                h('button', {
                  type: 'button',
                  className: 'ac-primary',
                  disabled: busy,
                  onClick: () => {
                    const id = preview.id
                    setPreview(null)
                    act('/restore', { id }, L.confirmRestore, 'backups')
                  },
                }, L.restore),
              ),
            ),
          )
        : null

      const mergeModal = merge
        ? h(
            'div',
            {
              className: 'ac-overlay',
              onMouseDown: (event) => {
                if (event.target === event.currentTarget) setMerge(null)
              },
            },
            h(
              'div',
              { className: 'ac-modal', role: 'dialog', 'aria-modal': 'true', 'aria-label': L.mergeTitle },
              h(
                'div',
                { className: 'ac-modal-head' },
                h('span', { className: 'ac-modal-title' }, L.mergeTitle),
                h('span', { className: 'ac-spacer' }),
                h('button', { type: 'button', className: 'ac-link', onClick: () => setMerge(null) }, L.close),
              ),
              h('div', { className: 'ac-note' }, L.mergeHint),
              h(
                'div',
                { className: 'ac-merge-list' },
                merge.ids.map((id, index) =>
                  h(
                    'label',
                    { key: id, className: 'ac-switch' },
                    h('input', {
                      type: 'radio',
                      name: 'merge-primary',
                      checked: merge.primary === id,
                      onChange: () => setMerge({ ...merge, primary: id }),
                    }),
                    h('span', null, merge.names[index] || id),
                  ),
                ),
              ),
              h(
                'div',
                { className: 'ac-modal-actions' },
                h('button', { type: 'button', className: 'ac-ghost', onClick: () => setMerge(null) }, L.cancel),
                h('button', {
                  type: 'button',
                  className: 'ac-primary',
                  disabled: busy,
                  onClick: () => {
                    const chosen = merge
                    setMerge(null)
                    act('/card/merge', {
                      primaryId: chosen.primary,
                      others: chosen.ids.filter((id) => id !== chosen.primary),
                    }, L.confirmMerge)
                  },
                }, L.merge),
              ),
            ),
          )
        : null

      const modal = preview ? previewModal : (merge ? mergeModal : null)


      return h(
        React.Fragment,
        null,
        h(
          'div',
          { className: 'ac-body' },
          error ? h('div', { className: 'ac-banner is-error' }, error) : null,
          h(
            'div',
            { className: 'ac-toolbar' },
            h('span', { className: 'ac-meta' },
              h('span', { className: 'ac-meta-chip' }, `${L.cardsLabel} ${stats.cards ?? 0}`),
              h('span', { className: 'ac-meta-chip' }, `${L.bound} ${stats.bindings ?? 0}`),
              h('span', { className: 'ac-meta-chip' }, `${L.backups} ${stats.backups?.count ?? 0}`),
              h('span', { className: 'ac-meta-chip' }, formatBytes(stats.backups?.bytes ?? 0)),
            ),
            h('span', { className: 'ac-spacer' }),
            note ? h('span', { className: 'ac-note' }, note) : null,
            h('button', { type: 'button', className: 'ac-ghost', disabled: busy, onClick: run }, busy ? L.healthRunning : L.refresh),
          ),
          h(
            'div',
            { className: 'ac-scroll' },
            issues.length === 0
              ? h('div', { className: 'ac-empty-state' },
                  h('div', { className: 'ac-empty-mark' }, h(Icon, { name: 'check', size: 18 })),
                  h('div', { className: 'ac-empty-title' }, L.healthClean),
                  h('div', { className: 'ac-empty-note' }, L.healthCleanHint))
              : h(
                  'div',
                  { className: 'ac-list is-static' },
                  issues.map((issue, index) =>
                    h(
                      'div',
                      { className: 'ac-issue', key: `${issue.kind}-${index}` },
                      h('div', null, issue.message),
                      issue.file ? h('div', { className: 'ac-issue-path' }, issue.file) : null,
                      h(
                        'div',
                        { className: 'ac-actions', style: { marginTop: 4 } },
                        actionsFor(issue).map(([label, handler]) =>
                          h(ActionIcon, {
                            key: label,
                            name: ACTION_ICONS[label] || 'open',
                            label: label === 'overwrite' ? L.overwrite
                              : label === 'saveAsCard' ? L.saveAsCard
                                : label === 'removeBinding' ? L.removeBinding
                                  : label === 'merge' ? L.merge
                                    : label === 'deleteEmpty' ? L.deleteEmpty
                                      : L.openCard,
                            disabled: busy,
                            danger: label === 'removeBinding' || label === 'deleteEmpty',
                            onClick: handler,
                          }),
                        ),
                      ),
                    ),
                  ),
                ),
            h(
              'div',
              { className: 'ac-section' },
              h(
                'div',
                { className: 'ac-section-head' },
                h(
                  'button',
                  {
                    type: 'button',
                    className: 'ac-group-toggle',
                    style: { flex: '0 1 auto' },
                    'aria-expanded': backupsOpen,
                    onClick: () => setBackupsOpen((open) => !open),
                  },
                  h('span', { className: 'ac-caret', 'aria-hidden': true }),
                  h('span', { className: 'ac-section-title' }, L.backups),
                  h('span', { className: 'ac-meta-chip' }, `${backups.length}`),
                ),
                orphans.orphans.length > 0
                  ? h('span', { className: 'ac-badge is-warn' }, `${L.legacyBackups} ${orphans.orphans.length}`)
                  : null,
                h('span', { className: 'ac-spacer' }),
                orphans.orphans.length > 0
                  ? h('button', {
                      type: 'button',
                      className: 'ac-link',
                      disabled: busy,
                      onClick: () => act('/backup/orphans/purge', {}, L.confirmPurge, 'backups'),
                    }, `${L.purgeLegacy} (${formatBytes(orphans.totalBytes)})`)
                  : null,
              ),
              backupsOpen
                ? h(
                    'div',
                    { className: 'ac-section-body' },
                    h(
                      'div',
                      { className: 'ac-toolbar', style: { paddingBottom: 6 } },
                      h('button', {
                        type: 'button',
                        className: 'ac-link',
                        disabled: busy || backups.length === 0,
                        onClick: () => setSelected(allSelected ? new Set() : new Set(backups.map((entry) => entry.id))),
                      }, allSelected ? L.clearSelection : L.selectAll),
                      selected.size > 0
                        ? h('button', {
                            type: 'button',
                            className: 'ac-link is-danger',
                            disabled: busy,
                            onClick: () => act('/backup/delete-many', { ids: [...selected] }, `${L.confirmDeleteSelected} (${selected.size})`, 'backups'),
                          }, `${L.deleteSelected} (${selected.size})`)
                        : null,
                    ),
                    backups.length === 0
                      ? h('div', { className: 'ac-note' }, L.noBackups)
                      : backups.map((entry) =>
                          h(
                            'div',
                            { className: 'ac-item', key: entry.id },
                            h('input', {
                              type: 'checkbox',
                              className: 'ac-check',
                              checked: selected.has(entry.id),
                              onChange: () => toggleSelected(entry.id),
                              'aria-label': L.selectBackup,
                            }),
                            h(
                              'div',
                              { className: 'ac-item-main' },
                              h('div', { className: 'ac-item-path', title: entry.file }, entry.file),
                              h('div', { className: 'ac-meta' },
                                h('span', { className: 'ac-meta-chip' }, new Date(entry.at).toLocaleString()),
                                h('span', { className: 'ac-meta-chip' }, formatBytes(entry.size))),
                            ),
                            h(
                              'div',
                              { className: 'ac-actions' },
                              h(ActionIcon, { name: 'preview', label: L.preview, disabled: busy, onClick: () => showPreview(entry) }),
                              h(ActionIcon, {
                                name: 'restore',
                                label: L.restore,
                                disabled: busy,
                                onClick: () => act('/restore', { id: entry.id }, L.confirmRestore, 'backups'),
                              }),
                              h(ActionIcon, {
                                name: 'trash',
                                label: L.remove,
                                danger: true,
                                disabled: busy,
                                onClick: () => act('/backup/delete', { id: entry.id }, L.confirmDeleteBackup, 'backups'),
                              }),
                            ),
                          ),
                        ),
                  )
                : null,
            ),
          ),
        ),
        modal,
      )
    }

    function SettingsPanel({ settings, onSaved }) {
      const DEFAULTS = { depth: 6, maxDirs: 2000, keepBackups: 20 }
      const [depth, setDepth] = useState(settings?.depth ?? DEFAULTS.depth)
      const [maxDirs, setMaxDirs] = useState(settings?.maxDirs ?? DEFAULTS.maxDirs)
      const [keepBackups, setKeepBackups] = useState(settings?.keepBackups ?? DEFAULTS.keepBackups)
      const [ignore, setIgnore] = useState((settings?.ignore || []).join('\n'))
      const [showRemoved, setShowRemoved] = useState(settings?.view?.showRemoved !== false)
      const [confirms, setConfirms] = useState({ ...DEFAULT_CONFIRMS, ...(settings?.confirm || {}) })
      const [storage, setStorage] = useState(null)
      const [busy, setBusy] = useState(false)
      const [error, setError] = useState(null)
      const [saved, setSaved] = useState(false)
      const [note, setNote] = useState(null)

      const loadStorage = useCallback(async () => {
        try {
          setStorage(await api('/storage'))
        } catch {
          setStorage({ unavailable: true })
        }
      }, [])

      useEffect(() => {
        loadStorage()
      }, [loadStorage])

      const save = async () => {
        setBusy(true)
        setError(null)
        setSaved(false)
        try {
          const payload = await api('/settings', {
            method: 'POST',
            body: JSON.stringify({
              settings: {
                depth: Math.max(0, Math.min(12, Number(depth) || 0)),
                maxDirs: Math.max(200, Math.min(10000, Number(maxDirs) || 2000)),
                keepBackups: Math.max(5, Math.min(100, Number(keepBackups) || 20)),
                ignore: ignore.split(/\r?\n/).map((line) => line.trim()).filter(Boolean),
                view: { showRemoved },
                confirm: confirms,
              },
            }),
          })
          setSaved(true)
          if (onSaved) onSaved(payload.settings)
        } catch (cause) {
          setError(cause.message)
        } finally {
          setBusy(false)
        }
      }

      const purgeOrphans = async () => {
        if (!askConfirm('backups', L.confirmPurge)) return
        setBusy(true)
        setError(null)
        setNote(null)
        try {
          await api('/backup/orphans/purge', { method: 'POST', body: '{}' })
          setNote(L.done)
          await loadStorage()
        } catch (cause) {
          setError(cause.message)
        } finally {
          setBusy(false)
        }
      }

      const numberField = (label, value, setValue, min, max, step, hint, fallback, width) =>
        h(
          'div',
          { className: 'ac-field' },
          h(
            'div',
            { className: 'ac-field-head' },
            h('label', null, label),
            Number(value) !== fallback
              ? h('button', {
                  type: 'button',
                  className: 'ac-link',
                  onClick: () => setValue(fallback),
                }, L.resetDefault)
              : null,
          ),
          h('input', {
            className: 'ac-input',
            type: 'number',
            min,
            max,
            step,
            style: { width },
            value,
            onChange: (event) => setValue(event.target.value),
          }),
          hint ? h('span', { className: 'ac-note' }, hint) : null,
        )

      const confirmRow = (key, label) =>
        h('label', { className: 'ac-switch' },
          h('input', {
            type: 'checkbox',
            checked: confirms[key] !== false,
            onChange: (event) => setConfirms((previous) => ({ ...previous, [key]: event.target.checked })),
          }),
          h('span', null, label),
        )

      const dataRow = (label, value, extra) =>
        h(
          'div',
          { className: 'ac-data-row' },
          h('span', { className: 'ac-data-label' }, label),
          h('span', { className: 'ac-data-value', title: value }, value),
          extra || null,
        )

      return h(
        'div',
        { className: 'ac-scroll' },
        h('div', { className: 'ac-editor' },
          h('div', { className: 'ac-note' }, L.settingsHint),
          error ? h('div', { className: 'ac-banner is-error' }, error) : null,

          h('div', { className: 'ac-section' },
            h('div', { className: 'ac-section-head' }, h('span', { className: 'ac-section-title' }, L.dataSection)),
            storage && storage.unavailable
              ? h('div', { className: 'ac-note' }, L.dataUnavailable)
              : storage
              ? h('div', { className: 'ac-data' },
                  dataRow(L.dataRoot, storage.rootDir),
                  dataRow(L.cardsLabel, `${storage.cards} · ${formatBytes(storage.libraryBytes)}`),
                  dataRow(L.backups, `${storage.backups.count} · ${formatBytes(storage.backups.bytes)}`),
                  storage.orphans.count > 0
                    ? dataRow(
                        L.legacyBackups,
                        `${storage.orphans.count} · ${formatBytes(storage.orphans.bytes)}`,
                        h('button', { type: 'button', className: 'ac-link is-danger', disabled: busy, onClick: purgeOrphans }, L.purgeLegacy),
                      )
                    : null,
                )
              : h('div', { className: 'ac-note' }, L.loading),
            note ? h('div', { className: 'ac-note' }, note) : null,
          ),

          h('div', { className: 'ac-section' },
            h('div', { className: 'ac-section-head' }, h('span', { className: 'ac-section-title' }, L.scanSection)),
            numberField(L.depth, depth, setDepth, 0, 12, 1, null, DEFAULTS.depth, 90),
            numberField(L.maxDirs, maxDirs, setMaxDirs, 200, 10000, 100, L.maxDirsHint, DEFAULTS.maxDirs, 140),
            h('div', { className: 'ac-field' }, h('label', null, L.ignore), h('textarea', { className: 'ac-area', style: { minHeight: 110 }, value: ignore, onChange: (event) => setIgnore(event.target.value) })),
          ),

          h('div', { className: 'ac-section' },
            h('div', { className: 'ac-section-head' }, h('span', { className: 'ac-section-title' }, L.backupSection)),
            numberField(L.keepBackups, keepBackups, setKeepBackups, 5, 100, 5, L.keepBackupsHint, DEFAULTS.keepBackups, 120),
          ),

          h('div', { className: 'ac-section' },
            h('div', { className: 'ac-section-head' }, h('span', { className: 'ac-section-title' }, L.viewSection)),
            h('label', { className: 'ac-switch' },
              h('input', {
                type: 'checkbox',
                checked: showRemoved,
                onChange: (event) => setShowRemoved(event.target.checked),
              }),
              h('span', null, L.showRemoved),
            ),

          ),

          h('div', { className: 'ac-section' },
            h('div', { className: 'ac-section-head' },
              h('span', { className: 'ac-section-title' }, L.promptSection),
              Object.values(confirms).some((value) => value === false)
                ? h('button', {
                    type: 'button',
                    className: 'ac-link',
                    onClick: () => setConfirms({ ...DEFAULT_CONFIRMS }),
                  }, L.promptReset)
                : null,
            ),
            h('div', { className: 'ac-field' },
              confirmRow('adopt', L.promptAdopt),
              confirmRow('disable', L.promptDisable),
              confirmRow('overwrite', L.promptOverwrite),
              confirmRow('backups', L.promptBackups),
            ),
            h('span', { className: 'ac-note' }, L.promptHint),
          ),

          h('div', { className: 'ac-actions' },
            h('button', { type: 'button', className: 'ac-primary', disabled: busy, onClick: save }, L.save),
            saved ? h('span', { className: 'ac-note' }, L.saved) : null,
          ),
        ),
      )
    }

    function treeFromEntries(entries, rootDir) {
      const sep = rootDir.includes('\\') ? '\\' : '/'
      const root = { name: rootDir, dir: rootDir, files: [], children: [] }
      const index = new Map([[rootDir.toLowerCase(), root]])
      const ensure = (dir) => {
        const key = dir.toLowerCase()
        if (index.has(key)) return index.get(key)
        const cutAt = dir.lastIndexOf(sep)
        const parentDir = cutAt > 0 ? dir.slice(0, cutAt) : rootDir
        const parent = ensure(parentDir)
        const node = { name: dir.slice(cutAt + 1), dir, files: [], children: [] }
        parent.children.push(node)
        index.set(key, node)
        return node
      }
      for (const entry of entries) {
        ensure(entry.dir).files.push(entry)
      }
      const sortNode = (node) => {
        node.children.sort((left, right) => left.name.localeCompare(right.name))
        node.children.forEach(sortNode)
      }
      sortNode(root)
      return root
    }

    function subtreeCount(node) {
      return node.files.length + node.children.reduce((total, child) => total + subtreeCount(child), 0)
    }

    function subtreeBound(node) {
      return node.files.filter((entry) => entry.cardId !== null).length
        + node.children.reduce((total, child) => total + subtreeBound(child), 0)
    }

    function TreeNodes({ node, depth, collapsed, onToggle, state, busy, onAction }) {
      const expanded = !collapsed.has(node.dir)
      return h(
        'div',
        { className: depth === 0 ? undefined : 'ac-tree-branch' },
        depth === 0
          ? null
          : h(
              'button',
              {
                type: 'button',
                className: 'ac-group-toggle',
                'aria-expanded': expanded,
                onClick: () => onToggle(node.dir),
              },
              h('span', { className: 'ac-caret', 'aria-hidden': true }),
              h('span', { className: 'ac-group-dir', title: node.dir }, node.name),
              h('span', { className: 'ac-meta' },
                h('span', { className: 'ac-meta-chip' }, `${subtreeCount(node)} ${L.counts}`),
                h('span', { className: 'ac-meta-chip' }, `${subtreeBound(node)} ${L.bound}`),
              ),
            ),
        expanded
          ? h(
              'div',
              { style: { marginLeft: depth === 0 ? 0 : 14 } },
              node.files.map((entry) => h(LocationItem, { key: entry.file, entry, state, busy, onAction })),
              node.children.map((child) =>
                h(TreeNodes, { key: child.dir, node: child, depth: depth + 1, collapsed, onToggle, state, busy, onAction })),
            )
          : null,
      )
    }

    function LocationSection({ title, hint, entries, tree, collapsed, onToggle, state, busy, onAction }) {
      const bound = entries.filter((entry) => entry.cardId !== null).length
      return h(
        'section',
        { className: 'ac-section' },
        h(
          'div',
          { className: 'ac-section-head' },
          h('span', { className: 'ac-section-title' }, title),
          h('span', { className: 'ac-section-path', title: hint }, hint),
          h('span', { className: 'ac-meta' },
            h('span', { className: 'ac-meta-chip' }, `${entries.length} ${L.counts}`),
            h('span', { className: 'ac-meta-chip' }, `${bound} ${L.bound}`),
          ),
        ),
        entries.length === 0
          ? h('div', { className: 'ac-note', style: { padding: '4px 0 6px' } }, L.sectionEmpty)
          : tree
            ? h(TreeNodes, { node: tree, depth: 0, collapsed, onToggle, state, busy, onAction })
            : h('div', null, entries.map((entry) => h(LocationItem, { key: entry.file, entry, state, busy, onAction }))),
      )
    }

    function WorkspacePicker({ entries, value, onPick }) {
      const [open, setOpen] = useState(false)
      const [query, setQuery] = useState('')
      const current = entries.find((item) => (item.id || item.path) === value)
      const needle = query.trim().toLowerCase()
      const filtered = needle === ''
        ? entries
        : entries.filter((item) => item.title.toLowerCase().includes(needle) || item.path.toLowerCase().includes(needle))
      return h(
        'div',
        { className: 'ac-picker' },
        h(
          'button',
          { type: 'button', className: 'ac-picker-btn', 'aria-expanded': open, onClick: () => setOpen((previous) => !previous) },
          h('span', { className: 'ac-picker-value' }, current ? current.title : L.pickWorkspace),
          h('span', { className: 'ac-caret', 'aria-hidden': true }),
        ),
        open
          ? h(
              React.Fragment,
              null,
              h('div', { className: 'ac-backdrop', onClick: () => setOpen(false) }),
              h(
                'div',
                { className: 'ac-menu', role: 'listbox' },
                h('input', {
                  className: 'ac-search',
                  style: { flex: '1 1 auto', width: '100%' },
                  autoFocus: true,
                  placeholder: L.searchWorkspaces,
                  value: query,
                  onChange: (event) => setQuery(event.target.value),
                  onKeyDown: (event) => {
                    if (event.key === 'Escape') setOpen(false)
                  },
                }),
                h(
                  'div',
                  { className: 'ac-menu-list' },
                  filtered.length === 0
                    ? h('div', { className: 'ac-empty' }, L.noWorkspaceMatch)
                    : filtered.map((item) => {
                        const key = item.id || item.path
                        const active = key === value
                        return h(
                          'button',
                          {
                            key,
                            type: 'button',
                            role: 'option',
                            'aria-selected': active,
                            className: `ac-menu-item${active ? ' is-on' : ''}`,
                            onClick: () => {
                              setOpen(false)
                              onPick(key)
                            },
                          },
                          h('span', { className: 'ac-menu-title' }, item.title),
                          h('span', { className: 'ac-menu-path' }, item.path),
                          item.source === 'session' ? h('span', { className: 'ac-badge' }, L.unregistered) : null,
                        )
                      }),
                ),
              ),
            )
          : null,
      )
    }

    function Page() {
      const initialPrefs = useRef(loadPrefs())
      const [workspaceRef, setWorkspaceRef] = useState(() => window.localStorage.getItem(PATH_KEY) || '')
      const [entries, setEntries] = useState([])
      const [cards, setCards] = useState([])
      const [state, setState] = useState(null)
      const [error, setError] = useState(null)
      const [tab, setTab] = useState(initialPrefs.current.tab)
      const [editingKey, setEditingKey] = useState(() => window.sessionStorage.getItem(EDITING_KEY) || null)
      const [drafts, setDrafts] = useState(loadDrafts)
      const [busy, setBusy] = useState(false)
      const [scan, setScan] = useState(null)
      const [scanning, setScanning] = useState(false)
      const [settings, setSettings] = useState({ depth: 6, ignore: [] })
      const [depth, setDepth] = useState(() => {
        const raw = window.localStorage.getItem(DEPTH_KEY)
        const stored = raw === null ? Number.NaN : Number(raw)
        return Number.isFinite(stored) && stored >= 0 && stored <= 12 ? stored : 6
      })
      const [autoScan, setAutoScan] = useState(() => window.localStorage.getItem(AUTO_KEY) === '1')
      const [query, setQuery] = useState('')
      const [status, setStatus] = useState(initialPrefs.current.status)
      const [collapsed, setCollapsed] = useState(() => new Set(initialPrefs.current.collapsed))
      const [notice, setNotice] = useState(null)
      const [dragId, setDragId] = useState(null)
      const rowRefs = useRef(new Map())
      const detailRef = useRef(null)
      // Card id whose body is being fetched right now; the editor must survive
      // the render that happens before its draft exists.
      const openingRef = useRef(null)
      const flipRects = useRef(null)
      const [showRemoved, setShowRemoved] = useState(initialPrefs.current.showRemoved)
      const [importing, setImporting] = useState(false)
      const [exportMode, setExportMode] = useState(false)
      const [exportSelected, setExportSelected] = useState(() => new Set())
      const [bodySearch, setBodySearch] = useState(false)
      const [bodyHits, setBodyHits] = useState({})
      const [searchedQuery, setSearchedQuery] = useState('')
      const [tagPanel, setTagPanel] = useState(null)
      const tagPanelRef = useRef(null)
      const tagPanelBodyRef = useRef(null)
      const [activeTags, setActiveTags] = useState(() => new Set())
      const [masterWidth, setMasterWidth] = useState(() => {
        const raw = Number(window.localStorage.getItem('dsh-agents-cards:split'))
        return Number.isFinite(raw) && raw >= 300 && raw <= 560 ? raw : 380
      })
      const importRef = useRef(null)

      useEffect(() => {
        savePrefs({ tab, status, collapsed: [...collapsed], showRemoved })
      }, [tab, status, collapsed, showRemoved])

      useEffect(() => {
        saveDrafts(drafts)
      }, [drafts])

      // Every write that leaves a snapshot behind gets a notice, from whichever
      // tab triggered it (rows, editor, backups, diagnosis).
      useEffect(() => {
        notifyBackup = (count) => setNotice(L.backupNotice(count))
        return () => {
          notifyBackup = null
        }
      }, [])

      useEffect(() => {
        if (editingKey !== null && drafts[editingKey] === undefined && openingRef.current !== editingKey) setEditingKey(null)
      }, [editingKey, drafts])

      useEffect(() => {
        try {
          if (editingKey === null) window.sessionStorage.removeItem(EDITING_KEY)
          else window.sessionStorage.setItem(EDITING_KEY, editingKey)
        } catch {
          /* ignore */
        }
      }, [editingKey])

      const targetParams = useCallback(() => {
        const entry = entries.find((item) => (item.id || item.path) === workspaceRef)
        if (entry?.id) return { workspaceId: entry.id, path: entry.path }
        if (entry) return { path: entry.path }
        // Before /workspaces lands, the stored ref can still be a workspace id;
        // sending it as a path would 404 once per page load.
        if (!/[\\/]/.test(workspaceRef)) return { workspaceId: workspaceRef }
        return { path: workspaceRef }
      }, [entries, workspaceRef])

      const loadCards = useCallback(async () => {
        setError(null)
        try {
          const payload = await api('/cards')
          setCards(normalizeCards(payload.cards))
        } catch (cause) {
          // Older hosts have no /cards; the workspace state carries the same library.
          if (workspaceRef) {
            try {
              const search = new URLSearchParams(targetParams())
              const fallback = await api(`/state?${search.toString()}`)
              setCards(normalizeCards(fallback.cards))
              setError(null)
              return
            } catch {
              /* fall through to the original error */
            }
          }
          setError(cause.message)
        }
      }, [workspaceRef, targetParams])

      const refreshLocations = useCallback(async () => {
        if (!workspaceRef) {
          setState(null)
          return
        }
        setError(null)
        try {
          const search = new URLSearchParams(targetParams())
          const payload = await api(`/state?${search.toString()}`)
          setState(normalizeState(payload))
        } catch (cause) {
          setError(cause.message)
        }
      }, [workspaceRef, targetParams])

      const runScan = useCallback(async () => {
        if (!workspaceRef) return
        setScanning(true)
        setError(null)
        try {
          const search = new URLSearchParams({ ...targetParams(), depth: String(depth) })
          const payload = await api(`/discover?${search.toString()}`)
          setScan({ entries: payload.entries || [], meta: payload.meta || null })
        } catch (cause) {
          setError(cause.message)
        } finally {
          setScanning(false)
        }
      }, [workspaceRef, targetParams, depth])

      useEffect(() => {
        loadCards()
      }, [loadCards])

      useEffect(() => {
        if (workspaceRef) refreshLocations()
      }, [workspaceRef, refreshLocations])

      useEffect(() => {
        api('/workspaces')
          .then((payload) => {
            const list = (payload.workspaces || []).map((entry) => ({
              id: entry.id || null,
              title: entry.title || entry.path || entry.cwd || '',
              path: entry.path || entry.cwd || '',
              source: entry.source || 'session',
            }))
            setEntries(list)
            if (!window.localStorage.getItem(PATH_KEY) && list.length > 0) {
              const first = list[0].id || list[0].path
              window.localStorage.setItem(PATH_KEY, first)
              setWorkspaceRef(first)
            }
          })
          .catch(() => setEntries([]))
      }, [])

      useEffect(() => {
        api('/settings')
          .then((payload) => {
            const next = payload.settings || { depth: 6, ignore: [] }
            setSettings(next)
            if (window.localStorage.getItem(DEPTH_KEY) === null && Number.isFinite(next.depth)) setDepth(next.depth)
          })
          .catch(() => {})
      }, [])

      useEffect(() => {
        const storedView = settings?.view
        if (storedView && typeof storedView.showRemoved === 'boolean') setShowRemoved(storedView.showRemoved)
      }, [settings])

      useEffect(() => {
        const stored = settings?.confirm
        confirmPrefs = {
          adopt: stored?.adopt !== false,
          disable: stored?.disable !== false,
          overwrite: stored?.overwrite !== false,
          backups: stored?.backups !== false,
        }
      }, [settings])

      useEffect(() => {
        if (!autoScan || tab !== 'places' || state === null) return
        runScan()
      }, [autoScan, tab, state?.workspace, depth, runScan])

      const act = async (kind, entry, cardId, force) => {
        if (kind === 'bind' && entry.foreign && !entry.diverged && force !== true) {
          if (!askConfirm('adopt', L.confirmAdopt)) return
        }
        if (kind === 'deleteLocation' && !askConfirm('disable', L.confirmDeleteFile)) return
        if (kind === 'unbind' && !askConfirm('disable', L.confirmUnbind)) return
        setBusy(true)
        setError(null)
        setNotice(null)
        try {
          const body = { ...targetParams(), file: entry.file, cardId, force: force === true }
          const path = kind === 'deleteLocation' ? '/location/delete' : kind === 'unpin' ? '/location/unpin' : `/${kind}`
          const payload = await api(path, { method: 'POST', body: JSON.stringify(body) })
          if (payload && Array.isArray(payload.locations)) setState(normalizeState(payload))
          else if (workspaceRef) refreshLocations()
          if (tab === 'places' && scan !== null) runScan()
          if (payload.adopted) setNotice(`${L.autoAdopted}: ${payload.adopted.name}`)
          loadCards()
        } catch (cause) {
          if (kind === 'bind' && cause?.status === 409 && force !== true) {
            // The file was edited after binding: offer the overwrite instead of
            // leaving the user stuck with a bare 409.
            if (askConfirm('overwrite', L.confirmDiverged)) return act('bind', entry, cardId, true)
          }
          setError(cause.message)
        } finally {
          setBusy(false)
        }
      }

      const patchDraft = (key, patch) => {
        setDrafts((previous) => (previous[key] ? { ...previous, [key]: { ...previous[key], ...patch } } : previous))
      }

      const dropDraft = (key) => {
        setDrafts((previous) => {
          if (!key || previous[key] === undefined) return previous
          const next = { ...previous }
          delete next[key]
          return next
        })
      }

      const openCard = async (card, force = false) => {
        const key = card.id
        if (!force && drafts[key]) {
          setEditingKey(key)
          return
        }
        openingRef.current = key
        setEditingKey(key)
        setBusy(true)
        setError(null)
        try {
          const payload = await api(`/card/body?id=${encodeURIComponent(card.id)}`)
          const tags = card.tags.join(', ')
          setDrafts((previous) => previous[key] ? previous : {
            ...previous,
            [key]: {
              key,
              cardId: key,
              name: card.name,
              description: card.description,
              tags,
              body: payload.body,
              base: { name: card.name, description: card.description, tags, body: payload.body },
            },
          })
        } catch (cause) {
          setError(cause.message)
          setEditingKey((current) => (current === key ? null : current))
        } finally {
          if (openingRef.current === key) openingRef.current = null
          setBusy(false)
        }
      }

      const importFile = async (file) => {
        if (!file) return
        setImporting(true)
        setError(null)
        setNotice(null)
        try {
          const content = await file.text()
          const payload = await api('/import', {
            method: 'POST',
            body: JSON.stringify({ text: content, filename: file.name }),
          })
          await loadCards()
          setNotice(`${L.importDone}: ${payload.imported} · ${L.skipped}: ${payload.skipped}`)
        } catch (cause) {
          setError(cause.message)
        } finally {
          setImporting(false)
        }
      }

      const openExport = () => {
        setExportSelected(new Set())
        setTagPanel(null)
        setExportMode(true)
      }

      const cancelExport = () => {
        setExportMode(false)
        setExportSelected(new Set())
        setTagPanel(null)
      }

      const batchTag = async (mode, value) => {
        if (busy) return
        const tags = String(value || '').split(/[,，\s]+/).map((tag) => tag.trim()).filter(Boolean)
        if (tags.length === 0) {
          setError(L.tagNeeded)
          return
        }
        setBusy(true)
        setError(null)
        try {
          const payload = await api('/cards/batch', {
            method: 'POST',
            body: JSON.stringify({ ids: [...exportSelected], op: mode === 'untag' ? 'untag' : 'tag', tags }),
          })
          setNotice(L.batchTagged(payload.affected))
          setTagPanel(null)
          setExportSelected(new Set())
          await loadCards()
        } catch (cause) {
          setError(cause.message)
        } finally {
          setBusy(false)
        }
      }

      const batchDelete = async () => {
        if (busy || exportSelected.size === 0) return
        if (!window.confirm(L.confirmBatchDelete(exportSelected.size))) return
        const ids = [...exportSelected]
        setBusy(true)
        setError(null)
        try {
          const payload = await api('/cards/batch', {
            method: 'POST',
            body: JSON.stringify({ ids, op: 'delete' }),
          })
          for (const id of ids) dropDraft(id)
          if (editingKey !== null && ids.includes(editingKey)) setEditingKey(null)
          setNotice(L.batchDeleted(payload.deleted))
          cancelExport()
          if (workspaceRef) refreshLocations()
          await loadCards()
        } catch (cause) {
          setError(cause.message)
        } finally {
          setBusy(false)
        }
      }

      // Esc leaves selection mode, like any other transient state on this page.
      useEffect(() => {
        if (!exportMode) return undefined
        const onKey = (event) => {
          if (event.key !== 'Escape') return
          event.stopPropagation()
          setExportMode(false)
          setExportSelected(new Set())
        }
        window.addEventListener('keydown', onKey)
        return () => window.removeEventListener('keydown', onKey)
      }, [exportMode])

      const commitExport = async () => {
        if (exportSelected.size === 0) return
        setError(null)
        try {
          const ids = [...exportSelected].join(',')
          const payload = await api(`/export/bundle?ids=${encodeURIComponent(ids)}`)
          downloadText(payload.filename, payload.json, 'application/json')
          setNotice(`${L.exportDone}: ${exportSelected.size}`)
          cancelExport()
        } catch (cause) {
          setError(cause.message)
        }
      }

      const exportCardById = async (id) => {
        setError(null)
        try {
          const payload = await api(`/export/card?id=${encodeURIComponent(id)}`)
          downloadText(payload.filename, payload.text, 'text/markdown')
        } catch (cause) {
          setError(cause.message)
        }
      }

      const newCard = () => {
        const key = 'new'
        setEditingKey(key)
        setDrafts((previous) => previous[key] ? previous : {
          ...previous,
          [key]: {
            key,
            cardId: undefined,
            name: '',
            description: '',
            tags: '',
            body: '',
            base: { name: '', description: '', tags: '', body: '' },
          },
        })
      }

      const isDirty = (draft) => {
        if (!draft) return false
        const base = draft.base || draft
        return draft.name !== base.name
          || draft.description !== base.description
          || draft.tags !== base.tags
          || draft.body !== base.body
      }

      const moveCard = async (fromId, toId) => {
        if (!fromId || !toId || fromId === toId) return
        const rects = new Map()
        rowRefs.current.forEach((element, id) => rects.set(id, element.getBoundingClientRect()))
        flipRects.current = rects
        const list = [...cards]
        const from = list.findIndex((card) => card.id === fromId)
        const to = list.findIndex((card) => card.id === toId)
        if (from < 0 || to < 0) return
        const [moved] = list.splice(from, 1)
        list.splice(to, 0, moved)
        setCards(list)
        try {
          await api('/cards/order', { method: 'POST', body: JSON.stringify({ ids: list.map((card) => card.id) }) })
        } catch (cause) {
          setError(cause.message)
          loadCards()
        }
      }

      const openCardById = (id) => {
        const card = cards.find((item) => item.id === id)
        if (!card) return
        setTab('cards')
        openCard(card)
      }

      const allPlaces = useMemo(() => {
        const rootEntries = state?.locations || []
        const scanned = scan?.entries || []
        const known = new Set(rootEntries.map((entry) => entry.file.toLowerCase()))
        return [...rootEntries, ...scanned.filter((entry) => !known.has(entry.file.toLowerCase()))]
      }, [state, scan])

      const placeStatus = useMemo(() => {
        const counts = { all: allPlaces.length, bound: 0, diverged: 0, foreign: 0, empty: 0 }
        for (const entry of allPlaces) {
          if (entry.cardId !== null) counts.bound += 1
          else if (entry.foreign) counts.foreign += 1
          else counts.empty += 1
          if (entry.diverged) counts.diverged += 1
        }
        return counts
      }, [allPlaces])

      const visiblePlaces = useMemo(() => {
        const needle = query.trim().toLowerCase()
        return allPlaces.filter((entry) => {
          if (status === 'bound' && entry.cardId === null) return false
          if (status === 'diverged' && !entry.diverged) return false
          if (status === 'foreign' && !entry.foreign) return false
          if (status === 'empty' && (entry.cardId !== null || entry.foreign)) return false
          if (!showRemoved && entry.pinned) return false
          if (needle !== '' && !entry.file.toLowerCase().includes(needle)) return false
          return true
        })
      }, [allPlaces, status, query, showRemoved])

      const tagCounts = useMemo(() => {
        const counts = new Map()
        for (const card of cards) {
          for (const tag of card.tags) counts.set(tag, (counts.get(tag) || 0) + 1)
        }
        return [...counts.entries()].sort((left, right) => right[1] - left[1] || left[0].localeCompare(right[0]))
      }, [cards])

      const visibleCards = useMemo(() => {
        const needle = query.trim().toLowerCase()
        const bodyReady = !bodySearch || needle === '' || searchedQuery === query.trim()
        return cards.filter((card) => {
          if (activeTags.size > 0 && ![...activeTags].every((tag) => card.tags.includes(tag))) return false
          if (needle === '') return true
          if (card.name.toLowerCase().includes(needle) ||
            card.description.toLowerCase().includes(needle) ||
            card.tags.some((tag) => tag.toLowerCase().includes(needle))) return true
          if (!bodySearch) return false
          // While the host is still answering, keep the current rows instead of
          // flashing "no matches".
          if (!bodyReady) return true
          return Boolean(bodyHits[card.id])
        })
      }, [cards, query, activeTags, bodySearch, bodyHits, searchedQuery])

      const allVisibleSelected = visibleCards.length > 0 && visibleCards.every((card) => exportSelected.has(card.id))

      const cardDesc = (card) => {
        const hit = bodySearch && query.trim() !== '' && searchedQuery === query.trim() ? bodyHits[card.id] : null
        if (hit) {
          return h(
            'div',
            { className: 'ac-item-desc ac-snippet', title: `${hit.prefix}${hit.match}${hit.suffix}` },
            hit.prefix,
            h('mark', null, hit.match),
            hit.suffix,
          )
        }
        if (!card.description) return null
        const source = sourceFromDescription(card.description)
        return h(
          'div',
          { className: 'ac-item-desc', title: source || card.description },
          source ? `${L.adoptedFrom} ${shortPath(source)}` : card.description,
        )
      }

      // A click that lands anywhere outside the detail pane ends the editing
      // session; clicking inside it (fields, buttons, padding) must not. Elements
      // that operate in place inside the list — the split divider, the drag
      // handle — opt out with `data-ac-keep-editor`.
      useEffect(() => {
        if (editingKey === null) return undefined
        const onDown = (event) => {
          const detail = detailRef.current
          if (detail && detail.contains(event.target)) return
          if (event.target?.closest?.('[data-ac-keep-editor]')) return
          setEditingKey(null)
        }
        document.addEventListener('mousedown', onDown, true)
        return () => document.removeEventListener('mousedown', onDown, true)
      }, [editingKey])

      // Body-text search runs on the host: rows only need the match in context.
      useEffect(() => {
        const needle = query.trim()
        if (!bodySearch || needle === '') {
          setBodyHits({})
          setSearchedQuery('')
          return undefined
        }
        let cancelled = false
        const timer = window.setTimeout(async () => {
          try {
            const payload = await api(`/search?q=${encodeURIComponent(needle)}`)
            if (cancelled) return
            const next = {}
            for (const hit of payload.hits || []) next[hit.id] = hit
            setBodyHits(next)
            setSearchedQuery(needle)
          } catch {
            if (!cancelled) setBodyHits({})
          }
        }, 180)
        return () => {
          cancelled = true
          window.clearTimeout(timer)
        }
      }, [bodySearch, query])

      useEffect(() => {
        if (!tagPanel) return undefined
        const onDown = (event) => {
          if (tagPanelRef.current && tagPanelRef.current.contains(event.target)) return
          if (tagPanelBodyRef.current && tagPanelBodyRef.current.contains(event.target)) return
          setTagPanel(null)
        }
        document.addEventListener('mousedown', onDown, true)
        return () => document.removeEventListener('mousedown', onDown, true)
      }, [tagPanel])

      // Esc closes the editor even when focus sits inside one of its fields.
      useEffect(() => {
        if (tab !== 'cards' || editingKey === null) return undefined
        const onKey = (event) => {
          if (event.key !== 'Escape') return
          if (event.target && event.target.tagName === 'SELECT') return
          setEditingKey(null)
        }
        window.addEventListener('keydown', onKey)
        return () => window.removeEventListener('keydown', onKey)
      }, [tab, editingKey])


      // FLIP: after a drop, rows slide from their old slot to the new one.
      useLayoutEffect(() => {
        const previous = flipRects.current
        if (!previous) return
        flipRects.current = null
        rowRefs.current.forEach((element, id) => {
          const before = previous.get(id)
          if (!before) return
          const after = element.getBoundingClientRect()
          const offset = before.top - after.top
          if (offset === 0) return
          element.style.transition = 'none'
          element.style.transform = `translateY(${offset}px)`
          window.requestAnimationFrame(() => {
            element.style.transition = 'transform .18s cubic-bezier(.2, .8, .3, 1)'
            element.style.transform = ''
          })
        })
      }, [cards])

      const toggleDir = (dir) => {
        setCollapsed((previous) => {
          const next = new Set(previous)
          if (next.has(dir)) next.delete(dir)
          else next.add(dir)
          return next
        })
      }

      const sections = useMemo(() => {
        const buckets = { agents: [], dsh: [], project: [] }
        for (const entry of visiblePlaces) {
          if (entry.kind === 'global') {
            if (entry.level === 'agents') buckets.agents.push(entry)
            else buckets.dsh.push(entry)
          } else {
            buckets.project.push(entry)
          }
        }
        const projectRoot = state?.projectRoot || ''
        const projectTree = buckets.project.length > 0 && projectRoot
          ? treeFromEntries(buckets.project, projectRoot)
          : null
        return [
          { key: 'agents', title: L.sectionAgents, hint: buckets.agents[0]?.dir || '~/.agents', entries: buckets.agents },
          { key: 'dsh', title: L.sectionDsh, hint: buckets.dsh[0]?.dir || '~/.dsh', entries: buckets.dsh },
          { key: 'project', title: L.sectionProject, hint: projectRoot, entries: buckets.project, tree: projectTree },
        ]
      }, [visiblePlaces, state])

      const statusChips = [
        { key: 'all', label: L.all, count: placeStatus.all },
        { key: 'bound', label: L.bound, count: placeStatus.bound },
        { key: 'diverged', label: L.diverged, count: placeStatus.diverged },
        { key: 'foreign', label: L.foreign, count: placeStatus.foreign },
        { key: 'empty', label: L.emptyLocation, count: placeStatus.empty },
      ]

      return h(
        'div',
        { className: 'ac-view', spellCheck: false, 'data-dsh-plugin': 'agents-cards' },
        h(
          'div',
          { className: 'ac-panel' },
          h(
            'div',
            { className: 'ac-head' },
            h('span', { className: 'ac-head-icon' }, h(PanelIcon, { size: 22 })),
            h('h2', { className: 'ac-title' }, L.title),
            h('span', { className: 'ac-sub' }, L.subtitle),
            h('span', { className: 'ac-spacer' }),
          ),
          h(
            'div',
            { className: 'ac-tabs', role: 'tablist' },
            [['cards', L.tabCards], ['places', L.tabPlaces], ['health', L.tabHealth], ['settings', L.tabSettings]].map(([key, label]) =>
              h(
                'button',
                { key, type: 'button', role: 'tab', 'aria-selected': tab === key, className: tab === key ? 'is-on' : '', onClick: () => { setTab(key); setQuery(''); setEditingKey(null) } },
                label,
              ),
            ),
          ),
          error ? h('div', { className: 'ac-banner is-error' }, error) : null,
          h(
            'div',
            { className: 'ac-body' },
            tab === 'settings'
              ? h(SettingsPanel, {
                  settings,
                  onSaved: (next) => {
                    setSettings(next)
                    setDepth(next.depth)
                    window.localStorage.removeItem(DEPTH_KEY)
                  },
                })
              : tab === 'health'
                ? h(Health, {
                    onOpenCard: openCardById,
                    onMutated: () => {
                      if (workspaceRef) refreshLocations()
                      loadCards()
                      if (scan !== null) runScan()
                    },
                  })
                : tab === 'cards'
                  ? h(
                      'div',
                      {
                        className: 'ac-split2',
                        'data-selected': editingKey !== null ? 'true' : 'false',
                        style: { '--ac-master': `${masterWidth}px` },
                      },
                      h(
                        'div',
                        { className: 'ac-master' },
                        h(
                          'div',
                          { className: 'ac-toolbar' },
                          h(
                            'div',
                            { className: 'ac-searchrow' },
                            h('input', {
                              className: 'ac-search',
                              style: { flex: '1 1 auto' },
                              type: 'search',
                              value: query,
                              spellCheck: false,
                              placeholder: L.searchCards,
                              onChange: (event) => setQuery(event.target.value),
                              onKeyDown: (event) => {
                                if (event.key === 'Escape') setQuery('')
                              },
                            }),
                            h(
                              'label',
                              { className: 'ac-switch ac-bodytoggle', title: L.bodySearch },
                              h('input', {
                                type: 'checkbox',
                                checked: bodySearch,
                                onChange: (event) => setBodySearch(event.target.checked),
                              }),
                              h('span', null, L.bodySearch),
                            ),
                          ),
                          exportMode
                            ? h(
                                React.Fragment,
                                null,
                                h('button', {
                                  type: 'button',
                                  className: 'ac-link',
                                  onClick: () => setExportSelected(
                                    allVisibleSelected
                                      ? new Set()
                                      : new Set(visibleCards.map((card) => card.id)),
                                  ),
                                }, allVisibleSelected ? L.clearSelection : L.selectAll),
                                h('span', { className: 'ac-meta-chip' }, `${exportSelected.size} / ${visibleCards.length}`),
                                h('span', { className: 'ac-spacer' }),
                                h(
                                  'div',
                                  { className: 'ac-tagmenuwrap', ref: tagPanelRef },
                                  h(ActionIcon, {
                                    name: 'tag',
                                    label: L.tagAction,
                                    disabled: busy || exportSelected.size === 0,
                                    onClick: () => setTagPanel((previous) => (previous ? null : { mode: 'tag', value: '' })),
                                  }),
                                ),
                                h(ActionIcon, {
                                  name: 'trash',
                                  label: L.remove,
                                  danger: true,
                                  disabled: busy || exportSelected.size === 0,
                                  onClick: batchDelete,
                                }),
                                h('button', { type: 'button', className: 'ac-ghost', onClick: cancelExport }, L.cancel),
                                h('button', {
                                  type: 'button',
                                  className: 'ac-primary',
                                  disabled: exportSelected.size === 0,
                                  onClick: commitExport,
                                }, `${L.exportSelected} (${exportSelected.size})`),
                              )
                            : h(
                                React.Fragment,
                                null,
                                h('button', { type: 'button', className: 'ac-primary', onClick: newCard }, `+ ${L.newCard}`),
                                h(ActionIcon, {
                                  name: 'download',
                                  label: L.importCards,
                                  disabled: importing,
                                  onClick: () => importRef.current && importRef.current.click(),
                                }),
                                h(ActionIcon, { name: 'manage', label: L.manageCards, onClick: openExport, strokeWidth: 1.2 }),
                                h('input', {
                                  ref: importRef,
                                  type: 'file',
                                  accept: '.md,.markdown,.json,.txt',
                                  style: { display: 'none' },
                                  onChange: (event) => {
                                    const file = event.target.files && event.target.files[0]
                                    event.target.value = ''
                                    if (file) importFile(file)
                                  },
                                }),
                              ),
                        ),
                        exportMode && tagPanel
                          ? h(
                              'div',
                              { className: 'ac-tagpanel', ref: tagPanelBodyRef },
                              h(
                                'div',
                                { className: 'ac-tagpanel-head' },
                                h('span', { className: 'ac-section-title' }, L.tagAction),
                                h('span', { className: 'ac-spacer' }),
                                h('button', {
                                  type: 'button',
                                  className: `ac-chip${tagPanel.mode === 'tag' ? ' is-on' : ''}`,
                                  onClick: () => setTagPanel({ ...tagPanel, mode: 'tag' }),
                                }, L.tagAdd),
                                h('button', {
                                  type: 'button',
                                  className: `ac-chip${tagPanel.mode === 'untag' ? ' is-on' : ''}`,
                                  onClick: () => setTagPanel({ ...tagPanel, mode: 'untag' }),
                                }, L.tagRemove),
                              ),
                              h('input', {
                                className: 'ac-input',
                                autoFocus: true,
                                placeholder: L.tagPlaceholder,
                                value: tagPanel.value,
                                onChange: (event) => setTagPanel({ ...tagPanel, value: event.target.value }),
                                onKeyDown: (event) => {
                                  if (event.key === 'Enter') {
                                    event.preventDefault()
                                    batchTag(tagPanel.mode, tagPanel.value)
                                  } else if (event.key === 'Escape') {
                                    event.stopPropagation()
                                    setTagPanel(null)
                                  }
                                },
                              }),
                              h(
                                'div',
                                { className: 'ac-tagpanel-actions' },
                                h('button', { type: 'button', className: 'ac-ghost', onClick: () => setTagPanel(null) }, L.cancel),
                                h('button', { type: 'button', className: 'ac-primary', disabled: busy, onClick: () => batchTag(tagPanel.mode, tagPanel.value) }, L.apply),
                              ),
                            )
                          : null,
                        h('div', { className: 'ac-tagbar' },
                          h('button', {
                            type: 'button',
                            className: `ac-chip${activeTags.size === 0 ? ' is-on' : ''}`,
                            onClick: () => setActiveTags(new Set()),
                          }, L.allTags),
                          tagCounts.map(([tag, count]) =>
                            h('button', {
                              key: tag,
                              type: 'button',
                              className: `ac-chip${activeTags.has(tag) ? ' is-on' : ''}`,
                              onClick: () => setActiveTags((previous) => {
                                const next = new Set(previous)
                                if (next.has(tag)) next.delete(tag)
                                else next.add(tag)
                                return next
                              }),
                            }, tag, h('span', { className: 'ac-chip-n' }, count)),
                          ),
                        ),
                        notice ? h('div', { className: 'ac-banner' }, notice) : null,
                        h('div', { className: 'ac-meta' }, query.trim()
                          ? h('span', { className: 'ac-meta-chip' }, `${L.matched} ${visibleCards.length} / ${L.totalCards} ${cards.length}`)
                          : h('span', { className: 'ac-meta-chip' }, `${L.totalCards} ${cards.length}`)),
                        h(
                          'div',
                          { className: 'ac-list' },
                          visibleCards.length === 0
                            ? h('div', { className: 'ac-empty' },
                                h('div', null, query.trim() ? L.emptyFiltered : L.empty),
                                h('div', { className: 'ac-empty-hint' }, L.emptyHint))
                            : visibleCards.map((card) =>
                                h(
                                  'div',
                                  {
                                    className: `ac-item${editingKey === card.id ? ' is-selected' : ''}${dragId === card.id ? ' is-dragging' : ''}${exportSelected.has(card.id) ? ' is-checked' : ''}`,
                                    key: card.id,
                                    tabIndex: exportMode ? -1 : 0,
                                    onKeyDown: (event) => {
                                      if (event.key === 'Enter') {
                                        event.preventDefault()
                                        openCard(card)
                                      } else if (event.key === 'Escape') {
                                        event.preventDefault()
                                        setEditingKey(null)
                                      }
                                    },
                                    ref: (element) => {
                                      if (element) rowRefs.current.set(card.id, element)
                                      else rowRefs.current.delete(card.id)
                                    },
                                    onClick: () => {
                                      if (exportMode) {
                                        setExportSelected((previous) => {
                                          const next = new Set(previous)
                                          if (next.has(card.id)) next.delete(card.id)
                                          else next.add(card.id)
                                          return next
                                        })
                                      } else {
                                        openCard(card)
                                      }
                                    },
                                    onDragOver: (event) => event.preventDefault(),
                                    onDrop: (event) => {
                                      event.preventDefault()
                                      const from = dragId
                                      setDragId(null)
                                      moveCard(from, card.id)
                                    },
                                  },
                                  exportMode
                                    ? h('input', {
                                        type: 'checkbox',
                                        className: 'ac-check',
                                        checked: exportSelected.has(card.id),
                                        onChange: () => setExportSelected((previous) => {
                                          const next = new Set(previous)
                                          if (next.has(card.id)) next.delete(card.id)
                                          else next.add(card.id)
                                          return next
                                        }),
                                        onClick: (event) => event.stopPropagation(),
                                      })
                                    : h('span', {
                                        className: 'ac-drag-handle',
                                        'data-ac-keep-editor': '',
                                        draggable: true,
                                        title: L.dragHint,
                                        'aria-label': L.dragHint,
                                        onClick: (event) => event.stopPropagation(),
                                        onDragStart: (event) => {
                                          event.stopPropagation()
                                          setDragId(card.id)
                                        },
                                        onDragEnd: () => setDragId(null),
                                      }, '⠿'),
                                  h(
                                    'div',
                                    { className: 'ac-item-main' },
                                    h('div', { className: 'ac-item-name' },
                                      card.name,
                                      drafts[card.id] && isDirty(drafts[card.id])
                                        ? h('span', { className: 'ac-badge is-warn', style: { marginLeft: 6 } }, L.unsaved)
                                        : null),
                                    cardDesc(card),
                                    h('div', { className: 'ac-meta' },
                                      h('span', { className: 'ac-meta-chip' }, formatBytes(card.size)),
                                      card.boundCount ? h('span', { className: 'ac-meta-chip is-on' }, `${L.bound} ${card.boundCount}`) : null),
                                    card.tags.length > 0 ? h('div', { className: 'ac-tags' }, card.tags.map((tag) => h('span', { className: 'ac-tag', key: tag }, tag))) : null,
                                  ),
                                ),
                              ),
                        ),
                      ),
                      h('div', {
                        className: 'ac-divider',
                        'data-ac-keep-editor': '',
                        role: 'separator',
                        'aria-orientation': 'vertical',
                        title: L.resizeHint,
                        onMouseDown: (event) => {
                          event.preventDefault()
                          const container = event.currentTarget.parentElement
                          const bounds = container ? container.getBoundingClientRect() : null
                          const originX = event.clientX
                          const originWidth = masterWidth
                          const move = (moveEvent) => {
                            const raw = originWidth + (moveEvent.clientX - originX)
                            const max = bounds ? Math.max(320, Math.min(560, bounds.width - 320)) : 560
                            const next = Math.max(300, Math.min(max, raw))
                            setMasterWidth(next)
                          }
                          const up = () => {
                            window.removeEventListener('mousemove', move)
                            window.removeEventListener('mouseup', up)
                            setMasterWidth((width) => {
                              window.localStorage.setItem('dsh-agents-cards:split', String(width))
                              return width
                            })
                          }
                          window.addEventListener('mousemove', move)
                          window.addEventListener('mouseup', up)
                        },
                      }),
                      h(
                        'div',
                        { className: 'ac-detail', ref: detailRef },
                        editingKey !== null
                          ? h(CardEditor, {
                              boundFiles: (cards.find((item) => item.id === editingKey) || {}).boundFiles || [],
                              draft: drafts[editingKey],
                              dirty: isDirty(drafts[editingKey]),
                              onChange: (patch) => patchDraft(editingKey, patch),
                              onClose: () => setEditingKey(null),
                              onSaved: (saved) => {
                                const key = saved.card.id
                                setDrafts((previous) => {
                                  const next = { ...previous }
                                  if (editingKey !== null) delete next[editingKey]
                                  next[key] = {
                                    key,
                                    cardId: key,
                                    name: saved.card.name,
                                    description: saved.card.description,
                                    tags: saved.card.tags.join(', '),
                                    body: saved.body,
                                    base: {
                                      name: saved.card.name,
                                      description: saved.card.description,
                                      tags: saved.card.tags.join(', '),
                                      body: saved.body,
                                    },
                                  }
                                  return next
                                })
                                setEditingKey(key)
                                loadCards()
                                if (workspaceRef) refreshLocations()
                              },
                              onDeleted: (deletedId) => {
                                dropDraft(editingKey)
                                if (editingKey !== deletedId) dropDraft(deletedId)
                                setEditingKey(null)
                                loadCards()
                                if (workspaceRef) refreshLocations()
                              },
                              onExport: exportCardById,
                              onDuplicated: (copy) => {
                                loadCards()
                                if (copy) openCard(copy)
                              },
                              onDiscard: () => {
                                const key = editingKey
                                if (key === 'new') {
                                  dropDraft(key)
                                  setEditingKey(null)
                                  return
                                }
                                setDrafts((previous) => {
                                  const draft = previous[key]
                                  if (!draft) return previous
                                  return {
                                    ...previous,
                                    [key]: {
                                      ...draft,
                                      name: draft.base?.name ?? draft.name,
                                      description: draft.base?.description ?? draft.description,
                                      tags: draft.base?.tags ?? draft.tags,
                                      body: draft.base?.body ?? draft.body,
                                    },
                                  }
                                })
                              },
                            })
                          : h('div', { className: 'ac-empty' }, L.selectFirst),
                      ),
                    )
                  : h(
                      React.Fragment,
                      null,
                      h(
                        'div',
                        { className: 'ac-toolbar' },
                        h(WorkspacePicker, {
                          entries,
                          value: workspaceRef,
                          onPick: (next) => {
                            window.localStorage.setItem(PATH_KEY, next)
                            setWorkspaceRef(next)
                            setScan(null)
                          },
                        }),
                        workspaceRef
                          ? h('span', { className: 'ac-note' }, `${entries.length} ${L.workspacesCount}`)
                          : h('span', { className: 'ac-note' }, L.noWorkspace),
                      ),
                      state === null
                        ? h('div', { className: 'ac-empty' }, workspaceRef ? L.loading : L.noWorkspace)
                        : h(
                            React.Fragment,
                            null,
                            h(
                              'div',
                              { className: 'ac-toolbar' },
                              h('input', {
                                className: 'ac-search',
                                type: 'search',
                                value: query,
                                spellCheck: false,
                                placeholder: L.searchPlaces,
                                onChange: (event) => setQuery(event.target.value),
                                onKeyDown: (event) => {
                                  if (event.key === 'Escape') setQuery('')
                                },
                              }),
                              h('button', { type: 'button', className: 'ac-ghost', disabled: scanning, onClick: runScan }, scanning ? L.scanning : `⟳ ${L.scan}`),
                              h(
                                'label',
                                { className: 'ac-switch' },
                                h('input', {
                                  type: 'checkbox',
                                  checked: autoScan,
                                  onChange: (event) => {
                                    const next = event.target.checked
                                    setAutoScan(next)
                                    window.localStorage.setItem(AUTO_KEY, next ? '1' : '0')
                                    if (next) runScan()
                                  },
                                }),
                                h('span', null, L.autoScan),
                              ),
                              h(
                                'label',
                                { className: 'ac-switch' },
                                h('input', {
                                  type: 'checkbox',
                                  checked: showRemoved,
                                  onChange: (event) => {
                                    const next = event.target.checked
                                    setShowRemoved(next)
                                    setSettings((previous) => ({ ...previous, view: { ...(previous?.view || {}), showRemoved: next } }))
                                    api('/settings', {
                                      method: 'POST',
                                      body: JSON.stringify({ settings: { view: { showRemoved: next } } }),
                                    }).catch(() => {})
                                  },
                                }),
                                h('span', null, L.showRemoved),
                              ),
                              h(
                                'label',
                                { className: 'ac-switch' },
                                h('span', null, L.depth),
                                h('input', {
                                  className: 'ac-input ac-depth',
                                  type: 'number',
                                  min: 0,
                                  max: 12,
                                  value: depth,
                                  onChange: (event) => {
                                    const next = Math.max(0, Math.min(12, Number(event.target.value) || 0))
                                    setDepth(next)
                                    window.localStorage.setItem(DEPTH_KEY, String(next))
                                  },
                                }),
                              ),
                              h('span', { className: 'ac-spacer' }),
                              h('span', { className: 'ac-meta' },
                                scan
                                  ? [
                                      h('span', { key: 'dirs', className: 'ac-meta-chip' }, `${L.scannedDirs} ${scan.meta?.dirsScanned ?? 0} ${L.dirsScanned}`),
                                      h('span', { key: 'depth', className: 'ac-meta-chip' }, `${L.maxDepthReached} ${(scan.entries || []).reduce((max, entry) => Math.max(max, entry.depth || 0), 0)}`),
                                      h('span', { key: 'places', className: 'ac-meta-chip' }, `${L.foundPlaces} ${visiblePlaces.length}`),
                                    ]
                                  : h('span', { className: 'ac-note' }, L.scanHint)),
                            ),
                            h(
                              'div',
                              { className: 'ac-facets' },
                              h(
                                'div',
                                { className: 'ac-facet-row' },
                                h('span', { className: 'ac-facet-label' }, L.statusLabel),
                                statusChips.map((chip) =>
                                  h(
                                    'button',
                                    {
                                      key: chip.key,
                                      type: 'button',
                                      className: `ac-chip${status === chip.key ? ' is-on' : ''}`,
                                      'aria-pressed': status === chip.key,
                                      onClick: () => setStatus(chip.key),
                                    },
                                    chip.label,
                                    h('span', { className: 'ac-chip-n' }, chip.count),
                                  ),
                                ),
                                status !== 'all' ? h('button', { type: 'button', className: 'ac-link', onClick: () => setStatus('all') }, L.clear) : null,
                              ),
                            ),
                            notice ? h('div', { className: 'ac-banner' }, notice) : null,
                            scan?.meta?.truncated
                              ? h('div', { className: 'ac-banner is-warn' }, `${L.truncated} · ${scan.meta.dirsScanned}/${scan.meta.maxDirs}`)
                              : null,
                            h(
                              'div',
                              { className: 'ac-list' },
                              sections.map((section) =>
                                h(LocationSection, {
                                  key: section.key,
                                  title: section.title,
                                  hint: section.hint,
                                  entries: section.entries,
                                  tree: section.tree,
                                  collapsed,
                                  onToggle: toggleDir,
                                  state: { cards },
                                  busy,
                                  onAction: act,
                                }),
                              ),
                            ),
                            h('div', { className: 'ac-note' }, L.nestedNote),
                          ),
                    ),
          ),
          h('div', { className: 'ac-note' }, L.note),
        ),
      )
    }

    class PanelBoundary extends React.Component {
      constructor(props) {
        super(props)
        this.state = { error: null }
      }

      static getDerivedStateFromError(error) {
        return { error }
      }

      render() {
        if (this.state.error) {
          return h(
            'div',
            { className: 'ac-view', spellCheck: false },
            h(
              'div',
              { className: 'ac-panel' },
              h('div', { className: 'ac-banner is-error' }, `${L.crashed}: ${String(this.state.error && this.state.error.message ? this.state.error.message : this.state.error)}`),
              h('div', { className: 'ac-actions' },
                h('button', { type: 'button', className: 'ac-primary', onClick: () => this.setState({ error: null }) }, L.retry),
              ),
            ),
          )
        }
        return this.props.children
      }
    }

    function PanelRoot(props) {
      return h(PanelBoundary, null, h(Page, props))
    }

    function PanelIcon({ size }) {
      return h(
        'svg',
        { viewBox: '0 0 16 16', width: size, height: size, fill: 'none', stroke: 'currentColor', strokeWidth: 1.3, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true },
        h('rect', { x: 2.5, y: 3, width: 9, height: 11, rx: 1.5 }),
        h('path', { d: 'M13.5 5.5v8.2a1.3 1.3 0 0 1-1.3 1.3H5' }),
        h('path', { d: 'M5 6.5h4M5 9h3' }),
      )
    }

    return {
      inject: ['slots'],
      apply(ctx) {
        ctx.effect(() => {
          const el = ensureStyles()
          return () => {
            if (el && el.parentNode) el.parentNode.removeChild(el)
          }
        }, 'dsh-agents-cards: styles')

        ctx.slots.inject('main', () =>
          ctx.slots.register({ name: 'main', key: PANEL_ID, inject: () => ({}) }, PanelRoot),
        )
        ctx.slots.inject('sidebar.panellist', () =>
          ctx.slots.register({ name: 'sidebar.panellist', id: PANEL_ID, order: 40, label: () => L.entry }, PanelIcon),
        )
      },
    }
  },
})
























