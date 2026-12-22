import React from 'react';
import { Shield, Volume2, VolumeX, Radio, Compass, Users, AlertTriangle } from 'lucide-react';
import type { GameLogState, OverlayConfig, PartyHudState, TelemetrySnapshot } from '../types';

interface GhostHudProps {
  config: OverlayConfig;
  telemetry: TelemetrySnapshot;
  gameLog: GameLogState;
  partyHud: PartyHudState | null;
  interactive: boolean;
  toastText: string | null;
}

export const GhostHud: React.FC<GhostHudProps> = ({
  config,
  telemetry,
  gameLog,
  partyHud,
  interactive,
  toastText,
}) => {
  if (!config.ghost_hud_visible && !toastText && !partyHud?.alert_text) return null;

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

          {!config.streamer_opsec_mode && gameLog.location && (
            <div className="ghost-chip ghost-muted">
              <span>{gameLog.location}</span>
            </div>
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
            <span>{config.voice_pack === 'masculina' ? 'Crisol' : 'Oráculo'}</span>
            <span className="ghost-kbd">Alt+1</span>
          </div>
        </header>
      )}

      {/* Alerta de Baliza de Sangre o Toast litúrgico discreto */}
      {(partyHud?.alert_text || toastText) && (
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
      )}
    </>
  );
};
