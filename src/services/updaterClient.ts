import pkg from '../../package.json';

export const CURRENT_OVERLAY_VERSION: string = pkg.version;
const RELEASES_LATEST_URL = 'https://api.github.com/repos/solucionesos/ancalagonsc-overlay/releases/latest';
const RELEASES_LIST_URL = 'https://api.github.com/repos/solucionesos/ancalagonsc-overlay/releases?per_page=5';

export interface OverlayUpdateInfo {
  currentVersion: string;
  latestVersion: string;
  hasUpdate: boolean;
  downloadUrl: string;
  releaseUrl: string;
  publishedAt: string;
}

function parseSemver(v: string): [number, number, number] {
  const clean = v.replace(/^v/i, '').split('-')[0];
  const parts = clean.split('.').map((n) => Number.parseInt(n, 10) || 0);
  return [parts[0] || 0, parts[1] || 0, parts[2] || 0];
}

function isNewerVersion(latest: string, current: string): boolean {
  const [la, lb, lc] = parseSemver(latest);
  const [ca, cb, cc] = parseSemver(current);
  if (la !== ca) return la > ca;
  if (lb !== cb) return lb > cb;
  return lc > cc;
}

export async function checkLatestOverlayRelease(): Promise<OverlayUpdateInfo | null> {
  try {
    let data: {
      tag_name?: string;
      html_url?: string;
      published_at?: string;
      assets?: Array<{ name?: string; browser_download_url?: string }>;
    } | null = null;

    const res = await fetch(RELEASES_LATEST_URL, {
      headers: { Accept: 'application/vnd.github+json' },
    });
    if (res.ok) {
      data = await res.json();
    } else {
      const listRes = await fetch(RELEASES_LIST_URL, {
        headers: { Accept: 'application/vnd.github+json' },
      });
      if (listRes.ok) {
        const list = (await listRes.json()) as Array<NonNullable<typeof data>>;
        if (Array.isArray(list) && list.length > 0) {
          data = list[0];
        }
      }
    }
    if (!data) return null;
    const tag = String(data.tag_name || '').trim();
    if (!tag) return null;
    const latestVersion = tag.replace(/^v/i, '');
    const assets = Array.isArray(data.assets) ? data.assets : [];
    const msiAsset = assets.find((a) => a.name?.toLowerCase().endsWith('.msi'));
    const exeAsset = assets.find((a) => a.name?.toLowerCase().endsWith('.exe'));
    const releaseUrl =
      data.html_url || 'https://github.com/solucionesos/ancalagonsc-overlay/releases';
    const downloadUrl =
      msiAsset?.browser_download_url || exeAsset?.browser_download_url || releaseUrl;

    let runningVersion = CURRENT_OVERLAY_VERSION;
    try {
      const { getVersion } = await import('@tauri-apps/api/app');
      const v = await getVersion();
      if (v) runningVersion = v;
    } catch {
      // fallback a package.json en modo navegador
    }

    return {
      currentVersion: runningVersion,
      latestVersion,
      hasUpdate: isNewerVersion(latestVersion, runningVersion),
      downloadUrl,
      releaseUrl,
      publishedAt: data.published_at || '',
    };
  } catch {
    return null;
  }
}
