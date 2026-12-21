import React, { useEffect, useState } from 'react';
import { Clock, History, ShieldAlert } from 'lucide-react';
import type { OverlayConfig, SessionRecord, TelemetrySnapshot } from '../types';

// Ciclo de Hangares Ejecutivos PYAM (Pyro):
// 120 min carga (5 luces de 24 min c/u) + 65 min bóveda abierta = 185 min totales (11100s)
const CHARGE_SECS = 120 * 60;
const OPEN_SECS = 65 * 60;
const TOTAL_CYCLE_SECS = CHARGE_SECS + OPEN_SECS;

function formatHMS(totalSecs: number): string {
  const s = Math.max(0, Math.floor(totalSecs));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
}

function formatDuration(secs: number): string {
  const m = Math.floor(secs / 60);
  const h = Math.floor(m / 60);
  if (h > 0) return `${h}h ${m % 60}m`;
  return `${m}m`;
}

interface PyamSessionPanelProps {
  config: OverlayConfig;
  telemetry: TelemetrySnapshot;
  sessions: SessionRecord[];
  onAdjustPyamOffset: (deltaSecs: number) => void;
  onResetPyamOffset: () => void;
}

export const PyamSessionPanel: React.FC<PyamSessionPanelProps> = ({
  config,
  telemetry,
  sessions,
  onAdjustPyamOffset,
  onResetPyamOffset,
}) => {
  const [nowSec, setNowSec] = useState(() => Math.floor(Date.now() / 1000));

  useEffect(() => {
    const id = window.setInterval(() => setNowSec(Math.floor(Date.now() / 1000)), 1000);
    return () => window.clearInterval(id);
  }, []);

  const cyclePos =
    (((nowSec + (config.pyam_offset_secs || 0)) % TOTAL_CYCLE_SECS) + TOTAL_CYCLE_SECS) %
    TOTAL_CYCLE_SECS;
  const isOpen = cyclePos >= CHARGE_SECS;
  const remaining = isOpen ? TOTAL_CYCLE_SECS - cyclePos : CHARGE_SECS - cyclePos;
  const greenLights = isOpen ? 5 : Math.min(5, Math.floor(cyclePos / (24 * 60)));

  return (
    <div className="dock-section">
      {/* Reloj de Bóvedas Ejecutivas PYAM */}
      <div
        className="status-card"
        style={{
          borderLeft: `3px solid ${isOpen ? 'var(--ok)' : 'var(--gold)'}`,
        }}
      >
        <div className="row-between">
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <Clock size={14} style={{ color: isOpen ? 'var(--ok)' : 'var(--gold)' }} />
            <strong>Bóvedas del Vacío (PYAM)</strong>
          </div>
          <span
            style={{
              fontSize: '0.7rem',
              fontWeight: 700,
              padding: '0.12rem 0.45rem',
              borderRadius: 3,
              background: isOpen ? 'rgba(16, 185, 129, 0.2)' : 'rgba(212, 175, 55, 0.16)',
              color: isOpen ? 'var(--ok)' : 'var(--gold)',
            }}
          >
            {isOpen ? 'BÓVEDA ABIERTA' : 'CICLO DE CARGA'}
          </span>
        </div>

        <div
          className="tabular-nums"
          style={{
            fontSize: '1.55rem',
            fontWeight: 800,
            color: isOpen ? 'var(--ok)' : 'var(--text)',
            margin: '0.35rem 0 0.2rem',
            letterSpacing: '1.5px',
          }}
        >
          {formatHMS(remaining)}
        </div>
        <div style={{ fontSize: '0.74rem', color: 'var(--muted)' }}>
          {isOpen
            ? 'Tiempo restante antes del cierre y purga de hangar'
            : 'Tiempo estimado para apertura (5 luces verdes)'}
        </div>

        {/* 5 Luces de Bóveda PYAM */}
        <div style={{ display: 'flex', gap: 8, margin: '0.65rem 0 0.55rem' }}>
          {[0, 1, 2, 3, 4].map((idx) => {
            const lit = idx < greenLights;
            return (
              <div
                key={idx}
                style={{
                  flex: 1,
                  height: 7,
                  borderRadius: 999,
                  background: lit ? 'var(--ok)' : 'rgba(196, 30, 58, 0.35)',
                  boxShadow: lit ? '0 0 8px rgba(16, 185, 129, 0.65)' : 'none',
                }}
              />
            );
          })}
        </div>

        <div className="row-between" style={{ fontSize: '0.72rem', color: 'var(--muted)' }}>
          <span>Calibración: {config.pyam_offset_secs || 0}s</span>
          <div style={{ display: 'flex', gap: 4 }}>
            <button type="button" className="mini-btn" onClick={() => onAdjustPyamOffset(-60)}>
              -1m
            </button>
            <button type="button" className="mini-btn" onClick={() => onAdjustPyamOffset(-10)}>
              -10s
            </button>
            <button type="button" className="mini-btn" onClick={() => onAdjustPyamOffset(10)}>
              +10s
            </button>
            <button type="button" className="mini-btn" onClick={() => onAdjustPyamOffset(60)}>
              +1m
            </button>
            {config.pyam_offset_secs !== 0 && (
              <button type="button" className="mini-btn" onClick={onResetPyamOffset}>
                0
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Registro de Sesiones (SQLite) */}
      <div className="row-between" style={{ marginTop: 4 }}>
        <span className="field-label" style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
          <History size={13} /> Bitácora de Vuelo (SQLite)
        </span>
        <span style={{ fontSize: '0.72rem', color: 'var(--muted)' }}>
          {telemetry.connected ? `Volando: ${telemetry.ship_name || 'Activo'}` : 'En espera de vuelo'}
        </span>
      </div>

      <div className="results-list">
        {sessions.length === 0 ? (
          <div className="empty-state">
            Las sesiones de vuelo y Disoluciones se registran automáticamente en tu SQLite local.
          </div>
        ) : (
          sessions.slice(0, 10).map((s) => (
            <div key={s.id} className="result-card">
              <div className="result-top">
                <span className="result-name">{s.ship_name || 'En Tierra'}</span>
                <span className="result-meta tabular-nums">{formatDuration(s.flight_seconds)}</span>
              </div>
              <div className="result-bottom">
                <span>{s.location || 'El Vacío'}</span>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                  <ShieldAlert size={11} style={{ color: s.dissolutions > 0 ? 'var(--crimson)' : 'var(--muted)' }} />
                  {s.dissolutions} Disoluciones
                </span>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
};
