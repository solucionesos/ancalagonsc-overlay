import type { RefineryJob, ShardThreat, ShardThreatKind } from '../types';

function cleanBase(url: string): string {
  return (url || 'https://sc.ancalagongames.com').replace(/\/+$/, '');
}

function authHeaders(token?: string): Record<string, string> {
  return token && token.trim() ? { Authorization: `Bearer ${token.trim()}` } : {};
}

export async function fetchRefineryJobs(baseUrl: string, token?: string): Promise<RefineryJob[] | null> {
  try {
    const res = await fetch(`${cleanBase(baseUrl)}/api/refinery`, {
      headers: authHeaders(token),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { jobs?: RefineryJob[] };
    return Array.isArray(data.jobs) ? data.jobs : [];
  } catch {
    return null;
  }
}

export async function createRefineryJobApi(
  baseUrl: string,
  token: string | undefined,
  payload: {
    station: string;
    mineral: string;
    scu: number;
    method: string;
    duration_mins: number;
    is_fleet_offering: boolean;
    owner_name: string;
  },
): Promise<RefineryJob | null> {
  try {
    const res = await fetch(`${cleanBase(baseUrl)}/api/refinery`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...authHeaders(token) },
      body: JSON.stringify(payload),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { job?: RefineryJob };
    return data.job ?? null;
  } catch {
    return null;
  }
}

export async function markRefineryJobCollectedApi(
  baseUrl: string,
  token: string | undefined,
  id: string,
): Promise<boolean> {
  try {
    const res = await fetch(`${cleanBase(baseUrl)}/api/refinery/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', ...authHeaders(token) },
      body: JSON.stringify({ collected: true }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function deleteRefineryJobApi(
  baseUrl: string,
  token: string | undefined,
  id: string,
): Promise<boolean> {
  try {
    const res = await fetch(`${cleanBase(baseUrl)}/api/refinery/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      headers: authHeaders(token),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function publishShardThreatApi(
  baseUrl: string,
  payload: {
    shard: string;
    system: string;
    location_label: string;
    lat_deg?: number | null;
    lon_deg?: number | null;
    kind: ShardThreatKind;
    note: string;
    reported_by: string;
    room_code?: string;
  },
): Promise<ShardThreat | null> {
  try {
    const res = await fetch(`${cleanBase(baseUrl)}/api/threats`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { threat?: ShardThreat };
    return data.threat ?? null;
  } catch {
    return null;
  }
}

export async function deleteShardThreatApi(baseUrl: string, id: string): Promise<boolean> {
  try {
    const res = await fetch(`${cleanBase(baseUrl)}/api/threats/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
    return res.ok;
  } catch {
    return false;
  }
}

export function subscribeThreatsStream(
  baseUrl: string,
  handlers: {
    onThreats: (list: ShardThreat[]) => void;
    onThreatAdded: (threat: ShardThreat) => void;
  },
): () => void {
  const url = `${cleanBase(baseUrl)}/api/threats/stream`;
  const es = new EventSource(url);

  es.addEventListener('threats', (ev) => {
    try {
      const parsed = JSON.parse((ev as MessageEvent).data) as { threats?: ShardThreat[] };
      if (Array.isArray(parsed.threats)) handlers.onThreats(parsed.threats);
    } catch {
      // Ignorar
    }
  });

  es.addEventListener('threat_added', (ev) => {
    try {
      const parsed = JSON.parse((ev as MessageEvent).data) as { threat?: ShardThreat };
      if (parsed.threat) handlers.onThreatAdded(parsed.threat);
    } catch {
      // Ignorar
    }
  });

  return () => {
    es.close();
  };
}
