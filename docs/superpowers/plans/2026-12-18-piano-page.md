# Piano Page Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a bottom-tab Piano page that records per-system / per-measure BPM practice for today and shows an all-time statistics table, backed by synced markdown files.

**Architecture:** Pure core modules handle piece structure (`piano.json`) and monthly BPM logs (`piano/YYYY-MM.md`); runtime indexes entries and a dedicated page module renders today's grouped log, the stats table, and a piece-management subpage. Existing sync / backup / local-mode paths are extended with the new files.

**Tech Stack:** Vanilla ES modules, Node `node:test`, existing runtime/sync/local abstractions.

**Spec:** `docs/superpowers/specs/2026-12-18-piano-page-design.md`

## Global Constraints

- No XP / achievement changes; no server changes.
- Both English and Chinese copy via `tr()`.
- All preset systems/measures appear in stats even with zero records.
- BPM records reference stable IDs; renaming preserves history; deleting structure hides history without rewriting logs.
- Today's page only records `state.today`; no backfill UI.

---

### Task 1: Piano configuration core

**Files:**
- Create: `web/core/piano-config.mjs`
- Test: `test/piano-config.test.mjs`

**Interfaces:**
- Produces: `PIANO_FILE`, `newId(prefix)`, `emptyPianoConfig()`, `normalizePianoConfig(raw)`, `parsePianoConfig(text)`, `pianoConfigText(cfg)`, `findPiece`, `findSystem`, `findMeasure`, `addPiece`, `renamePiece`, `deletePiece`, `addSystem`, `renameSystem`, `deleteSystem`, `addMeasure`, `renameMeasure`, `deleteMeasure`, `nextMeasureLabel(system)`.

- [ ] Write failing tests for normalization (missing ids filled, bad shapes dropped), CRUD, and `nextMeasureLabel`.
- [ ] Implement `web/core/piano-config.mjs` with pure immutable-style CRUD returning a normalized config.
- [ ] Run `node --test test/piano-config.test.mjs` and make it pass.

### Task 2: Piano log, stats, and merge

**Files:**
- Create: `web/core/piano-log.mjs`
- Modify: `web/core/merge.mjs`
- Test: `test/piano-log.test.mjs`

**Interfaces:**
- Produces: `normalizeBpm(value)`, `lineFromPianoEntry(entry)`, `parsePiano(text)`, `addPianoEntry(text, entry)`, `removePianoEntry(text, id)`, `indexPiano(months)`, `pianoItemKey(pieceId, systemId, measureId)`, `pianoToday(entries, date)`, `pianoStats(cfg, entries)`; `mergePiano(base, remote, local)`.

- [ ] Write failing tests for line format, round-trip parsing, cleaning brackets, append/remove, index ordering, stats (max/latest/days/last date, empty preset rows), today grouping, and merge.
- [ ] Implement `piano-log.mjs`; add `mergePiano` via `mergeKeyed` keyed on record id.
- [ ] Run `node --test test/piano-log.test.mjs` and make it pass.

### Task 3: Sync, backup, local mode

**Files:**
- Modify: `web/sync.mjs`, `web/core/backup.mjs`, `web/local.mjs`
- Test: update `test/backup.test.mjs`, `test/local.test.mjs`, `test/sync.test.mjs`

- [ ] Add `piano/` to sync log prefixes, merge dispatch, commit message `piano: <date>`.
- [ ] Allow `piano.json` and `piano/YYYY-MM.md` in backup whitelist; add fixture/test.
- [ ] Include `piano.json` and `piano/` in `loadLocal` return (`pianoCfg`, `piano`).
- [ ] Run affected tests.

### Task 4: Runtime state, loading, tab, routing, i18n

**Files:**
- Modify: `web/runtime.mjs`, `web/app.mjs`, `web/core/tab-prefs.mjs`, `web/index.html`, `web/core/i18n.mjs`, `web/sw.js`
- Test: update `test/tab-prefs.test.mjs`

- [ ] Add piano state fields and `refreshDerived()` indexing via `indexPiano`.
- [ ] Load `piano.json` and `piano/` months in preview/local/live/mirror paths; ensure current month baseline is loaded.
- [ ] Add Piano tab button/icon and tab-prefs entry; handle `#piano` / `#piano-pieces` hash, titles, pushed-shell behavior, Android back.
- [ ] Add ZH translations for all piano copy.

### Task 5: Piano page and management subpage

**Files:**
- Create: `web/pages/piano.mjs`, `web/piano.css`
- Modify: `web/index.html`, `web/sw.js`, `web/app.mjs`

**Interfaces:**
- Produces: `renderPiano()`, `renderPianoPieces()`, `togglePianoPiece()`, `pickPianoTarget()`, `savePianoInput()`, `cancelPianoInput()`, `deletePianoRecord()`, `openPianoPieceSheet()`, `openPianoSystemSheet()`, `openPianoMeasureSheet()`, `removePianoPiece()`, `removePianoSystem()`, `removePianoMeasure()`.

- [ ] Implement today's accordion list with BPM chips, inline input, delete + undo.
- [ ] Implement stats table with piece filter and all preset rows.
- [ ] Implement management subpage with add/rename sheets and delete + undo/confirm.
- [ ] Wire app events, Enter/Escape handling, filter change, and styles.

### Task 6: Verification

- [ ] Run `npm test`.
- [ ] Run `npm run build` and confirm new files are in the bundle.
- [ ] Exercise the Piano flow in a local preview (add piece/system/measure, record multiple BPMs, delete, stats).
