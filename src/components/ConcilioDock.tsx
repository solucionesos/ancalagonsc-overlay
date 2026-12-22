import React, { useEffect, useState } from 'react';
import {
  BookOpen,
  Clock,
  Compass,
  ExternalLink,
  EyeOff,
  Flame,
  Pickaxe,
  Play,
  Settings,
  Truck,
  UserCheck,
  Users,
  Volume2,
  X,
} from 'lucide-react';
import type {
  AltarState,
  BrotherSummary,
  CatalogSearchItem,
  GameLogState,
  GrimoireCatalogCache,
  OverlayConfig,
  PartyMemberState,
  SessionRecord,
  TelemetrySnapshot,
} from '../types';
import { CABIN_EVENTS } from '../data/cabinEvents';
import { AltarPanel } from './AltarPanel';
import { CodicePanel } from './CodicePanel';
import { MiningPanel } from './MiningPanel';
import { PartyPanel } from './PartyPanel';
import { PyamSessionPanel } from './PyamSessionPanel';
import { TradePanel } from './TradePanel';

export type DockTab =
  | 'codice'
  | 'campo'
  | 'escuadra'
  | 'altar'
  | 'pyam'
  | 'voces'
  | 'ajustes';

interface ConcilioDockProps {
  config: OverlayConfig;
  telemetry: TelemetrySnapshot;
  gameLog: GameLogState;
  catalog: GrimoireCatalogCache | null;
  syncingCatalog: boolean;
  altar: AltarState;
  brother: BrotherSummary | null;
  sessions: SessionRecord[];
  partyConnected: boolean;
  partyRoom: string;
  partyMembers: PartyMemberState[];
  partySelfId: string;
  beaconActive: boolean;
  beaconNote: string;
  requestedTab?: DockTab | null;
  onRequestedTabHandled?: () => void;
  onJoinParty: (roomCode: string) => void;
  onLeaveParty: () => void;
  onToggleBeacon: (active: boolean, note?: string) => void;
  onChangeBeaconNote: (note: string) => void;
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
  partyConnected,
  partyRoom,
  partyMembers,
  partySelfId,
  beaconActive,
  beaconNote,
  requestedTab,
  onRequestedTabHandled,
  onJoinParty,
  onLeaveParty,
  onToggleBeacon,
  onChangeBeaconNote,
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

  useEffect(() => {
    if (requestedTab) {
      setTab(requestedTab);
      onRequestedTabHandled?.();
    }
  }, [requestedTab, onRequestedTabHandled]);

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

      {/* 7 Pestañas compactas */}
      <nav className="dock-tabs dock-tabs-7">
        <button
          type="button"
          className={`dock-tab ${tab === 'codice' ? 'active' : ''}`}
          onClick={() => setTab('codice')}
        >
          <BookOpen size={12} />
          <span>Códice</span>
        </button>
        <button
          type="button"
          className={`dock-tab ${tab === 'campo' ? 'active' : ''}`}
          onClick={() => setTab('campo')}
          title="Herramientas de Campo (Alt+2)"
        >
          <Compass size={12} />
          <span>Campo</span>
        </button>
        <button
          type="button"
          className={`dock-tab ${tab === 'escuadra' ? 'active' : ''}`}
          onClick={() => setTab('escuadra')}
          title="Escuadra en Vivo (Alt+3)"
        >
          <Users size={12} />
          <span>{partyConnected ? `Esc(${partyMembers.length})` : 'Escuadra'}</span>
        </button>
        <button
          type="button"
          className={`dock-tab ${tab === 'altar' ? 'active' : ''}`}
          onClick={() => setTab('altar')}
        >
          <Flame size={12} />
          <span>Altar</span>
        </button>
        <button
          type="button"
          className={`dock-tab ${tab === 'pyam' ? 'active' : ''}`}
          onClick={() => setTab('pyam')}
        >
          <Clock size={12} />
          <span>PYAM</span>
        </button>
        <button
          type="button"
          className={`dock-tab ${tab === 'voces' ? 'active' : ''}`}
          onClick={() => setTab('voces')}
        >
          <Volume2 size={12} />
          <span>Voces</span>
        </button>
        <button
          type="button"
          className={`dock-tab ${tab === 'ajustes' ? 'active' : ''}`}
          onClick={() => setTab('ajustes')}
        >
          <Settings size={12} />
          <span>Sys</span>
        </button>
      </nav>

      {/* Contenido */}
      <div className="dock-body">
        {tab === 'codice' && (
          <CodicePanel
            catalog={catalog}
            syncingCatalog={syncingCatalog}
            onSyncCatalog={onSyncCatalog}
            onAddBlueprintToAltar={onAddBlueprintToAltar}
            onNavigateAltar={() => setTab('altar')}
          />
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

        {tab === 'escuadra' && (
          <PartyPanel
            config={config}
            brother={brother}
            connected={partyConnected}
            room={partyRoom}
            members={partyMembers}
            selfId={partySelfId}
            beaconActive={beaconActive}
            beaconNote={beaconNote}
            onUpdateConfig={onUpdateConfig}
            onJoin={onJoinParty}
            onLeave={onLeaveParty}
            onToggleBeacon={onToggleBeacon}
            onChangeBeaconNote={onChangeBeaconNote}
          />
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
                  <span>Femenina · Táctica estilo EVA</span>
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

            <div className="status-card">
              <label className="toggle-inline">
                <input
                  type="checkbox"
                  checked={config.auto_start_with_sc}
                  onChange={(e) =>
                    onUpdateConfig({ ...config, auto_start_with_sc: e.target.checked })
                  }
                />
                <strong style={{ color: 'var(--gold)' }}>
                  Iniciar automáticamente al abrir Star Citizen
                </strong>
              </label>
              <div style={{ fontSize: '0.72rem', color: 'var(--muted)', marginTop: 4 }}>
                Arranca en silencio en bandeja con Windows y despliega el HUD automáticamente cuando
                detecta <code>StarCitizen.exe</code>.
              </div>
              <div className="pill-row" style={{ marginTop: 8 }}>
                {(
                  [
                    { id: 'live', label: 'Solo LIVE' },
                    { id: 'ptu', label: 'Solo PTU' },
                    { id: 'both', label: 'Ambas (LIVE + PTU)' },
                  ] as const
                ).map((ch) => (
                  <button
                    key={ch.id}
                    type="button"
                    className={`pill-btn ${
                      (config.auto_start_channel || 'live') === ch.id ? 'active' : ''
                    }`}
                    onClick={() =>
                      onUpdateConfig({ ...config, auto_start_channel: ch.id })
                    }
                  >
                    {ch.label}
                  </button>
                ))}
              </div>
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
        <span>Alt+1 Menú · Alt+2 Campo · Alt+3 Escuadra · Alt+0 Fantasma</span>
        <span className="gold-text">IN NOMINI OBLIVIONIS</span>
      </footer>
    </aside>
  );
};
