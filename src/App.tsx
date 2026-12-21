import React, { useCallback, useEffect, useRef, useState } from 'react';
import { GhostHud } from './components/GhostHud';
import { ConcilioDock, type DockTab } from './components/ConcilioDock';
import { CABIN_EVENTS } from './data/cabinEvents';
import {
  bridgeGetConfig,
  bridgeGetSessions,
  bridgeKvGet,
  bridgeKvSet,
  bridgeOpenExternal,
  bridgeRecordSessionTick,
  bridgeSetInteractive,
  bridgeTestVoice,
  bridgeUpdateConfig,
  DEFAULT_CONFIG,
  subscribeTauriEvents,
} from './services/bridge';
import {
  fetchGrimoireProfile,
  readCachedCatalog,
  syncGrimoireCatalog,
  syncRemoteAltar,
} from './services/grimoireApi';
import type {
  AltarState,
  BrotherSummary,
  CatalogSearchItem,
  GameLogState,
  GrimoireCatalogCache,
  OverlayConfig,
  SessionRecord,
  TelemetrySnapshot,
} from './types';

const ALTAR_KV_KEY = 'altar_state_v1';
const EMPTY_ALTAR: AltarState = { entries: [], collected: {} };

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
  const [catalog, setCatalog] = useState<GrimoireCatalogCache | null>(null);
  const [syncingCatalog, setSyncingCatalog] = useState(false);
  const [altar, setAltar] = useState<AltarState>(EMPTY_ALTAR);
  const [brother, setBrother] = useState<BrotherSummary | null>(null);
  const [sessions, setSessions] = useState<SessionRecord[]>([]);
  const [requestedTab, setRequestedTab] = useState<DockTab | null>(null);
  const [toastText, setToastText] = useState<string | null>(null);

  const toastTimerRef = useRef<number | null>(null);
  const telemetryRef = useRef<TelemetrySnapshot>(EMPTY_TELEMETRY);
  const gameLogRef = useRef<GameLogState>(EMPTY_GAMELOG);

  useEffect(() => {
    telemetryRef.current = telemetry;
  }, [telemetry]);

  useEffect(() => {
    gameLogRef.current = gameLog;
  }, [gameLog]);

  const showCabinToast = useCallback((text: string) => {
    setToastText(text);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToastText(null), 3600);
  }, []);

  const handleSyncCatalog = useCallback(async (baseUrl: string, force = false) => {
    setSyncingCatalog(true);
    try {
      const next = await syncGrimoireCatalog(baseUrl, force);
      setCatalog(next);
    } catch {
      // Mantiene caché SQLite offline
    } finally {
      setSyncingCatalog(false);
    }
  }, []);

  const refreshSessions = useCallback(async () => {
    const list = await bridgeGetSessions();
    setSessions(list);
  }, []);

  // Carga inicial desde SQLite + sc.ancalagongames.com
  useEffect(() => {
    void (async () => {
      const [cfg, cachedCat, savedAltar] = await Promise.all([
        bridgeGetConfig(),
        readCachedCatalog(),
        bridgeKvGet<AltarState>(ALTAR_KV_KEY),
      ]);
      setConfig(cfg);
      if (cachedCat) setCatalog(cachedCat);
      if (savedAltar) setAltar(savedAltar);
      void refreshSessions();
      void handleSyncCatalog(cfg.grimoire_url, false);

      if (cfg.grimoire_token) {
        const profile = await fetchGrimoireProfile(cfg.grimoire_url, cfg.grimoire_token);
        setBrother(profile);
        if (profile) {
          const remoteItems = await syncRemoteAltar(cfg.grimoire_url, cfg.grimoire_token);
          if (remoteItems && remoteItems.length > 0 && (!savedAltar || savedAltar.entries.length === 0)) {
            const merged = { entries: remoteItems, collected: savedAltar?.collected || {} };
            setAltar(merged);
            await bridgeKvSet(ALTAR_KV_KEY, merged);
          }
        }
      }
    })();

    let cleanup = () => {};
    void subscribeTauriEvents({
      onInteractive: setInteractive,
      onTelemetry: setTelemetry,
      onGameLog: setGameLog,
      onConfigUpdated: setConfig,
      onSwitchTab: (tab) => {
        if (
          tab === 'codice' ||
          tab === 'campo' ||
          tab === 'altar' ||
          tab === 'pyam' ||
          tab === 'voces' ||
          tab === 'ajustes'
        ) {
          setRequestedTab(tab);
        }
      },
      onCabinEvent: (eventId) => {
        const meta = CABIN_EVENTS.find((e) => e.id === eventId);
        showCabinToast(meta ? `${meta.label} — ${meta.sample}` : eventId);
        if (eventId === 'muerte_pj' && viewMode !== 'hud') {
          void bridgeRecordSessionTick({
            shipName: telemetryRef.current.ship_name,
            location: gameLogRef.current.location,
            addSeconds: 0,
            addDissolutions: 1,
          }).then(() => refreshSessions());
        }
      },
    }).then((fn) => {
      cleanup = fn;
    });

    return () => cleanup();
  }, [handleSyncCatalog, refreshSessions, showCabinToast, viewMode]);

  // Registrar 30s de vuelo en SQLite automáticamente cuando hay telemetría activa (solo en ventana dock)
  useEffect(() => {
    if (viewMode === 'hud') return;
    const id = window.setInterval(() => {
      if (!telemetryRef.current.connected) return;
      void bridgeRecordSessionTick({
        shipName: telemetryRef.current.ship_name,
        location: gameLogRef.current.location,
        addSeconds: 30,
        addDissolutions: 0,
      }).then(() => refreshSessions());
    }, 30_000);
    return () => window.clearInterval(id);
  }, [refreshSessions, viewMode]);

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
    const tokenChanged = next.grimoire_token !== config.grimoire_token;
    setConfig(next);
    await bridgeUpdateConfig(next);
    if (tokenChanged) {
      const profile = await fetchGrimoireProfile(next.grimoire_url, next.grimoire_token);
      setBrother(profile);
    }
  };

  const handleChangeAltar = async (next: AltarState) => {
    setAltar(next);
    await bridgeKvSet(ALTAR_KV_KEY, next);
    if (config.grimoire_token) {
      void syncRemoteAltar(config.grimoire_url, config.grimoire_token, next.entries);
    }
  };

  const handleAddBlueprintToAltar = (item: CatalogSearchItem) => {
    const existing = altar.entries.find((e) => e.id === item.raw_id);
    const nextEntries = existing
      ? altar.entries.map((e) => (e.id === item.raw_id ? { ...e, quantity: e.quantity + 1 } : e))
      : [
          ...altar.entries,
          {
            id: item.raw_id,
            name: item.name,
            quantity: 1,
            parts: item.parts || [],
          },
        ];
    void handleChangeAltar({ ...altar, entries: nextEntries });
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
          altar={altar}
          brother={brother}
          sessions={sessions}
          requestedTab={requestedTab}
          onRequestedTabHandled={() => setRequestedTab(null)}
          onSyncCatalog={() => void handleSyncCatalog(config.grimoire_url, true)}
          onUpdateConfig={(next) => void handleUpdateConfig(next)}
          onChangeAltar={(next) => void handleChangeAltar(next)}
          onAddBlueprintToAltar={handleAddBlueprintToAltar}
          onOpenGrimoireWeb={() => void bridgeOpenExternal(config.grimoire_url)}
          onCloseToGhost={() => void handleCloseToGhost()}
          onTestVoice={(id, sample) => void handleTestVoice(id, sample)}
        />
      )}
    </div>
  );
};

export default App;
