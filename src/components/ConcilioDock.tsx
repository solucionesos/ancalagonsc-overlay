import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  BookOpen,
  Clock,
  Compass,
  ExternalLink,
  EyeOff,
  Flame,
  Pickaxe,
  Play,
  Plus,
  RefreshCw,
  Search,
  Settings,
  Truck,
  UserCheck,
  Volume2,
  X,
} from 'lucide-react';
import type {
  AltarState,
  BrotherSummary,
  CatalogCategory,
  CatalogSearchItem,
  GameLogState,
  GrimoireCatalogCache,
  OverlayConfig,
  SessionRecord,
  TelemetrySnapshot,
} from '../types';
import { CABIN_EVENTS } from '../data/cabinEvents';
import { AltarPanel } from './AltarPanel';
import { MiningPanel } from './MiningPanel';
import { PyamSessionPanel } from './PyamSessionPanel';
import { TradePanel } from './TradePanel';

export type DockTab = 'codice' | 'campo' | 'altar' | 'pyam' | 'voces' | 'ajustes';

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
  altar: AltarState;
  brother: BrotherSummary | null;
  sessions: SessionRecord[];
  requestedTab?: DockTab | null;
  onRequestedTabHandled?: () => void;
  onSyncCatalog: () => void;
  onUpdateConfig: (next: OverlayConfig) => void;
  onChangeAltar: (next: AltarState) => void;
  onAddBlueprintToAltar: (item: CatalogSearchItem) => void;
  onOpenGrimoireWeb: () => void;
  onCloseToGhost: () => void;
  onTestVoice: (eventId: string, sampleText: string) => void;
}

