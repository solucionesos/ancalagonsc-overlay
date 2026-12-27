import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Compass,
  Crosshair,
  Flame,
  Lightbulb,
  Lock,
  Moon,
  Navigation,
  Pickaxe,
  PlaneLanding,
  Power,
  Radar,
  Radio,
  Shield,
  Sun,
  Volume2,
  VolumeX,
  X,
  Zap,
} from 'lucide-react';
import { bridgeCloseCockpit, bridgeTriggerCockpitAction } from '../services/bridge';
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
type CockpitTheme = 'ancalagon' | 'aegis' | 'drake' | 'crimson';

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

function cardinalLabel(deg: number): string {
  const d = ((deg % 360) + 360) % 360;
  if (d === 0) return 'N';
  if (d === 45) return 'NE';
  if (d === 90) return 'E';
  if (d === 135) return 'SE';
  if (d === 180) return 'S';
  if (d === 225) return 'SW';
  if (d === 270) return 'W';
  if (d === 315) return 'NW';
  return String(d).padStart(3, '0');
}

/** Medidor radial SVG animado para Velocidad / Modo de Vuelo */
const SpeedArcGauge: React.FC<{ speed: number; inQuantum?: boolean; altitude: number }> = ({
  speed,
  inQuantum,
  altitude,
}) => {
  const maxRef = inQuantum ? 1200 : 450;
  const pct = Math.max(0, Math.min(1, speed / maxRef));
  const radius = 38;
  const arcLen = Math.PI * 1.45 * radius;
  const dashOffset = arcLen * (1 - pct);
  const strokeColor = inQuantum ? '#a855f7' : speed > 260 ? '#f59e0b' : '#38bdf8';

  return (
    <div className="cockpit-dial-card">
      <svg viewBox="0 0 100 92" style={{ width: '100%', height: '100%', maxHeight: '112px' }}>
        <path
          d="M 18 76 A 38 38 0 1 1 82 76"
          fill="none"
          stroke="rgba(255,255,255,0.1)"
          strokeWidth="6"
          strokeLinecap="round"
        />
        <path
          d="M 18 76 A 38 38 0 1 1 82 76"
          fill="none"
          stroke={strokeColor}
          strokeWidth="6"
          strokeLinecap="round"
          strokeDasharray={arcLen}
          strokeDashoffset={dashOffset}
          style={{
            transition: 'stroke-dashoffset 0.18s ease, stroke 0.25s ease',
            filter: `drop-shadow(0 0 6px ${strokeColor})`,
          }}
        />
        <text
          x="50"
          y="48"
          textAnchor="middle"
          fill="#f3e5ab"
          fontSize="20"
          fontWeight="800"
          fontFamily="Rajdhani, sans-serif"
        >
          {Math.round(speed)}
        </text>
        <text x="50" y="61" textAnchor="middle" fill="#a18a8a" fontSize="8" letterSpacing="1.2">
          M/S · {inQuantum ? 'NAV' : 'SCM'}
        </text>
        <text x="50" y="83" textAnchor="middle" fill="#d4af37" fontSize="9" fontWeight="700">
          ALT {Math.round(altitude)}m
        </text>
      </svg>
    </div>
  );
};

/** Anillo holográfico de Escudos (4 cuadrantes) + silueta táctica de nave */
const ShieldHologram: React.FC<{ shieldPct: number; underFire?: boolean }> = ({
  shieldPct,
  underFire,
}) => {
  const color =
    shieldPct < 25 ? '#ef4444' : shieldPct < 55 ? '#f59e0b' : '#38bdf8';
  const op = Math.max(0.18, Math.min(1, shieldPct / 100));

  return (
    <div className="cockpit-dial-card">
      <svg viewBox="0 0 100 92" style={{ width: '100%', height: '100%', maxHeight: '112px' }}>
        {/* 4 cuadrantes de escudo */}
        <path
          d="M 28 16 A 34 34 0 0 1 72 16"
          fill="none"
          stroke={color}
          strokeWidth="5"
          strokeLinecap="round"
          opacity={op}
          style={{ filter: `drop-shadow(0 0 5px ${color})` }}
        />
        <path
          d="M 80 24 A 34 34 0 0 1 80 66"
          fill="none"
          stroke={color}
          strokeWidth="5"
          strokeLinecap="round"
          opacity={op}
        />
        <path
          d="M 72 74 A 34 34 0 0 1 28 74"
          fill="none"
          stroke={color}
          strokeWidth="5"
          strokeLinecap="round"
          opacity={op}
        />
        <path
          d="M 20 66 A 34 34 0 0 1 20 24"
          fill="none"
          stroke={color}
          strokeWidth="5"
          strokeLinecap="round"
          opacity={op}
        />
        {/* Silueta vectorial central de nave */}
        <polygon
          points="50,24 58,44 68,58 55,56 50,64 45,56 32,58 42,44"
          fill={underFire ? 'rgba(239,68,68,0.45)' : 'rgba(212,175,55,0.22)'}
          stroke={underFire ? '#ef4444' : '#d4af37'}
          strokeWidth="1.5"
        />
        <text
          x="50"
          y="87"
          textAnchor="middle"
          fill={color}
          fontSize="10"
          fontWeight="800"
          letterSpacing="1"
        >
          SHLD {Math.round(shieldPct)}%
        </text>
      </svg>
    </div>
  );
};

