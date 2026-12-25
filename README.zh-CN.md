# dsh-agents-cards

> 用 Markdown 卡片管理 `AGENTS.md` 指令文件。

[English](./README.md) | [简体中文](./README.zh-CN.md)

[![npm](https://img.shields.io/npm/v/dsh-agents-cards.svg)](https://www.npmjs.com/package/dsh-agents-cards)
[![license](https://img.shields.io/npm/l/dsh-agents-cards.svg?v=1)](./LICENSE)

`dsh-agents-cards` 是一个 DeepSeek Harness 插件：把指令文件（`AGENTS.md`、`CLAUDE.md` 及其 `.local` 变体）变成**可复用 Markdown 卡片的绑定**。

- 一张卡片 = 一份完整的 Markdown 文档。
- 一个指令文件同一时刻只放一张卡。
- 插件写入的文件里没有标记、没有 hash、没有托管块：整份文件就是卡片正文。

## 特性

- **整份文档，不拆段落。** 卡片就是一个 Markdown 文件，改卡片就是改这个文件。
- **仓库里不留隐藏内容。** 绑定后的文件仍是纯 Markdown；「文件 ↔ 卡片」的对应关系存在插件自己的状态里。
- **先收编再替换。** 往已有手写内容的位置启用卡片时，旧内容会先变成一张卡，不会丢字。
- **可用的备份。** 按内容寻址、按文件去重；还原时连绑定关系一起恢复。
- **就地批量处理。** 在卡片列表里勾选后即可导出、加标签、移除标签、删除。
- **零运行时依赖。**

## 环境要求

- DeepSeek Harness 桌面版 `0.2.x` 或 `0.3.x`（bundle 声明 `>=0.2.1-rc.1 <0.3.0-0 || >=0.3.0-rc.1 <0.4.0-0`）
- Node.js `>=22.19.0`（仅开发需要）

## 安装

本仓库是一个 DSH **bundle**：`cordis.patch.yml` 注册宿主半（同源 HTTP 路由）与浏览器半（面板）。它已发布为 npm 包 [`dsh-agents-cards`](https://www.npmjs.com/package/dsh-agents-cards)，插件管理器可以直接按包名安装。

1. 通过 DSH 插件管理器安装该 bundle。
2. 启用后，侧边栏会出现 **指令卡** 入口。
3. 安装后重启一次 DSH —— 宿主半在启动时注册路由。

之后，浏览器侧改动刷新页面即可生效；宿主侧改动需要重启。

## 快速上手

1. 从侧边栏打开 **指令卡**。
2. 进入 **工作区管理**，选择项目并扫描，列出它的指令文件。
3. 在某一行的下拉框里选一张卡，打开开关即完成绑定。
4. 进入 **卡片管理**，编辑卡片的名称、描述、标签与 Markdown 正文。

## 概念

### 卡片

一张卡是 `$DSH_HOME/agents-cards/library/<cardId>/` 下的一个目录：

```text
AGENTS.md   # 正文，任何编辑器都能打开、diff、提交
meta.json   # 名称、描述、标签、时间、正文 hash、字节数
```

### 位置

一个「位置」是一个具体的指令文件：

- **全局**：`$DSH_HOME/AGENTS.md`、`$DSH_HOME/CLAUDE.md`，以及 `$DSH_AGENTS_HOME`（默认 `~/.agents`）下的同名文件。
- **项目**：项目根到工作目录的每一级，各含 `AGENTS.md` / `CLAUDE.md` / `AGENTS.local.md` / `CLAUDE.local.md`。
- **子目录**：如 `packages/foo/AGENTS.md`，只在 agent 实际访问该目录时进入上下文。

### 绑定

绑定记录「某个文件当前放的是哪张卡」，存放在 `$DSH_HOME/agents-cards/bindings.json`，形如 `文件 → { cardId, hash, updatedAt }`，不写进文档本身。

- `hash` 是写入时的正文 hash。文件在磁盘上被改动后，插件会把它标记为「已改动」，而不是静默覆盖。
- 绑定是本机状态。clone 一个仓库带走的是 Markdown 内容，不带卡片库。

## 功能

### 卡片库

新建、编辑、复制、合并、删除、排序、导入、导出。内容完全相同的重复卡片可以合并，绑定会迁移到保留的那张卡上。

### 位置与扫描

**扫描**按受限的深度与目录预算遍历项目，列出子目录里的指令文件，供你逐个绑定。路径按规则校验——文件名为四类指令文件之一，且位于项目根或全局指令根之内——因此即使没扫描到，深层路径也能直接绑定。

### 收编 / 启用 / 停用

- **收编**：把文件当前的内容收成一张新卡，并把该文件绑定到这张卡。
- **启用**：把卡片正文写入文件。若文件里已有手写内容，会先收编再替换。
- **停用**：删除该指令文件（原文进备份），位置保留为带「已移除」标记的行，之后可以再次绑定。

### 选择与批量操作

**管理**按钮把卡片列表切换到选择态。选中的卡片可以：

- 导出为 JSON 包；
- 批量添加或移除标签；
- 删除（确认框会说明将一并删除多少个文件）。

选择范围跟随当前的搜索与标签筛选；「全选」只作用于可见卡片。

### 检索

默认按名称、描述、标签检索。打开 **含正文** 后，卡片正文也由宿主参与匹配，命中的行会显示带高亮的片段。

### 备份

每次写入前，旧内容会快照到 `$DSH_HOME/agents-cards/backup/`：

- 快照按内容寻址，并按文件去重；
- 每个文件默认保留最近 **20** 份不同内容（设置中可调 5–100）；
- 快照会记录当时持有该文件的卡片，因此**还原**会同时恢复字节与绑定；
- 遗留或孤立的快照可以在 **设置 → 数据** 中清理。

### 体检

**体检**页签报告：空卡片、内容重复的卡片、空的指令文件（它们仍会进入上下文链）、指向不存在卡片或文件的绑定、以及绑定后被改动过的文件。每条问题都附带可执行的操作。

### 设置

设置保存在宿主侧（`settings.json`），对所有工作区生效。见 [设置项](#设置项)。

## 写入方式

- **纯文件。** 绑定把卡片正文原样写入，然后把 hash 记到 `bindings.json`。
- **原子替换。** 先写同目录的临时文件，再改名覆盖目标文件。
- **冲突检测。** 文件字节与记录的 hash 不符时，绑定返回 `409`，等待显式覆盖；覆盖前会先备份当前字节。
- **路径守卫。** 只接受项目根或全局指令根之内、且文件名属于四类指令文件的路径。
- **先备份。** 任何破坏性写入之前都会留下快照。

## 快捷键

| 按键 | 位置 | 行为 |
|---|---|---|
| `Tab` / `Shift+Tab` | 卡片列表 | 在卡片之间移动焦点 |
| `Enter` | 卡片列表 | 打开当前卡片 |
| `Esc` | 编辑器 | 关闭编辑器（草稿保留） |
| `Ctrl`/`⌘` + `S` | 编辑器 | 保存 |
| `Esc` | 选择态 | 退出选择态 |

点击详情区以外的任何位置也会关闭编辑器；点击详情区内部不会。

## 设置项

| 设置 | 默认值 | 范围 | 作用 |
|---|---|---|---|
| `depth` | `6` | 0–12 | 扫描的最大目录深度 |
| `maxDirs` | `2000` | 200–10000 | 单次扫描的目录预算，超出后结果标记为截断 |
| `keepBackups` | `20` | 5–100 | 每个文件保留的不同快照数 |
| `ignore` | — | 列表 | 扫描时额外跳过的目录名 |
| `view.showRemoved` | `true` | 布尔 | 已移除/已停用的位置是否以行保留 |
| `confirm.adopt` | `true` | 布尔 | 收编外来内容前是否确认 |
| `confirm.disable` | `true` | 布尔 | 停用或删除指令文件前是否确认 |
| `confirm.overwrite` | `true` | 布尔 | 覆盖已改动的文件前是否确认 |
| `confirm.backups` | `true` | 布尔 | 还原或删除备份前是否确认 |

## HTTP 接口

所有路由为同源，前缀 `/-/agents-cards`，经过宿主 connection 的信任栅栏。

| 分组 | 接口 |
|---|---|
| 状态 | `GET /state`、`GET /workspaces`、`GET /discover`、`GET /storage` |
| 卡片 | `GET /cards`、`GET /card/body`、`GET /search`、`GET /export/card`、`GET /export/bundle` |
| 卡片写入 | `POST /card`、`POST /card/duplicate`、`POST /card/delete`、`POST /card/merge`、`POST /cards/order`、`POST /cards/batch`、`POST /import` |
| 位置 | `POST /bind`、`POST /unbind`、`POST /adopt`、`POST /location/delete`、`POST /location/unpin`、`POST /empty-file/delete` |
| 绑定 | `POST /binding/overwrite`、`POST /binding/adopt`、`POST /binding/remove` |
| 备份 | `GET /backups`、`GET /backup/read`、`GET /backup/orphans`、`POST /restore`、`POST /backup/delete`、`POST /backup/delete-many`、`POST /backup/orphans/purge` |
| 诊断与设置 | `GET /diagnose`、`GET /settings`、`POST /settings` |

## 数据目录

```text
$DSH_HOME/agents-cards/
├── library/<cardId>/AGENTS.md
├── library/<cardId>/meta.json
├── backup/                 # 快照文件
├── backups.json            # 快照清单（文件、hash、大小、cardId）
├── bindings.json           # 文件 → { cardId, hash, updatedAt }
└── settings.json           # 宿主侧设置
```

## 目录结构

```text
index.js          # 插件入口：创建卡片库、注册路由
lib/
  routes.js       # /-/agents-cards 下的 HTTP 接口
  store.js        # 卡片库、绑定、备份、设置
  locations.js    # 指令文件位置与工作区解析
  paths.js        # 根目录与路径守卫
  scan.js         # 有界递归扫描
  files.js        # 原子读写
  binding.js      # 正文归一化与哈希
client.js         # 浏览器面板（React，无构建步骤）
locale/           # 面板元数据（中 / 英）
docs/             # 插件详情文档
test/             # node:test 测试
```

## 开发

```sh
npm run check      # 对每个入口做语法检查
npm test           # 绑定、存储、扫描、路由四组测试
node test/e2e.mjs  # 端到端冒烟：真实 HTTP 服务 + 真实文件（54 项）
```

浏览器半是由宿主加载的普通 ES 模块，没有构建步骤。

## 已知限制

- 新建或重写的指令文件对**已经在运行**的会话不一定立即生效；新开会话最可靠。
- 一个文件只放一张卡。需要组合规则时，请写在同一张卡里。
- 过大的指令文件可能超出宿主的指令预算；建议让一张卡保持聚焦。
- 同一个指令文件不要同时交给两个写入方管理。
- 检索只匹配卡片正文（大小写不敏感的子串），不检索工作区里的其他文件。

## 许可

[MIT](./LICENSE)
