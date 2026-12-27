import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Compass,
  Crosshair,
  Flame,
  Lightbulb,
  Lock,
  Pickaxe,
  Power,
  Radar,
  Radio,
  Shield,
  Sun,
  Moon,
  Volume2,
  VolumeX,
  X,
  Zap,
  PlaneLanding,
  Navigation,
} from 'lucide-react';
import { bridgeTriggerCockpitAction } from '../services/bridge';
import type {
  GameLogState,
  LocationFix,
  NavTarget,
  OverlayConfig,
  PartyMemberState,
  RefineryJob,
  RouteSolution,
  ShardThreat,
  SquadWaypoint,
  TelemetrySnapshot,
} from '../types';
import '../styles/cockpit.css';

type MfdTab = 'vuelo' | 'combate' | 'mineria' | 'sistema';

interface MfdButtonSpec {
  id: string;
  label: string;
  actionId?: string;
  holdMs?: number;
  dangerConfirm?: boolean;
  icon: React.ReactNode;
  active?: boolean;
  gold?: boolean;
  subOverride?: string;
  onCustomClick?: () => void;
}

interface CockpitViewProps {
  config: OverlayConfig;
  telemetry: TelemetrySnapshot;
  gameLog: GameLogState;
  locationFix: LocationFix | null;
  navTarget: NavTarget | null;
  routeSolution: RouteSolution | null;
  partyMembers: PartyMemberState[];
  partyWaypoints: SquadWaypoint[];
  refineryJobs: RefineryJob[];
  threats: ShardThreat[];
  onUpdateConfig: (next: OverlayConfig) => void;
  onTriggerOcrPoi: () => void;
  onSelectWaypoint: (wp: SquadWaypoint) => void;
  onClearNavTarget: () => void;
  onToggleDock: () => void;
  onSendSosBeacon: () => void;
}

function formatDist(m: number): string {
  if (m >= 1000) return `${(m / 1000).toFixed(1)} km`;
  return `${Math.round(m)} m`;
}

function formatEta(secs: number | null): string {
  if (secs === null || !Number.isFinite(secs) || secs <= 0) return '--';
  const mins = Math.floor(secs / 60);
  const s = Math.floor(secs % 60);
  return mins > 0 ? `${mins}m ${s}s` : `${s}s`;
}

