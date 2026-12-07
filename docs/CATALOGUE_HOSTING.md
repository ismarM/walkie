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

## Candidate hosts (DC18; none is selected or deployed)

| Option | Cost at this scale | Notes |
|---|---|---|
| Firebase Hosting (project already used for sign-in) | free Spark tier: 10 GB storage, 360 MB/day transfer | `firebase.json` `headers` block below; deploy only the `catalogue/` directory |
| Cloudflare R2 + custom domain / Pages | free tier covers this; no egress fees | headers via `_headers` (Pages) or a Transform Rule |
| GitHub Pages from a release branch | free | no custom headers: `max-age=600` is fixed, so the manifest check still works but old versions are re-fetched after 10 min |
| Google Cloud Storage bucket + CDN | cents per month | set object metadata `Cache-Control` per prefix |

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

## Not done here

- No deployment, no DNS, no domain, no bucket, no CI publish job. Each needs an explicit decision and credentials
  that must never be committed.
- No `catalogue.geojson` export (the ODbL derived-database download, DC12). The per-route files already carry the
  data and attribution; the single-file export is scheduled with the first public hosting decision.