/** Cinta de brújula SVG deslizante en vivo (360°) */
const ScrollingCompassRibbon: React.FC<{
  heading: number;
  targetBearing: number | null;
}> = ({ heading, targetBearing }) => {
  const normH = ((heading % 360) + 360) % 360;
  const centerDeg = Math.round(normH / 5) * 5;
  const ticks: number[] = [];
  for (let offset = -55; offset <= 55; offset += 5) {
    ticks.push(centerDeg + offset);
  }

  const degToX = (deg: number) => {
    let diff = deg - normH;
    while (diff > 180) diff -= 360;
    while (diff < -180) diff += 360;
    return 150 + diff * 2.6;
  };

  const targetX = targetBearing !== null ? Math.max(10, Math.min(290, degToX(targetBearing))) : null;

  return (
    <div className="cockpit-ribbon-wrap">
      <svg viewBox="0 0 300 40" preserveAspectRatio="none" style={{ width: '100%', height: '100%' }}>
        {/* Línea central de rumbo */}
        <line x1="150" y1="0" x2="150" y2="40" stroke="#d4af37" strokeWidth="1.5" opacity="0.9" />
        <polygon points="150,2 145,8 155,8" fill="#d4af37" />

        {ticks.map((t) => {
          const x = degToX(t);
          if (x < -10 || x > 310) return null;
          const major = ((t % 15) + 15) % 15 === 0;
          const card = ((t % 45) + 45) % 45 === 0;
          return (
            <g key={t}>
              <line
                x1={x}
                y1={major ? 16 : 23}
                x2={x}
                y2={36}
                stroke={card ? '#d4af37' : 'rgba(243,229,171,0.42)'}
                strokeWidth={card ? 1.4 : 0.9}
              />
              {major && (
                <text
                  x={x}
                  y="14"
                  textAnchor="middle"
                  fill={card ? '#d4af37' : '#cbd5e1'}
                  fontSize={card ? '9.5' : '8'}
                  fontWeight={card ? '800' : '600'}
                >
                  {cardinalLabel(t)}
                </text>
              )}
            </g>
          );
        })}

        {/* Diamante de rumbo al destino */}
        {targetX !== null && (
          <g>
            <polygon
              points={`${targetX},26 ${targetX - 5},32 ${targetX},38 ${targetX + 5},32`}
              fill="#38bdf8"
              style={{ filter: 'drop-shadow(0 0 5px #38bdf8)' }}
            />
          </g>
        )}
      </svg>
    </div>
  );
};

