# Catalogue hosting and publishing (F6C C2)

Status: **prepared, nothing deployed.** No paid infrastructure is created by this repository, and no catalogue
host depends on a developer laptop being online once one is chosen (decision DC18 is still open).

The catalogue is a directory of immutable JSON files plus one small mutable pointer (`manifest.json`). Any static
host or object store can serve it. There is no server code, no database and no cold start. The file contract and the
client rules are in [API_CONTRACT.md](API_CONTRACT.md#static-catalogue-files--f6c-c2).

## What gets hosted

Copy the repository's `catalogue/v1/` directory as is (the path structure is part of the contract):

```
v1/manifest.json
v1/<version>/index.json
v1/<version>/routes/<id>.json
v1/<version>/catalogue.geojson    the ODbL derived-database export (content type application/geo+json); the app does not read it
v1/<version>/report.json          optional; the app does not read it
```

Do **not** publish `review-*.md` (internal review sheets; the dev API refuses them as well). Sizes of the current
release are in [F6C_VERIFICATION.md](testing/F6C_VERIFICATION.md); at 1 000 routes the index is expected to stay under
1.4 MB raw and 250 KB compressed (a test enforces the budget).

## Required headers

| Path | `Cache-Control` | Notes |
|---|---|---|
| `v1/manifest.json` | `public, max-age=300, must-revalidate` | the only file that changes |
| `v1/<version>/**` | `public, max-age=31536000, immutable` | never changes once published |
| all | `Content-Type: application/json; charset=utf-8`, `X-Content-Type-Options: nosniff` | |

Also: serve over HTTPS only (the manifest is the trust anchor; hashes inside it protect everything else), enable gzip or
Brotli (the index compresses to about a quarter), and send an `ETag` (every host listed below does by default).
No CORS headers are needed for the native app.

## Publishing procedure

1. `npm run catalogue:check` and `npm run verify` pass on the commit to publish.
2. Upload `v1/<version>/` first (all files).
3. Upload `v1/manifest.json` **last**. Until it changes, no client sees the new version, so a half-finished upload is
   harmless. A client that already holds the new manifest can always find every file it names.
4. Keep the previous `<version>/` directories online for at least 30 days: installed apps may still be on the
   previous version, and the client keeps one fallback version.
5. Rolling back = upload the previous manifest again. (Clients refuse a version older than the one they hold, so
   a rollback is published as a **new, higher** revision with the old content; see `release.revision` in
   `data/catalogue/batches.json`.)

## Hosting evaluation (DC18; none is selected or deployed)

Figures marked † are from the providers' public pages on 2026-12-08 and **must be re-checked in the console before relying on them**; the Firebase
pages disagree with each other on transfer (360 MB/day on the pricing page, 10 GB/month on the Hosting quotas page).

| Option | Cost at this scale | Strengths | Weaknesses / risks |
|---|---|---|---|
| **Firebase Hosting** (the project already uses Firebase for sign-in and Firestore) | Spark plan: 10 GB storage and a daily/monthly transfer allowance†; Blaze beyond | Same console, project and CLI as today; global CDN and HTTPS included; per-path `headers` in `firebase.json`; versioned releases with one-command rollback; no server code | On Spark an exhausted allowance **switches the product off for the rest of the month**† (an outage, not a bill); the transfer figure is ambiguous; release history counts against storage |
| Cloudflare R2 + custom domain | free tier: 10 GB storage, 1 M writes, 10 M reads, **free egress**† | No egress fees, S3-compatible, `Cache-Control` set per object on upload | Needs a domain (or `r2.dev`, not for production); a second vendor and credential set; no built-in rollback (re-upload the old manifest) |
| Google Cloud Storage bucket (+ Cloud CDN) | cents per month at this size | Same Google account as Firebase; object metadata for headers | Bucket-only serving has no CDN or HTTPS-with-own-domain by itself; billing account needed from day one |
| GitHub Pages from a release branch | free | No new account or secret; the data is public anyway (ODbL) | Fixed 10-minute cache lifetime and no custom headers, so the manifest rule and `immutable` cannot be set; soft bandwidth limit; repository must be public for the free plan |

**Recommendation (not a decision):** Firebase Hosting first, because it adds no vendor, the headers and rollback fit the contract, and the traffic
is far below any allowance (about 200 KB per user per month; see below). Two safeguards before any deployment: put the project on Blaze with a low
budget alert (so exhausting the free allowance costs cents instead of an outage), and publish `manifest.json` last. **Cloudflare R2 is the
fallback** if free egress or a vendor split matters. The app only needs the base URL to change; the files and the contract are identical on every host.

Traffic estimate for the current release: a first launch downloads the manifest (about 1 KB) and the index
(about 130 KB, about 35 KB compressed), then each opened route (20–60 KB). A returning launch costs one conditional
manifest request. At 10 000 monthly users that is well under 10 GB a month.

Firebase Hosting `headers` (illustrative; copy into the hosting config when a host is chosen):

```json
{"hosting": {"public": "catalogue", "headers": [
  {"source": "/v1/manifest.json", "headers": [{"key": "Cache-Control", "value": "public, max-age=300, must-revalidate"}]},
  {"source": "/v1/**/*.json", "headers": [{"key": "Cache-Control", "value": "public, max-age=31536000, immutable"}]}
]}}
```

Both rules match the manifest. Which `Cache-Control` wins depends on the host, so after a real deployment check the
manifest and one detail file with `curl -I` and adjust the order or the glob until they match the table above.

## Switching the app to a hosted catalogue

The app's data layer (C3) reads the catalogue base URL from configuration. Development uses the API origin
(`/catalogue/v1`); production points at the static origin. Nothing else changes, because the contract is identical.
The licence notices (ODbL, GURS CC BY 4.0, Eurostat CC BY 4.0) travel inside `manifest.json` and every detail file.

## ODbL export (before the first public release)

`<version>/catalogue.geojson` is built with every release from the same records as the route files (one `LineString` feature per route with its
OSM relation, tags and licence notice; pinned in the manifest as `files.export`). It must be hosted next to the other files; publishing it is how
the share-alike offer for the derived database is met. A test checks its hash and that it carries every route.

## Not done here

- No deployment, no DNS, no domain, no bucket, no CI publish job. Each needs an explicit decision and credentials
  that must never be committed.
