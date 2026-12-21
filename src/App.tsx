import React, { useCallback, useEffect, useRef, useState } from 'react';
import { GhostHud } from './components/GhostHud';
import { ConcilioDock } from './components/ConcilioDock';
import { CABIN_EVENTS } from './data/cabinEvents';
import {
  bridgeGetConfig,
  bridgeSetInteractive,
  bridgeTestVoice,
  bridgeUpdateConfig,
  DEFAULT_CONFIG,
  subscribeTauriEvents,
} from './services/bridge';
import { readCachedCatalog, syncGrimoireCatalog } from './services/grimoireApi';
import type {
  GameLogState,
  GrimoireCatalogCache,
  OverlayConfig,
  TelemetrySnapshot,
} from './types';

const EMPTY_TELEMETRY: TelemetrySnapshot = {
  connected: false,
  ship_name: '',
  manufacturer: '',
  speed: 0,
  altitude: 0,
  heading: 0,
  hydrogen_fuel: 0,
  quantum_fuel: 0,
  shield_pct: 100,
  power_on: false,
  engines_on: false,
  gear_down: false,
  is_landed: true,
  coupled: true,
  lights_on: false,
  in_combat: false,
  pilot_seated: false,
  health_pct: 100,
  oxygen_pct: 100,
  last_error: '',
};

const EMPTY_GAMELOG: GameLogState = {
  log_found: false,
  log_path: '',
  shard: '',
  location: '',
  in_armistice: false,
  in_monitored_space: false,
  last_event: '',
};

export const App: React.FC = () => {
  const viewMode = (() => {
    if (typeof window === 'undefined') return 'both';
    const v = new URLSearchParams(window.location.search).get('view');
    if (v === 'hud' || v === 'dock') return v;
    return 'both';
  })();

  const [config, setConfig] = useState<OverlayConfig>(DEFAULT_CONFIG);
  const [interactive, setInteractive] = useState<boolean>(true);
  const [telemetry, setTelemetry] = useState<TelemetrySnapshot>(EMPTY_TELEMETRY);
  const [gameLog, setGameLog] = useState<GameLogState>(EMPTY_GAMELOG);
  const [catalog, setCatalog] = useState<GrimoireCatalogCache | null>(() => readCachedCatalog());
  const [syncingCatalog, setSyncingCatalog] = useState(false);
  const [toastText, setToastText] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const showCabinToast = useCallback((text: string) => {
    setToastText(text);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToastText(null), 3600);
  }, []);

  const handleSyncCatalog = useCallback(
    async (baseUrl: string, force = false) => {
      setSyncingCatalog(true);
      try {
        const next = await syncGrimoireCatalog(baseUrl, force);
        setCatalog(next);
      } catch {
        // Mantiene caché offline
      } finally {
        setSyncingCatalog(false);
      }
    },
    [],
  );

  useEffect(() => {
    void bridgeGetConfig().then((cfg) => {
      setConfig(cfg);
      void handleSyncCatalog(cfg.grimoire_url, false);
    });

    let cleanup = () => {};
    void subscribeTauriEvents({
      onInteractive: setInteractive,
      onTelemetry: setTelemetry,
      onGameLog: setGameLog,
      onConfigUpdated: setConfig,
      onCabinEvent: (eventId) => {
        const meta = CABIN_EVENTS.find((e) => e.id === eventId);
        showCabinToast(meta ? `${meta.label} — ${meta.sample}` : eventId);
      },
    }).then((fn) => {
      cleanup = fn;
    });

    return () => cleanup();
  }, [handleSyncCatalog, showCabinToast]);

  // Esc cierra el dock y devuelve el control al juego inmediatamente
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && interactive) {
        setInteractive(false);
        void bridgeSetInteractive(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [interactive]);

  const handleUpdateConfig = async (next: OverlayConfig) => {
    setConfig(next);
    await bridgeUpdateConfig(next);
  };

  const handleCloseToGhost = async () => {
    setInteractive(false);
    await bridgeSetInteractive(false);
  };

  const handleTestVoice = async (eventId: string, sampleText: string) => {
    showCabinToast(sampleText);
    await bridgeTestVoice(eventId, config.voice_pack, sampleText);
  };

  return (
    <div className={`overlay-root view-${viewMode}`}>
      {(viewMode === 'hud' || viewMode === 'both') && (
        <GhostHud
          config={config}
          telemetry={telemetry}
          gameLog={gameLog}
          interactive={interactive}
          toastText={toastText}
        />
      )}

      {(viewMode === 'dock' || (viewMode === 'both' && interactive)) && (
        <ConcilioDock
          config={config}
          telemetry={telemetry}
          gameLog={gameLog}
          catalog={catalog}
          syncingCatalog={syncingCatalog}
          onSyncCatalog={() => void handleSyncCatalog(config.grimoire_url, true)}
          onUpdateConfig={(next) => void handleUpdateConfig(next)}
          onCloseToGhost={() => void handleCloseToGhost()}
          onTestVoice={(id, sample) => void handleTestVoice(id, sample)}
        />
      )}
    </div>
  );
};

export default App;
