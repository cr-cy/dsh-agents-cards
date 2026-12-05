# Instruction cards · Details

## What it is

A library of **`AGENTS.md` documents**. Each card is one complete Markdown file: the name and description are metadata, the body is the file itself.

Unlike tools that split a file into sections, nothing is split here. One instruction file (for example a project's `AGENTS.md`) holds exactly one card at a time. To change what the file says, bind a different card; the previous card stays in the library.

## Card library

- Location: `$DSH_HOME/agents-cards/library/<cardId>/`
- Body: `AGENTS.md` — editable in any editor, diffable, committable
- Metadata: `meta.json` — name, description, tags, timestamps, body hash, byte size

## Locations and bindings

A **location** is one instruction file:

- Global: `$DSH_HOME/AGENTS.md` and `CLAUDE.md`, plus the same names under `$DSH_AGENTS_HOME` (default `~/.agents`).
- Project: every level from the project root to the working directory.

A bound file contains the card body and nothing else — no markers, no hash header. Which card a file holds is recorded in `$DSH_HOME/agents-cards/bindings.json`:

```json
{ "C:\\repo\\AGENTS.md": { "cardId": "7f3a9c", "hash": "sha256:…", "updatedAt": 1796220000000 } }
```

- `hash` is the body hash at write time. If the file is edited afterwards, the next bind returns `409` until the overwrite is confirmed.
- Bindings are local. Cloning a repository copies the Markdown, not the library relation.

## Adopt, bind, unbind

- **Adopt**: turn the existing bytes of a location into a card, then manage that location with cards.
- **Bind onto non-empty content**: the old content is adopted first, then replaced by the chosen card. The old content survives as a card.
- **Unbind**: delete the instruction file and drop the binding. The bytes go to the backups, and the location stays visible as a pinned row so it can be bound again.

## Safety

- Every write is preceded by a snapshot in `$DSH_HOME/agents-cards/backup/`. Snapshots are content-addressed: identical bytes for the same file are stored once, so repeated bind/unbind cycles do not pile up.
- Each snapshot records the card that owned the file, so a restore brings back the bytes **and** the binding.
- Writes use a temporary file in the same directory followed by a rename, so a failed write never leaves a half-written instruction file.
- A file whose bytes no longer match its recorded hash is never overwritten silently.
- Only instruction files inside the project root or a global root can be written; anything else is rejected.

## Known limitations

- A newly written instruction file may not apply to an already running session; new sessions are the reliable path.
- One location holds one card. Compose multiple rules into one card instead of concatenating cards.
- Very large files can exceed the host's instruction budget.
- Two writers on the same instruction file are not coordinated.
