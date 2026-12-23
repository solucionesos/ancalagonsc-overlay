import React, { useState } from 'react';
import { Check, Compass, Copy, Crosshair, Moon, Sun } from 'lucide-react';
import type { LocationFix } from '../types';

interface LocationPanelProps {
  lastFix: LocationFix | null;
  history: LocationFix[];
  onSubmitManual: (text: string) => Promise<void>;
}

const DEMO_DAYMAR =
  'Coordinates: x:-18930792611.932774 y:-2610256018.262890 z:117322.252668';

function formatAlt(altM: number): string {
  if (Math.abs(altM) >= 1000) {
    return `${(altM / 1000).toFixed(2)} km`;
  }
  return `${Math.round(altM)} m`;
}

function formatFixSummary(fix: LocationFix): string {
  if (fix.in_space) {
    return `[${fix.system}] ${fix.body_name} (${Math.round(fix.distance_km)} km) | ${fix.raw_text}`;
  }
  return `[${fix.system}] ${fix.body_name} · SCAR ${fix.scar} · ${fix.lat_deg.toFixed(2)}°, ${fix.lon_deg.toFixed(2)}° · Alt ${formatAlt(fix.alt_m)} · ${fix.sun.summary}`;
}

export const LocationPanel: React.FC<LocationPanelProps> = ({
  lastFix,
  history,
  onSubmitManual,
}) => {
  const [input, setInput] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const handleSubmit = async (rawText: string) => {
    const trimmed = rawText.trim();
    if (!trimmed) return;
    setError(null);
    setBusy(true);
    try {
      await onSubmitManual(trimmed);
      setInput('');
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const handleCopy = async (text: string, key: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      // Ignorar si el portapapeles no está disponible
    }
  };

  return (
    <div className="dock-section">
      <div className="info-box">
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', marginBottom: '0.25rem' }}>
          <Crosshair size={13} style={{ color: 'var(--gold)' }} />
          <strong>Listener automático `/showlocation` activo</strong>
        </div>
        <div className="muted-sm">
          Escribe <code>/showlocation</code> en el chat de Star Citizen. El overlay captura el
          portapapeles solo cuando el juego está en foco y decodifica planeta, SCAR y ciclo solar.
        </div>
      </div>

      {lastFix ? (
        <div className="location-card">
          <div className="row-between" style={{ marginBottom: '0.35rem' }}>
            <div>
              <div className="location-body">
                {lastFix.body_name}
                <span className="location-system"> · {lastFix.system}</span>
              </div>
              <div className="muted-sm">
                {lastFix.source === 'clipboard' ? 'Captura automática SC' : 'Entrada manual'}
              </div>
            </div>
            <span className="scar-badge tabular-nums">{lastFix.scar}</span>
          </div>

          {!lastFix.in_space ? (
            <>
              <div className="location-grid tabular-nums">
                <div>
                  <span className="loc-label">LAT</span>
                  <strong>{lastFix.lat_deg.toFixed(3)}°</strong>
                </div>
                <div>
                  <span className="loc-label">LON</span>
                  <strong>{lastFix.lon_deg.toFixed(3)}°</strong>
                </div>
                <div>
                  <span className="loc-label">ALT</span>
                  <strong>{formatAlt(lastFix.alt_m)}</strong>
                </div>
              </div>

              <div className="location-sun-row">
                {lastFix.sun.is_day ? (
                  <Sun size={14} style={{ color: 'var(--gold)', flexShrink: 0 }} />
                ) : (
                  <Moon size={14} style={{ color: '#93c5fd', flexShrink: 0 }} />
                )}
                <span>{lastFix.sun.summary}</span>
                {lastFix.sun.known && (
                  <span className="muted-sm tabular-nums" style={{ marginLeft: 'auto' }}>
                    Elev. {lastFix.sun.elev_deg.toFixed(1)}°
                  </span>
                )}
              </div>
            </>
          ) : (
            <div className="muted-sm tabular-nums" style={{ marginBottom: '0.45rem' }}>
              Distancia al cuerpo más cercano: {Math.round(lastFix.distance_km).toLocaleString()} km
            </div>
          )}

          <div className="row-between" style={{ gap: '0.4rem', marginTop: '0.5rem' }}>
            <button
              type="button"
              className="btn-secondary"
              style={{ flex: 1, justifyContent: 'center' }}
              onClick={() => void handleCopy(formatFixSummary(lastFix), 'summary')}
            >
              {copiedKey === 'summary' ? <Check size={13} /> : <Copy size={13} />}
              <span>{copiedKey === 'summary' ? 'Copiado' : 'Copiar para Escuadra'}</span>
            </button>
          </div>
        </div>
      ) : (
        <div className="info-box muted-sm">
          Aún no hay coordenadas registradas en esta sesión.
        </div>
      )}

      <div className="field-group">
        <label className="field-label">Decodificar `/showlocation` manual / prueba</label>
        <div style={{ display: 'flex', gap: '0.35rem' }}>
          <input
            type="text"
            className="text-input"
            placeholder="Coordinates: x:... y:... z:..."
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') void handleSubmit(input);
            }}
          />
          <button
            type="button"
            className="btn-primary"
            disabled={busy || !input.trim()}
            onClick={() => void handleSubmit(input)}
          >
            <Compass size={13} />
          </button>
        </div>
        <div className="row-between" style={{ marginTop: '0.35rem' }}>
          <button
            type="button"
            className="btn-ghost"
            disabled={busy}
            onClick={() => void handleSubmit(DEMO_DAYMAR)}
          >
            Simular Daymar
          </button>
          {error && <span style={{ color: '#fca5a5', fontSize: '0.72rem' }}>{error}</span>}
        </div>
      </div>

      {history.length > 1 && (
        <div className="field-group">
          <div className="field-label">Historial reciente ({history.length})</div>
          <div className="location-history">
            {history.slice(0, 8).map((item, idx) => (
              <button
                key={`${item.timestamp_ms}-${idx}`}
                type="button"
                className="location-history-row"
                onClick={() => void handleCopy(formatFixSummary(item), `h-${idx}`)}
                title="Clic para copiar resumen"
              >
                <span className="loc-hist-name">
                  {item.body_name} <strong style={{ color: 'var(--gold)' }}>{item.scar}</strong>
                </span>
                <span className="muted-sm tabular-nums">
                  {copiedKey === `h-${idx}`
                    ? 'Copiado'
                    : item.in_space
                      ? 'SPACE'
                      : `${item.lat_deg.toFixed(1)}°, ${item.lon_deg.toFixed(1)}°`}
                </span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
