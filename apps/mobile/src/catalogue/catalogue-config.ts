// F6C C3: where the static catalogue lives. Development: the API origin (`npm run device` already tunnels it).
// Production: a static host chosen later (DC18); only this URL changes, the contract is identical.
export function catalogueBaseUrl(apiUrl: string | undefined): string | null {
  if (!apiUrl) return null;
  let url: URL;
  try { url = new URL(apiUrl); } catch { return null; }
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.search || url.hash) return null;
  return `${url.origin}${url.pathname.replace(/\/+$/, '')}/catalogue/v1`;
}