export const ConcilioDock: React.FC<ConcilioDockProps> = ({
  config,
  telemetry,
  gameLog,
  catalog,
  syncingCatalog,
  altar,
  brother,
  sessions,
  requestedTab,
  onRequestedTabHandled,
  onSyncCatalog,
  onUpdateConfig,
  onChangeAltar,
  onAddBlueprintToAltar,
  onOpenGrimoireWeb,
  onCloseToGhost,
  onTestVoice,
}) => {
  const [tab, setTab] = useState<DockTab>('codice');
  const [campoSubTab, setCampoSubTab] = useState<'mineria' | 'comercio'>('mineria');
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<CatalogCategory | 'all'>('all');
  const [selectedItem, setSelectedItem] = useState<CatalogSearchItem | null>(null);

  useEffect(() => {
    if (requestedTab) {
      setTab(requestedTab);
      onRequestedTabHandled?.();
    }
  }, [requestedTab, onRequestedTabHandled]);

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
            {brother
              ? `${brother.display_name} · ${catalog?.version || 'Grimoire'}`
              : `sc.ancalagongames.com · ${catalog?.version || 'Sin caché'}`}
          </div>
        </div>
        <button
          type="button"
          className="icon-btn"
          title="Ocultar Dock (Esc / Alt+0)"
          onClick={onCloseToGhost}
        >
          <X size={16} />
        </button>
      </div>

      {/* 6 Pestañas compactas */}
      <nav className="dock-tabs dock-tabs-6">
        <button
          type="button"
          className={`dock-tab ${tab === 'codice' ? 'active' : ''}`}
          onClick={() => setTab('codice')}
        >
          <BookOpen size={13} />
          <span>Códice</span>
        </button>
        <button
          type="button"
          className={`dock-tab ${tab === 'campo' ? 'active' : ''}`}
          onClick={() => setTab('campo')}
          title="Herramientas de Campo (Alt+2)"
        >
          <Compass size={13} />
          <span>Campo</span>
        </button>
        <button
          type="button"
          className={`dock-tab ${tab === 'altar' ? 'active' : ''}`}
          onClick={() => setTab('altar')}
        >
          <Flame size={13} />
          <span>Altar{altar.entries.length > 0 ? ` (${altar.entries.length})` : ''}</span>
        </button>
        <button
          type="button"
          className={`dock-tab ${tab === 'pyam' ? 'active' : ''}`}
          onClick={() => setTab('pyam')}
        >
          <Clock size={13} />
          <span>PYAM</span>
        </button>
        <button
          type="button"
          className={`dock-tab ${tab === 'voces' ? 'active' : ''}`}
          onClick={() => setTab('voces')}
        >
          <Volume2 size={13} />
          <span>Voces</span>
        </button>
        <button
          type="button"
          className={`dock-tab ${tab === 'ajustes' ? 'active' : ''}`}
          onClick={() => setTab('ajustes')}
        >
          <Settings size={13} />
          <span>Sistema</span>
        </button>
      </nav>

      {/* Contenido */}
      <div className="dock-body">
        {tab === 'codice' && (
          <div className="dock-section">
            {selectedItem ? (
              <div className="detail-panel">
                <div className="row-between">
                  <button
                    type="button"
                    className="link-btn"
                    onClick={() => setSelectedItem(null)}
                    style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}
                  >
                    <ArrowLeft size={13} /> Volver al Códice
                  </button>
                  <span className="result-tag">{CATEGORY_LABELS[selectedItem.category]}</span>
                </div>

                <h3 className="detail-title">{selectedItem.name}</h3>
                <div className="detail-sub">{selectedItem.subtitle}</div>

                {selectedItem.stats && selectedItem.stats.length > 0 && (
                  <div className="stats-grid">
                    {selectedItem.stats.map((st) => (
                      <div key={st.label} className="stat-box">
                        <span className="stat-label">{st.label}</span>
                        <span className="stat-value">{st.value}</span>
                      </div>
                    ))}
                  </div>
                )}

                {selectedItem.description && (
                  <p className="detail-desc">{selectedItem.description}</p>
                )}

                {selectedItem.parts && selectedItem.parts.length > 0 && (
                  <div className="detail-block">
                    <div className="row-between">
                      <span className="field-label">Ofrendas requeridas</span>
                      <button
                        type="button"
                        className="btn-gold-sm"
                        onClick={() => {
                          onAddBlueprintToAltar(selectedItem);
                          setTab('altar');
                        }}
                      >
                        <Plus size={12} /> Añadir al Altar
                      </button>
                    </div>
                    <div className="results-list" style={{ marginTop: 6 }}>
                      {selectedItem.parts.map((p, i) => (
                        <div key={`${p.label}-${i}`} className="result-card row-between">
                          <span>{p.label}</span>
                          <span className="result-meta tabular-nums">×{p.amount}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {selectedItem.prices && selectedItem.prices.length > 0 && (
                  <div className="detail-block">
                    <span className="field-label">Terminales de Compra (UEX)</span>
                    <div className="results-list" style={{ marginTop: 6 }}>
                      {selectedItem.prices.map((pr, i) => (
                        <div key={`${pr.terminal}-${i}`} className="result-card row-between">
                          <span>{pr.terminal}</span>
                          <span className="result-meta tabular-nums">
                            {pr.price_buy.toLocaleString('es-ES')} aUEC
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {selectedItem.locations && selectedItem.locations.length > 0 && (
                  <div className="detail-block">
                    <span className="field-label">Ubicaciones de Extracción</span>
                    <div className="pill-row" style={{ marginTop: 6 }}>
                      {selectedItem.locations.map((loc) => (
                        <span key={loc} className="pill-btn">
                          {loc}
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <>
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
                      <button
                        key={item.id}
                        type="button"
                        className="result-card result-clickable"
                        onClick={() => setSelectedItem(item)}
                      >
                        <div className="result-top">
                          <span className="result-name">{item.name}</span>
                          <span className="result-tag">{CATEGORY_LABELS[item.category]}</span>
                        </div>
                        <div className="result-bottom">
                          <span>{item.subtitle}</span>
                          <span className="result-meta tabular-nums">{item.meta}</span>
                        </div>
                      </button>
                    ))
                  )}
                </div>
              </>
            )}
          </div>
        )}

        {tab === 'campo' && (
          <div className="dock-section">
            <div className="campo-subtabs">
              <button
                type="button"
                className={`dock-tab ${campoSubTab === 'mineria' ? 'active' : ''}`}
                onClick={() => setCampoSubTab('mineria')}
              >
                <Pickaxe size={13} />
                <span>Minería (RS & Fractura)</span>
              </button>
              <button
                type="button"
                className={`dock-tab ${campoSubTab === 'comercio' ? 'active' : ''}`}
                onClick={() => setCampoSubTab('comercio')}
              >
                <Truck size={13} />
                <span>Comercio (SCU / UEX)</span>
              </button>
            </div>
            {campoSubTab === 'mineria' ? (
              <MiningPanel config={config} onUpdateConfig={onUpdateConfig} />
            ) : (
              <TradePanel config={config} />
            )}
          </div>
        )}

        {tab === 'altar' && (
          <AltarPanel
            altar={altar}
            onChangeAltar={onChangeAltar}
            brotherName={brother?.display_name}
          />
        )}

        {tab === 'pyam' && (
          <PyamSessionPanel
            config={config}
            telemetry={telemetry}
            sessions={sessions}
            onAdjustPyamOffset={(delta) =>
              onUpdateConfig({
                ...config,
                pyam_offset_secs: (config.pyam_offset_secs || 0) + delta,
              })
            }
            onResetPyamOffset={() =>
              onUpdateConfig({ ...config, pyam_offset_secs: 0 })
            }
          />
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
              <div className="row-between" style={{ marginTop: 4 }}>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                  <UserCheck size={13} style={{ color: brother ? 'var(--ok)' : 'var(--muted)' }} />
                  <strong>Grimoire:</strong>{' '}
                  {brother ? `${brother.display_name} (${brother.rank?.name || brother.cargo})` : 'Sin vincular'}
                </span>
                <button type="button" className="link-btn" onClick={onOpenGrimoireWeb}>
                  Abrir Web <ExternalLink size={11} style={{ verticalAlign: 'middle' }} />
                </button>
              </div>
            </div>

            <div className="field-group">
              <label className="field-label">Token de Sesión Star Grimoire (Opcional — Sincroniza Altar)</label>
              <input
                type="password"
                className="text-input"
                value={config.grimoire_token}
                onChange={(e) =>
                  onUpdateConfig({ ...config, grimoire_token: e.target.value })
                }
                placeholder="Pega tu JWT de sc.ancalagongames.com (localStorage.ancalagon_token)"
              />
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
                placeholder="Ej. E:\Games\StarCitizen\StarCitizen\LIVE"
              />
            </div>
          </div>
        )}
      </div>

      <footer className="dock-footer">
        <span>Alt+1 Menú · Alt+2 Campo · Alt+0 Fantasma · Alt+M Voz</span>
        <span className="gold-text">IN NOMINI OBLIVIONIS</span>
      </footer>
    </aside>
  );
};
