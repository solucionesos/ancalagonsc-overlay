import React, { useState } from 'react';
import { Check, Copy, History, Server, ShieldAlert } from 'lucide-react';
import type { SessionRecord, TelemetrySnapshot } from '../types';

function formatDuration(secs: number): string {
  const m = Math.floor(secs / 60);
  const h = Math.floor(m / 60);
  if (h > 0) return `${h}h ${m % 60}m`;
  return `${m}m`;
}

function parseShardRegion(shard: string): string | null {
  const s = shard.toLowerCase();
  if (s.includes('use1') || s.includes('use2')) return 'US-East';
  if (s.includes('usw1') || s.includes('usw2')) return 'US-West';
  if (s.includes('euw') || s.includes('euc')) return 'EU';
  if (s.includes('apse') || s.includes('apne')) return 'ASIA / AUS';
  return null;
}

interface BitacoraPanelProps {
  telemetry: TelemetrySnapshot;
  currentShard: string;
  sessions: SessionRecord[];
}

function formatUec(val: number): string {
  const sign = val > 0 ? '+' : '';
  return `${sign}${Math.round(val).toLocaleString('es-ES')}`;
}

export const PyamSessionPanel: React.FC<BitacoraPanelProps> = ({
  telemetry,
  currentShard,
  sessions,
}) => {
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const totalSeconds = sessions.reduce((acc, s) => acc + (s.flight_seconds || 0), 0);
  const totalDissolutions = sessions.reduce((acc, s) => acc + (s.dissolutions || 0), 0);
  const currentSession = sessions[0];
  const sessionUecDelta = currentSession?.uec_delta || 0;
  const sessionUecPerHour =
    currentSession && currentSession.flight_seconds >= 60
      ? Math.round((sessionUecDelta / currentSession.flight_seconds) * 3600)
      : 0;

  const handleCopyShard = async (shard: string, key: string) => {
    if (!shard) return;
    try {
      await navigator.clipboard.writeText(shard);
      setCopiedId(key);
      window.setTimeout(() => setCopiedId(null), 1600);
    } catch {
      // Ignorar si el portapapeles no está disponible
    }
  };

  const activeRegion = currentShard ? parseShardRegion(currentShard) : null;

  return (
    <div className="dock-section">
      {/* Resumen de Bitácora */}
      <div className="status-card">
        <div className="row-between">
          <span
            className="field-label"
            style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}
          >
            <History size={13} /> BITÁCORA DE VUELO (SQLite)
          </span>
          <span style={{ fontSize: '0.72rem', color: telemetry.connected ? 'var(--ok)' : 'var(--muted)' }}>
            {telemetry.connected ? `Volando: ${telemetry.ship_name || 'Activo'}` : 'En espera de vuelo'}
          </span>
        </div>

        {/* Servidor / Shard activo */}
        <div
          className="row-between"
          style={{
            marginTop: 7,
            padding: '0.36rem 0.5rem',
            borderRadius: 5,
            background: 'rgba(12, 4, 5, 0.85)',
            border: '1px solid rgba(212, 175, 55, 0.25)',
            gap: 6,
          }}
        >
          <div style={{ minWidth: 0, display: 'flex', alignItems: 'center', gap: 5 }}>
            <Server size={12} style={{ color: currentShard ? 'var(--gold)' : 'var(--muted)', flexShrink: 0 }} />
            <div style={{ minWidth: 0 }}>
              <div style={{ fontSize: '0.64rem', color: 'var(--muted)' }}>SERVIDOR / SHARD ACTUAL</div>
              <div
                className="tabular-nums"
                style={{
                  fontSize: '0.76rem',
                  fontWeight: 700,
                  color: currentShard ? 'var(--gold)' : 'var(--muted)',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                }}
              >
                {currentShard || 'Sin detectar aún en Game.log'}
                {activeRegion && (
                  <span className="tier-badge tier-comun" style={{ marginLeft: 5 }}>
                    {activeRegion}
                  </span>
                )}
              </div>
            </div>
          </div>
          {currentShard && (
            <button
              type="button"
              className="mini-btn active-gold"
              onClick={() => void handleCopyShard(currentShard, 'current')}
              title="Copiar ID del servidor actual"
            >
              {copiedId === 'current' ? <Check size={11} /> : <Copy size={11} />}
            </button>
          )}
        </div>

        <div className="location-grid tabular-nums" style={{ marginTop: 8 }}>
          <div>
            <span className="loc-label">SESIONES</span>
            <strong>{sessions.length}</strong>
          </div>
          <div>
            <span className="loc-label">HORAS VUELO</span>
            <strong style={{ color: 'var(--gold)' }}>{formatDuration(totalSeconds)}</strong>
          </div>
          <div>
            <span className="loc-label">DISOLUCIONES</span>
            <strong style={{ color: totalDissolutions > 0 ? '#fca5a5' : 'var(--text)' }}>
              {totalDissolutions}
            </strong>
          </div>
        </div>

        {(telemetry.uec_balance != null || sessionUecDelta !== 0) && (
          <div className="location-grid tabular-nums" style={{ marginTop: 6, borderTop: 'none', paddingTop: 0 }}>
            <div>
              <span className="loc-label">BALANCE aUEC</span>
              <strong style={{ color: 'var(--gold)', fontSize: '0.74rem' }}>
                {telemetry.uec_balance != null
                  ? telemetry.uec_balance.toLocaleString('es-ES')
                  : '--'}
              </strong>
            </div>
            <div>
              <span className="loc-label">SESIÓN</span>
              <strong
                style={{
                  color: sessionUecDelta >= 0 ? 'var(--ok)' : '#fca5a5',
                  fontSize: '0.74rem',
                }}
              >
                {formatUec(sessionUecDelta)}
              </strong>
            </div>
            <div>
              <span className="loc-label">RITMO / H</span>
              <strong style={{ color: 'var(--silver)', fontSize: '0.74rem' }}>
                {formatUec(sessionUecPerHour)}
              </strong>
            </div>
          </div>
        )}
      </div>

      {/* Historial de Sesiones */}
      <div className="results-list">
        {sessions.length === 0 ? (
          <div className="empty-state">
            Tus sesiones de vuelo, servidores (shards), naves desplegadas y Disoluciones se registran
            automáticamente en tu Bitácora local.
          </div>
        ) : (
          sessions.slice(0, 18).map((s) => {
            const region = s.shard ? parseShardRegion(s.shard) : null;
            return (
              <div key={s.id} className="result-card">
                <div className="result-top">
                  <span className="result-name">{s.ship_name || 'En Tierra'}</span>
                  <span className="result-meta tabular-nums">
                    {formatDuration(s.flight_seconds)}
                    {s.uec_delta !== 0 && (
                      <span
                        style={{
                          marginLeft: 6,
                          color: s.uec_delta > 0 ? 'var(--ok)' : '#fca5a5',
                        }}
                      >
                        {formatUec(s.uec_delta)} aUEC
                      </span>
                    )}
                  </span>
                </div>
                <div className="result-bottom">
                  <span>{s.location || 'El Vacío'}</span>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                    <ShieldAlert
                      size={11}
                      style={{ color: s.dissolutions > 0 ? 'var(--crimson)' : 'var(--muted)' }}
                    />
                    {s.dissolutions} Disoluciones
                  </span>
                </div>
                {s.shard && (
                  <div
                    className="row-between"
                    style={{
                      marginTop: 5,
                      paddingTop: 4,
                      borderTop: '1px solid rgba(255, 255, 255, 0.06)',
                      fontSize: '0.7rem',
                    }}
                  >
                    <span
                      className="tabular-nums"
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 4,
                        color: 'var(--gold)',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      <Server size={10} />
                      {s.shard}
                      {region ? ` (${region})` : ''}
                    </span>
                    <button
                      type="button"
                      className="mini-btn"
                      onClick={() => void handleCopyShard(s.shard, `s-${s.id}`)}
                      title="Copiar nombre del servidor"
                    >
                      {copiedId === `s-${s.id}` ? <Check size={10} /> : <Copy size={10} />}
                    </button>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};
