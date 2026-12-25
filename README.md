# dsh-agents-cards

> Reusable Markdown cards for `AGENTS.md` instruction files.

[English](./README.md) | [简体中文](./README.zh-CN.md)

[![npm](https://img.shields.io/npm/v/dsh-agents-cards.svg)](https://www.npmjs.com/package/dsh-agents-cards)
[![license](https://img.shields.io/npm/l/dsh-agents-cards.svg?v=1)](./LICENSE)

`dsh-agents-cards` is a DeepSeek Harness plugin that treats instruction files — `AGENTS.md`, `CLAUDE.md`, and their `.local` variants — as **bindings to reusable Markdown cards**.

- One card is one complete Markdown document.
- One instruction file holds exactly one card at a time.
- Files written by the plugin contain no markers, hashes, or managed blocks: the whole file is the card body.

## Highlights

- **Whole documents, not fragments.** A card is a single Markdown file; editing the card is editing that file.
- **Nothing hidden in your repository.** Bound files stay plain Markdown. The file-to-card mapping lives in the plugin's own state.
- **Adopt before replace.** Enabling a card over hand-written content first saves that content as a card, so nothing is lost.
- **Backups that survive.** Content-addressed snapshots, deduplicated per file, restorable together with their binding.
- **Bulk work where the cards are.** Select cards to export, tag, untag, or delete without leaving the card list.
- **Zero runtime dependencies.**

## Requirements

- DeepSeek Harness desktop `0.2.x` or `0.3.x` (the bundle declares `>=0.2.1-rc.1 <0.3.0-0 || >=0.3.0-rc.1 <0.4.0-0`)
- Node.js `>=22.19.0` for development only

## Install

This repository is a DSH **bundle**: `cordis.patch.yml` registers the host half (same-origin HTTP routes) and the browser half (the panel). It is published on npm as [`dsh-agents-cards`](https://www.npmjs.com/package/dsh-agents-cards), so the plugin manager can install it by package name.

1. Install the bundle through the DSH plugin manager.
2. Enable it. A sidebar entry named **Instruction cards** appears.
3. Restart DSH once after installation — the host half registers its routes at startup.

After that, browser-side changes reload with the page; host-side changes require a restart.

## Quick start

1. Open **Instruction cards** from the sidebar.
2. Go to **Workspaces**, pick a project, and scan it to list its instruction files.
3. Choose a card from a row and flip the switch to bind it to that file.
4. Go to **Cards** to edit the card's name, description, tags, and Markdown body.

## Concepts

### Card

A card is one directory under `$DSH_HOME/agents-cards/library/<cardId>/`:

```text
AGENTS.md   # the body — open it in any editor, diff it, commit it
meta.json   # name, description, tags, timestamps, body hash, size
```

### Location

A location is one concrete instruction file:

- **Global:** `$DSH_HOME/AGENTS.md`, `$DSH_HOME/CLAUDE.md`, and the same names under `$DSH_AGENTS_HOME` (default `~/.agents`).
- **Project:** every level from the project root to the working directory, each with `AGENTS.md` / `CLAUDE.md` / `AGENTS.local.md` / `CLAUDE.local.md`.
- **Nested:** files such as `packages/foo/AGENTS.md`. They load only when an agent actually touches that directory.

### Binding

A binding says which card a file currently holds. It is stored in `$DSH_HOME/agents-cards/bindings.json` as `file → { cardId, hash, updatedAt }`, never inside the document itself.

- `hash` is the body hash at write time. If the file changes on disk, the plugin reports it as *edited* instead of overwriting it silently.
- Bindings are local. Cloning a repository brings its Markdown, not the card library.

## Features

### Card library

Create, edit, duplicate, merge, delete, reorder, import, and export cards. Duplicate cards with identical content can be merged into one; their bindings move to the surviving card.

### Locations and scanning

**Scan** walks a project with a bounded depth and directory budget, lists nested instruction files, and lets you bind any of them. Paths are validated by rule — one of the four instruction file names, inside the project root or a global root — so a deep path can be bound even if it was never scanned.

### Adopt, bind, unbind

- **Adopt** turns the current bytes of a file into a new card and binds the file to it.
- **Bind** writes the card body into the file. If the file already holds hand-written content, it is adopted first, then replaced.
- **Unbind** deletes the instruction file (its bytes go to the backups) and keeps the location visible as a pinned row, so it can be bound again later.

### Selection and bulk actions

The **Manage** button switches the card list into selection mode. Selected cards can be:

- exported as a JSON bundle,
- tagged or untagged in one pass,
- deleted, after a confirmation that states how many files will be removed.

Selection follows the current search and tag filters; *select all* applies only to visible cards.

### Search

Cards are searched by name, description, and tags. Turn on **Include body** to search card bodies on the host as well; matching rows show a snippet with the hit highlighted.

### Backups

Every write snapshots the previous bytes into `$DSH_HOME/agents-cards/backup/`:

- snapshots are content-addressed and deduplicated per file;
- each file keeps the most recent **20** distinct versions by default (5–100 in settings);
- a snapshot records the card that owned the file, so **restore** brings back both the bytes and the binding;
- legacy or orphaned snapshots can be purged from **Settings → Data**.

### Health

The **Health** tab reports empty cards, duplicate cards, empty instruction files (they still enter the context chain), bindings pointing at missing cards or files, and files edited after binding. Each finding comes with its available actions.

### Settings

Settings are stored on the host (`settings.json`) and apply to every workspace. See [Settings reference](#settings-reference).

## How writing works

- **Plain files.** Binding writes the card body verbatim, then records the hash in `bindings.json`.
- **Atomic replace.** Writes go to a temporary file in the same directory and are renamed over the target.
- **Conflict detection.** If the file's bytes no longer match the recorded hash, a bind returns `409` and waits for an explicit overwrite. The overwritten bytes are backed up first.
- **Path guard.** Only files inside the project root or a global instruction root, and only the four instruction file names, are accepted.
- **Backup first.** Every destructive write is preceded by a snapshot.

## Keyboard

| Key | Where | Action |
|---|---|---|
| `Tab` / `Shift+Tab` | card list | move focus between cards |
| `Enter` | card list | open the focused card |
| `Esc` | editor | close the editor (drafts are kept) |
| `Ctrl`/`⌘` + `S` | editor | save |
| `Esc` | selection mode | leave selection mode |

Clicking anywhere outside the detail pane also closes the editor; clicking inside it does not.

## Settings reference

| Setting | Default | Range | Purpose |
|---|---|---|---|
| `depth` | `6` | 0–12 | Maximum directory depth of a scan |
| `maxDirs` | `2000` | 200–10000 | Directory budget per scan; beyond it results are marked truncated |
| `keepBackups` | `20` | 5–100 | Distinct snapshots kept per file |
| `ignore` | — | list | Extra directory names to skip while scanning |
| `view.showRemoved` | `true` | boolean | Keep removed or unbound locations visible as pinned rows |
| `confirm.adopt` | `true` | boolean | Ask before adopting hand-written content |
| `confirm.disable` | `true` | boolean | Ask before disabling or deleting an instruction file |
| `confirm.overwrite` | `true` | boolean | Ask before overwriting an edited file |
| `confirm.backups` | `true` | boolean | Ask before restoring or deleting backups |

## HTTP API

Routes are same-origin under `/-/agents-cards` and pass through the host connection trust fence.

| Group | Endpoints |
|---|---|
| State | `GET /state`, `GET /workspaces`, `GET /discover`, `GET /storage` |
| Cards | `GET /cards`, `GET /card/body`, `GET /search`, `GET /export/card`, `GET /export/bundle` |
| Card writes | `POST /card`, `POST /card/duplicate`, `POST /card/delete`, `POST /card/merge`, `POST /cards/order`, `POST /cards/batch`, `POST /import` |
| Locations | `POST /bind`, `POST /unbind`, `POST /adopt`, `POST /location/delete`, `POST /location/unpin`, `POST /empty-file/delete` |
| Bindings | `POST /binding/overwrite`, `POST /binding/adopt`, `POST /binding/remove` |
| Backups | `GET /backups`, `GET /backup/read`, `GET /backup/orphans`, `POST /restore`, `POST /backup/delete`, `POST /backup/delete-many`, `POST /backup/orphans/purge` |
| Diagnostics | `GET /diagnose`, `GET /settings`, `POST /settings` |

## Data layout

```text
$DSH_HOME/agents-cards/
├── library/<cardId>/AGENTS.md
├── library/<cardId>/meta.json
├── backup/                 # snapshot files
├── backups.json            # snapshot manifest (file, hash, size, cardId)
├── bindings.json           # file → { cardId, hash, updatedAt }
└── settings.json           # host-side preferences
```

## Project structure

```text
index.js          # plugin entry: creates the library, registers routes
lib/
  routes.js       # HTTP API under /-/agents-cards
  store.js        # card library, bindings, backups, settings
  locations.js    # instruction-file locations and workspace resolution
  paths.js        # roots and path guards
  scan.js         # bounded recursive scan
  files.js        # atomic reads and writes
  binding.js      # content normalization and hashing
client.js         # browser panel (React, no build step)
locale/           # panel metadata (zh / en)
docs/             # plugin detail documents
test/             # node:test suites
```

## Development

```sh
npm run check      # syntax check every entry point
npm test           # binding, store, scan and route suites
node test/e2e.mjs  # end-to-end smoke: real HTTP server, real files (54 checks)
```

The browser half is a plain ES module loaded by the host; there is no build step.

## Known limitations

- New or rewritten instruction files may not apply to **already running** sessions; a new session is the reliable way to pick them up.
- One file holds one card. To combine rules, write one card.
- Very large instruction files can exceed the host's instruction budget; keep cards focused.
- A single instruction file should not be managed by two writers at once.
- Search matches card bodies only (case-insensitive substring), not arbitrary files in the workspace.

## License

[MIT](./LICENSE)
