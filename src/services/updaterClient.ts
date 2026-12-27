export const CURRENT_OVERLAY_VERSION = '0.12.0';
const RELEASES_API_URL = 'https://api.github.com/repos/solucionesos/ancalagonsc-overlay/releases/latest';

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
    const res = await fetch(RELEASES_API_URL, {
      headers: { Accept: 'application/vnd.github+json' },
    });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      tag_name?: string;
      html_url?: string;
      published_at?: string;
      assets?: Array<{ name?: string; browser_download_url?: string }>;
    };
    const tag = String(data.tag_name || '').trim();
    if (!tag) return null;
    const latestVersion = tag.replace(/^v/i, '');
    const assets = Array.isArray(data.assets) ? data.assets : [];
    const exeAsset = assets.find((a) => a.name?.toLowerCase().endsWith('.exe'));
    const msiAsset = assets.find((a) => a.name?.toLowerCase().endsWith('.msi'));
    const releaseUrl =
      data.html_url || 'https://github.com/solucionesos/ancalagonsc-overlay/releases';
    const downloadUrl =
      exeAsset?.browser_download_url || msiAsset?.browser_download_url || releaseUrl;

    return {
      currentVersion: CURRENT_OVERLAY_VERSION,
      latestVersion,
      hasUpdate: isNewerVersion(latestVersion, CURRENT_OVERLAY_VERSION),
      downloadUrl,
      releaseUrl,
      publishedAt: data.published_at || '',
    };
  } catch {
    return null;
  }
}
