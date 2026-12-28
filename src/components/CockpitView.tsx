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
  Play,
  Power,
  Radar,
  Radio,
  Shield,
  Sun,
  Unlock,
  Volume2,
  VolumeX,
  X,
  Zap,
} from 'lucide-react';
import { bridgeCloseCockpit, bridgeTriggerCockpitAction } from '../services/bridge';
import {
  EngineeringWidget,
  IfcsAssistsWidget,
  PilotFpsWidget,
  RockCrackerWidget,
} from './CockpitWidgets';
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
type WidgetId =
  | 'ship_status'
  | 'pilot_fps'
  | 'mfd_matrix'
  | 'engineering'
  | 'ifcs_assists'
  | 'rock_cracker'
  | 'nav_radar'
  | 'fleet_ops';

const WIDGET_LABELS: Record<WidgetId, string> = {
  ship_status: 'NAVE · INSTRUMENTOS',
  pilot_fps: 'PILOTO · FPS / VIT',
  mfd_matrix: 'MATRIZ TÁCTIL MFD',
  engineering: 'INGENIERÍA · ENERGÍA',
  ifcs_assists: 'ASISTENCIAS IFCS',
  rock_cracker: 'MINERÍA · ROCK CRACK',
  nav_radar: 'NAVEGACIÓN · RADAR',
  fleet_ops: 'FLOTA & OPS',
};

const ALL_WIDGET_IDS: WidgetId[] = [
  'ship_status',
  'pilot_fps',
  'mfd_matrix',
  'engineering',
  'ifcs_assists',
  'rock_cracker',
  'nav_radar',
  'fleet_ops',
];

const DEFAULT_SLOTS: [WidgetId, WidgetId, WidgetId, WidgetId] = [
  'ship_status',
  'mfd_matrix',
  'nav_radar',
  'fleet_ops',
];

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
      <svg viewBox="0 0 100 92" style={{ width: '100%', height: '100%', maxHeight: '110px' }}>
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
            transition: 'stroke-dashoffset 0.16s ease, stroke 0.25s ease',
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

