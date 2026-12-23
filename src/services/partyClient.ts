import type { PartyMemberState, PartyRoomSummary, SquadWaypoint, SquadWaypointKind } from '../types';

export interface PartyCallbacks {
  onRoster: (room: string, members: PartyMemberState[]) => void;
  onRescueAlert: (room: string, member: PartyMemberState) => void;
  onWaypoints?: (room: string, waypoints: SquadWaypoint[]) => void;
  onWaypointAdded?: (room: string, waypoint: SquadWaypoint) => void;
  onConnectionChange: (connected: boolean) => void;
}

export async function fetchActivePartyRooms(baseUrl: string): Promise<PartyRoomSummary[]> {
  try {
    const clean = baseUrl.replace(/\/+$/, '');
    const res = await fetch(`${clean}/api/party/rooms`);
    if (!res.ok) return [];
    const data = (await res.json()) as { rooms?: PartyRoomSummary[] };
    return Array.isArray(data.rooms) ? data.rooms : [];
  } catch {
    return [];
  }
}

export async function sendPartyHeartbeat(
  baseUrl: string,
  room: string,
  member: Omit<PartyMemberState, 'updated_at'>,
): Promise<boolean> {
  try {
    const clean = baseUrl.replace(/\/+$/, '');
    const res = await fetch(`${clean}/api/party/heartbeat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ room, member }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function sendPartyBeacon(
  baseUrl: string,
  room: string,
  memberId: string,
  active: boolean,
  note?: string,
): Promise<boolean> {
  try {
    const clean = baseUrl.replace(/\/+$/, '');
    const res = await fetch(`${clean}/api/party/beacon`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ room, member_id: memberId, active, note }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function publishPartyWaypoint(
  baseUrl: string,
  room: string,
  waypoint: {
    label: string;
    system: string;
    body_name: string;
    lat_deg: number;
    lon_deg: number;
    alt_m: number;
    scar: string;
    om_km?: number | null;
    kind?: SquadWaypointKind;
    created_by: string;
  },
): Promise<boolean> {
  try {
    const clean = baseUrl.replace(/\/+$/, '');
    const res = await fetch(`${clean}/api/party/waypoint`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        room,
        waypoint: { ...waypoint, source: 'overlay' },
      }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function removePartyWaypoint(
  baseUrl: string,
  room: string,
  waypointId: string,
): Promise<void> {
  try {
    const clean = baseUrl.replace(/\/+$/, '');
    await fetch(
      `${clean}/api/party/waypoint/${encodeURIComponent(waypointId)}?room=${encodeURIComponent(room)}`,
      { method: 'DELETE' },
    );
  } catch {
    // Ignorar fallo
  }
}

export async function leavePartyRoom(
  baseUrl: string,
  room: string,
  memberId: string,
): Promise<void> {
  try {
    const clean = baseUrl.replace(/\/+$/, '');
    await fetch(`${clean}/api/party/leave`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ room, member_id: memberId }),
    });
  } catch {
    // Ignorar fallo al cerrar
  }
}

export function subscribePartyStream(
  baseUrl: string,
  room: string,
  callbacks: PartyCallbacks,
): () => void {
  const clean = baseUrl.replace(/\/+$/, '');
  const url = `${clean}/api/party/stream?room=${encodeURIComponent(room)}`;
  const es = new EventSource(url);

  es.onopen = () => {
    callbacks.onConnectionChange(true);
  };

  es.onerror = () => {
    callbacks.onConnectionChange(false);
  };

  es.addEventListener('roster', (ev) => {
    try {
      const data = JSON.parse((ev as MessageEvent).data) as {
        room: string;
        members: PartyMemberState[];
      };
      callbacks.onConnectionChange(true);
      callbacks.onRoster(data.room, Array.isArray(data.members) ? data.members : []);
    } catch {
      // Ignorar evento malformado
    }
  });

  es.addEventListener('rescue_alert', (ev) => {
    try {
      const data = JSON.parse((ev as MessageEvent).data) as {
        room: string;
        member: PartyMemberState;
      };
      if (data.member) {
        callbacks.onRescueAlert(data.room, data.member);
      }
    } catch {
      // Ignorar evento malformado
    }
  });

  es.addEventListener('waypoints', (ev) => {
    try {
      const data = JSON.parse((ev as MessageEvent).data) as {
        room: string;
        waypoints: SquadWaypoint[];
      };
      callbacks.onWaypoints?.(data.room, Array.isArray(data.waypoints) ? data.waypoints : []);
    } catch {
      // Ignorar evento malformado
    }
  });

  es.addEventListener('waypoint_added', (ev) => {
    try {
      const data = JSON.parse((ev as MessageEvent).data) as {
        room: string;
        waypoint: SquadWaypoint;
      };
      if (data.waypoint) {
        callbacks.onWaypointAdded?.(data.room, data.waypoint);
      }
    } catch {
      // Ignorar evento malformado
    }
  });

  return () => {
    es.close();
    callbacks.onConnectionChange(false);
  };
}
