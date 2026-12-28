import React, { useMemo, useState } from 'react';
import {
  Activity,
  Crosshair,
  Eye,
  Flame,
  Gauge,
  Heart,
  Minus,
  Pickaxe,
  Plus,
  Power,
  Radio,
  RotateCcw,
  Shield,
  Thermometer,
  Wind,
  Zap,
} from 'lucide-react';
import { bridgeTriggerCockpitAction } from '../services/bridge';
import type { TelemetrySnapshot } from '../types';

/** Widget 1: Piloto / FPS Supervivencia (BPM ECG animado, Temp, Radiación, O2, H2O) */
export const PilotFpsWidget: React.FC<{
  telemetry: TelemetrySnapshot;
  onSendSos: () => void;
}> = ({ telemetry, onSendSos }) => {
  const bpm = Math.round(telemetry.heart_rate && telemetry.heart_rate > 20 ? telemetry.heart_rate : 74);
  const bodyTemp = (telemetry.body_temp_c ?? 37.0).toFixed(1);
  const extTemp = (telemetry.external_temp_c ?? 21.0).toFixed(0);
  const rad = telemetry.radiation_rate ?? 0;
  const breathable = telemetry.breathable_atmosphere ?? true;
  const thirst = Math.round(telemetry.thirst_pct ?? 100);
  const hunger = Math.round(telemetry.hunger_pct ?? 100);
  const ecgColor = bpm > 125 || telemetry.health_pct < 45 ? '#ef4444' : '#10b981';

  return (
    <div className="cockpit-widget-body">
      {/* ECG animado + BPM */}
      <div className="cockpit-ecg-box">
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.3vw' }}>
          <Heart size={16} color={ecgColor} className="cockpit-heart-pulse" />
          <div>
            <div style={{ fontSize: 'clamp(14px, 1.3vw, 24px)', fontWeight: 800, color: ecgColor, lineHeight: 1 }}>
              {bpm} <span style={{ fontSize: '0.55em', opacity: 0.8 }}>BPM</span>
            </div>
            <div style={{ fontSize: 'clamp(7px, 0.55vw, 10px)', color: '#a18a8a' }}>
              {breathable ? 'ATMÓSFERA OK' : '⚠ SIN OXÍGENO EXT'}
            </div>
          </div>
        </div>
        <svg viewBox="0 0 120 34" style={{ width: '54%', height: '30px' }}>
          <polyline
            fill="none"
            stroke={ecgColor}
            strokeWidth="2"
            strokeLinejoin="round"
            points="0,18 22,18 30,18 36,6 42,30 48,12 54,18 78,18 86,18 92,8 98,28 104,15 110,18 120,18"
            className="cockpit-ecg-line"
          />
        </svg>
      </div>

      {/* Temperatura corporal vs externa + Radiación */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '0.25vw' }}>
        <div className="cockpit-kpi-mini">
          <span style={{ fontSize: 'clamp(11px, 0.95vw, 17px)', fontWeight: 800, color: '#f3e5ab' }}>
            {bodyTemp}°C
          </span>
          <span style={{ fontSize: 'clamp(7px, 0.52vw, 9px)', color: '#a18a8a' }}>
            <Thermometer size={9} style={{ verticalAlign: 'middle' }} /> CUERPO
          </span>
        </div>
        <div className="cockpit-kpi-mini">
          <span style={{ fontSize: 'clamp(11px, 0.95vw, 17px)', fontWeight: 800, color: '#38bdf8' }}>
            {extTemp}°C
          </span>
          <span style={{ fontSize: 'clamp(7px, 0.52vw, 9px)', color: '#a18a8a' }}>
            <Wind size={9} style={{ verticalAlign: 'middle' }} /> EXT
          </span>
        </div>
        <div className="cockpit-kpi-mini">
          <span
            style={{
              fontSize: 'clamp(11px, 0.95vw, 17px)',
              fontWeight: 800,
              color: rad > 0.15 ? '#ef4444' : '#6ee7b7',
            }}
          >
            {rad.toFixed(2)}
          </span>
          <span style={{ fontSize: 'clamp(7px, 0.52vw, 9px)', color: '#a18a8a' }}>RAD</span>
        </div>
      </div>

      {/* Barras de vitales FPS */}
      <div className="cockpit-vitals-bars">
        <div className="cockpit-mini-bar">
          <span>HP {Math.round(telemetry.health_pct)}%</span>
          <div className="cockpit-mini-track">
            <div style={{ width: `${telemetry.health_pct}%`, background: '#10b981' }} />
          </div>
        </div>
        <div className="cockpit-mini-bar">
          <span>O2 {Math.round(telemetry.oxygen_pct)}%</span>
          <div className="cockpit-mini-track">
            <div style={{ width: `${telemetry.oxygen_pct}%`, background: '#38bdf8' }} />
          </div>
        </div>
        <div className="cockpit-mini-bar">
          <span>H2O {thirst}% · KCAL {hunger}%</span>
          <div className="cockpit-mini-track">
            <div style={{ width: `${Math.min(thirst, hunger)}%`, background: '#d4af37' }} />
          </div>
        </div>
      </div>

      {/* Acciones rápidas FPS por gRPC */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '0.24vw' }}>
        <button
          type="button"
          className="cockpit-mini-btn"
          onClick={() => void bridgeTriggerCockpitAction('mobiglas')}
        >
          MOBIGLAS
        </button>
        <button
          type="button"
          className="cockpit-mini-btn"
          onClick={() => void bridgeTriggerCockpitAction('starmap')}
        >
          MAPA
        </button>
        <button
          type="button"
          className="cockpit-mini-btn"
          style={{ borderColor: 'rgba(239,68,68,0.65)', color: '#fecaca' }}
          onClick={onSendSos}
        >
          <Radio size={11} /> SOS
        </button>
      </div>
    </div>
  );
};

