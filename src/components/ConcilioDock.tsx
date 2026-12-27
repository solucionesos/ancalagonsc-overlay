import React, { useEffect, useState } from 'react';
import {
  BookOpen,
  Clock,
  Compass,
  Crosshair,
  Download,
  ExternalLink,
  EyeOff,
  Flame,
  Keyboard,
  Monitor,
  Pickaxe,
  Play,
  RefreshCw,
  RotateCcw,
  Settings,
  Truck,
  UserCheck,
  Users,
  Volume2,
  X,
} from 'lucide-react';
import {
  bridgeCloseCockpit,
  bridgeImportActionmaps,
  bridgeListCockpitMonitors,
  bridgeOpenExternal,
} from '../services/bridge';
import {
  checkLatestOverlayRelease,
  CURRENT_OVERLAY_VERSION,
  type OverlayUpdateInfo,
} from '../services/updaterClient';
import type {
  AltarState,
  BrotherSummary,
  CatalogPoi,
  CatalogSearchItem,
  GameLogState,
  GrimoireCatalogCache,
  LocationFix,
  MonitorInfo,
  NavMode,
  NavTarget,
  OverlayConfig,
  PartyMemberState,
  RefineryJob,
  RouteSolution,
  SavedPoi,
  SessionRecord,
  ShardThreat,
  ShardThreatKind,
  SquadWaypoint,
  SquadWaypointKind,
  TelemetrySnapshot,
} from '../types';
import { CABIN_EVENTS } from '../data/cabinEvents';
import { AltarPanel } from './AltarPanel';
import { CodicePanel } from './CodicePanel';
import { LocationPanel } from './LocationPanel';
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
  partyWaypoints: SquadWaypoint[];
  refineryJobs: RefineryJob[];
  threats: ShardThreat[];
  partySelfId: string;
  beaconActive: boolean;
  beaconNote: string;
  locationFix: LocationFix | null;
  locationHistory: LocationFix[];
  savedPois: SavedPoi[];
  poiCatalog: CatalogPoi[];
  discoveredPois: CatalogPoi[];
  onReloadPoiCatalog: () => void;
  navTarget: NavTarget | null;
  navMode: NavMode;
  routeSolution: RouteSolution | null;
  staleQt: boolean;
  driftM: number;
  onSetNavTarget: (target: NavTarget | null) => void;
  onSetNavMode: (mode: NavMode) => void;
  onSavePoi: (target: NavTarget) => void;
  onDeletePoi: (id: string) => void;
  onShareWaypoint: (target: NavTarget, kind?: SquadWaypointKind) => Promise<void>;
  onDeleteWaypoint: (waypointId: string) => void;
  onCreateRefineryJob: (payload: {
    station: string;
    mineral: string;
    scu: number;
    method: string;
    duration_mins: number;
    is_fleet_offering: boolean;
  }) => Promise<void>;
  onCollectRefineryJob: (job: RefineryJob) => Promise<void>;
  onDeleteRefineryJob: (id: string) => Promise<void>;
  onReportThreat: (payload: {
    location_label: string;
    kind: ShardThreatKind;
    note: string;
  }) => Promise<void>;
  onDeleteThreat: (id: string) => Promise<void>;
  onSubmitShowLocation: (text: string) => Promise<void>;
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
  partyWaypoints,
  refineryJobs,
  threats,
  partySelfId,
  beaconActive,
  beaconNote,
  locationFix,
  locationHistory,
  savedPois,
  poiCatalog,
  discoveredPois,
  onReloadPoiCatalog,
  navTarget,
  navMode,
  routeSolution,
  staleQt,
  driftM,
  onSetNavTarget,
  onSetNavMode,
  onSavePoi,
  onDeletePoi,
  onShareWaypoint,
  onDeleteWaypoint,
  onCreateRefineryJob,
  onCollectRefineryJob,
  onDeleteRefineryJob,
  onReportThreat,
  onDeleteThreat,
  onSubmitShowLocation,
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
  const [campoSubTab, setCampoSubTab] = useState<'mineria' | 'comercio' | 'ubicacion'>('mineria');
  const [recordingKey, setRecordingKey] = useState<
    null | 'hotkey_toggle_overlay' | 'hotkey_ghost_mode' | 'hotkey_ocr_poi'
  >(null);
  const [updateInfo, setUpdateInfo] = useState<OverlayUpdateInfo | null>(null);
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [monitors, setMonitors] = useState<MonitorInfo[]>([]);
  const [actionmapMsg, setActionmapMsg] = useState<string | null>(null);

  const refreshMonitors = async () => {
    const list = await bridgeListCockpitMonitors();
    setMonitors(list);
  };

  const handleImportActionmaps = async () => {
    setActionmapMsg(null);
    try {
      const updated = await bridgeImportActionmaps();
      onUpdateConfig(updated);
      setActionmapMsg('✓ Keybinds importados desde actionmaps.xml');
    } catch (err) {
      setActionmapMsg(err instanceof Error ? err.message : 'No se encontró actionmaps.xml');
    }
  };

  const handleCheckUpdate = async () => {
    setCheckingUpdate(true);
    try {
      const info = await checkLatestOverlayRelease();
      setUpdateInfo(info);
    } finally {
      setCheckingUpdate(false);
    }
  };

  useEffect(() => {
    void handleCheckUpdate();
    void refreshMonitors();
  }, []);

  useEffect(() => {
    if (requestedTab) {
      setTab(requestedTab);
      onRequestedTabHandled?.();
    }
  }, [requestedTab, onRequestedTabHandled]);

  useEffect(() => {
    if (!recordingKey) return;
    const onCapture = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.key === 'Escape') {
        setRecordingKey(null);
        return;
      }
      if (['Control', 'Alt', 'Shift', 'Meta'].includes(e.key)) {
        return;
      }
      const parts: string[] = [];
      if (e.ctrlKey) parts.push('Ctrl');
      if (e.altKey) parts.push('Alt');
      if (e.shiftKey) parts.push('Shift');

      let mainKey = '';
      if (/^Digit[0-9]$/.test(e.code)) mainKey = e.code.slice(5);
      else if (/^Key[A-Z]$/.test(e.code)) mainKey = e.code.slice(3);
      else if (/^F([1-9]|1[0-2])$/.test(e.key)) mainKey = e.key.toUpperCase();
      else if (e.code === 'Space') mainKey = 'Space';
      else if (e.code === 'Tab') mainKey = 'Tab';
      else if (e.code === 'Backquote') mainKey = '`';
      else if (e.code === 'Minus') mainKey = '-';
      else if (e.code === 'Equal') mainKey = '=';
      else if (e.code === 'BracketLeft') mainKey = '[';
      else if (e.code === 'BracketRight') mainKey = ']';
      else if (['Insert', 'Delete', 'Home', 'End', 'PageUp', 'PageDown'].includes(e.key)) {
        mainKey = e.key;
      }

      if (!mainKey) return;
      parts.push(mainKey);
      const combo = parts.join('+');
      onUpdateConfig({ ...config, [recordingKey]: combo });
      setRecordingKey(null);
    };

    window.addEventListener('keydown', onCapture, true);
    return () => window.removeEventListener('keydown', onCapture, true);
  }, [recordingKey, config, onUpdateConfig]);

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

      {/* Banner de nueva versión disponible (GitHub Releases 1-clic) */}
      {updateInfo?.hasUpdate && (
        <div
          className="row-between"
          style={{
            padding: '0.35rem 0.65rem',
            background: 'rgba(212, 175, 55, 0.16)',
            borderBottom: '1px solid rgba(212, 175, 55, 0.4)',
            fontSize: '0.72rem',
            gap: 6,
          }}
        >
          <span style={{ color: 'var(--gold)', fontWeight: 700 }}>
            Nueva versión v{updateInfo.latestVersion} disponible
          </span>
          <button
            type="button"
            className="btn-gold-sm"
            onClick={() => void bridgeOpenExternal(updateInfo.downloadUrl)}
            title="Descargar instalador oficial"
          >
            <Download size={11} /> Actualizar
          </button>
        </div>
      )}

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
          <span>Bitácora</span>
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
            <div className="campo-subtabs campo-subtabs-3">
              <button
                type="button"
                className={`dock-tab ${campoSubTab === 'mineria' ? 'active' : ''}`}
                onClick={() => setCampoSubTab('mineria')}
              >
                <Pickaxe size={13} />
                <span>Minería</span>
              </button>
              <button
                type="button"
                className={`dock-tab ${campoSubTab === 'comercio' ? 'active' : ''}`}
                onClick={() => setCampoSubTab('comercio')}
              >
                <Truck size={13} />
                <span>Comercio</span>
              </button>
              <button
                type="button"
                className={`dock-tab ${campoSubTab === 'ubicacion' ? 'active' : ''}`}
                onClick={() => setCampoSubTab('ubicacion')}
              >
                <Crosshair size={13} />
                <span>Ubicación</span>
              </button>
            </div>
            {campoSubTab === 'mineria' ? (
              <MiningPanel
                config={config}
                altar={altar}
                refineryJobs={refineryJobs}
                onCreateRefineryJob={onCreateRefineryJob}
                onCollectRefineryJob={onCollectRefineryJob}
                onDeleteRefineryJob={onDeleteRefineryJob}
                onUpdateConfig={onUpdateConfig}
              />
            ) : campoSubTab === 'comercio' ? (
              <TradePanel config={config} />
            ) : (
              <LocationPanel
                lastFix={locationFix}
                history={locationHistory}
                savedPois={savedPois}
                poiCatalog={poiCatalog}
                discoveredPois={discoveredPois}
                ocrHotkey={config.hotkey_ocr_poi || 'Alt+F'}
                onReloadPoiCatalog={onReloadPoiCatalog}
                navTarget={navTarget}
                navMode={navMode}
                routeSolution={routeSolution}
                staleQt={staleQt}
                driftM={driftM}
                partyConnected={partyConnected}
                partyRoom={partyRoom || config.party_room || 'OBLIVION-ALPHA'}
                onSetNavTarget={onSetNavTarget}
                onSetNavMode={onSetNavMode}
                onSavePoi={onSavePoi}
                onDeletePoi={onDeletePoi}
                onShareWaypoint={onShareWaypoint}
                onSubmitManual={onSubmitShowLocation}
              />
            )}
          </div>
        )}

        {tab === 'escuadra' && (
          <PartyPanel
            config={config}
            brother={brother}
            connected={partyConnected}
            room={partyRoom}
            currentShard={gameLog.shard}
            locationFix={locationFix}
            members={partyMembers}
            waypoints={partyWaypoints}
            threats={threats}
            selfId={partySelfId}
            beaconActive={beaconActive}
            beaconNote={beaconNote}
            onUpdateConfig={onUpdateConfig}
            onJoin={onJoinParty}
            onLeave={onLeaveParty}
            onToggleBeacon={onToggleBeacon}
            onChangeBeaconNote={onChangeBeaconNote}
            onNavigateToTarget={(target) => {
              onSetNavTarget(target);
              setTab('campo');
              setCampoSubTab('ubicacion');
            }}
            onDeleteWaypoint={onDeleteWaypoint}
            onReportThreat={onReportThreat}
            onDeleteThreat={onDeleteThreat}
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
            telemetry={telemetry}
            currentShard={gameLog.shard}
            sessions={sessions}
          />
        )}

        {tab === 'voces' && (
          <div className="dock-section">
            <div className="field-group">
              <label className="field-label">Idioma de Voces — Oblivion EVA</label>
              <div className="voice-grid">
                <button
                  type="button"
                  className={`voice-card ${config.voice_pack !== 'eva_es' ? 'active' : ''}`}
                  onClick={() => onUpdateConfig({ ...config, voice_pack: 'eva' })}
                >
                  <strong>English (EVA)</strong>
                  <span>Original táctico NOD EVA</span>
                </button>
                <button
                  type="button"
                  className={`voice-card ${config.voice_pack === 'eva_es' ? 'active' : ''}`}
                  onClick={() => onUpdateConfig({ ...config, voice_pack: 'eva_es' })}
                >
                  <strong>Español (EVA)</strong>
                  <span>Rápido (+60%) · Estilo EVA</span>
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
                const sampleText = config.voice_pack === 'eva_es' ? ev.sampleEs : ev.sample;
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
                        <div className="event-sample">“{sampleText}”</div>
                      </div>
                    </label>
                    <button
                      type="button"
                      className="icon-btn"
                      title="Probar voz"
                      onClick={() => onTestVoice(ev.id, sampleText)}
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
              <div className="row-between" style={{ marginTop: 6, paddingTop: 6, borderTop: '1px solid rgba(255,255,255,0.06)' }}>
                <span className="tabular-nums" style={{ fontSize: '0.74rem' }}>
                  <strong>Versión:</strong> v{CURRENT_OVERLAY_VERSION}
                  {updateInfo && !updateInfo.hasUpdate && (
                    <span style={{ color: 'var(--ok)', marginLeft: 6 }}>· Al día</span>
                  )}
                </span>
                {updateInfo?.hasUpdate ? (
                  <button
                    type="button"
                    className="btn-gold-sm"
                    onClick={() => void bridgeOpenExternal(updateInfo.downloadUrl)}
                  >
                    <Download size={11} /> Instalar v{updateInfo.latestVersion}
                  </button>
                ) : (
                  <button
                    type="button"
                    className="link-btn"
                    disabled={checkingUpdate}
                    onClick={() => void handleCheckUpdate()}
                  >
                    <RefreshCw
                      size={10}
                      className={checkingUpdate ? 'spin' : ''}
                      style={{ verticalAlign: 'middle', marginRight: 3 }}
                    />
                    {checkingUpdate ? 'Buscando…' : 'Buscar actualización'}
                  </button>
                )}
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

            <div className="status-card">
              <div className="row-between" style={{ marginBottom: 6 }}>
                <span
                  className="field-label"
                  style={{ display: 'inline-flex', alignItems: 'center', gap: 5, color: 'var(--gold)' }}
                >
                  <Monitor size={13} /> CABINA MFD (LESOWN 1920×480 TOUCH)
                </span>
                <button type="button" className="link-btn" onClick={() => void refreshMonitors()}>
                  <RefreshCw size={11} /> Detectar
                </button>
              </div>

              <label className="toggle-inline">
                <input
                  type="checkbox"
                  checked={Boolean(config.cockpit_enabled)}
                  onChange={(e) =>
                    onUpdateConfig({ ...config, cockpit_enabled: e.target.checked })
                  }
                />
                <span>Activar pantalla Cabina MFD (monitor secundario)</span>
              </label>

              <div className="pill-row" style={{ marginTop: 8 }}>
                <button
                  type="button"
                  className={`pill-btn ${config.cockpit_preview_mode ? 'active' : ''}`}
                  onClick={() => {
                    if (config.cockpit_preview_mode) {
                      void bridgeCloseCockpit();
                    } else {
                      onUpdateConfig({ ...config, cockpit_preview_mode: true });
                    }
                  }}
                >
                  {config.cockpit_preview_mode ? '✓ Cerrar Vista Previa 4:1' : 'Abrir Vista Previa 4:1'}
                </button>
                {(config.cockpit_enabled || config.cockpit_preview_mode) && (
                  <button
                    type="button"
                    className="pill-btn"
                    onClick={() => void bridgeCloseCockpit()}
                  >
                    Cerrar Cockpit
                  </button>
                )}
                <button
                  type="button"
                  className="pill-btn"
                  onClick={() => void handleImportActionmaps()}
                >
                  Importar actionmaps.xml
                </button>
              </div>

              {actionmapMsg && (
                <div style={{ fontSize: '0.7rem', color: 'var(--gold)', marginTop: 5 }}>
                  {actionmapMsg}
                </div>
              )}

              {monitors.length > 0 && (
                <div style={{ marginTop: 8 }}>
                  <div className="field-label" style={{ marginBottom: 3 }}>
                    Monitor destino (auto-detecta barra 1920×480):
                  </div>
                  <select
                    className="text-input"
                    value={config.cockpit_monitor_name || ''}
                    onChange={(e) =>
                      onUpdateConfig({ ...config, cockpit_monitor_name: e.target.value })
                    }
                  >
                    <option value="">Automático (LESOWN 4:1 / Secundario)</option>
                    {monitors.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name} · {m.width}×{m.height}
                        {m.is_bar_display ? ' [LESOWN 4:1]' : m.is_primary ? ' [Principal]' : ''}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div style={{ marginTop: 8 }}>
                <div className="field-label">
                  Brillo nocturno MFD ({Math.round((config.cockpit_brightness ?? 0.85) * 100)}%)
                </div>
                <input
                  type="range"
                  min={0.4}
                  max={1}
                  step={0.05}
                  value={config.cockpit_brightness ?? 0.85}
                  onChange={(e) =>
                    onUpdateConfig({
                      ...config,
                      cockpit_brightness: Number(e.target.value),
                    })
                  }
                  style={{ width: '100%' }}
                />
              </div>

              <label className="toggle-inline">
                <input
                  type="checkbox"
                  checked={config.cockpit_auto_context ?? true}
                  onChange={(e) =>
                    onUpdateConfig({ ...config, cockpit_auto_context: e.target.checked })
                  }
                />
                <span>Auto-cambiar pestaña MFD (Combate / Vuelo)</span>
              </label>

              <label className="toggle-inline">
                <input
                  type="checkbox"
                  checked={config.cockpit_restore_cursor ?? true}
                  onChange={(e) =>
                    onUpdateConfig({ ...config, cockpit_restore_cursor: e.target.checked })
                  }
                />
                <span>Restaurar cursor al monitor principal tras toque</span>
              </label>
            </div>

            <div className="status-card">
              <div className="row-between" style={{ marginBottom: 6 }}>
                <span
                  className="field-label"
                  style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}
                >
                  <Keyboard size={13} /> ATAJOS GLOBALES (HOTKEYS)
                </span>
                <button
                  type="button"
                  className="link-btn"
                  onClick={() =>
                    onUpdateConfig({
                      ...config,
                      hotkey_toggle_overlay: 'Alt+1',
                      hotkey_ghost_mode: 'Alt+0',
                      hotkey_ocr_poi: 'Alt+F',
                    })
                  }
                >
                  <RotateCcw size={10} style={{ verticalAlign: 'middle', marginRight: 3 }} />
                  Restaurar
                </button>
              </div>
              <div className="fracture-grid">
                <div className="roi-field">
                  <span>Abrir / Ocultar Overlay</span>
                  <button
                    type="button"
                    className={`mini-btn ${
                      recordingKey === 'hotkey_toggle_overlay' ? 'active-gold' : ''
                    }`}
                    style={{ padding: '0.38rem 0.5rem', fontSize: '0.78rem' }}
                    onClick={() =>
                      setRecordingKey(
                        recordingKey === 'hotkey_toggle_overlay'
                          ? null
                          : 'hotkey_toggle_overlay',
                      )
                    }
                  >
                    {recordingKey === 'hotkey_toggle_overlay'
                      ? 'Pulsa combinación… (Esc)'
                      : config.hotkey_toggle_overlay || 'Alt+1'}
                  </button>
                </div>
                <div className="roi-field">
                  <span>Modo Fantasma (Ocultar)</span>
                  <button
                    type="button"
                    className={`mini-btn ${
                      recordingKey === 'hotkey_ghost_mode' ? 'active-gold' : ''
                    }`}
                    style={{ padding: '0.38rem 0.5rem', fontSize: '0.78rem' }}
                    onClick={() =>
                      setRecordingKey(
                        recordingKey === 'hotkey_ghost_mode' ? null : 'hotkey_ghost_mode',
                      )
                    }
                  >
                    {recordingKey === 'hotkey_ghost_mode'
                      ? 'Pulsa combinación… (Esc)'
                      : config.hotkey_ghost_mode || 'Alt+0'}
                  </button>
                </div>
                <div className="roi-field" style={{ gridColumn: 'span 2' }}>
                  <span>Leer Destino Starmap / HUD (OCR)</span>
                  <button
                    type="button"
                    className={`mini-btn ${
                      recordingKey === 'hotkey_ocr_poi' ? 'active-gold' : ''
                    }`}
                    style={{ padding: '0.38rem 0.5rem', fontSize: '0.78rem' }}
                    onClick={() =>
                      setRecordingKey(
                        recordingKey === 'hotkey_ocr_poi' ? null : 'hotkey_ocr_poi',
                      )
                    }
                  >
                    {recordingKey === 'hotkey_ocr_poi'
                      ? 'Pulsa combinación… (Esc)'
                      : config.hotkey_ocr_poi || 'Alt+F'}
                  </button>
                </div>
              </div>
              <div style={{ fontSize: '0.7rem', color: 'var(--muted)', marginTop: 5 }}>
                Admite Ctrl / Alt / Shift + tecla (0-9, A-Z, F1-F12, Insert, Home, etc.). Se aplica
                al instante sin reiniciar.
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
        <span>
          {config.hotkey_toggle_overlay || 'Alt+1'} Menú · Alt+2 Campo · Alt+3 Escuadra ·{' '}
          {config.hotkey_ghost_mode || 'Alt+0'} Fantasma
        </span>
        <span className="gold-text">IN NOMINI OBLIVIONIS</span>
      </footer>
    </aside>
  );
};
