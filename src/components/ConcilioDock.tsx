import React, { useMemo, useState } from 'react';
import {
  BookOpen,
  EyeOff,
  Play,
  RefreshCw,
  Search,
  Settings,
  Volume2,
  X,
} from 'lucide-react';
import type {
  CatalogCategory,
  GameLogState,
  GrimoireCatalogCache,
  OverlayConfig,
  TelemetrySnapshot,
} from '../types';
import { CABIN_EVENTS } from '../data/cabinEvents';

type DockTab = 'codice' | 'voces' | 'ajustes';

const CATEGORY_LABELS: Record<CatalogCategory | 'all', string> = {
  all: 'Todo',
  ships: 'Arcas',
  missions: 'Mandatos',
  blueprints: 'Tecnomilagros',
  resources: 'Ofrendas',
  weapons: 'Armas',
  components: 'Módulos',
};

interface ConcilioDockProps {
  config: OverlayConfig;
  telemetry: TelemetrySnapshot;
  gameLog: GameLogState;
  catalog: GrimoireCatalogCache | null;
  syncingCatalog: boolean;
  onSyncCatalog: () => void;
  onUpdateConfig: (next: OverlayConfig) => void;
  onCloseToGhost: () => void;
  onTestVoice: (eventId: string, sampleText: string) => void;
}

