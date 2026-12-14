# F8 PMTiles reader — verification

Scope: a PMTiles v3 range reader that lets the F8-2 downloader fill packs from terrain and basemap archives. It adds the `fflate` dependency (see below). It does **not** choose a renderer and does not start F8-3/F8-4.

## Design
| Piece | File | Notes |
|---|---|---|
| Format | `apps/mobile/src/offline/pmtiles/format.ts` | Header (127 B), Hilbert tile ids, varint directories, capped gunzip with gzip-trailer (CRC-32 + length) check. Every number from the network is range-checked. |
| Range I/O | `pmtiles/range.ts` | `RangeReader` port + HTTPS adapter: 20 s timeout, `Range`/`If-Match`, requires 206 and a matching `Content-Range`, refuses a 200 (server would send the whole 100+ GB archive), caps a read at 8 MiB. |
| Archive | `pmtiles/archive.ts` | Lazy header/root/leaf directories (LRU cache of 128), leaf depth ≤ 3, ETag pinned (registry `etag` or first response) and sent as `If-Match`; a changed archive stops the download (`integrity`). |
| Fetcher | `pmtiles/fetcher.ts` | `pmtilesTileFetcher` is a normal `TileFetcher`; `routedTileFetcher` sends `xyz` sources to HTTP and `pmtiles-range` sources to the reader. Archive tile type must match `source.format`. |

* **Pack format unchanged.** The service still works per tile, so resume, cancel, partial downloads, per-tile SHA-256, atomic writes, shared-tile dedup and safe deletion are the F8-2 code paths, unmodified. A pack stores the tile **after tile decompression** (raw MVT / PNG / WebP): it does not depend on how an archive was compressed and a renderer does not need gzip.
* **Explicit opt-in.** `ServiceDeps.supportedAccess` defaults to `['xyz']`; a build must pass `SUPPORTED_ACCESS` (both) to download PMTiles sources. Anything else fails in `prepare` before a request.
* **Partial downloads** = F8-2 resume: tiles already stored (and size-verified) are not read again; only directories and missing tiles are requested.
* **Unsupported:** brotli and zstd compression (clear `unsupported-source` error; the two candidate archives use gzip/none), AVIF tiles, `hosted-pack`.
* **Request pattern:** one range request per tile plus one per directory. Coalescing adjacent tiles is possible later; a corridor pack is ~10–500 tiles.

## New dependency: `fflate` 0.8.4 (MIT, no dependencies)
Purpose: gunzip of PMTiles directories and gzip-compressed MVT tiles (React Native has no gzip API). Used only in `pmtiles/format.ts` through the streaming `Gunzip` class so decompression can be capped while inflating. Pure JS, no native code, so **no new EAS build is needed**.

## Automated results (all deterministic, no network)
`apps/mobile/test/pmtiles-format.test.ts`, `pmtiles-archive.test.ts`, `pmtiles-service.test.ts`, with a test-only PMTiles *writer* in `pmtiles-fixture.ts`.

* Hilbert tile ids: z0–z6 bijection and adjacency, known z1/z2 values, 500 random round trips up to z26.
* Directories: round trip, run-length and offset compaction, 10 hostile inputs (truncated, trailing bytes, non-ascending, out-of-region, zero length, endless varint, implausible count).
* Header: 12 malformed variants. Gzip: size cap while inflating (a 5 MB zero page), corrupt/truncated stream, bit flip.
* Archive: leaf directories, caching, run entries, self-referencing leaf (depth limit), ETag change / pinned mismatch, failed open does not poison.
* Range adapter: 200 / 412 / 503+Retry-After / wrong Content-Range / short body / http URL / oversized request / timeout / user abort.
* Service end to end (fake archive): full download + deep verify, cancel then resume reads only the missing tiles, 503/429/network retries, missing tile → clear error, archive replaced between sessions → `integrity` and nothing mixed, gzip MVT stored raw, two packs sharing tiles + safe deletion, opt-in refusal.

## Live check against the real archives (developer scripts, not CI)
`npx tsx scripts/f8-pmtiles/smoke.ts` and `scripts/f8-pmtiles/e2e.ts storzic` (in-memory store, development mode). Results on 2026-12-14 are in the PR description.