/** Barra segmentada holográfica (12 segmentos LED) */
const SegmentedBar: React.FC<{ label: string; pct: number; color: string }> = ({
  label,
  pct,
  color,
}) => {
  const clamped = Math.max(0, Math.min(100, pct));
  const filledCount = Math.round((clamped / 100) * 12);
  return (
    <div className="cockpit-seg-row">
      <span style={{ color }}>{label}</span>
      <div className="cockpit-seg-track">
        {Array.from({ length: 12 }, (_, i) => {
          const active = i < filledCount;
          return (
            <div
              key={i}
              className="cockpit-seg-cell"
              style={
                active
                  ? { background: color, boxShadow: `0 0 6px ${color}88` }
                  : undefined
              }
            />
          );
        })}
      </div>
      <span style={{ textAlign: 'right' }}>{Math.round(clamped)}%</span>
    </div>
  );
};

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
  const [theme, setTheme] = useState<CockpitTheme>('ancalagon');
  const [pressedId, setPressedId] = useState<string | null>(null);
  const [armedId, setArmedId] = useState<string | null>(null);
  const [clockText, setClockText] = useState('');
  const armedTimerRef = useRef<number | null>(null);

  useEffect(() => {
    const tick = () => {
      const now = new Date();
      setClockText(
        now.toLocaleTimeString('es-CO', { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
      );
    };
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, []);

  // Cambio automático de pestaña MFD según contexto del juego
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
        { id: 'power', label: 'ENERGÍA', actionId: 'power', icon: <Power size={17} />, active: telemetry.power_on },
        { id: 'engines', label: 'MOTORES', actionId: 'engines', icon: <Flame size={17} />, active: telemetry.engines_on },
        { id: 'gear', label: 'TREN', actionId: 'gear', icon: <PlaneLanding size={17} />, active: telemetry.gear_down },
        { id: 'atc', label: 'LLAMAR ATC', actionId: 'atc', icon: <Radio size={17} />, gold: true },
        { id: 'coupled', label: telemetry.coupled ? 'ACOPLADO' : 'DESACOP.', actionId: 'coupled', icon: <Compass size={17} />, active: telemetry.coupled },
        { id: 'vtol', label: 'VTOL', actionId: 'vtol', icon: <Navigation size={17} /> },
        { id: 'lights', label: 'LUCES', actionId: 'lights', icon: <Lightbulb size={17} />, active: telemetry.lights_on },
        { id: 'doors', label: 'PUERTAS', actionId: 'doors', icon: <Lock size={17} /> },
        { id: 'master_mode', label: 'MASTER MD', actionId: 'master_mode', icon: <Zap size={17} />, active: Boolean(telemetry.in_quantum) },
        { id: 'cruise', label: 'CRUCERO', actionId: 'cruise', icon: <Compass size={17} /> },
        { id: 'scan_ping', label: 'ESCÁNER', actionId: 'scan_ping', icon: <Radar size={17} /> },
        { id: 'self_destruct', label: 'AUTODEST.', actionId: 'self_destruct', holdMs: 1200, dangerConfirm: true, icon: <AlertTriangle size={17} /> },
      ],
      combate: [
        { id: 'pwr_weapons', label: 'PWR ARMAS', actionId: 'pwr_weapons', icon: <Crosshair size={17} />, gold: true },
        { id: 'pwr_shields', label: 'PWR ESCUDO', actionId: 'pwr_shields', icon: <Shield size={17} />, active: true },
        { id: 'pwr_engines', label: 'PWR MOTOR', actionId: 'pwr_engines', icon: <Flame size={17} /> },
        { id: 'pwr_reset', label: 'PWR RESET', actionId: 'pwr_reset', icon: <Power size={17} /> },
        { id: 'decoy', label: 'SEÑUELO', actionId: 'decoy', icon: <Zap size={17} />, subOverride: telemetry.decoy_count != null ? `${telemetry.decoy_count} REM` : undefined },
        { id: 'noise', label: 'RUIDO', actionId: 'noise', icon: <Radar size={17} />, subOverride: telemetry.noise_count != null ? `${telemetry.noise_count} REM` : undefined },
        { id: 'lock_target', label: 'FIJAR OBJ', actionId: 'lock_target', icon: <Crosshair size={17} /> },
        { id: 'cycle_hostile', label: 'HOSTILES', actionId: 'cycle_hostile', icon: <AlertTriangle size={17} /> },
        { id: 'missile_spacing', label: 'SALVA MIS.', actionId: 'missile_spacing', icon: <Flame size={17} /> },
        { id: 'master_mode_c', label: 'SCM / NAV', actionId: 'master_mode', icon: <Zap size={17} /> },
        { id: 'sos_beacon', label: 'BALIZA SOS', icon: <Radio size={17} />, gold: true, subOverride: 'ESCUADRA', onCustomClick: onSendSosBeacon },
        { id: 'eject', label: 'EYECTAR', actionId: 'eject', holdMs: 1100, dangerConfirm: true, icon: <AlertTriangle size={17} /> },
      ],
      mineria: [
        { id: 'mining_mode', label: 'MODO MINA', actionId: 'mining_mode', icon: <Pickaxe size={17} />, gold: true },
        { id: 'mining_mod_1', label: 'MÓDULO 1', actionId: 'mining_mod_1', icon: <Zap size={17} /> },
        { id: 'mining_mod_2', label: 'MÓDULO 2', actionId: 'mining_mod_2', icon: <Zap size={17} /> },
        { id: 'mining_mod_3', label: 'MÓDULO 3', actionId: 'mining_mod_3', icon: <Zap size={17} /> },
        { id: 'scan_ping_m', label: 'PING RS', actionId: 'scan_ping', icon: <Radar size={17} /> },
        { id: 'ocr_poi_m', label: 'OCR MAPA', icon: <Crosshair size={17} />, gold: true, subOverride: 'AUTO', onCustomClick: onTriggerOcrPoi },
        { id: 'lights_m', label: 'LUCES', actionId: 'lights', icon: <Lightbulb size={17} />, active: telemetry.lights_on },
        { id: 'gear_m', label: 'TREN', actionId: 'gear', icon: <PlaneLanding size={17} />, active: telemetry.gear_down },
        { id: 'vtol_m', label: 'VTOL', actionId: 'vtol', icon: <Navigation size={17} /> },
        { id: 'coupled_m', label: 'ACOPLADO', actionId: 'coupled', icon: <Compass size={17} />, active: telemetry.coupled },
        { id: 'jettison', label: 'DESECHAR', actionId: 'jettison', dangerConfirm: true, icon: <AlertTriangle size={17} /> },
        { id: 'dock_m', label: 'ABRIR DOCK', icon: <Compass size={17} />, subOverride: config.hotkey_toggle_overlay, onCustomClick: onToggleDock },
      ],
      sistema: [
        {
          id: 'eva_mute',
          label: config.voice_enabled ? 'EVA ACTIVA' : 'EVA MUDA',
          icon: config.voice_enabled ? <Volume2 size={17} /> : <VolumeX size={17} />,
          active: config.voice_enabled,
          subOverride: 'TOGGLE',
          onCustomClick: () => onUpdateConfig({ ...config, voice_enabled: !config.voice_enabled }),
        },
        {
          id: 'eva_lang',
          label: config.voice_pack === 'eva_es' ? 'EVA ESPAÑOL' : 'EVA ENGLISH',
          icon: <Volume2 size={17} />,
          gold: true,
          subOverride: 'IDIOMA',
          onCustomClick: () =>
            onUpdateConfig({ ...config, voice_pack: config.voice_pack === 'eva_es' ? 'eva' : 'eva_es' }),
        },
        {
          id: 'auto_ctx',
          label: 'AUTO MFD',
          icon: <Zap size={17} />,
          active: config.cockpit_auto_context,
          subOverride: config.cockpit_auto_context ? 'ON' : 'OFF',
          onCustomClick: () =>
            onUpdateConfig({ ...config, cockpit_auto_context: !config.cockpit_auto_context }),
        },
        {
          id: 'bright_down',
          label: 'BRILLO -',
          icon: <Moon size={17} />,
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
          icon: <Sun size={17} />,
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
          icon: <Compass size={17} />,
          subOverride: config.hotkey_toggle_overlay,
          onCustomClick: onToggleDock,
        },
        {
          id: 'ocr_poi_s',
          label: 'OCR POI',
          icon: <Crosshair size={17} />,
          subOverride: config.hotkey_ocr_poi,
          onCustomClick: onTriggerOcrPoi,
        },
        {
          id: 'lock_doors_s',
          label: 'BLOQ. PUERTA',
          actionId: 'lock_doors',
          icon: <Lock size={17} />,
        },
        {
          id: 'restore_cur',
          label: 'CURSOR',
          icon: <Crosshair size={17} />,
          active: config.cockpit_restore_cursor,
          subOverride: config.cockpit_restore_cursor ? 'RESTAURAR' : 'LIBRE',
          onCustomClick: () =>
            onUpdateConfig({ ...config, cockpit_restore_cursor: !config.cockpit_restore_cursor }),
        },
        {
          id: 'opsec_s',
          label: 'OPSEC',
          icon: <Shield size={17} />,
          active: config.streamer_opsec_mode,
          subOverride: config.streamer_opsec_mode ? 'OCULTO' : 'VISIBLE',
          onCustomClick: () =>
            onUpdateConfig({ ...config, streamer_opsec_mode: !config.streamer_opsec_mode }),
        },
        {
          id: 'clear_nav_s',
          label: 'LIMPIAR GPS',
          icon: <X size={17} />,
          onCustomClick: onClearNavTarget,
        },
        {
          id: 'close_preview',
          label: 'CERRAR MFD',
          icon: <X size={17} />,
          onCustomClick: () => {
            void bridgeCloseCockpit();
          },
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

  // Posición relativa del blip de destino en el radar táctico
  const targetBlip = useMemo(() => {
    if (!routeSolution) return null;
    const relDeg = ((routeSolution.bearingDeg - telemetry.heading) % 360 + 360) % 360;
    const rad = ((relDeg - 90) * Math.PI) / 180;
    const r = Math.min(36, Math.max(10, (routeSolution.distanceM / 50000) * 34));
    return { x: 50 + Math.cos(rad) * r, y: 50 + Math.sin(rad) * r };
  }, [routeSolution, telemetry.heading]);

  return (
    <div className={`cockpit-root theme-${theme} ${hasCriticalAlert ? 'red-alert' : ''}`}>
      {dimmerOpacity > 0.01 && (
        <div className="cockpit-dimmer" style={{ opacity: dimmerOpacity }} />
      )}

      {/* ── ZONA 1: INSTRUMENTOS RADIALES + TELEMETRÍA VIVA (23%) ── */}
      <section className={`cockpit-zone ${hasCriticalAlert ? 'alert-danger' : ''}`}>
        <div className="cockpit-zone-head">
          <span className="cockpit-zone-title">
            <span className={`cockpit-live-dot ${telemetry.connected ? '' : 'offline'}`} />
            {telemetry.ship_name || 'ANCALAGON MFD'}
          </span>
          <span className={`cockpit-pill ${telemetry.connected ? 'ok' : 'warn'}`}>
            {telemetry.connected ? 'ONLINE' : 'STANDBY'}
          </span>
        </div>

        {(telemetry.gpws_warning !== 'none' ||
          (telemetry.missile_alert && telemetry.missile_alert !== 'none')) && (
          <div className="cockpit-pill danger" style={{ textAlign: 'center' }}>
            {telemetry.missile_alert === 'incoming'
              ? '⚠ MISIL ENTRANTE · SEÑUELOS'
              : telemetry.missile_alert === 'lock'
                ? '⚠ BLOQUEO DE MISIL'
                : `⚠ GPWS: ${telemetry.gpws_warning.replace('_', ' ').toUpperCase()}`}
          </div>
        )}

        <div className="cockpit-gauges-row">
          <SpeedArcGauge
            speed={telemetry.speed}
            inQuantum={telemetry.in_quantum}
            altitude={telemetry.radar_altitude ?? telemetry.altitude}
          />
          <ShieldHologram
            shieldPct={telemetry.shield_pct}
            underFire={telemetry.under_fire || telemetry.in_combat}
          />
        </div>

        {/* Tira de LEDs de sistemas de cabina */}
        <div className="cockpit-led-strip">
          <div className={`cockpit-led ${telemetry.power_on ? 'on' : ''}`}>PWR</div>
          <div className={`cockpit-led ${telemetry.engines_on ? 'on' : ''}`}>ENG</div>
          <div className={`cockpit-led ${telemetry.gear_down ? 'gold' : ''}`}>GEAR</div>
          <div className={`cockpit-led ${telemetry.coupled ? 'on' : ''}`}>CPLD</div>
          <div className={`cockpit-led ${telemetry.lights_on ? 'gold' : ''}`}>LGT</div>
        </div>

        {/* Barras segmentadas H2 y QT */}
        <div className="cockpit-seg-bars">
          <SegmentedBar label="H2" pct={telemetry.hydrogen_fuel} color="#d4af37" />
          <SegmentedBar label="QT" pct={telemetry.quantum_fuel} color="#a855f7" />
        </div>

        <div className="cockpit-vitals-row">
          <span>HP {Math.round(telemetry.health_pct)}%</span>
          <span>O2 {Math.round(telemetry.oxygen_pct)}%</span>
          <span>V/S {telemetry.vertical_speed >= 0 ? '+' : ''}{Math.round(telemetry.vertical_speed)}</span>
          {telemetry.uec_balance != null && (
            <span style={{ color: '#d4af37', fontWeight: 800 }}>
              {(telemetry.uec_balance / 1000).toFixed(0)}k
            </span>
          )}
        </div>
      </section>

      {/* ── ZONA 2: MATRIZ TÁCTIL MFD 4×3 + SELECTOR DE TEMA (35%) ── */}
      <section className="cockpit-zone">
        <div className="cockpit-tabs-row">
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
          {(
            [
              ['ancalagon', '#d4af37'],
              ['aegis', '#38bdf8'],
              ['drake', '#f59e0b'],
              ['crimson', '#ef4444'],
            ] as const
          ).map(([tId, hex]) => (
            <button
              key={tId}
              type="button"
              className="cockpit-theme-dot"
              title={`Tema ${tId.toUpperCase()}`}
              style={{
                background: hex,
                boxShadow: theme === tId ? `0 0 8px ${hex}` : 'none',
                opacity: theme === tId ? 1 : 0.45,
              }}
              onClick={() => setTheme(tId)}
            />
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

      {/* ── ZONA 3: BRÚJULA DESLIZANTE + RADAR TÁCTICO SVG + GPS (23%) ── */}
      <section className="cockpit-zone">
        <div className="cockpit-zone-head">
          <span className="cockpit-zone-title">
            <Compass size={13} /> NAVEGACIÓN
          </span>
          <span className="cockpit-pill">
            {locationFix
              ? `${locationFix.body_name} · ${locationFix.scar}`
              : gameLog.location || 'SIN FIX'}
          </span>
        </div>

        <ScrollingCompassRibbon
          heading={telemetry.heading}
          targetBearing={routeSolution ? routeSolution.bearingDeg : null}
        />

        <div className="cockpit-nav-split">
          {/* Radar táctico rotativo */}
          <div className="cockpit-radar-box">
            <svg viewBox="0 0 100 100" style={{ width: '92%', height: '92%' }}>
              <circle cx="50" cy="50" r="42" fill="none" stroke="rgba(56,189,248,0.2)" strokeWidth="0.9" />
              <circle cx="50" cy="50" r="28" fill="none" stroke="rgba(56,189,248,0.14)" strokeWidth="0.7" />
              <circle cx="50" cy="50" r="14" fill="none" stroke="rgba(56,189,248,0.14)" strokeWidth="0.7" />
              <line x1="50" y1="8" x2="50" y2="92" stroke="rgba(56,189,248,0.12)" strokeWidth="0.6" />
              <line x1="8" y1="50" x2="92" y2="50" stroke="rgba(56,189,248,0.12)" strokeWidth="0.6" />
              {/* Haz rotativo del radar */}
              <g className="cockpit-radar-sweep">
                <path
                  d="M 50 50 L 50 8 A 42 42 0 0 1 78 20 Z"
                  fill="rgba(56,189,248,0.16)"
                />
                <line x1="50" y1="50" x2="50" y2="8" stroke="#38bdf8" strokeWidth="1.2" opacity="0.8" />
              </g>
              {/* Nave propia en el centro */}
              <polygon points="50,45 54,54 50,52 46,54" fill="#d4af37" />
              {/* Blip de destino activo */}
              {targetBlip && (
                <g>
                  <circle
                    cx={targetBlip.x}
                    cy={targetBlip.y}
                    r="3.5"
                    fill="#38bdf8"
                    style={{ filter: 'drop-shadow(0 0 5px #38bdf8)' }}
                  />
                  <circle
                    cx={targetBlip.x}
                    cy={targetBlip.y}
                    r="6.5"
                    fill="none"
                    stroke="#38bdf8"
                    strokeWidth="0.9"
                    opacity="0.6"
                  />
                </g>
              )}
            </svg>
          </div>

          {/* Info de destino + ciclo solar */}
          <div className="cockpit-nav-card">
            {navTarget ? (
              <>
                <div style={{ fontSize: 'clamp(9px, 0.78vw, 14px)', fontWeight: 800, color: '#38bdf8', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  ▸ {navTarget.label}
                </div>
                <div style={{ fontSize: 'clamp(8px, 0.65vw, 11px)', color: '#d4af37' }}>
                  {navTarget.bodyName} · {routeSolution ? `${Math.round(routeSolution.bearingDeg)}°` : '--'}
                </div>
                {routeSolution ? (
                  <div style={{ fontSize: 'clamp(9px, 0.72vw, 13px)', fontWeight: 700 }}>
                    {formatDist(routeSolution.distanceM)} · ETA {formatEta(routeSolution.etaSeconds)}
                  </div>
                ) : (
                  <div style={{ fontSize: 'clamp(8px, 0.62vw, 11px)', color: '#a18a8a' }}>
                    {navTarget.latDeg.toFixed(1)}°, {navTarget.lonDeg.toFixed(1)}°
                  </div>
                )}
              </>
            ) : (
              <div style={{ fontSize: 'clamp(8px, 0.68vw, 12px)', color: '#a18a8a', lineHeight: 1.3 }}>
                Sin destino activo. Pulsa <strong>OCR</strong> o toca una baliza del Nexo.
              </div>
            )}
            <div style={{ fontSize: 'clamp(8px, 0.6vw, 11px)', color: '#cbd5e1', borderTop: '1px solid rgba(255,255,255,0.07)', paddingTop: '0.18vw' }}>
              {locationFix?.sun?.known
                ? `${locationFix.sun.is_day ? '☀' : '☾'} ${locationFix.sun.summary}`
                : `HDG ${String(Math.round(((telemetry.heading % 360) + 360) % 360)).padStart(3, '0')}°`}
            </div>
          </div>
        </div>

        <div className="cockpit-action-row">
          <button type="button" className="cockpit-mini-btn" onClick={onTriggerOcrPoi}>
            <Crosshair size={12} /> OCR STARMAP
          </button>
          <button type="button" className="cockpit-mini-btn" onClick={onClearNavTarget}>
            <X size={12} /> LIMPIAR
          </button>
        </div>
      </section>

      {/* ── ZONA 4: FLOTA, REFINERÍA & AMENAZAS (19%) ── */}
      <section className="cockpit-zone">
        <div className="cockpit-zone-head">
          <span className="cockpit-zone-title">FLOTA & OPS</span>
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.25vw' }}>
            <span className="cockpit-pill ok">{partyMembers.length} ESC</span>
            <button
              type="button"
              title="Cerrar Cockpit MFD"
              onClick={() => void bridgeCloseCockpit()}
              style={{
                background: 'rgba(239,68,68,0.18)',
                border: '1px solid rgba(239,68,68,0.55)',
                color: '#fecaca',
                borderRadius: 3,
                padding: '0.1vw 0.22vw',
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <X size={12} />
            </button>
          </div>
        </div>

        <div className="cockpit-ops-list">
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.26vw' }}>
            <div className="cockpit-kpi-mini">
              <span
                style={{
                  color: readyRefineries > 0 ? '#10b981' : '#d4af37',
                  fontSize: 'clamp(12px, 1.1vw, 20px)',
                  fontWeight: 800,
                  lineHeight: 1.1,
                }}
              >
                {readyRefineries}/{activeRefineries}
              </span>
              <span style={{ fontSize: 'clamp(7px, 0.54vw, 10px)', color: '#a18a8a' }}>REFINERÍAS</span>
            </div>
            <div className="cockpit-kpi-mini">
              <span
                style={{
                  color: threats.length > 0 ? '#ef4444' : '#6ee7b7',
                  fontSize: 'clamp(12px, 1.1vw, 20px)',
                  fontWeight: 800,
                  lineHeight: 1.1,
                }}
              >
                {threats.length}
              </span>
              <span style={{ fontSize: 'clamp(7px, 0.54vw, 10px)', color: '#a18a8a' }}>AMENAZAS</span>
            </div>
          </div>

          <div style={{ fontSize: 'clamp(7px, 0.58vw, 10px)', color: 'var(--mfd-accent)', letterSpacing: '0.08em', fontWeight: 700 }}>
            WAYPOINTS NEXO ({partyWaypoints.length})
          </div>

          {partyWaypoints.length === 0 ? (
            <div style={{ fontSize: 'clamp(8px, 0.64vw, 11px)', color: '#a18a8a' }}>
              Sala {config.party_room || 'OBLIVION-ALPHA'} lista.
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
            {config.streamer_opsec_mode ? 'OPSEC' : gameLog.shard || 'SIN SHARD'}
          </span>
          <span style={{ color: 'var(--mfd-accent)', fontWeight: 700, flexShrink: 0 }}>
            {clockText} · 2956
          </span>
        </div>
      </section>
    </div>
  );
};
