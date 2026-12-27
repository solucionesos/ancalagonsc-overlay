import React, { useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Globe,
  HeartPulse,
  MapPin,
  Navigation,
  Plus,
  Radio,
  RefreshCw,
  Server,
  Shield,
  Skull,
  Trash2,
  Users,
  Wind,
} from 'lucide-react';
import { fetchActivePartyRooms } from '../services/partyClient';
import type {
  BrotherSummary,
  LocationFix,
  NavTarget,
  OverlayConfig,
  PartyMemberState,
  PartyRoomSummary,
  ShardThreat,
  ShardThreatKind,
  SquadWaypoint,
} from '../types';

const FLEET_ROLES = [
  'Centinela del Vacío',
  'Vigilia de la Sangre Viva',
  'Cofradía de la Veta Oscura',
  'Custodio de la Senda Oculta',
  'Orden del Osario Estelar',
  'Comandante',
];

const WAYPOINT_KIND_LABELS: Record<SquadWaypoint['kind'], string> = {
  rally: 'REAGRUP.',
  extraction: 'EXTRACCIÓN',
  mining: 'VETA',
  target: 'OBJETIVO',
};

interface PartyPanelProps {
  config: OverlayConfig;
  brother: BrotherSummary | null;
  connected: boolean;
  room: string;
  currentShard: string;
  locationFix: LocationFix | null;
  members: PartyMemberState[];
  waypoints: SquadWaypoint[];
  threats: ShardThreat[];
  selfId: string;
  beaconActive: boolean;
  beaconNote: string;
  onUpdateConfig: (next: OverlayConfig) => void;
  onJoin: (roomCode: string) => void;
  onLeave: () => void;
  onToggleBeacon: (active: boolean, note?: string) => void;
  onChangeBeaconNote: (note: string) => void;
  onNavigateToTarget: (target: NavTarget) => void;
  onDeleteWaypoint: (waypointId: string) => void;
  onReportThreat: (payload: {
    location_label: string;
    kind: ShardThreatKind;
    note: string;
  }) => Promise<void>;
  onDeleteThreat: (id: string) => Promise<void>;
}

function statusBadge(m: PartyMemberState): { label: string; cls: string } {
  if (m.rescue_beacon) return { label: 'BALIZA DE SANGRE', cls: 'status-crit' };
  if (m.status === 'disuelto') return { label: 'DISUELTO', cls: 'status-crit' };
  if (m.status === 'critico') return { label: 'CRÍTICO', cls: 'status-crit' };
  if (m.status === 'herido') return { label: 'HERIDO', cls: 'status-warn' };
  if (m.in_combat) return { label: 'COMBATE', cls: 'status-warn' };
  return { label: 'OPERATIVO', cls: 'status-ok' };
}

