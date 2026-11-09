import { readFileSync, existsSync } from 'node:fs';
import { parseEnv } from 'node:util';
import { networkInterfaces } from 'node:os';
import { fileURLToPath } from 'node:url';
export const root = fileURLToPath(new URL('../', import.meta.url));
export const nodeVersion = readFileSync(new URL('../.nvmrc', import.meta.url), 'utf8').trim();
export function readEnvironment(directory, files, inherited = process.env) {
  let result = {};
  for (const file of files) {
    const path = `${directory}/${file}`;
    if (existsSync(path)) result = {...result, ...parseEnv(readFileSync(path, 'utf8'))};
  }
  return {...result, ...inherited};
}
export function apiEnvironment() { return readEnvironment(`${root}/apps/api`, ['.env']); }
export function mobileEnvironment() {
  return readEnvironment(`${root}/apps/mobile`, ['.env', '.env.development', '.env.local', '.env.development.local']);
}
export function validateApi(env) {
  const port = Number(env.PORT ?? 3000);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw Error('PORT must be an integer from 1 to 65535.');
  if (!env.ORS_API_KEY?.trim() || /replace|your[-_]|placeholder/i.test(env.ORS_API_KEY)) throw Error('Configure ORS_API_KEY privately in apps/api/.env or the shell environment.');
  return port;
}
export function validateUrl(value) {
  try {
    const url = new URL(value);
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.search || url.hash || url.pathname !== '/') throw Error();
    return url.origin;
  } catch { throw Error('EXPO_PUBLIC_API_URL must be an HTTP(S) origin without credentials, path, query or fragment.'); }
}
export function lanUrl(port, host, interfaces = networkInterfaces()) {
  const addresses = [...new Set(Object.values(interfaces).flat().filter(item => item && item.family === 'IPv4' && !item.internal).map(item => item.address))];
  if (host && !addresses.includes(host)) throw Error('WALKIE_DEV_HOST must match a local external IPv4 address.');
  if (!host && addresses.length !== 1) throw Error('Cannot select one LAN address. Set WALKIE_DEV_HOST to the computer IPv4 address reachable by your phone.');
  return validateUrl(`http://${host ?? addresses[0]}:${port}`);
}
export async function checkHealth(baseUrl, fetcher = fetch) {
  try {
    const response = await fetcher(`${baseUrl}/api/health`, {signal:AbortSignal.timeout(3000), redirect:'error'});
    const data = await response.json();
    if (!response.ok || JSON.stringify(data) !== '{"status":"ok"}') throw Error();
  } catch { throw Error('Backend health check failed. Start the API and check networking/configuration.'); }
}
export function assertNode() {
  if (process.versions.node !== nodeVersion) throw Error(`Use Node ${nodeVersion} (see .nvmrc).`);
}
