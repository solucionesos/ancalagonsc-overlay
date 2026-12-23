import React from 'react';
import { History, ShieldAlert } from 'lucide-react';
import type { SessionRecord, TelemetrySnapshot } from '../types';

function formatDuration(secs: number): string {
  const m = Math.floor(secs / 60);
  const h = Math.floor(m / 60);
  if (h > 0) return `${h}h ${m % 60}m`;
  return `${m}m`;
}

interface BitacoraPanelProps {
  telemetry: TelemetrySnapshot;
  sessions: SessionRecord[];
}

export const PyamSessionPanel: React.FC<BitacoraPanelProps> = ({
  telemetry,
  sessions,
}) => {
  const totalSeconds = sessions.reduce((acc, s) => acc + (s.flight_seconds || 0), 0);
  const totalDissolutions = sessions.reduce((acc, s) => acc + (s.dissolutions || 0), 0);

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
      </div>

      {/* Historial de Sesiones */}
      <div className="results-list">
        {sessions.length === 0 ? (
          <div className="empty-state">
            Tus sesiones de vuelo, naves desplegadas y Disoluciones se registran automáticamente en
            tu Bitácora local.
          </div>
        ) : (
          sessions.slice(0, 18).map((s) => (
            <div key={s.id} className="result-card">
              <div className="result-top">
                <span className="result-name">{s.ship_name || 'En Tierra'}</span>
                <span className="result-meta tabular-nums">{formatDuration(s.flight_seconds)}</span>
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
            </div>
          ))
        )}
      </div>
    </div>
  );
};