const ShieldHologram: React.FC<{ shieldPct: number; underFire?: boolean }> = ({
  shieldPct,
  underFire,
}) => {
  const color = shieldPct < 25 ? '#ef4444' : shieldPct < 55 ? '#f59e0b' : '#38bdf8';
  const op = Math.max(0.18, Math.min(1, shieldPct / 100));

  return (
    <div className="cockpit-dial-card">
      <svg viewBox="0 0 100 92" style={{ width: '100%', height: '100%', maxHeight: '110px' }}>
        <path d="M 28 16 A 34 34 0 0 1 72 16" fill="none" stroke={color} strokeWidth="5" strokeLinecap="round" opacity={op} style={{ filter: `drop-shadow(0 0 5px ${color})` }} />
        <path d="M 80 24 A 34 34 0 0 1 80 66" fill="none" stroke={color} strokeWidth="5" strokeLinecap="round" opacity={op} />
        <path d="M 72 74 A 34 34 0 0 1 28 74" fill="none" stroke={color} strokeWidth="5" strokeLinecap="round" opacity={op} />
        <path d="M 20 66 A 34 34 0 0 1 20 24" fill="none" stroke={color} strokeWidth="5" strokeLinecap="round" opacity={op} />
        <polygon
          points="50,24 58,44 68,58 55,56 50,64 45,56 32,58 42,44"
          fill={underFire ? 'rgba(239,68,68,0.45)' : 'rgba(212,175,55,0.22)'}
          stroke={underFire ? '#ef4444' : '#d4af37'}
          strokeWidth="1.5"
        />
        <text x="50" y="87" textAnchor="middle" fill={color} fontSize="10" fontWeight="800" letterSpacing="1">
          SHLD {Math.round(shieldPct)}%
        </text>
      </svg>
    </div>
  );
};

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
        {targetX !== null && (
          <polygon
            points={`${targetX},26 ${targetX - 5},32 ${targetX},38 ${targetX + 5},32`}
            fill="#38bdf8"
            style={{ filter: 'drop-shadow(0 0 5px #38bdf8)' }}
          />
        )}
      </svg>
    </div>
  );
};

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
        {Array.from({ length: 12 }, (_, i) => (
          <div
            key={i}
            className="cockpit-seg-cell"
            style={
              i < filledCount
                ? { background: color, boxShadow: `0 0 6px ${color}88` }
                : undefined
            }
          />
        ))}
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
  const [slots, setSlots] = useState<[WidgetId, WidgetId, WidgetId, WidgetId]>(() => {
    try {
      const saved = localStorage.getItem('ancalagon_cockpit_slots_v1');
      if (saved) {
        const parsed = JSON.parse(saved) as WidgetId[];
        if (Array.isArray(parsed) && parsed.length === 4) {
          return parsed as [WidgetId, WidgetId, WidgetId, WidgetId];
        }
      }
    } catch {
      // ignore
    }
    return DEFAULT_SLOTS;
  });
  const [modeLocked, setModeLocked] = useState(false);
  const [simEnabled, setSimEnabled] = useState(false);
  const [simTick, setSimTick] = useState(0);
  const [tab, setTab] = useState<MfdTab>('vuelo');
  const [theme, setTheme] = useState<CockpitTheme>('ancalagon');
  const [pressedId, setPressedId] = useState<string | null>(null);
  const [armedId, setArmedId] = useState<string | null>(null);
  const [clockText, setClockText] = useState('');
  const armedTimerRef = useRef<number | null>(null);

  const updateSlot = (idx: number, next: WidgetId) => {
    setSlots((prev) => {
      const copy = [...prev] as [WidgetId, WidgetId, WidgetId, WidgetId];
      copy[idx] = next;
      try {
        localStorage.setItem('ancalagon_cockpit_slots_v1', JSON.stringify(copy));
      } catch {
        // ignore
      }
      return copy;
    });
  };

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

  // Simulador "Demo Live" a 10 Hz para probar todos los instrumentos sin Star Citizen abierto
  useEffect(() => {
    if (!simEnabled) return;
    const id = window.setInterval(() => setSimTick((t) => t + 1), 100);
    return () => window.clearInterval(id);
  }, [simEnabled]);

  const liveTel: TelemetrySnapshot = useMemo(() => {
    if (!simEnabled) return telemetry;
    const t = simTick * 0.1;
    const speed = Math.max(0, 185 + Math.sin(t * 0.55) * 145);
    const shield = Math.max(18, Math.min(100, 72 + Math.cos(t * 0.4) * 32));
    const heading = (t * 18) % 360;
    const combatPhase = Math.sin(t * 0.35) > 0.65;
    return {
      ...telemetry,
      connected: true,
      ship_name: 'ANVIL F8C LIGHTNING (SIM)',
      speed,
      altitude: 1420 + Math.sin(t * 0.3) * 380,
      radar_altitude: 420 + Math.sin(t * 0.3) * 180,
      vertical_speed: Math.cos(t * 0.3) * 24,
      heading,
      shield_pct: shield,
      hydrogen_fuel: Math.max(12, 86 - (t % 40)),
      quantum_fuel: 94,
      power_on: true,
      engines_on: true,
      weapons_on: true,
      shields_on: true,
      coupled: true,
      esp_enabled: true,
      weapons_count: 8,
      weapons_powered_count: 8,
      lights_on: true,
      in_combat: combatPhase,
      under_fire: combatPhase && shield < 45,
      missile_alert: combatPhase && shield < 48 ? 'lock' : 'none',
      pilot_seated: true,
      health_pct: 96,
      oxygen_pct: 99,
      thirst_pct: 84,
      hunger_pct: 79,
      heart_rate: combatPhase ? 118 + Math.sin(t * 2) * 8 : 76 + Math.sin(t) * 4,
      body_temp_c: 37.1,
      external_temp_c: -42,
      radiation_rate: 0.04,
      breathable_atmosphere: false,
      uec_balance: 4872169,
      decoy_count: 42,
      noise_count: 5,
    };
  }, [simEnabled, simTick, telemetry]);

  // Cambio automático Nave ↔ A Pie (FPS) cuando pilot_seated cambia (con bloqueo manual)
  useEffect(() => {
    if (modeLocked || !liveTel.connected) return;
    if (!liveTel.pilot_seated && slots[0] === 'ship_status') {
      updateSlot(0, 'pilot_fps');
    } else if (liveTel.pilot_seated && slots[0] === 'pilot_fps') {
      updateSlot(0, 'ship_status');
    }
  }, [liveTel.connected, liveTel.pilot_seated, modeLocked, slots]);

  // Cambio automático de pestaña MFD según contexto de combate/vuelo
  useEffect(() => {
    if (!config.cockpit_auto_context) return;
    if (liveTel.in_combat || (liveTel.missile_alert && liveTel.missile_alert !== 'none')) {
      setTab('combate');
    } else if (liveTel.gear_down && tab === 'combate') {
      setTab('vuelo');
    }
  }, [config.cockpit_auto_context, liveTel.in_combat, liveTel.missile_alert, liveTel.gear_down, tab]);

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

  const keyLabel = (actionId?: string) => (actionId ? config.cockpit_keybinds?.[actionId] || 'gRPC' : '');

  const buttonsByTab: Record<MfdTab, MfdButtonSpec[]> = useMemo(
    () => ({
      vuelo: [
        { id: 'power', label: 'ENERGÍA', actionId: 'power', icon: <Power size={16} />, active: liveTel.power_on },
        { id: 'engines', label: 'MOTORES', actionId: 'engines', icon: <Flame size={16} />, active: liveTel.engines_on },
        { id: 'gear', label: 'TREN', actionId: 'gear', icon: <PlaneLanding size={16} />, active: liveTel.gear_down },
        { id: 'atc', label: 'LLAMAR ATC', actionId: 'atc', icon: <Radio size={16} />, gold: true },
        { id: 'coupled', label: liveTel.coupled ? 'ACOPLADO' : 'DESACOP.', actionId: 'coupled', icon: <Compass size={16} />, active: liveTel.coupled },
        { id: 'vtol', label: 'VTOL', actionId: 'vtol', icon: <Navigation size={16} /> },
        { id: 'lights', label: 'LUCES', actionId: 'lights', icon: <Lightbulb size={16} />, active: liveTel.lights_on },
        { id: 'doors', label: 'PUERTAS', actionId: 'doors', icon: <Lock size={16} /> },
        { id: 'flight_ready', label: 'FLIGHT RDY', actionId: 'flight_ready', icon: <Zap size={16} />, gold: true },
        { id: 'master_mode', label: 'MASTER MD', actionId: 'master_mode', icon: <Zap size={16} />, active: Boolean(liveTel.in_quantum) },
        { id: 'scan_ping', label: 'ESCÁNER', actionId: 'scan_ping', icon: <Radar size={16} /> },
        { id: 'self_destruct', label: 'AUTODEST.', actionId: 'self_destruct', holdMs: 1200, dangerConfirm: true, icon: <AlertTriangle size={16} /> },
      ],
      combate: [
        { id: 'pwr_weapons', label: 'PWR ARMAS', actionId: 'pwr_weapons', icon: <Crosshair size={16} />, gold: true },
        { id: 'pwr_shields', label: 'PWR ESCUDO', actionId: 'pwr_shields', icon: <Shield size={16} />, active: Boolean(liveTel.shields_on) },
        { id: 'pwr_engines', label: 'PWR MOTOR', actionId: 'pwr_engines', icon: <Flame size={16} /> },
        { id: 'pwr_reset', label: 'PWR RESET', actionId: 'pwr_reset', icon: <Power size={16} /> },
        { id: 'decoy', label: 'SEÑUELO', actionId: 'decoy', icon: <Zap size={16} />, subOverride: liveTel.decoy_count != null ? `${liveTel.decoy_count} REM` : undefined },
        { id: 'noise', label: 'RUIDO', actionId: 'noise', icon: <Radar size={16} />, subOverride: liveTel.noise_count != null ? `${liveTel.noise_count} REM` : undefined },
        { id: 'gimbal_mode', label: 'GIMBAL', actionId: 'gimbal_mode', icon: <Crosshair size={16} />, active: !liveTel.gimbals_locked },
        { id: 'pip_lead_lag', label: 'LEAD/LAG', actionId: 'pip_lead_lag', icon: <Crosshair size={16} /> },
        { id: 'lock_target', label: 'FIJAR OBJ', actionId: 'lock_target', icon: <Crosshair size={16} /> },
        { id: 'cycle_hostile', label: 'HOSTILES', actionId: 'cycle_hostile', icon: <AlertTriangle size={16} /> },
        { id: 'sos_beacon', label: 'BALIZA SOS', icon: <Radio size={16} />, gold: true, subOverride: 'ESCUADRA', onCustomClick: onSendSosBeacon },
        { id: 'eject', label: 'EYECTAR', actionId: 'eject', holdMs: 1100, dangerConfirm: true, icon: <AlertTriangle size={16} /> },
      ],
      mineria: [
        { id: 'mining_mode', label: 'MODO MINA', actionId: 'mining_mode', icon: <Pickaxe size={16} />, gold: true },
        { id: 'mining_mod_1', label: 'MÓDULO 1', actionId: 'mining_mod_1', icon: <Zap size={16} /> },
        { id: 'mining_mod_2', label: 'MÓDULO 2', actionId: 'mining_mod_2', icon: <Zap size={16} /> },
        { id: 'mining_mod_3', label: 'MÓDULO 3', actionId: 'mining_mod_3', icon: <Zap size={16} /> },
        { id: 'scan_ping_m', label: 'PING RS', actionId: 'scan_ping', icon: <Radar size={16} /> },
        { id: 'ocr_poi_m', label: 'OCR MAPA', icon: <Crosshair size={16} />, gold: true, subOverride: 'AUTO', onCustomClick: onTriggerOcrPoi },
        { id: 'lights_m', label: 'LUCES', actionId: 'lights', icon: <Lightbulb size={16} />, active: liveTel.lights_on },
        { id: 'gear_m', label: 'TREN', actionId: 'gear', icon: <PlaneLanding size={16} />, active: liveTel.gear_down },
        { id: 'vtol_m', label: 'VTOL', actionId: 'vtol', icon: <Navigation size={16} /> },
        { id: 'coupled_m', label: 'ACOPLADO', actionId: 'coupled', icon: <Compass size={16} />, active: liveTel.coupled },
        { id: 'jettison', label: 'DESECHAR', actionId: 'jettison', dangerConfirm: true, icon: <AlertTriangle size={16} /> },
        { id: 'dock_m', label: 'ABRIR DOCK', icon: <Compass size={16} />, subOverride: config.hotkey_toggle_overlay, onCustomClick: onToggleDock },
      ],
      sistema: [
        {
          id: 'eva_mute',
          label: config.voice_enabled ? 'EVA ACTIVA' : 'EVA MUDA',
          icon: config.voice_enabled ? <Volume2 size={16} /> : <VolumeX size={16} />,
          active: config.voice_enabled,
          subOverride: 'TOGGLE',
          onCustomClick: () => onUpdateConfig({ ...config, voice_enabled: !config.voice_enabled }),
        },
        {
          id: 'eva_lang',
          label: config.voice_pack === 'eva_es' ? 'EVA ESPAÑOL' : 'EVA ENGLISH',
          icon: <Volume2 size={16} />,
          gold: true,
          subOverride: 'IDIOMA',
          onCustomClick: () =>
            onUpdateConfig({ ...config, voice_pack: config.voice_pack === 'eva_es' ? 'eva' : 'eva_es' }),
        },
        {
          id: 'auto_ctx',
          label: 'AUTO MFD',
          icon: <Zap size={16} />,
          active: config.cockpit_auto_context,
          subOverride: config.cockpit_auto_context ? 'ON' : 'OFF',
          onCustomClick: () =>
            onUpdateConfig({ ...config, cockpit_auto_context: !config.cockpit_auto_context }),
        },
        {
          id: 'bright_down',
          label: 'BRILLO -',
          icon: <Moon size={16} />,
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
          icon: <Sun size={16} />,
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
          icon: <Compass size={16} />,
          subOverride: config.hotkey_toggle_overlay,
          onCustomClick: onToggleDock,
        },
        {
          id: 'ocr_poi_s',
          label: 'OCR POI',
          icon: <Crosshair size={16} />,
          subOverride: config.hotkey_ocr_poi,
          onCustomClick: onTriggerOcrPoi,
        },
        { id: 'lock_doors_s', label: 'BLOQ. PUERTA', actionId: 'lock_doors', icon: <Lock size={16} /> },
        {
          id: 'restore_cur',
          label: 'CURSOR',
          icon: <Crosshair size={16} />,
          active: config.cockpit_restore_cursor,
          subOverride: config.cockpit_restore_cursor ? 'RESTAURAR' : 'LIBRE',
          onCustomClick: () =>
            onUpdateConfig({ ...config, cockpit_restore_cursor: !config.cockpit_restore_cursor }),
        },
        {
          id: 'opsec_s',
          label: 'OPSEC',
          icon: <Shield size={16} />,
          active: config.streamer_opsec_mode,
          subOverride: config.streamer_opsec_mode ? 'OCULTO' : 'VISIBLE',
          onCustomClick: () =>
            onUpdateConfig({ ...config, streamer_opsec_mode: !config.streamer_opsec_mode }),
        },
        { id: 'clear_nav_s', label: 'LIMPIAR GPS', icon: <X size={16} />, onCustomClick: onClearNavTarget },
        {
          id: 'close_preview',
          label: 'CERRAR MFD',
          icon: <X size={16} />,
          onCustomClick: () => void bridgeCloseCockpit(),
        },
      ],
    }),
    [config, liveTel, onUpdateConfig, onTriggerOcrPoi, onToggleDock, onClearNavTarget, onSendSosBeacon],
  );

  const hasCriticalAlert =
    liveTel.gpws_warning === 'pull_up' ||
    liveTel.missile_alert === 'incoming' ||
    liveTel.shield_pct < 25;

  const readyRefineries = useMemo(() => {
    const now = Date.now();
    return refineryJobs.filter((j) => !j.collected && j.finishes_at <= now).length;
  }, [refineryJobs]);

  const activeRefineries = useMemo(
    () => refineryJobs.filter((j) => !j.collected).length,
    [refineryJobs],
  );

  const dimmerOpacity = Math.max(0, Math.min(0.65, 1 - (config.cockpit_brightness ?? 0.85)));

  const targetBlip = useMemo(() => {
    const bearing = routeSolution ? routeSolution.bearingDeg : simEnabled ? 128 : null;
    const distM = routeSolution ? routeSolution.distanceM : simEnabled ? 18400 : null;
    if (bearing === null || distM === null) return null;
    const relDeg = (((bearing - liveTel.heading) % 360) + 360) % 360;
    const rad = ((relDeg - 90) * Math.PI) / 180;
    const r = Math.min(36, Math.max(10, (distM / 50000) * 34));
    return { x: 50 + Math.cos(rad) * r, y: 50 + Math.sin(rad) * r };
  }, [routeSolution, liveTel.heading, simEnabled]);

  const renderWidgetContent = (widgetId: WidgetId) => {
    switch (widgetId) {
      case 'pilot_fps':
        return <PilotFpsWidget telemetry={liveTel} onSendSos={onSendSosBeacon} />;

      case 'engineering':
        return <EngineeringWidget telemetry={liveTel} />;

      case 'ifcs_assists':
        return <IfcsAssistsWidget telemetry={liveTel} />;

      case 'rock_cracker':
        return <RockCrackerWidget />;

      case 'ship_status':
        return (
          <div className="cockpit-widget-body">
            {(liveTel.gpws_warning !== 'none' ||
              (liveTel.missile_alert && liveTel.missile_alert !== 'none')) && (
              <div className="cockpit-pill danger" style={{ textAlign: 'center' }}>
                {liveTel.missile_alert === 'incoming'
                  ? '⚠ MISIL ENTRANTE · SEÑUELOS'
                  : liveTel.missile_alert === 'lock'
                    ? '⚠ BLOQUEO DE MISIL'
                    : `⚠ GPWS: ${liveTel.gpws_warning.replace('_', ' ').toUpperCase()}`}
              </div>
            )}

            <div className="cockpit-gauges-row">
              <SpeedArcGauge
                speed={liveTel.speed}
                inQuantum={liveTel.in_quantum}
                altitude={liveTel.radar_altitude ?? liveTel.altitude}
              />
              <ShieldHologram
                shieldPct={liveTel.shield_pct}
                underFire={liveTel.under_fire || liveTel.in_combat}
              />
            </div>

            <div className="cockpit-led-strip">
              <div className={`cockpit-led ${liveTel.power_on ? 'on' : ''}`}>PWR</div>
              <div className={`cockpit-led ${liveTel.engines_on ? 'on' : ''}`}>ENG</div>
              <div className={`cockpit-led ${liveTel.gear_down ? 'gold' : ''}`}>GEAR</div>
              <div className={`cockpit-led ${liveTel.coupled ? 'on' : ''}`}>CPLD</div>
              <div className={`cockpit-led ${liveTel.lights_on ? 'gold' : ''}`}>LGT</div>
            </div>

            <div className="cockpit-seg-bars">
              <SegmentedBar label="H2" pct={liveTel.hydrogen_fuel} color="#d4af37" />
              <SegmentedBar label="QT" pct={liveTel.quantum_fuel} color="#a855f7" />
            </div>

            <div className="cockpit-vitals-row">
              <span>HP {Math.round(liveTel.health_pct)}%</span>
              <span>O2 {Math.round(liveTel.oxygen_pct)}%</span>
              <span>
                V/S {liveTel.vertical_speed >= 0 ? '+' : ''}
                {Math.round(liveTel.vertical_speed)}
              </span>
              {liveTel.uec_balance != null && (
                <span style={{ color: '#d4af37', fontWeight: 800 }}>
                  {(liveTel.uec_balance / 1000).toFixed(0)}k
                </span>
              )}
            </div>
          </div>
        );

      case 'mfd_matrix':
        return (
          <div className="cockpit-widget-body">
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
                const sub = isArmed ? 'CONFIRMAR' : btn.subOverride || keyLabel(btn.actionId);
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
          </div>
        );

      case 'nav_radar':
        return (
          <div className="cockpit-widget-body">
            <ScrollingCompassRibbon
              heading={liveTel.heading}
              targetBearing={routeSolution ? routeSolution.bearingDeg : simEnabled ? 128 : null}
            />

            <div className="cockpit-nav-split">
              <div className="cockpit-radar-box">
                <svg viewBox="0 0 100 100" style={{ width: '92%', height: '92%' }}>
                  <circle cx="50" cy="50" r="42" fill="none" stroke="rgba(56,189,248,0.2)" strokeWidth="0.9" />
                  <circle cx="50" cy="50" r="28" fill="none" stroke="rgba(56,189,248,0.14)" strokeWidth="0.7" />
                  <circle cx="50" cy="50" r="14" fill="none" stroke="rgba(56,189,248,0.14)" strokeWidth="0.7" />
                  <line x1="50" y1="8" x2="50" y2="92" stroke="rgba(56,189,248,0.12)" strokeWidth="0.6" />
                  <line x1="8" y1="50" x2="92" y2="50" stroke="rgba(56,189,248,0.12)" strokeWidth="0.6" />
                  <g className="cockpit-radar-sweep">
                    <path d="M 50 50 L 50 8 A 42 42 0 0 1 78 20 Z" fill="rgba(56,189,248,0.16)" />
                    <line x1="50" y1="50" x2="50" y2="8" stroke="#38bdf8" strokeWidth="1.2" opacity="0.8" />
                  </g>
                  <polygon points="50,45 54,54 50,52 46,54" fill="#d4af37" />
                  {targetBlip && (
                    <g>
                      <circle cx={targetBlip.x} cy={targetBlip.y} r="3.5" fill="#38bdf8" style={{ filter: 'drop-shadow(0 0 5px #38bdf8)' }} />
                      <circle cx={targetBlip.x} cy={targetBlip.y} r="6.5" fill="none" stroke="#38bdf8" strokeWidth="0.9" opacity="0.6" />
                    </g>
                  )}
                </svg>
              </div>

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
                    {simEnabled
                      ? '▸ SIM: Nam\'s Hub (Nyx I) · 18.4 km'
                      : 'Sin destino activo. Pulsa OCR o una baliza del Nexo.'}
                  </div>
                )}
                <div style={{ fontSize: 'clamp(8px, 0.6vw, 11px)', color: '#cbd5e1', borderTop: '1px solid rgba(255,255,255,0.07)', paddingTop: '0.18vw' }}>
                  {locationFix?.sun?.known
                    ? `${locationFix.sun.is_day ? '☀' : '☾'} ${locationFix.sun.summary}`
                    : `HDG ${String(Math.round(((liveTel.heading % 360) + 360) % 360)).padStart(3, '0')}°`}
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
          </div>
        );

      case 'fleet_ops':
      default:
        return (
          <div className="cockpit-widget-body">
            <div className="cockpit-ops-list">
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.26vw' }}>
                <div className="cockpit-kpi-mini">
                  <span style={{ color: readyRefineries > 0 ? '#10b981' : '#d4af37', fontSize: 'clamp(12px, 1.1vw, 20px)', fontWeight: 800, lineHeight: 1.1 }}>
                    {readyRefineries}/{activeRefineries}
                  </span>
                  <span style={{ fontSize: 'clamp(7px, 0.54vw, 10px)', color: '#a18a8a' }}>REFINERÍAS</span>
                </div>
                <div className="cockpit-kpi-mini">
                  <span style={{ color: threats.length > 0 ? '#ef4444' : '#6ee7b7', fontSize: 'clamp(12px, 1.1vw, 20px)', fontWeight: 800, lineHeight: 1.1 }}>
                    {threats.length}
                  </span>
                  <span style={{ fontSize: 'clamp(7px, 0.54vw, 10px)', color: '#a18a8a' }}>AMENAZAS</span>
                </div>
              </div>

              <div style={{ fontSize: 'clamp(7px, 0.58vw, 10px)', color: 'var(--mfd-accent)', letterSpacing: '0.08em', fontWeight: 700 }}>
                WAYPOINTS NEXO ({partyWaypoints.length}) · {partyMembers.length} ESC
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
          </div>
        );
    }
  };

  return (
    <div className={`cockpit-root theme-${theme} ${hasCriticalAlert ? 'red-alert' : ''}`}>
      {dimmerOpacity > 0.01 && (
        <div className="cockpit-dimmer" style={{ opacity: dimmerOpacity }} />
      )}

      {slots.map((widgetId, idx) => (
        <section
          key={idx}
          className={`cockpit-zone ${idx === 0 && hasCriticalAlert ? 'alert-danger' : ''}`}
        >
          <div className="cockpit-zone-head">
            <select
              className="cockpit-slot-select"
              value={widgetId}
              aria-label={`Widget de Zona ${idx + 1}`}
              onChange={(e) => updateSlot(idx, e.target.value as WidgetId)}
            >
              {ALL_WIDGET_IDS.map((wid) => (
                <option key={wid} value={wid}>
                  {WIDGET_LABELS[wid]}
                </option>
              ))}
            </select>

            <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.22vw', flexShrink: 0 }}>
              {idx === 0 && (
                <>
                  <button
                    type="button"
                    className={`cockpit-icon-pill ${modeLocked ? 'active' : ''}`}
                    title={modeLocked ? 'Modo Nave/FPS bloqueado' : 'Auto-cambio Nave ↔ FPS activo'}
                    onClick={() => setModeLocked((v) => !v)}
                  >
                    {modeLocked ? <Lock size={10} /> : <Unlock size={10} />}
                  </button>
                  <span className={`cockpit-live-dot ${liveTel.connected ? '' : 'offline'}`} />
                </>
              )}

              {idx === 2 && (
                <span className="cockpit-pill">
                  {locationFix
                    ? `${locationFix.body_name} · ${locationFix.scar}`
                    : gameLog.location || 'GPS'}
                </span>
              )}

              {idx === 3 && (
                <>
                  <button
                    type="button"
                    className={`cockpit-icon-pill ${simEnabled ? 'active' : ''}`}
                    title="Simulador Demo Live (probar instrumentos sin el juego)"
                    onClick={() => setSimEnabled((v) => !v)}
                  >
                    <Play size={9} /> SIM
                  </button>
                  <button
                    type="button"
                    title="Cerrar Cockpit MFD"
                    onClick={() => void bridgeCloseCockpit()}
                    style={{
                      background: 'rgba(239,68,68,0.2)',
                      border: '1px solid rgba(239,68,68,0.6)',
                      color: '#fecaca',
                      borderRadius: 3,
                      padding: '0.1vw 0.22vw',
                      cursor: 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    <X size={11} />
                  </button>
                </>
              )}
            </div>
          </div>

          {renderWidgetContent(widgetId)}
        </section>
      ))}
    </div>
  );
};
