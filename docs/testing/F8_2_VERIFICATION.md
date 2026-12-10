# F8-2 — Storage and downloader: design, invariants, verification

Status: **implemented, draft PR (stacked on F8-1). iPhone-unverified: the native file adapter and real network have not run on a device.** No production UI (that is F8-5), no 3D, no map engine.
Code: `apps/mobile/src/offline/*` (service, store, layout, integrity, fetcher, native adapter, in-memory test adapter), pure journal schema in `packages/shared/src/offline/journal.ts`, dev harness `src/offline/dev/OfflinePacksDevScreen.tsx` (dev builds only).

## Layout (per account, `Paths.document/walkie-maps/<uid>/`)

```
index.json                                  per-account pack index (versioned, validated; another account's file is never used)
packs/<packId>/manifest.json                written LAST, atomically; its presence = every listed tile verified
packs/<packId>/journal.json                 only while downloading: which tiles are safely on disk (size + SHA-256)
tiles/<layerKey>/<z>/<x>/<y>.<ext>          ONE copy of each tile, shared by every pack of the account that needs it
```
`layerKey` = `<sourceId>@<version>`; a new data version is a new namespace. All identifiers are validated before they become path segments (`layout.ts`, tested with traversal inputs). `packId` is lowercase (case-insensitive file systems).

## Guarantees and how they are enforced

| Requirement | Mechanism | Tests (`apps/mobile/test/offline-*.test.ts`) |
|---|---|---|
| AC1 no forbidden/unverified source | gate in `planPack` (domain) and again in `prepare`/`download` (service mode `production`/`development`); non-`xyz` access fails before any request | `AC1: forbidden/unverified…` |
| AC2 estimate + explicit confirmation before every download | `prepare()` returns the estimate and budget decision; `download()` refuses without `confirmed: true` and with another plan's confirmation; budget re-checked inside the lock from current state | `estimate, explicit confirmation…`, `wrong-account…stale confirmation` |
| AC2 budgets can never be exceeded | per-pack, total and free-space limits checked **synchronously right before each tile is kept** (so concurrent workers cannot overshoot); shared tiles count once toward the total | `actual bytes are enforced tile by tile…`, `total budget counts shared tiles once` |
| AC3 interrupted/cancelled/failed/corrupt never complete; retry resumes | journal after every N tiles and on stop; manifest only after all tiles verified; tiles on disk but not in the journal are adopted only if they verify (format + hash); resume refetches only what is missing | `cancel mid-way… resuming fetches ONLY the missing tiles`, `HTTP 404, an HTML error page, a truncated PNG`, `changed route does not resume an old journal` |
| Integrity | each tile: format signature, size cap, SHA-256 recorded; `verify()` shallow (exists + size) or `deep` (re-read + re-hash); manifest hash recorded in the index detects a swapped manifest | `detects missing, truncated and altered tiles`, `swapped or edited manifest` |
| Atomic writes | every write is tmp + move (`writeAtomic`); order: tile → journal → manifest → index switch → journal removed | crash matrices below |
| AC5 safe deletion, shared tiles | pack marked `deleting` (durable) → only tiles **no other pack's manifest, no other pack's journal, no running download** references are removed → directory → index entry; interrupted deletion is finished by `reconcile()` | `second pack over the same corridor…`, `partial overlap…`, `half-finished (downloading) pack…`, `RUNNING download protects…`, delete crash matrix |
| AC15 account isolation | one root per uid; a foreign index/manifest/journal is rejected; plans of another uid rejected | `account isolation` |
| Replace ("Posodobi") | old pack stays complete until the new one is; one index write switches the plan; old pack's unshared tiles removed afterwards | `replace…`, replacement crash matrix |
| No background work | foreground only; no task manager, location, AppState or F7 import (test scans every file) | `stays foreground and out of F7` |

### Crash matrices (fault injection, `memory-files.ts`)
`crashAt(k)` throws at the k-th mutating file operation, leaving the files exactly as a killed process would. For **every** k of (a) a full download, (b) deleting one of two packs that share tiles, (c) a replacement download: restart a fresh service on the same files → `reconcile()` → finish → assert: no temp files, every complete pack verifies **deep**, every tile on disk is referenced by some manifest/journal (no orphans), the other pack is intact, exactly one complete pack per plan, and a download re-fetches at most `tiles + 4` tiles over both runs.

## Reconcile (call once at app start, before any download)
Removes `*.tmp`; promotes a downloading pack that already has a valid manifest (crash right after the manifest; supersedes an old pack of the same plan); drops `complete` entries whose manifest is missing/altered and `downloading` entries without a journal; finishes `deleting`; adopts unknown pack directories or removes them; rebuilds a corrupt index from the directories; deletes unreferenced tile files. Idempotent (tested).

## Known limits (not hidden)
* **Only `xyz` access is downloadable.** The preferred sources (Mapterhorn, Protomaps) are PMTiles archives: a `pmtiles-range` reader needs a gzip decompression dependency (e.g. `fflate`) and your approval (see `docs/product/F8_DATA_SOURCES.md` §3). The pack model does not change.
* **Backup exclusion:** expo-file-system has no iCloud-backup exclusion; packs would be backed up (R8) until a small native module/config exists.
* **No Wi-Fi-only** (no network-state module, D4): the confirmation shows the estimate; the UI (F8-5) must warn about mobile data.
* Orphan tiles left by an *abandoned* download are collected by `reconcile()` only (not counted in `usage()` meanwhile).
* SHA-256 is pure TypeScript (no native crypto dependency): 42 MiB/s on desktop Node; **Hermes speed on the iPhone is unmeasured** and bounds deep-verify time (hasher is injectable, `Hasher`).
* The in-memory adapter models atomic rename and ENOSPC but not iOS file-system behaviour.

## What I ran
`npm run verify` (see the PR) and `cd apps/mobile && npx tsx --test test/offline-*.test.ts` (38 tests) and `npx jest --runInBand test/OfflinePacksDev.ui.test.tsx`.

## iPhone checks (cannot be automated; needs a new EAS development build only if native modules changed: this PR adds none)
Reach the harness: route details → map card **3D** → right-hand buttons → **database** icon (dev builds only). Use `lovrenska-jezera` (about 5.6 MB at z8–14; this harness uses z10–14).
1. **1 Estimate** then **2 Confirm and download** on Wi-Fi: progress reaches the total; `complete: N tiles` appears; **Verify (deep)** says `ok=true` and prints the time it took (this is the Hermes hashing speed in practice).
2. Airplane mode on, **Verify (deep)** still ok; **Usage** shows plausible free space.
3. Start a download, press **Cancel** halfway, then Estimate shows `resumable true`; confirm again: only the missing tiles are fetched (`reused` > 0 in the progress line).
4. Start a download and **swipe the app away** mid-way, relaunch, open the harness, press **Reconcile** then Estimate (resumable) and finish the download; **Verify (deep)** ok.
5. Download both routes, delete one: **Verify (deep)** of the other stays ok (shared tiles kept); **Delete all** returns **Usage** to 0.
6. (Optional) fill the phone's storage nearly full and try a download: it must stop with a clear `disk-full`/budget message and resume after freeing space.
Record the timings and any failure text.