export const PartyPanel: React.FC<PartyPanelProps> = ({
  config,
  brother,
  connected,
  room,
  currentShard,
  locationFix,
  members,
  waypoints,
  threats,
  selfId,
  beaconActive,
  beaconNote,
  onUpdateConfig,
  onJoin,
  onLeave,
  onToggleBeacon,
  onChangeBeaconNote,
  onNavigateToTarget,
  onDeleteWaypoint,
  onReportThreat,
  onDeleteThreat,
}) => {
  const [roomInput, setRoomInput] = useState(config.party_room || 'OBLIVION-ALPHA');
  const [activeRooms, setActiveRooms] = useState<PartyRoomSummary[]>([]);
  const [loadingRooms, setLoadingRooms] = useState(false);
  const [showThreatForm, setShowThreatForm] = useState(false);
  const [threatLoc, setThreatLoc] = useState('');
  const [threatKind, setThreatKind] = useState<ShardThreatKind>('interdiction');
  const [threatNote, setThreatNote] = useState('');
  const [sendingThreat, setSendingThreat] = useState(false);

  const loadRooms = async () => {
    setLoadingRooms(true);
    const list = await fetchActivePartyRooms(config.grimoire_url);
    setActiveRooms(list);
    setLoadingRooms(false);
  };

  useEffect(() => {
    void loadRooms();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [config.grimoire_url]);

  const effectiveCallsign =
    brother?.display_name || config.party_callsign || 'Hermano del Vacío';

  return (
    <div className="dock-section">
      {/* Cabecera de conexión */}
      <div className="status-card">
        <div className="row-between">
          <span
            className="field-label"
            style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}
          >
            <Users size={13} /> ESCUADRA EN VIVO · CENTINELAS & VIGILIA
          </span>
          <span
            style={{
              fontSize: '0.7rem',
              fontWeight: 700,
              color: connected ? 'var(--ok)' : 'var(--muted)',
            }}
          >
            {connected ? `EN LÍNEA · ${room}` : 'DESCONECTADO'}
          </span>
        </div>

        <div className="fracture-grid" style={{ marginTop: 8 }}>
          <label className="roi-field">
            <span>Código de Sala / Cruzada</span>
            <input
              type="text"
              className="text-input"
              value={roomInput}
              disabled={connected}
              onChange={(e) => setRoomInput(e.target.value.toUpperCase())}
              placeholder="OBLIVION-ALPHA"
            />
          </label>
          <label className="roi-field">
            <span>Escuadra / Rol</span>
            <select
              className="text-input"
              value={config.party_role || FLEET_ROLES[0]}
              onChange={(e) => onUpdateConfig({ ...config, party_role: e.target.value })}
            >
              {FLEET_ROLES.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
          </label>
        </div>

        {!brother && (
          <label className="roi-field" style={{ marginTop: 6 }}>
            <span>Nombre / Callsign en Escuadra</span>
            <input
              type="text"
              className="text-input"
              value={config.party_callsign}
              onChange={(e) => onUpdateConfig({ ...config, party_callsign: e.target.value })}
              placeholder="Ej. Quaker, Longhinus, Enanimus…"
            />
          </label>
        )}

        <div className="row-between" style={{ marginTop: 8 }}>
          {connected ? (
            <button
              type="button"
              className="mini-btn danger"
              style={{ padding: '0.35rem 0.7rem' }}
              onClick={onLeave}
            >
              Desconectar de {room}
            </button>
          ) : (
            <button
              type="button"
              className="btn-gold-sm"
              onClick={() => {
                const clean = roomInput.trim().toUpperCase() || 'OBLIVION-ALPHA';
                onUpdateConfig({ ...config, party_room: clean });
                onJoin(clean);
              }}
            >
              <Radio size={12} /> Unirse como {effectiveCallsign}
            </button>
          )}

          <button
            type="button"
            className="icon-btn"
            onClick={() => void loadRooms()}
            disabled={loadingRooms}
            title="Buscar salas activas"
          >
            <RefreshCw size={12} className={loadingRooms ? 'spin' : ''} />
          </button>
        </div>

        {!connected && activeRooms.length > 0 && (
          <div className="pill-row" style={{ marginTop: 8 }}>
            <span style={{ fontSize: '0.7rem', color: 'var(--muted)' }}>Salas activas:</span>
            {activeRooms.map((r) => (
              <button
                key={r.code}
                type="button"
                className={`pill-btn ${r.has_alert ? 'active' : ''}`}
                onClick={() => {
                  setRoomInput(r.code);
                  onUpdateConfig({ ...config, party_room: r.code });
                  onJoin(r.code);
                }}
              >
                {r.code} ({r.count})
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Baliza de Sangre — Vigilia de la Sangre Viva */}
      {connected && (
        <div
          className="status-card"
          style={{
            borderColor: beaconActive ? 'var(--crimson)' : 'rgba(196, 30, 58, 0.35)',
            background: beaconActive ? 'rgba(120, 12, 24, 0.32)' : undefined,
          }}
        >
          <div className="row-between">
            <span
              className="field-label"
              style={{
                color: beaconActive ? '#fca5a5' : 'var(--gold)',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 5,
              }}
            >
              <AlertTriangle size={13} /> BALIZA DE SANGRE (VIGILIA)
            </span>
            <button
              type="button"
              className={beaconActive ? 'btn-crimson-sm' : 'mini-btn danger'}
              onClick={() => onToggleBeacon(!beaconActive, beaconNote)}
            >
              {beaconActive ? 'Apagar Baliza' : 'Pedir Rescate'}
            </button>
          </div>
          <input
            type="text"
            className="text-input"
            style={{ marginTop: 6, fontSize: '0.78rem', padding: '0.34rem 0.55rem' }}
            value={beaconNote}
            onChange={(e) => onChangeBeaconNote(e.target.value)}
            placeholder="Nota médica opcional (ej. Herida T1, sin MedPen, bajo fuego…)"
          />
        </div>
      )}

      {/* Sprint 3: Waypoints / Balizas de Destino de Escuadra & Nexo Estelar */}
      {connected && waypoints.length > 0 && (
        <div className="status-card">
          <div className="field-label" style={{ display: 'inline-flex', alignItems: 'center', gap: 5, marginBottom: 6 }}>
            <MapPin size={13} /> WAYPOINTS DE ESCUADRA / NEXO ESTELAR ({waypoints.length})
          </div>
          <div className="results-list">
            {waypoints.map((wp) => (
              <div key={wp.id} className="result-card row-between">
                <div style={{ minWidth: 0 }}>
                  <div className="result-name" style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                    <span>{wp.label}</span>
                    <span className="result-tag">{WAYPOINT_KIND_LABELS[wp.kind] || 'WPT'}</span>
                    {wp.source === 'web' && (
                      <span className="tier-badge tier-mitico" title="Enviado desde sc.ancalagongames.com">
                        <Globe size={9} style={{ verticalAlign: 'middle', marginRight: 2 }} />
                        WEB
                      </span>
                    )}
                  </div>
                  <div style={{ fontSize: '0.7rem', color: 'var(--muted)' }} className="tabular-nums">
                    {wp.body_name} · {wp.scar} · {wp.lat_deg.toFixed(1)}°, {wp.lon_deg.toFixed(1)}° ·
                    por {wp.created_by}
                  </div>
                </div>
                <div style={{ display: 'inline-flex', gap: 4, flexShrink: 0 }}>
                  <button
                    type="button"
                    className="btn-gold-sm"
                    title="Fijar rumbo en Brújula HUD hacia este waypoint"
                    onClick={() =>
                      onNavigateToTarget({
                        label: wp.label,
                        bodyName: wp.body_name,
                        system: wp.system,
                        latDeg: wp.lat_deg,
                        lonDeg: wp.lon_deg,
                        altM: wp.alt_m,
                        scar: wp.scar,
                        omKm: wp.om_km ?? null,
                      })
                    }
                  >
                    <Navigation size={11} /> Rumbo
                  </button>
                  <button
                    type="button"
                    className="mini-btn danger"
                    title="Eliminar waypoint"
                    onClick={() => onDeleteWaypoint(wp.id)}
                  >
                    <Trash2 size={11} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Alertas de Peligro por Shard (30 min TTL, sincronizadas con Nexo Estelar) */}
      <div className="status-card" style={{ borderColor: 'rgba(196, 30, 58, 0.35)' }}>
        <div className="row-between" style={{ marginBottom: 6 }}>
          <span
            className="field-label"
            style={{ color: '#fca5a5', display: 'inline-flex', alignItems: 'center', gap: 5 }}
          >
            <Skull size={13} /> PELIGROS EN SHARD ({threats.length})
          </span>
          <button
            type="button"
            className="btn-crimson-sm"
            onClick={() => {
              if (!showThreatForm && !threatLoc && locationFix && !locationFix.in_space) {
                setThreatLoc(`${locationFix.body_name} (${locationFix.scar})`);
              }
              setShowThreatForm((v) => !v);
            }}
          >
            <Plus size={11} /> {showThreatForm ? 'Cerrar' : 'Reportar'}
          </button>
        </div>

        {showThreatForm && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 5, marginBottom: 8 }}>
            <input
              type="text"
              className="text-input"
              style={{ padding: '0.3rem 0.45rem', fontSize: '0.74rem' }}
              placeholder="Ubicación (ej. OM-1 Daymar, Brio's…)"
              value={threatLoc}
              onChange={(e) => setThreatLoc(e.target.value)}
            />
            <div style={{ display: 'grid', gridTemplateColumns: '0.9fr 1.1fr auto', gap: 4 }}>
              <select
                className="text-input"
                style={{ padding: '0.3rem', fontSize: '0.72rem' }}
                value={threatKind}
                onChange={(e) => setThreatKind(e.target.value as ShardThreatKind)}
              >
                <option value="interdiction">Interdicción</option>
                <option value="pirates">Piratas</option>
                <option value="camped">Emboscada</option>
                <option value="pvp">PvP activo</option>
              </select>
              <input
                type="text"
                className="text-input"
                style={{ padding: '0.3rem 0.45rem', fontSize: '0.72rem' }}
                placeholder="Nota (ej. Mantis + 2 F7A)"
                value={threatNote}
                onChange={(e) => setThreatNote(e.target.value)}
              />
              <button
                type="button"
                className="btn-crimson-sm"
                disabled={sendingThreat || !threatLoc.trim()}
                onClick={async () => {
                  setSendingThreat(true);
                  try {
                    await onReportThreat({
                      location_label: threatLoc.trim(),
                      kind: threatKind,
                      note: threatNote.trim(),
                    });
                    setThreatLoc('');
                    setThreatNote('');
                    setShowThreatForm(false);
                  } finally {
                    setSendingThreat(false);
                  }
                }}
              >
                {sendingThreat ? '…' : 'Emitir'}
              </button>
            </div>
            <div className="muted-sm" style={{ fontSize: '0.66rem' }}>
              Shard actual: <code>{currentShard || 'Sin detectar'}</code> · Expira en 30m
            </div>
          </div>
        )}

        {threats.length === 0 ? (
          <div className="muted-sm">
            Sin hostiles reportados. Las alertas de tu mismo Shard disparan aviso EVA automático.
          </div>
        ) : (
          <div className="results-list" style={{ maxHeight: 140, overflowY: 'auto' }}>
            {threats.slice(0, 8).map((t) => {
              const sameShard = Boolean(currentShard && t.shard && t.shard === currentShard);
              const minsLeft = Math.max(1, Math.ceil((t.expires_at - Date.now()) / 60_000));
              return (
                <div
                  key={t.id}
                  className={`result-card row-between ${sameShard ? 'party-card-crit' : ''}`}
                >
                  <div style={{ minWidth: 0 }}>
                    <div className="result-name" style={{ color: '#fecaca' }}>
                      {t.location_label}{' '}
                      {sameShard && <span className="ghost-crit-pill">TU SHARD</span>}
                    </div>
                    <div className="muted-sm tabular-nums">
                      <Server size={9} style={{ verticalAlign: 'middle', marginRight: 3 }} />
                      {t.shard || t.system} · {t.reported_by} · {minsLeft}m
                      {t.note ? ` · “${t.note}”` : ''}
                    </div>
                  </div>
                  <button
                    type="button"
                    className="mini-btn danger"
                    onClick={() => void onDeleteThreat(t.id)}
                    title="Descartar alerta"
                  >
                    <Trash2 size={10} />
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Roster en vivo */}
      <div className="results-list">
        {!connected ? (
          <div className="empty-state">
            Únete a una sala de Escuadra para ver vida, escudos, oxígeno, nave, coordenadas
            /showlocation y alertas médicas de tus Hermanos en tiempo real.
          </div>
        ) : members.length === 0 ? (
          <div className="empty-state">Esperando latido de telemetría de la Escuadra…</div>
        ) : (
          members.map((m) => {
            const badge = statusBadge(m);
            const isSelf = m.id === selfId;
            return (
              <div
                key={m.id}
                className={`result-card party-card ${
                  m.rescue_beacon || m.status === 'critico' || m.status === 'disuelto'
                    ? 'party-card-crit'
                    : ''
                }`}
              >
                <div className="result-top">
                  <span className="result-name">
                    {m.name} {isSelf ? <span style={{ color: 'var(--muted)' }}>(Tú)</span> : null}
                  </span>
                  <span className={`party-badge ${badge.cls}`}>{badge.label}</span>
                </div>

                <div className="result-bottom" style={{ marginTop: 3 }}>
                  <span>
                    {m.role}
                    {m.ship_name ? ` · ${m.ship_name}` : ''}
                  </span>
                  <span style={{ color: 'var(--silver)' }}>
                    {config.streamer_opsec_mode
                      ? '[VELO NAVAL OPSEC]'
                      : m.fix && !m.fix.in_space
                        ? `${m.fix.body_name} · ${m.fix.scar}`
                        : m.location || 'En tránsito'}
                  </span>
                </div>

                {!isSelf && !config.streamer_opsec_mode && m.fix && !m.fix.in_space && (
                  <div className="row-between" style={{ marginTop: 5 }}>
                    <span className="muted-sm tabular-nums">
                      Fix: {m.fix.lat_deg.toFixed(2)}°, {m.fix.lon_deg.toFixed(2)}°
                    </span>
                    <button
                      type="button"
                      className="btn-gold-sm"
                      onClick={() =>
                        onNavigateToTarget({
                          label: `Hermano ${m.name}`,
                          bodyName: m.fix!.body_name,
                          system: m.fix!.system,
                          latDeg: m.fix!.lat_deg,
                          lonDeg: m.fix!.lon_deg,
                          altM: m.fix!.alt_m,
                          scar: m.fix!.scar,
                          omKm: m.fix!.om_km ?? null,
                        })
                      }
                    >
                      <Navigation size={11} /> Ir hacia Hermano
                    </button>
                  </div>
                )}

                {m.beacon_note && (
                  <div className="party-note">
                    <Activity size={11} /> “{m.beacon_note}”
                  </div>
                )}

                <div className="vitals-row">
                  <div className="vital-item tabular-nums">
                    <HeartPulse size={11} style={{ color: 'var(--crimson)' }} />
                    <span>{Math.round(m.health_pct)}%</span>
                    <div className="vital-bar">
                      <div
                        className="vital-fill"
                        style={{
                          width: `${m.health_pct}%`,
                          background: m.health_pct <= 35 ? 'var(--crimson)' : 'var(--ok)',
                        }}
                      />
                    </div>
                  </div>
                  <div className="vital-item tabular-nums">
                    <Shield size={11} style={{ color: 'var(--gold)' }} />
                    <span>{Math.round(m.shield_pct)}%</span>
                    <div className="vital-bar">
                      <div
                        className="vital-fill"
                        style={{ width: `${m.shield_pct}%`, background: 'var(--gold)' }}
                      />
                    </div>
                  </div>
                  <div className="vital-item tabular-nums">
                    <Wind size={11} style={{ color: '#60a5fa' }} />
                    <span>{Math.round(m.oxygen_pct)}%</span>
                    <div className="vital-bar">
                      <div
                        className="vital-fill"
                        style={{ width: `${m.oxygen_pct}%`, background: '#60a5fa' }}
                      />
                    </div>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};