/** Widget 2: Ingeniería y Distribución de Energía gRPC (Alpha 5.0) */
export const EngineeringWidget: React.FC<{ telemetry: TelemetrySnapshot }> = ({ telemetry }) => {
  const [pulseKey, setPulseKey] = useState<string | null>(null);
  const fire = (id: string) => {
    setPulseKey(id);
    window.setTimeout(() => setPulseKey((p) => (p === id ? null : p)), 160);
    void bridgeTriggerCockpitAction(id);
  };

  const channels = [
    { id: 'weapons', label: 'ARMAS', color: '#ef4444', inc: 'pwr_weapons_inc', dec: 'pwr_weapons_dec', max: 'pwr_weapons' },
    { id: 'shields', label: 'ESCUDOS', color: '#38bdf8', inc: 'pwr_shields_inc', dec: 'pwr_shields_dec', max: 'pwr_shields' },
    { id: 'engines', label: 'MOTORES', color: '#d4af37', inc: 'pwr_engines_inc', dec: 'pwr_engines_dec', max: 'pwr_engines' },
  ];

  return (
    <div className="cockpit-widget-body">
      {/* Toggles de sistemas principales conectados a VehiclePowerState */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '0.24vw' }}>
        <button
          type="button"
          className={`cockpit-eng-toggle ${telemetry.power_on ? 'on' : ''}`}
          onClick={() => fire('power')}
        >
          <Power size={13} /> PWR
        </button>
        <button
          type="button"
          className={`cockpit-eng-toggle ${telemetry.engines_on ? 'on' : ''}`}
          onClick={() => fire('engines')}
        >
          <Flame size={13} /> ENG
        </button>
        <button
          type="button"
          className={`cockpit-eng-toggle ${telemetry.shields_on ? 'on' : ''}`}
          onClick={() => fire('toggle_shields')}
        >
          <Shield size={13} /> SHLD
        </button>
        <button
          type="button"
          className={`cockpit-eng-toggle ${telemetry.weapons_on ? 'on' : ''}`}
          onClick={() => fire('toggle_weapons')}
        >
          <Crosshair size={13} /> WPN
        </button>
      </div>

      {/* Canales de asignación de energía gRPC (+ / - / MAX) */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.26vw', flex: 1, justifyContent: 'center' }}>
        {channels.map((ch) => (
          <div key={ch.id} className="cockpit-eng-row">
            <span style={{ color: ch.color, fontWeight: 800, fontSize: 'clamp(9px, 0.72vw, 13px)' }}>
              {ch.label}
            </span>
            <button
              type="button"
              className={`cockpit-eng-step ${pulseKey === ch.dec ? 'pressed' : ''}`}
              onClick={() => fire(ch.dec)}
            >
              <Minus size={13} />
            </button>
            <button
              type="button"
              className={`cockpit-eng-step ${pulseKey === ch.inc ? 'pressed' : ''}`}
              onClick={() => fire(ch.inc)}
            >
              <Plus size={13} />
            </button>
            <button
              type="button"
              className={`cockpit-eng-max ${pulseKey === ch.max ? 'pressed' : ''}`}
              style={{ borderColor: `${ch.color}88`, color: ch.color }}
              onClick={() => fire(ch.max)}
            >
              MAX
            </button>
          </div>
        ))}
      </div>

      {/* Pie con estado de armas + Reset Balance */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.3vw' }}>
        <span style={{ fontSize: 'clamp(8px, 0.64vw, 11px)', color: '#a18a8a' }}>
          ARMAS: <strong>{telemetry.weapons_powered_count ?? 0}/{telemetry.weapons_count ?? 0}</strong> ·{' '}
          {telemetry.gimbals_locked ? 'FIJO' : 'GIMBAL'}
        </span>
        <button
          type="button"
          className="cockpit-mini-btn"
          style={{ padding: '0.24vw 0.55vw' }}
          onClick={() => fire('pwr_reset')}
        >
          <RotateCcw size={11} /> RESET 33%
        </button>
      </div>
    </div>
  );
};

/** Widget 3: Asistencias IFCS & Armamento (100% gRPC TriggerGameAction) */
export const IfcsAssistsWidget: React.FC<{ telemetry: TelemetrySnapshot }> = ({ telemetry }) => {
  const [pressed, setPressed] = useState<string | null>(null);
  const fire = (id: string) => {
    setPressed(id);
    window.setTimeout(() => setPressed((p) => (p === id ? null : p)), 160);
    void bridgeTriggerCockpitAction(id);
  };

  const items = [
    { id: 'flight_ready', label: 'FLIGHT RDY', icon: <Zap size={14} />, gold: true },
    { id: 'esp_toggle', label: 'ESP', icon: <Activity size={14} />, active: Boolean(telemetry.esp_enabled) },
    { id: 'gsafe_on', label: 'G-SAFE ON', icon: <Shield size={14} /> },
    { id: 'gsafe_off', label: 'G-SAFE OFF', icon: <Shield size={14} /> },
    { id: 'grav_comp', label: 'GRAV COMP', icon: <Gauge size={14} /> },
    { id: 'prox_assist', label: 'PROX ASST', icon: <Radio size={14} /> },
    { id: 'speed_limiter', label: 'SPEED LIM', icon: <Gauge size={14} /> },
    { id: 'precision_mode', label: 'PRECISION', icon: <Crosshair size={14} /> },
    { id: 'night_vision', label: 'NIGHT VIS', icon: <Eye size={14} />, gold: true },
    { id: 'adv_hud', label: 'ADV HUD', icon: <Activity size={14} /> },
    { id: 'gimbal_mode', label: 'GIMBAL', icon: <Crosshair size={14} />, active: !telemetry.gimbals_locked },
    { id: 'pip_lead_lag', label: 'LEAD / LAG', icon: <Crosshair size={14} /> },
  ];

  return (
    <div className="cockpit-mfd-grid" style={{ flex: 1 }}>
      {items.map((it) => (
        <button
          key={it.id}
          type="button"
          className={`cockpit-mfd-btn ${it.active ? 'state-on' : ''} ${it.gold ? 'state-gold' : ''} ${pressed === it.id ? 'pressed' : ''}`}
          onClick={() => fire(it.id)}
        >
          {it.icon}
          <span className="cockpit-mfd-btn-label">{it.label}</span>
          <span className="cockpit-mfd-btn-sub">gRPC</span>
        </button>
      ))}
    </div>
  );
};

interface LaserPreset {
  id: string;
  label: string;
  maxPower: number; // capacidad de fractura base aproximada en masa equivalente
  resMod: number; // modificador de resistencia (ej. -0.30 reduce 30%)
}

const LASER_PRESETS: LaserPreset[] = [
  { id: 'arbor1', label: 'Arbor S1', maxPower: 1890, resMod: 0.25 },
  { id: 'hofstede1', label: 'Hofstede S1', maxPower: 2520, resMod: -0.30 },
  { id: 'helix1', label: 'Helix S1', maxPower: 3150, resMod: -0.30 },
  { id: 'helix2', label: 'Helix S2 (MOLE)', maxPower: 4080, resMod: -0.30 },
  { id: 'mole2x', label: 'MOLE 2×Helix', maxPower: 7800, resMod: -0.45 },
];

/** Widget 4: Calculadora Minera "Rock Cracker" (Masa / Resistencia / Inestabilidad) */
export const RockCrackerWidget: React.FC = () => {
  const [laserIdx, setLaserIdx] = useState(2); // Helix S1 por defecto
  const [mass, setMass] = useState(14500); // kg (14.5t)
  const [resistance, setResistance] = useState(32); // %
  const [surgeOn, setSurgeOn] = useState(false);
  const [sabirOn, setSabirOn] = useState(false);

  const laser = LASER_PRESETS[laserIdx];

  const evalResult = useMemo(() => {
    const effRes = Math.max(0, resistance * (1 + laser.resMod) * (sabirOn ? 0.5 : 1));
    const powerFactor = laser.maxPower * (surgeOn ? 1.5 : 1.0);
    // Índice simplificado de fractura basado en masa + resistencia efectiva (Star Citizen 4.x/5.0)
    const difficulty = (mass / 1000) * (1 + effRes / 35) * 145;
    const ratio = powerFactor / Math.max(1, difficulty);
    if (ratio >= 1.15) {
      return {
        status: 'FRACTURA LIMPIA',
        color: '#10b981',
        pct: Math.min(100, Math.round(ratio * 70)),
        hint: `Res. efectiva ${effRes.toFixed(0)}% · Óptimo`,
      };
    }
    if (ratio >= 0.82) {
      return {
        status: 'USAR MÓDULO / GADGET',
        color: '#f59e0b',
        pct: Math.round(ratio * 65),
        hint: `Activa Surge o Sabir · Res. ${effRes.toFixed(0)}%`,
      };
    }
    return {
      status: 'IMPOSIBLE SOLO',
      color: '#ef4444',
      pct: Math.max(12, Math.round(ratio * 55)),
      hint: `Requiere MOLE / Escuadra · Res. ${effRes.toFixed(0)}%`,
    };
  }, [laser, mass, resistance, surgeOn, sabirOn]);

  return (
    <div className="cockpit-widget-body">
      {/* Selector de cabezal láser */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.25vw' }}>
        <button
          type="button"
          className="cockpit-mini-btn"
          style={{ padding: '0.2vw 0.45vw' }}
          onClick={() => setLaserIdx((i) => (i - 1 + LASER_PRESETS.length) % LASER_PRESETS.length)}
        >
          ◀
        </button>
        <span style={{ fontSize: 'clamp(9px, 0.74vw, 13px)', fontWeight: 800, color: '#d4af37' }}>
          <Pickaxe size={12} style={{ verticalAlign: 'middle', marginRight: 4 }} />
          {laser.label}
        </span>
        <button
          type="button"
          className="cockpit-mini-btn"
          style={{ padding: '0.2vw 0.45vw' }}
          onClick={() => setLaserIdx((i) => (i + 1) % LASER_PRESETS.length)}
        >
          ▶
        </button>
      </div>

      {/* Steppers táctiles de Masa y Resistencia */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.26vw' }}>
        <div className="cockpit-stepper-card">
          <span className="cockpit-kpi-lbl">MASA (t)</span>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%' }}>
            <button type="button" className="cockpit-eng-step" onClick={() => setMass((m) => Math.max(1000, m - 2500))}>
              <Minus size={11} />
            </button>
            <strong style={{ fontSize: 'clamp(10px, 0.85vw, 15px)' }}>{(mass / 1000).toFixed(1)}t</strong>
            <button type="button" className="cockpit-eng-step" onClick={() => setMass((m) => Math.min(80000, m + 2500))}>
              <Plus size={11} />
            </button>
          </div>
        </div>
        <div className="cockpit-stepper-card">
          <span className="cockpit-kpi-lbl">RESIST. (%)</span>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%' }}>
            <button type="button" className="cockpit-eng-step" onClick={() => setResistance((r) => Math.max(0, r - 5))}>
              <Minus size={11} />
            </button>
            <strong style={{ fontSize: 'clamp(10px, 0.85vw, 15px)' }}>{resistance}%</strong>
            <button type="button" className="cockpit-eng-step" onClick={() => setResistance((r) => Math.min(95, r + 5))}>
              <Plus size={11} />
            </button>
          </div>
        </div>
      </div>

      {/* Toggles Surge / Sabir */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.26vw' }}>
        <button
          type="button"
          className={`cockpit-eng-toggle ${surgeOn ? 'on' : ''}`}
          onClick={() => setSurgeOn((v) => !v)}
        >
          SURGE (+50%)
        </button>
        <button
          type="button"
          className={`cockpit-eng-toggle ${sabirOn ? 'on' : ''}`}
          onClick={() => setSabirOn((v) => !v)}
        >
          SABIR (-50% RES)
        </button>
      </div>

      {/* Semáforo VERDE / ÁMBAR / ROJO */}
      <div
        style={{
          padding: '0.3vw 0.45vw',
          borderRadius: 4,
          border: `1px solid ${evalResult.color}`,
          background: `${evalResult.color}1f`,
          display: 'flex',
          flexDirection: 'column',
          gap: '0.15vw',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <strong style={{ color: evalResult.color, fontSize: 'clamp(9px, 0.76vw, 13px)', letterSpacing: '0.06em' }}>
            ● {evalResult.status}
          </strong>
          <span style={{ fontSize: 'clamp(8px, 0.62vw, 11px)', fontWeight: 700 }}>
            {evalResult.pct}%
          </span>
        </div>
        <span style={{ fontSize: 'clamp(7px, 0.58vw, 10px)', color: '#cbd5e1' }}>
          {evalResult.hint}
        </span>
      </div>
    </div>
  );
};
