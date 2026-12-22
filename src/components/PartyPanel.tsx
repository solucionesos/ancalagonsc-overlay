import React, { useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  HeartPulse,
  Radio,
  RefreshCw,
  Shield,
  Users,
  Wind,
} from 'lucide-react';
import { fetchActivePartyRooms } from '../services/partyClient';
import type {
  BrotherSummary,
  OverlayConfig,
  PartyMemberState,
  PartyRoomSummary,
} from '../types';

const FLEET_ROLES = [
  'Centinela del Vacío',
  'Vigilia de la Sangre Viva',
  'Cofradía de la Veta Oscura',
  'Custodio de la Senda Oculta',
  'Orden del Osario Estelar',
  'Comandante',
];

interface PartyPanelProps {
  config: OverlayConfig;
  brother: BrotherSummary | null;
  connected: boolean;
  room: string;
  members: PartyMemberState[];
  selfId: string;
  beaconActive: boolean;
  beaconNote: string;
  onUpdateConfig: (next: OverlayConfig) => void;
  onJoin: (roomCode: string) => void;
  onLeave: () => void;
  onToggleBeacon: (active: boolean, note?: string) => void;
  onChangeBeaconNote: (note: string) => void;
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
  members,
  selfId,
  beaconActive,
  beaconNote,
  onUpdateConfig,
  onJoin,
  onLeave,
  onToggleBeacon,
  onChangeBeaconNote,
}) => {
  const [roomInput, setRoomInput] = useState(config.party_room || 'OBLIVION-ALPHA');
  const [activeRooms, setActiveRooms] = useState<PartyRoomSummary[]>([]);
  const [loadingRooms, setLoadingRooms] = useState(false);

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

      {/* Roster en vivo */}
      <div className="results-list">
        {!connected ? (
          <div className="empty-state">
            Únete a una sala de Escuadra para ver vida, escudos, oxígeno, nave y alertas médicas de
            tus Hermanos en tiempo real.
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
                      : m.location || 'En tránsito'}
                  </span>
                </div>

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
