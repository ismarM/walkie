import express, { type RequestHandler, type Router } from 'express';
import { existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import type { ApiError } from '@walkie/shared';

// F6C C2: serves the committed catalogue files (catalogue/v1/...) read-only, exactly as a static host would.
// It is a development and fallback server; production hosting is a separate decision (DC18) and needs no code from here.
// Only the documented file shapes are served: no directory listing, no review sheets, no dotfiles, no traversal.

const VERSION = String.raw`\d{4}-\d{2}-\d{2}\.\d+`;
const FILES: {pattern: RegExp; cache: string; type?: string}[] = [
  // The only mutable file: always revalidated, so a new catalogue version is noticed within minutes.
  {pattern: /^manifest\.json$/, cache: 'public, max-age=300, must-revalidate'},
  // Everything below a version directory never changes once published.
  {pattern: new RegExp(`^${VERSION}/index\\.json$`), cache: 'public, max-age=31536000, immutable'},
  {pattern: new RegExp(`^${VERSION}/routes/[a-z0-9-]{1,64}\\.json$`), cache: 'public, max-age=31536000, immutable'},
  {pattern: new RegExp(`^${VERSION}/report\\.json$`), cache: 'public, max-age=31536000, immutable'},
  // The ODbL derived-database export (DC12).
  {pattern: new RegExp(`^${VERSION}/catalogue\\.geojson$`), cache: 'public, max-age=31536000, immutable', type: 'application/geo+json; charset=utf-8'},
];

/** The directory that contains `v1/`: WALKIE_CATALOGUE_DIR, or `catalogue/` found from the working directory upwards. */
export function findCatalogueRoot(env: NodeJS.ProcessEnv = process.env, start = process.cwd()): string | null {
  if (env.WALKIE_CATALOGUE_DIR) return existsSync(join(env.WALKIE_CATALOGUE_DIR, 'v1/manifest.json')) ? resolve(env.WALKIE_CATALOGUE_DIR) : null;
  for (let dir = resolve(start); ; dir = dirname(dir)) {
    if (existsSync(join(dir, 'catalogue/v1/manifest.json'))) return join(dir, 'catalogue');
    if (dirname(dir) === dir) return null;
  }
}

export function catalogueStatic(root: string | null = findCatalogueRoot()): Router {
  const router = express.Router();
  const notFound: RequestHandler = (_req, res) => {
    res.status(404).json({error: {code: 'INVALID_REQUEST', message: 'Catalogue file not found.'}} satisfies ApiError);
  };
  router.use('/catalogue/v1', (req, res, next) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') { res.set('Allow', 'GET, HEAD').status(405).json({error: {code: 'INVALID_REQUEST', message: 'The catalogue is read-only.'}} satisfies ApiError); return; }
    const path = req.path.replace(/^\//, '');
    const match = FILES.find(file => file.pattern.test(path));
    if (!root || !match) { notFound(req, res, next); return; }
    res.sendFile(join('v1', path), {
      root, dotfiles: 'deny', etag: true, lastModified: false, acceptRanges: false, cacheControl: false,
      headers: {'Cache-Control': match.cache, 'Content-Type': match.type ?? 'application/json; charset=utf-8', 'X-Content-Type-Options': 'nosniff'},
    }, error => { if (error && !res.headersSent) notFound(req, res, next); });
  });
  return router;
}