export const ConcilioDock: React.FC<ConcilioDockProps> = ({
  config,
  telemetry,
  gameLog,
  catalog,
  syncingCatalog,
  onSyncCatalog,
  onUpdateConfig,
  onCloseToGhost,
  onTestVoice,
}) => {
  const [tab, setTab] = useState<DockTab>('codice');
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<CatalogCategory | 'all'>('all');

  const results = useMemo(() => {
    const list = catalog?.items ?? [];
    const q = query.trim().toLowerCase();
    return list
      .filter((item) => {
        if (category !== 'all' && item.category !== category) return false;
        if (!q) return true;
        return (
          item.name.toLowerCase().includes(q) ||
          item.subtitle.toLowerCase().includes(q) ||
          item.meta.toLowerCase().includes(q)
        );
      })
      .slice(0, 45);
  }, [catalog, query, category]);

  const toggleEvent = (eventId: string) => {
    const set = new Set(config.disabled_events);
    if (set.has(eventId)) set.delete(eventId);
    else set.add(eventId);
    onUpdateConfig({ ...config, disabled_events: Array.from(set) });
  };

  return (
    <aside
      className="concilio-dock"
      style={{ backgroundColor: `rgba(10, 4, 5, ${config.overlay_opacity})` }}
      aria-label="Dock del Concilio"
    >
      {/* Cabecera compacta */}
      <div className="dock-header">
        <div>
          <div className="dock-title">ANCALAGON OVERLAY</div>
          <div className="dock-sub">
            Conectado a sc.ancalagongames.com · {catalog?.version || 'Sin caché'}
          </div>
        </div>
        <button
          type="button"
          className="icon-btn"
          title="Volver a Modo Fantasma (Esc / Alt+0)"
          onClick={onCloseToGhost}
        >
          <X size={16} />
        </button>
      </div>

      {/* Pestañas */}
      <nav className="dock-tabs">
        <button
          type="button"
          className={`dock-tab ${tab === 'codice' ? 'active' : ''}`}
          onClick={() => setTab('codice')}
        >
          <BookOpen size={14} />
          <span>Códice</span>
        </button>
        <button
          type="button"
          className={`dock-tab ${tab === 'voces' ? 'active' : ''}`}
          onClick={() => setTab('voces')}
        >
          <Volume2 size={14} />
          <span>Voces</span>
        </button>
        <button
          type="button"
          className={`dock-tab ${tab === 'ajustes' ? 'active' : ''}`}
          onClick={() => setTab('ajustes')}
        >
          <Settings size={14} />
          <span>Sistema</span>
        </button>
      </nav>

      {/* Contenido */}
      <div className="dock-body">
        {tab === 'codice' && (
          <div className="dock-section">
            <div className="search-row">
              <div className="search-box">
                <Search size={14} />
                <input
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Buscar nave, misión, plano, ofrenda…"
                  autoFocus
                />
              </div>
              <button
                type="button"
                className="icon-btn"
                onClick={onSyncCatalog}
                disabled={syncingCatalog}
                title="Sincronizar con sc.ancalagongames.com"
              >
                <RefreshCw size={14} className={syncingCatalog ? 'spin' : ''} />
              </button>
            </div>

            <div className="pill-row">
              {(Object.keys(CATEGORY_LABELS) as Array<CatalogCategory | 'all'>).map((cat) => (
                <button
                  key={cat}
                  type="button"
                  className={`pill-btn ${category === cat ? 'active' : ''}`}
                  onClick={() => setCategory(cat)}
                >
                  {CATEGORY_LABELS[cat]}
                </button>
              ))}
            </div>

            <div className="results-list">
              {results.length === 0 ? (
                <div className="empty-state">
                  {syncingCatalog
                    ? 'Sincronizando Códice desde sc.ancalagongames.com…'
                    : 'Sin coincidencias. Pulsa actualizar o prueba otro término.'}
                </div>
              ) : (
                results.map((item) => (
                  <div key={item.id} className="result-card">
                    <div className="result-top">
                      <span className="result-name">{item.name}</span>
                      <span className="result-tag">{CATEGORY_LABELS[item.category]}</span>
                    </div>
                    <div className="result-bottom">
                      <span>{item.subtitle}</span>
                      <span className="result-meta tabular-nums">{item.meta}</span>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {tab === 'voces' && (
          <div className="dock-section">
            <div className="field-group">
              <label className="field-label">Perfil de Voz (ElevenLabs — Ancalagon Fleet)</label>
              <div className="voice-grid">
                <button
                  type="button"
                  className={`voice-card ${config.voice_pack === 'masculina' ? 'active' : ''}`}
                  onClick={() => onUpdateConfig({ ...config, voice_pack: 'masculina' })}
                >
                  <strong>El Vocero del Crisol</strong>
                  <span>Masculina · Grave y Marcial</span>
                </button>
                <button
                  type="button"
                  className={`voice-card ${config.voice_pack === 'femenina' ? 'active' : ''}`}
                  onClick={() => onUpdateConfig({ ...config, voice_pack: 'femenina' })}
                >
                  <strong>El Oráculo del Vacío</strong>
                  <span>Femenina · Clara y Solemne</span>
                </button>
              </div>
            </div>

            <div className="field-group">
              <div className="row-between">
                <label className="field-label">
                  Volumen de Cabina ({Math.round(config.master_volume * 100)}%)
                </label>
                <label className="toggle-inline">
                  <input
                    type="checkbox"
                    checked={config.voice_enabled}
                    onChange={(e) =>
                      onUpdateConfig({ ...config, voice_enabled: e.target.checked })
                    }
                  />
                  <span>Activas (Alt+M)</span>
                </label>
              </div>
              <input
                type="range"
                min={0}
                max={100}
                value={Math.round(config.master_volume * 100)}
                onChange={(e) =>
                  onUpdateConfig({ ...config, master_volume: Number(e.target.value) / 100 })
                }
              />
            </div>

            <div className="events-list">
              {CABIN_EVENTS.map((ev) => {
                const enabled = !config.disabled_events.includes(ev.id);
                return (
                  <div key={ev.id} className="event-row">
                    <label className="event-check">
                      <input
                        type="checkbox"
                        checked={enabled}
                        onChange={() => toggleEvent(ev.id)}
                      />
                      <div>
                        <div className="event-name">{ev.label}</div>
                        <div className="event-sample">“{ev.sample}”</div>
                      </div>
                    </label>
                    <button
                      type="button"
                      className="icon-btn"
                      title="Probar voz"
                      onClick={() => onTestVoice(ev.id, ev.sample)}
                    >
                      <Play size={13} />
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {tab === 'ajustes' && (
          <div className="dock-section">
            <div className="status-card">
              <div>
                <strong>Telemetría gRPC:</strong>{' '}
                <span style={{ color: telemetry.connected ? 'var(--ok)' : 'var(--warn)' }}>
                  {telemetry.connected ? 'Conectada (2942)' : 'En espera'}
                </span>
              </div>
              {!telemetry.connected && telemetry.last_error && (
                <div style={{ fontSize: '0.72rem', color: 'var(--muted)', marginTop: 2 }}>
                  {telemetry.last_error}
                </div>
              )}
              <div>
                <strong>Game.log:</strong>{' '}
                <span style={{ color: gameLog.log_found ? 'var(--ok)' : 'var(--warn)' }}>
                  {gameLog.log_found ? 'Detectado' : 'No localizado'}
                </span>
              </div>
            </div>

            <div className="field-group">
              <label className="field-label">
                Opacidad del Overlay ({Math.round(config.overlay_opacity * 100)}%)
              </label>
              <input
                type="range"
                min={40}
                max={96}
                value={Math.round(config.overlay_opacity * 100)}
                onChange={(e) =>
                  onUpdateConfig({ ...config, overlay_opacity: Number(e.target.value) / 100 })
                }
              />
            </div>

            <div className="toggles-col">
              <label className="toggle-inline">
                <input
                  type="checkbox"
                  checked={config.ghost_hud_visible}
                  onChange={(e) =>
                    onUpdateConfig({ ...config, ghost_hud_visible: e.target.checked })
                  }
                />
                <span>Mostrar tira pasiva en Modo Fantasma</span>
              </label>

              <label className="toggle-inline">
                <input
                  type="checkbox"
                  checked={config.combat_auto_fade}
                  onChange={(e) =>
                    onUpdateConfig({ ...config, combat_auto_fade: e.target.checked })
                  }
                />
                <span>Auto-atenuar HUD en combate (Auto-Fade)</span>
              </label>

              <label className="toggle-inline">
                <input
                  type="checkbox"
                  checked={config.streamer_opsec_mode}
                  onChange={(e) =>
                    onUpdateConfig({ ...config, streamer_opsec_mode: e.target.checked })
                  }
                />
                <span>
                  <EyeOff size={12} style={{ verticalAlign: 'middle', marginRight: 4 }} />
                  Modo Streamer / Velo Naval (OPSEC)
                </span>
              </label>
            </div>

            <div className="field-group">
              <label className="field-label">Clave Telemetría gRPC (Auto-detectada de attributes.xml)</label>
              <input
                type="password"
                className="text-input"
                value={config.telemetry_key}
                onChange={(e) =>
                  onUpdateConfig({ ...config, telemetry_key: e.target.value })
                }
                placeholder="Vacío = lee GameTelemetryPassphrase automáticamente"
              />
            </div>

            <div className="field-group">
              <label className="field-label">Carpeta LIVE / PTU (Opcional)</label>
              <input
                type="text"
                className="text-input"
                value={config.sc_folder}
                onChange={(e) => onUpdateConfig({ ...config, sc_folder: e.target.value })}
                placeholder="Ej. E:\Games\StarCitizen\LIVE"
              />
            </div>
          </div>
        )}
      </div>

      <footer className="dock-footer">
        <span>Alt+1 Menú · Alt+0 Fantasma · Alt+M Voz</span>
        <span className="gold-text">IN NOMINI OBLIVIONIS</span>
      </footer>
    </aside>
  );
};
