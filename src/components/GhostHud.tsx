import React from 'react';
import {
  Shield,
  Volume2,
  VolumeX,
  Radio,
  Compass,
  Users,
  AlertTriangle,
  Sun,
  Moon,
  Crosshair,
} from 'lucide-react';
import type {
  GameLogState,
  LocationFix,
  NavHudState,
  OverlayConfig,
  PartyHudState,
  TelemetrySnapshot,
} from '../types';
import { formatDistance, formatEta, normalizeBearing } from '../services/navigation';

interface GhostHudProps {
  config: OverlayConfig;
  telemetry: TelemetrySnapshot;
  gameLog: GameLogState;
  partyHud: PartyHudState | null;
  locationFix: LocationFix | null;
  navHud: NavHudState | null;
  interactive: boolean;
  toastText: string | null;
}

const CARDINALS: Record<number, string> = {
  0: 'N',
  45: 'NE',
  90: 'E',
  135: 'SE',
  180: 'S',
  225: 'SW',
  270: 'W',
  315: 'NW',
};

const CompassTape: React.FC<{ heading: number; navHud: NavHudState }> = ({ heading, navHud }) => {
  const hdg = normalizeBearing(heading);
  const target = normalizeBearing(navHud.target_bearing);
  // Diferencia angular firmada (-180..+180)
  let delta = ((target - hdg + 540) % 360) - 180;
  const clampedDelta = Math.max(-60, Math.min(60, delta));
  const targetPct = 50 + (clampedDelta / 60) * 46;

  // Marcas visibles cada 15° dentro de [-60°, +60°]
  const baseTick = Math.floor(hdg / 15) * 15;
  const ticks: Array<{ deg: number; pct: number; label: string }> = [];
  for (let offset = -60; offset <= 75; offset += 15) {
    const rawDeg = baseTick + offset;
    const normDeg = normalizeBearing(rawDeg);
    const diff = ((normDeg - hdg + 540) % 360) - 180;
    if (Math.abs(diff) > 60) continue;
    const pct = 50 + (diff / 60) * 46;
    const label = CARDINALS[normDeg] ?? String(normDeg).padStart(3, '0');
    ticks.push({ deg: normDeg, pct, label });
  }

  return (
    <div className="compass-tape-wrap tabular-nums" aria-label="Brújula de navegación">
      <div className="compass-track">
        {ticks.map((t) => (
          <div key={t.deg} className="compass-tick" style={{ left: `${t.pct}%` }}>
            <span className={CARDINALS[t.deg] ? 'compass-cardinal' : ''}>{t.label}</span>
          </div>
        ))}
        <div className="compass-center-caret" />
        <div
          className="compass-target-bug"
          style={{ left: `${targetPct}%` }}
          title={`Rumbo destino ${Math.round(target)}°`}
        >
          ▼
        </div>
      </div>
      <div className="compass-meta">
        <span className="gold-text">{Math.round(hdg).toString().padStart(3, '0')}°</span>
        <span>→ {navHud.target_label}</span>
        {navHud.stale_qt ? (
          <span className="ghost-crit-pill">SALTO QT · Haz /showlocation</span>
        ) : (
          <>
            <span style={{ color: navHud.arrived ? 'var(--ok)' : 'var(--gold)' }}>
              {navHud.arrived ? 'EN OBJETIVO' : formatDistance(navHud.distance_m)}
            </span>
            {!navHud.arrived && navHud.eta_seconds != null && (
              <span className="ghost-muted">ETA {formatEta(navHud.eta_seconds)}</span>
            )}
            {navHud.drift_m > 500 && (
              <span className="ghost-warn-pill">DERIVA {Math.round(navHud.drift_m)}m</span>
            )}
          </>
        )}
      </div>
    </div>
  );
};

