// 软件和模型共用仓库，下载规则与 Play 的 library.play_release 保持一致
const repo = 'Noctfom/GalateaYGO';
export const releases = 'https://github.com/' + repo + '/releases';
const api = 'https://api.github.com/repos/' + repo + '/releases';
const tagFormat = /^play-v((?:0|[1-9][0-9]{0,6})(?:\.(?:0|[1-9][0-9]{0,6})){2})$/;
const maxBytes = 512 * 1024 * 1024;

export type PlayRelease = {
  version: string;
  name: string;
  url: string;
  size: number;
  sha: string | null;
};

function isObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

export function playRelease(row: unknown): PlayRelease | null {
  if (!isObject(row) || row.draft !== false || row.prerelease !== false ||
      typeof row.tag_name !== 'string' || !Array.isArray(row.assets)) return null;
  const tag = row.tag_name;
  const match = tagFormat.exec(tag);
  if (!match) return null;
  const version = match[1];
  const name = 'Galatea-Play-' + version + '-win-x64.zip';
  const candidates = row.assets.filter(asset => isObject(asset) && asset.name === name);
  if (candidates.length !== 1) return null;
  const asset = candidates[0];
  const url = releases + '/download/' + tag + '/' + name;
  if (asset.state !== 'uploaded' || asset.browser_download_url !== url ||
      !Number.isSafeInteger(asset.size) || asset.size <= 0 || asset.size > maxBytes) return null;
  const sha = typeof asset.digest === 'string' && /^sha256:[a-f0-9]{64}$/.test(asset.digest)
    ? asset.digest.slice(7) : null;
  return { version, name, url, size: asset.size, sha };
}

function newer(a: string, b: string) {
  const left = a.split('.').map(Number);
  const right = b.split('.').map(Number);
  for (let i = 0; i < left.length; i++) {
    if (left[i] !== right[i]) return left[i] > right[i];
  }
  return false;
}

export async function latestPlay(signal: AbortSignal, request = fetch): Promise<PlayRelease | null> {
  let latest: PlayRelease | null = null;
  for (let page = 1; page <= 10; page++) {
    const response = await request(api + '?per_page=100&page=' + page, {
      signal, credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer', cache: 'no-cache'
    });
    if (!response.ok) throw new Error('GitHub HTTP ' + response.status);
    const rows: unknown = await response.json();
    if (!Array.isArray(rows) || rows.length > 100 || rows.some(row => !isObject(row) || typeof row.tag_name !== 'string')) {
      throw new Error('Unexpected GitHub response');
    }
    for (const row of rows) {
      const release = playRelease(row);
      if (release && (!latest || newer(release.version, latest.version))) latest = release;
    }
    if (rows.length < 100) return latest;
  }
  throw new Error('Incomplete release list');
}
