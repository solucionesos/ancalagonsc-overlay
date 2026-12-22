import type { PartyMemberState, PartyRoomSummary } from '../types';

export interface PartyCallbacks {
  onRoster: (room: string, members: PartyMemberState[]) => void;
  onRescueAlert: (room: string, member: PartyMemberState) => void;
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

  return () => {
    es.close();
    callbacks.onConnectionChange(false);
  };
}