export const GhostHud: React.FC<GhostHudProps> = ({
  config,
  telemetry,
  gameLog,
  partyHud,
  locationFix,
  navHud,
  interactive,
  toastText,
}) => {
  const gpwsActive = telemetry.connected && telemetry.gpws_warning && telemetry.gpws_warning !== 'none';
  const missileActive = telemetry.connected && (telemetry.missile_alert === 'incoming' || telemetry.missile_alert === 'lock');
  const radActive = telemetry.connected && (telemetry.radiation_rate ?? 0) > 0.15;
  const thirstCrit = telemetry.connected && (telemetry.thirst_pct ?? 100) > 0 && (telemetry.thirst_pct ?? 100) <= 20;
  const noAtmo = telemetry.connected && !telemetry.pilot_seated && telemetry.breathable_atmosphere === false;
  const cmLow =
    telemetry.connected &&
    telemetry.pilot_seated &&
    telemetry.vehicle_type === 'spaceship' &&
    telemetry.decoy_count != null &&
    telemetry.decoy_count <= 4;

  const urgentBanner: { cls: string; text: string } | null = gpwsActive
    ? {
        cls: telemetry.gpws_warning === 'pull_up' ? 'ghost-gpws-pullup' : 'ghost-gpws-warn',
        text: `${
          telemetry.gpws_warning === 'pull_up'
            ? 'PULL UP'
            : telemetry.gpws_warning === 'sink_rate'
              ? 'SINK RATE'
              : 'TOO LOW'
        }${
          telemetry.radar_altitude !== null
            ? ` · RADAR ${Math.round(telemetry.radar_altitude)}m · ${Math.round(telemetry.vertical_speed)} m/s`
            : ''
        }`,
      }
    : missileActive
      ? {
          cls: telemetry.missile_alert === 'incoming' ? 'ghost-gpws-pullup' : 'ghost-gpws-warn',
          text: `${telemetry.missile_alert === 'incoming' ? 'MISIL ENTRANTE' : 'LOCK MISIL'}${
            telemetry.decoy_count != null ? ` · DEC ${telemetry.decoy_count}` : ''
          }${telemetry.noise_count != null ? ` · NOI ${telemetry.noise_count}` : ''}`,
        }
      : radActive
        ? {
            cls: 'ghost-gpws-warn',
            text: `RADIACIÓN AMBIENTAL (${(telemetry.radiation_rate ?? 0).toFixed(2)} Sv/h)`,
          }
        : thirstCrit
          ? {
              cls: 'ghost-gpws-warn',
              text: `HIDRATACIÓN CRÍTICA (${Math.round(telemetry.thirst_pct ?? 0)}%)`,
            }
          : noAtmo
            ? {
                cls: 'ghost-gpws-warn',
                text: `ATMÓSFERA NO RESPIRABLE · O2 ${Math.round(telemetry.oxygen_pct)}%`,
              }
            : null;

  if (!config.ghost_hud_visible && !toastText && !partyHud?.alert_text && !urgentBanner) return null;

  const combatDim = config.combat_auto_fade && telemetry.in_combat && !interactive;
  const opacity = combatDim ? 0.25 : Math.min(config.overlay_opacity, 0.92);

  return (
    <>
      {/* Tira periférica superior ultradelgada: 0% obstrucción del centro de vuelo */}
      {config.ghost_hud_visible && (
        <header
          className="ghost-strip"
          style={{ opacity }}
          aria-label="HUD Pasivo Ancalagon"
        >
          <div className="ghost-chip ghost-brand">
            <span className="dot-gold" />
            <span>ANCALAGON</span>
          </div>

          {telemetry.connected ? (
            <>
              <div className="ghost-chip tabular-nums">
                <Compass size={12} />
                <span>{Math.round(telemetry.speed)} m/s</span>
                <span className="ghost-sub">{telemetry.coupled ? 'CPLD' : 'DCPL'}</span>
              </div>

              <div className="ghost-chip tabular-nums">
                <Shield
                  size={12}
                  style={{
                    color:
                      telemetry.shield_pct <= 25
                        ? 'var(--crimson)'
                        : telemetry.shield_pct <= 50
                          ? 'var(--warn)'
                          : 'var(--ok)',
                  }}
                />
                <span>{Math.round(telemetry.shield_pct)}%</span>
              </div>

              <div className="ghost-chip tabular-nums">
                <span className="ghost-sub">QT</span>
                <span>{Math.round(telemetry.quantum_fuel * 100)}%</span>
                <span className="ghost-sub">H2</span>
                <span>{Math.round(telemetry.hydrogen_fuel * 100)}%</span>
              </div>

              {(telemetry.in_combat || cmLow) && telemetry.decoy_count != null && (
                <div
                  className="ghost-chip tabular-nums"
                  style={{ color: cmLow ? '#fca5a5' : 'var(--gold)' }}
                >
                  <span className="ghost-sub">DEC</span>
                  <span>{telemetry.decoy_count}</span>
                  {telemetry.noise_count != null && (
                    <>
                      <span className="ghost-sub">NOI</span>
                      <span>{telemetry.noise_count}</span>
                    </>
                  )}
                </div>
              )}

              {telemetry.ship_name && (
                <div className="ghost-chip">
                  <span>{telemetry.ship_name}</span>
                </div>
              )}
            </>
          ) : (
            <div className="ghost-chip ghost-muted">
              <Radio size={12} />
              <span>Telemetría en espera</span>
            </div>
          )}

          {!config.streamer_opsec_mode && locationFix && !locationFix.in_space ? (
            <div className="ghost-chip ghost-muted tabular-nums">
              <Crosshair size={11} style={{ color: 'var(--gold)' }} />
              <span>{locationFix.body_name}</span>
              <span className="ghost-sub">{locationFix.scar}</span>
              {locationFix.sun.known &&
                (locationFix.sun.is_day ? (
                  <Sun size={11} style={{ color: 'var(--gold)' }} />
                ) : (
                  <Moon size={11} style={{ color: '#93c5fd' }} />
                ))}
            </div>
          ) : (
            !config.streamer_opsec_mode &&
            gameLog.location && (
              <div className="ghost-chip ghost-muted">
                <span>{gameLog.location}</span>
              </div>
            )
          )}

          {partyHud?.connected && (
            <div
              className="ghost-chip tabular-nums"
              style={{
                color: partyHud.critical_count > 0 ? '#fca5a5' : 'var(--gold)',
              }}
            >
              <Users size={12} />
              <span>{partyHud.count}</span>
              {partyHud.critical_count > 0 && (
                <span className="ghost-crit-pill">{partyHud.critical_count} SOS</span>
              )}
            </div>
          )}

          <div className="ghost-chip ghost-muted">
            {config.voice_enabled ? <Volume2 size={12} /> : <VolumeX size={12} />}
            <span>{config.voice_pack === 'eva_es' ? 'EVA ES' : 'EVA EN'}</span>
            <span className="ghost-kbd">{config.hotkey_toggle_overlay || 'Alt+1'}</span>
          </div>
        </header>
      )}

      {/* Cinta de brújula pasiva con Dead Reckoning (solo cuando hay ruta activa) */}
      {config.ghost_hud_visible && navHud?.active && (
        <CompassTape heading={telemetry.heading} navHud={navHud} />
      )}

      {/* Alerta prioritaria (GPWS, Misil, Radiación, Supervivencia), Baliza o Toast */}
      {urgentBanner ? (
        <div className={`ghost-toast ${urgentBanner.cls}`} role="alert">
          <AlertTriangle size={15} style={{ flexShrink: 0 }} />
          <span className="tabular-nums">
            <strong>{urgentBanner.text}</strong>
          </span>
        </div>
      ) : (
        (partyHud?.alert_text || toastText) && (
          <div
            className={`ghost-toast ${partyHud?.alert_text ? 'ghost-toast-rescue' : ''}`}
            role="status"
          >
            {partyHud?.alert_text ? (
              <>
                <AlertTriangle size={14} style={{ color: '#fca5a5', flexShrink: 0 }} />
                <span>{partyHud.alert_text}</span>
              </>
            ) : (
              <>
                <span className="dot-crimson" />
                <span>{toastText}</span>
              </>
            )}
          </div>
        )
      )}
    </>
  );
};
