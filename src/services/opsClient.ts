import type {
  PartyMemberState,
  RefineryJob,
  ShardThreat,
  ShardThreatKind,
  SquadWaypoint,
} from '../types';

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

export interface LiveStreamHandlers {
  onConnectionChange?: (connected: boolean) => void;
  onRoster?: (room: string, members: PartyMemberState[]) => void;
  onWaypoints?: (room: string, waypoints: SquadWaypoint[]) => void;
  onWaypointAdded?: (room: string, waypoint: SquadWaypoint) => void;
  onRescueAlert?: (room: string, member: PartyMemberState) => void;
  onThreats?: (list: ShardThreat[]) => void;
  onThreatAdded?: (threat: ShardThreat) => void;
  onRefineryUpdated?: () => void;
}

/**
 * Canal SSE unificado (`/api/live/stream`) con reconexión exponencial (1s -> 2s -> 4s -> 8s -> 15s).
 * Multiplexa Escuadra, Waypoints, Alertas de Peligro por Shard y Refinerías en 1 sola conexión HTTP.
 */
export function subscribeLiveStream(
  baseUrl: string,
  room: string | null,
  handlers: LiveStreamHandlers,
): () => void {
  const qs = room ? `?room=${encodeURIComponent(room)}` : '';
  const url = `${cleanBase(baseUrl)}/api/live/stream${qs}`;
  let es: EventSource | null = null;
  let closed = false;
  let retryTimer: number | null = null;
  let attempt = 0;

  const connect = () => {
    if (closed) return;
    es = new EventSource(url);

    es.onopen = () => {
      attempt = 0;
      handlers.onConnectionChange?.(true);
    };

    es.onerror = () => {
      handlers.onConnectionChange?.(false);
      if (es) {
        es.close();
        es = null;
      }
      if (closed) return;
      const delayMs = Math.min(15_000, 1000 * Math.pow(2, attempt));
      attempt = Math.min(attempt + 1, 5);
      retryTimer = window.setTimeout(connect, delayMs);
    };

    es.addEventListener('roster', (ev) => {
      try {
        const d = JSON.parse((ev as MessageEvent).data) as {
          room: string;
          members: PartyMemberState[];
        };
        handlers.onConnectionChange?.(true);
        handlers.onRoster?.(d.room, Array.isArray(d.members) ? d.members : []);
      } catch {
        // Ignorar
      }
    });

    es.addEventListener('waypoints', (ev) => {
      try {
        const d = JSON.parse((ev as MessageEvent).data) as {
          room: string;
          waypoints: SquadWaypoint[];
        };
        handlers.onWaypoints?.(d.room, Array.isArray(d.waypoints) ? d.waypoints : []);
      } catch {
        // Ignorar
      }
    });

    es.addEventListener('waypoint_added', (ev) => {
      try {
        const d = JSON.parse((ev as MessageEvent).data) as {
          room: string;
          waypoint: SquadWaypoint;
        };
        if (d.waypoint) handlers.onWaypointAdded?.(d.room, d.waypoint);
      } catch {
        // Ignorar
      }
    });

    es.addEventListener('rescue_alert', (ev) => {
      try {
        const d = JSON.parse((ev as MessageEvent).data) as {
          room: string;
          member: PartyMemberState;
        };
        if (d.member) handlers.onRescueAlert?.(d.room, d.member);
      } catch {
        // Ignorar
      }
    });

    es.addEventListener('threats', (ev) => {
      try {
        const d = JSON.parse((ev as MessageEvent).data) as { threats?: ShardThreat[] };
        if (Array.isArray(d.threats)) handlers.onThreats?.(d.threats);
      } catch {
        // Ignorar
      }
    });

    es.addEventListener('threat_added', (ev) => {
      try {
        const d = JSON.parse((ev as MessageEvent).data) as { threat?: ShardThreat };
        if (d.threat) handlers.onThreatAdded?.(d.threat);
      } catch {
        // Ignorar
      }
    });

    es.addEventListener('refinery_updated', () => {
      handlers.onRefineryUpdated?.();
    });
  };

  connect();

  return () => {
    closed = true;
    if (retryTimer !== null) window.clearTimeout(retryTimer);
    if (es) {
      es.close();
      es = null;
    }
    handlers.onConnectionChange?.(false);
  };
}