export const CockpitView: React.FC<CockpitViewProps> = ({
  config,
  telemetry,
  gameLog,
  locationFix,
  navTarget,
  routeSolution,
  partyMembers,
  partyWaypoints,
  refineryJobs,
  threats,
  onUpdateConfig,
  onTriggerOcrPoi,
  onSelectWaypoint,
  onClearNavTarget,
  onToggleDock,
  onSendSosBeacon,
}) => {
  const [tab, setTab] = useState<MfdTab>('vuelo');
  const [pressedId, setPressedId] = useState<string | null>(null);
  const [armedId, setArmedId] = useState<string | null>(null);
  const armedTimerRef = useRef<number | null>(null);

  // Cambio automático de pestaña MFD según contexto del juego (si está habilitado)
  useEffect(() => {
    if (!config.cockpit_auto_context) return;
    if (telemetry.in_combat || (telemetry.missile_alert && telemetry.missile_alert !== 'none')) {
      setTab('combate');
    } else if (telemetry.gear_down && tab === 'combate') {
      setTab('vuelo');
    }
  }, [config.cockpit_auto_context, telemetry.in_combat, telemetry.missile_alert, telemetry.gear_down, tab]);

  const fireButton = (btn: MfdButtonSpec) => {
    if (btn.dangerConfirm) {
      if (armedId !== btn.id) {
        setArmedId(btn.id);
        if (armedTimerRef.current) window.clearTimeout(armedTimerRef.current);
        armedTimerRef.current = window.setTimeout(() => setArmedId(null), 3200);
        return;
      }
      setArmedId(null);
      if (armedTimerRef.current) window.clearTimeout(armedTimerRef.current);
    }

    setPressedId(btn.id);
    window.setTimeout(() => setPressedId((prev) => (prev === btn.id ? null : prev)), 180);

    if (btn.onCustomClick) {
      btn.onCustomClick();
    } else if (btn.actionId) {
      void bridgeTriggerCockpitAction(btn.actionId, btn.holdMs);
    }
  };

  const keyLabel = (actionId?: string) => {
    if (!actionId) return '';
    return config.cockpit_keybinds?.[actionId] || '';
  };

  const buttonsByTab: Record<MfdTab, MfdButtonSpec[]> = useMemo(
    () => ({
      vuelo: [
        { id: 'power', label: 'ENERGÍA', actionId: 'power', icon: <Power size={18} />, active: telemetry.power_on },
        { id: 'engines', label: 'MOTORES', actionId: 'engines', icon: <Flame size={18} />, active: telemetry.engines_on },
        { id: 'gear', label: 'TREN', actionId: 'gear', icon: <PlaneLanding size={18} />, active: telemetry.gear_down },
        { id: 'atc', label: 'LLAMAR ATC', actionId: 'atc', icon: <Radio size={18} />, gold: true },
        { id: 'coupled', label: telemetry.coupled ? 'ACOPLADO' : 'DESACOP.', actionId: 'coupled', icon: <Compass size={18} />, active: telemetry.coupled },
        { id: 'vtol', label: 'VTOL', actionId: 'vtol', icon: <Navigation size={18} /> },
        { id: 'lights', label: 'LUCES', actionId: 'lights', icon: <Lightbulb size={18} />, active: telemetry.lights_on },
        { id: 'doors', label: 'PUERTAS', actionId: 'doors', icon: <Lock size={18} /> },
        { id: 'master_mode', label: 'MASTER MD', actionId: 'master_mode', icon: <Zap size={18} />, active: Boolean(telemetry.in_quantum) },
        { id: 'cruise', label: 'CRUCERO', actionId: 'cruise', icon: <Compass size={18} /> },
        { id: 'scan_ping', label: 'ESCÁNER', actionId: 'scan_ping', icon: <Radar size={18} /> },
        { id: 'self_destruct', label: 'AUTODEST.', actionId: 'self_destruct', holdMs: 1200, dangerConfirm: true, icon: <AlertTriangle size={18} /> },
      ],
      combate: [
        { id: 'pwr_weapons', label: 'PWR ARMAS', actionId: 'pwr_weapons', icon: <Crosshair size={18} />, gold: true },
        { id: 'pwr_shields', label: 'PWR ESCUDO', actionId: 'pwr_shields', icon: <Shield size={18} />, active: true },
        { id: 'pwr_engines', label: 'PWR MOTOR', actionId: 'pwr_engines', icon: <Flame size={18} /> },
        { id: 'pwr_reset', label: 'PWR RESET', actionId: 'pwr_reset', icon: <Power size={18} /> },
        { id: 'decoy', label: 'SEÑUELO', actionId: 'decoy', icon: <Zap size={18} />, subOverride: telemetry.decoy_count != null ? `${telemetry.decoy_count} REM` : undefined },
        { id: 'noise', label: 'RUIDO', actionId: 'noise', icon: <Radar size={18} />, subOverride: telemetry.noise_count != null ? `${telemetry.noise_count} REM` : undefined },
        { id: 'lock_target', label: 'FIJAR OBJ', actionId: 'lock_target', icon: <Crosshair size={18} /> },
        { id: 'cycle_hostile', label: 'HOSTILES', actionId: 'cycle_hostile', icon: <AlertTriangle size={18} /> },
        { id: 'missile_spacing', label: 'SALVA MIS.', actionId: 'missile_spacing', icon: <Flame size={18} /> },
        { id: 'master_mode_c', label: 'SCM / NAV', actionId: 'master_mode', icon: <Zap size={18} /> },
        { id: 'sos_beacon', label: 'BALIZA SOS', icon: <Radio size={18} />, gold: true, subOverride: 'ESCUADRA', onCustomClick: onSendSosBeacon },
        { id: 'eject', label: 'EYECTAR', actionId: 'eject', holdMs: 1100, dangerConfirm: true, icon: <AlertTriangle size={18} /> },
      ],
      mineria: [
        { id: 'mining_mode', label: 'MODO MINA', actionId: 'mining_mode', icon: <Pickaxe size={18} />, gold: true },
        { id: 'mining_mod_1', label: 'MÓDULO 1', actionId: 'mining_mod_1', icon: <Zap size={18} /> },
        { id: 'mining_mod_2', label: 'MÓDULO 2', actionId: 'mining_mod_2', icon: <Zap size={18} /> },
        { id: 'mining_mod_3', label: 'MÓDULO 3', actionId: 'mining_mod_3', icon: <Zap size={18} /> },
        { id: 'scan_ping_m', label: 'PING RS', actionId: 'scan_ping', icon: <Radar size={18} /> },
        { id: 'ocr_poi_m', label: 'OCR MAPA', icon: <Crosshair size={18} />, gold: true, subOverride: 'AUTO', onCustomClick: onTriggerOcrPoi },
        { id: 'lights_m', label: 'LUCES', actionId: 'lights', icon: <Lightbulb size={18} />, active: telemetry.lights_on },
        { id: 'gear_m', label: 'TREN', actionId: 'gear', icon: <PlaneLanding size={18} />, active: telemetry.gear_down },
        { id: 'vtol_m', label: 'VTOL', actionId: 'vtol', icon: <Navigation size={18} /> },
        { id: 'coupled_m', label: 'ACOPLADO', actionId: 'coupled', icon: <Compass size={18} />, active: telemetry.coupled },
        { id: 'jettison', label: 'DESECHAR', actionId: 'jettison', dangerConfirm: true, icon: <AlertTriangle size={18} /> },
        { id: 'dock_m', label: 'ABRIR DOCK', icon: <Compass size={18} />, subOverride: config.hotkey_toggle_overlay, onCustomClick: onToggleDock },
      ],
      sistema: [
        {
          id: 'eva_mute',
          label: config.voice_enabled ? 'EVA ACTIVA' : 'EVA MUDA',
          icon: config.voice_enabled ? <Volume2 size={18} /> : <VolumeX size={18} />,
          active: config.voice_enabled,
          subOverride: 'TOGGLE',
          onCustomClick: () => onUpdateConfig({ ...config, voice_enabled: !config.voice_enabled }),
        },
        {
          id: 'eva_lang',
          label: config.voice_pack === 'eva_es' ? 'EVA ESPAÑOL' : 'EVA ENGLISH',
          icon: <Volume2 size={18} />,
          gold: true,
          subOverride: 'IDIOMA',
          onCustomClick: () =>
            onUpdateConfig({ ...config, voice_pack: config.voice_pack === 'eva_es' ? 'eva' : 'eva_es' }),
        },
        {
          id: 'auto_ctx',
          label: 'AUTO MFD',
          icon: <Zap size={18} />,
          active: config.cockpit_auto_context,
          subOverride: config.cockpit_auto_context ? 'ON' : 'OFF',
          onCustomClick: () =>
            onUpdateConfig({ ...config, cockpit_auto_context: !config.cockpit_auto_context }),
        },
        {
          id: 'bright_down',
          label: 'BRILLO -',
          icon: <Moon size={18} />,
          subOverride: `${Math.round(config.cockpit_brightness * 100)}%`,
          onCustomClick: () =>
            onUpdateConfig({
              ...config,
              cockpit_brightness: Math.max(0.4, Number((config.cockpit_brightness - 0.1).toFixed(2))),
            }),
        },
        {
          id: 'bright_up',
          label: 'BRILLO +',
          icon: <Sun size={18} />,
          subOverride: `${Math.round(config.cockpit_brightness * 100)}%`,
          onCustomClick: () =>
            onUpdateConfig({
              ...config,
              cockpit_brightness: Math.min(1, Number((config.cockpit_brightness + 0.1).toFixed(2))),
            }),
        },
        {
          id: 'toggle_dock_s',
          label: 'DOCK WEB',
          icon: <Compass size={18} />,
          subOverride: config.hotkey_toggle_overlay,
          onCustomClick: onToggleDock,
        },
        {
          id: 'ocr_poi_s',
          label: 'OCR POI',
          icon: <Crosshair size={18} />,
          subOverride: config.hotkey_ocr_poi,
          onCustomClick: onTriggerOcrPoi,
        },
        {
          id: 'lock_doors_s',
          label: 'BLOQ. PUERTA',
          actionId: 'lock_doors',
          icon: <Lock size={18} />,
        },
        {
          id: 'restore_cur',
          label: 'CURSOR',
          icon: <Crosshair size={18} />,
          active: config.cockpit_restore_cursor,
          subOverride: config.cockpit_restore_cursor ? 'RESTAURAR' : 'LIBRE',
          onCustomClick: () =>
            onUpdateConfig({ ...config, cockpit_restore_cursor: !config.cockpit_restore_cursor }),
        },
        {
          id: 'opsec_s',
          label: 'OPSEC',
          icon: <Shield size={18} />,
          active: config.streamer_opsec_mode,
          subOverride: config.streamer_opsec_mode ? 'OCULTO' : 'VISIBLE',
          onCustomClick: () =>
            onUpdateConfig({ ...config, streamer_opsec_mode: !config.streamer_opsec_mode }),
        },
        {
          id: 'clear_nav_s',
          label: 'LIMPIAR GPS',
          icon: <X size={18} />,
          onCustomClick: onClearNavTarget,
        },
        {
          id: 'close_preview',
          label: config.cockpit_preview_mode ? 'SALIR PREV' : 'OCULTAR MFD',
          icon: <X size={18} />,
          onCustomClick: () =>
            onUpdateConfig({
              ...config,
              cockpit_preview_mode: false,
              cockpit_enabled: config.cockpit_preview_mode ? config.cockpit_enabled : false,
            }),
        },
      ],
    }),
    [
      config,
      telemetry,
      onUpdateConfig,
      onTriggerOcrPoi,
      onToggleDock,
      onClearNavTarget,
      onSendSosBeacon,
    ],
  );

  const hasCriticalAlert =
    telemetry.gpws_warning === 'pull_up' ||
    telemetry.missile_alert === 'incoming' ||
    telemetry.shield_pct < 25;

  const readyRefineries = useMemo(() => {
    const now = Date.now();
    return refineryJobs.filter((j) => !j.collected && j.finishes_at <= now).length;
  }, [refineryJobs]);

  const activeRefineries = useMemo(
    () => refineryJobs.filter((j) => !j.collected).length,
    [refineryJobs],
  );

  const dimmerOpacity = Math.max(0, Math.min(0.65, 1 - (config.cockpit_brightness ?? 0.85)));

  return (
    <div className="cockpit-root">
      {/* Dimmer nocturno por software para los 600 nits de la LESOWN */}
      {dimmerOpacity > 0.01 && (
        <div className="cockpit-dimmer" style={{ opacity: dimmerOpacity }} />
      )}

      {/* ── ZONA 1: ESTADO DE NAVE & SUPERVIVENCIA (22%) ── */}
      <section className={`cockpit-zone ${hasCriticalAlert ? 'alert-danger' : ''}`}>
        <div className="cockpit-zone-head">
          <span className="cockpit-zone-title">
            {telemetry.ship_name || 'ANCALAGON COCKPIT'}
          </span>
          <span className={`cockpit-pill ${telemetry.connected ? 'ok' : 'warn'}`}>
            {telemetry.connected ? 'gRPC LIVE' : 'EN ESPERA'}
          </span>
        </div>

        {(telemetry.gpws_warning !== 'none' ||
          (telemetry.missile_alert && telemetry.missile_alert !== 'none')) && (
          <div className="cockpit-pill danger" style={{ textAlign: 'center', borderRadius: 4 }}>
            {telemetry.missile_alert === 'incoming'
              ? '⚠ MISIL ENTRANTE · SEÑUELOS'
              : telemetry.missile_alert === 'lock'
                ? '⚠ BLOQUEO DE MISIL'
                : `⚠ GPWS: ${telemetry.gpws_warning.replace('_', ' ').toUpperCase()}`}
          </div>
        )}

        <div className="cockpit-kpi-grid">
          <div className="cockpit-kpi">
            <span className="cockpit-kpi-val">{Math.round(telemetry.speed)}</span>
            <span className="cockpit-kpi-lbl">m/s</span>
          </div>
          <div className="cockpit-kpi">
            <span className="cockpit-kpi-val">
              {telemetry.radar_altitude != null
                ? Math.round(telemetry.radar_altitude)
                : Math.round(telemetry.altitude)}
            </span>
            <span className="cockpit-kpi-lbl">ALT m</span>
          </div>
          <div className="cockpit-kpi">
            <span
              className="cockpit-kpi-val"
              style={{ color: telemetry.vertical_speed < -25 ? '#f87171' : '#f3e5ab' }}
            >
              {telemetry.vertical_speed >= 0 ? '+' : ''}
              {Math.round(telemetry.vertical_speed)}
            </span>
            <span className="cockpit-kpi-lbl">V/S</span>
          </div>
        </div>

        <div className="cockpit-bars">
          <div className="cockpit-bar-row">
            <span style={{ color: '#38bdf8' }}>SHLD</span>
            <div className="cockpit-bar-track">
              <div
                className="cockpit-bar-fill"
                style={{
                  width: `${Math.max(0, Math.min(100, telemetry.shield_pct))}%`,
                  background: telemetry.shield_pct < 25 ? '#ef4444' : '#38bdf8',
                }}
              />
            </div>
            <span style={{ textAlign: 'right' }}>{Math.round(telemetry.shield_pct)}%</span>
          </div>
          <div className="cockpit-bar-row">
            <span style={{ color: '#d4af37' }}>H2</span>
            <div className="cockpit-bar-track">
              <div
                className="cockpit-bar-fill"
                style={{
                  width: `${Math.max(0, Math.min(100, telemetry.hydrogen_fuel))}%`,
                  background: '#d4af37',
                }}
              />
            </div>
            <span style={{ textAlign: 'right' }}>{Math.round(telemetry.hydrogen_fuel)}%</span>
          </div>
          <div className="cockpit-bar-row">
            <span style={{ color: '#a855f7' }}>QT</span>
            <div className="cockpit-bar-track">
              <div
                className="cockpit-bar-fill"
                style={{
                  width: `${Math.max(0, Math.min(100, telemetry.quantum_fuel))}%`,
                  background: '#a855f7',
                }}
              />
            </div>
            <span style={{ textAlign: 'right' }}>{Math.round(telemetry.quantum_fuel)}%</span>
          </div>
        </div>

        <div className="cockpit-vitals-row">
          <span>HP {Math.round(telemetry.health_pct)}%</span>
          <span>O2 {Math.round(telemetry.oxygen_pct)}%</span>
          {telemetry.thirst_pct != null && <span>H2O {Math.round(telemetry.thirst_pct)}%</span>}
          {telemetry.uec_balance != null && (
            <span style={{ color: '#d4af37', fontWeight: 700 }}>
              {(telemetry.uec_balance / 1000).toFixed(0)}k aUEC
            </span>
          )}
        </div>
      </section>

      {/* ── ZONA 2: MATRIZ TÁCTIL MFD 4×3 (36%) ── */}
      <section className="cockpit-zone">
        <div className="cockpit-tabs">
          {(
            [
              ['vuelo', 'VUELO'],
              ['combate', 'COMBATE'],
              ['mineria', 'MINERÍA'],
              ['sistema', 'SISTEMA'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              className={`cockpit-tab-btn ${tab === id ? 'active' : ''}`}
              onClick={() => setTab(id)}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="cockpit-mfd-grid">
          {buttonsByTab[tab].map((btn) => {
            const isArmed = armedId === btn.id;
            const isPressed = pressedId === btn.id;
            const sub = isArmed
              ? 'CONFIRMAR'
              : btn.subOverride || keyLabel(btn.actionId);
            return (
              <button
                key={btn.id}
                type="button"
                className={`cockpit-mfd-btn ${btn.active ? 'state-on' : ''} ${btn.gold ? 'state-gold' : ''} ${isArmed ? 'state-armed' : ''} ${isPressed ? 'pressed' : ''}`}
                onClick={() => fireButton(btn)}
              >
                {btn.icon}
                <span className="cockpit-mfd-btn-label">{btn.label}</span>
                {sub && <span className="cockpit-mfd-btn-sub">{sub}</span>}
              </button>
            );
          })}
        </div>
      </section>

      {/* ── ZONA 3: NAVEGACIÓN, BRÚJULA & NEXO (23%) ── */}
      <section className="cockpit-zone">
        <div className="cockpit-zone-head">
          <span className="cockpit-zone-title">NAVEGACIÓN / GPS</span>
          <span className="cockpit-pill">
            {locationFix
              ? `${locationFix.body_name} · ${locationFix.scar}`
              : gameLog.location || 'SIN FIX'}
          </span>
        </div>

        <div className="cockpit-compass-box">
          <div>
            <div className="cockpit-kpi-lbl">RUMBO ACTUAL</div>
            <div className="cockpit-heading-big">
              {String(Math.round(((telemetry.heading % 360) + 360) % 360)).padStart(3, '0')}°
            </div>
          </div>
          {routeSolution ? (
            <div style={{ textAlign: 'right' }}>
              <div className="cockpit-kpi-lbl">RUMBO DESTINO</div>
              <div className="cockpit-heading-big" style={{ color: '#38bdf8' }}>
                {String(Math.round(routeSolution.bearingDeg)).padStart(3, '0')}°
              </div>
            </div>
          ) : (
            <div style={{ textAlign: 'right', fontSize: 'clamp(9px, 0.68vw, 12px)', color: '#a18a8a' }}>
              {locationFix?.sun?.known ? (
                <span>
                  {locationFix.sun.is_day ? '☀ DÍA' : '☾ NOCHE'} · {locationFix.sun.summary}
                </span>
              ) : (
                <span>Usa /showlocation o OCR</span>
              )}
            </div>
          )}
        </div>

        <div className="cockpit-nav-card">
          {navTarget ? (
            <>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <strong style={{ fontSize: 'clamp(11px, 0.9vw, 16px)', color: '#38bdf8' }}>
                  ▸ {navTarget.label}
                </strong>
                <span className="cockpit-pill">{navTarget.bodyName}</span>
              </div>
              {routeSolution ? (
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 'clamp(10px, 0.8vw, 14px)' }}>
                  <span>DIST: <strong>{formatDist(routeSolution.distanceM)}</strong></span>
                  <span>ETA: <strong>{formatEta(routeSolution.etaSeconds)}</strong></span>
                </div>
              ) : (
                <div style={{ fontSize: 'clamp(9px, 0.72vw, 12px)', color: '#a18a8a' }}>
                  {navTarget.latDeg.toFixed(2)}°, {navTarget.lonDeg.toFixed(2)}° · Esperando fix
                </div>
              )}
            </>
          ) : (
            <div style={{ fontSize: 'clamp(10px, 0.78vw, 13px)', color: '#a18a8a' }}>
              Sin destino fijado. Toca <strong>OCR Starmap</strong> o un Waypoint del Nexo Estelar.
            </div>
          )}
        </div>

        <div className="cockpit-action-row">
          <button type="button" className="cockpit-mini-btn" onClick={onTriggerOcrPoi}>
            <Crosshair size={13} /> OCR STARMAP
          </button>
          <button type="button" className="cockpit-mini-btn" onClick={onClearNavTarget}>
            <X size={13} /> LIMPIAR
          </button>
        </div>
      </section>

      {/* ── ZONA 4: FLOTA, REFINERÍA & AMENAZAS (19%) ── */}
      <section className="cockpit-zone">
        <div className="cockpit-zone-head">
          <span className="cockpit-zone-title">FLOTA & OPS</span>
          <span className="cockpit-pill ok">{partyMembers.length} ESC</span>
        </div>

        <div className="cockpit-ops-list">
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.28vw' }}>
            <div className="cockpit-kpi">
              <span
                className="cockpit-kpi-val"
                style={{ color: readyRefineries > 0 ? '#10b981' : '#d4af37', fontSize: 'clamp(13px, 1.15vw, 20px)' }}
              >
                {readyRefineries}/{activeRefineries}
              </span>
              <span className="cockpit-kpi-lbl">REFINERÍAS</span>
            </div>
            <div className="cockpit-kpi">
              <span
                className="cockpit-kpi-val"
                style={{ color: threats.length > 0 ? '#ef4444' : '#6ee7b7', fontSize: 'clamp(13px, 1.15vw, 20px)' }}
              >
                {threats.length}
              </span>
              <span className="cockpit-kpi-lbl">AMENAZAS</span>
            </div>
          </div>

          <div style={{ fontSize: 'clamp(8px, 0.62vw, 11px)', color: '#d4af37', letterSpacing: '0.08em' }}>
            WAYPOINTS NEXO ({partyWaypoints.length})
          </div>

          {partyWaypoints.length === 0 ? (
            <div style={{ fontSize: 'clamp(9px, 0.68vw, 12px)', color: '#a18a8a' }}>
              Sin balizas en {config.party_room || 'OBLIVION-ALPHA'}.
            </div>
          ) : (
            partyWaypoints.slice(0, 3).map((wp) => (
              <button
                key={wp.id}
                type="button"
                className="cockpit-wp-btn"
                onClick={() => onSelectWaypoint(wp)}
              >
                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  ▸ {wp.label}
                </span>
                <span style={{ opacity: 0.75, flexShrink: 0 }}>{wp.body_name}</span>
              </button>
            ))
          )}
        </div>

        <div className="cockpit-footer-strip">
          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {config.streamer_opsec_mode ? 'SHARD OPSEC' : gameLog.shard || 'SIN SHARD'}
          </span>
          <span style={{ color: '#d4af37', fontWeight: 700 }}>2956</span>
        </div>
      </section>
    </div>
  );
};
