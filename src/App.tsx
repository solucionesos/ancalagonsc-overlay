import React, { useCallback, useEffect, useRef, useState } from 'react';
import { GhostHud } from './components/GhostHud';
import { ConcilioDock, type DockTab } from './components/ConcilioDock';
import { CABIN_EVENTS } from './data/cabinEvents';
import {
  bridgeEmitNavHudState,
  bridgeEmitPartyHudState,
  bridgeFocusDockWindow,
  bridgeGetConfig,
  bridgeGetDiscoveredPois,
  bridgeGetGameLogState,
  bridgeGetLastLocationFix,
  bridgeGetLocationHistory,
  bridgeGetPoiCatalog,
  bridgeGetSessions,
  bridgeKvGet,
  bridgeKvSet,
  bridgeOpenExternal,
  bridgeRecordSessionTick,
  bridgeReturnFocusToGame,
  bridgeScanPoiScreen,
  bridgeSetInteractive,
  bridgeSubmitShowLocation,
  bridgeTestVoice,
  bridgeUpdateConfig,
  DEFAULT_CONFIG,
  subscribeTauriEvents,
} from './services/bridge';
import {
  leavePartyRoom,
  publishPartyWaypoint,
  removePartyWaypoint,
  sendPartyBeacon,
  sendPartyHeartbeat,
} from './services/partyClient';
import {
  fetchGrimoireProfile,
  readCachedCatalog,
  syncGrimoireCatalog,
  syncRemoteAltar,
} from './services/grimoireApi';
import {
  createRefineryJobApi,
  deleteRefineryJobApi,
  deleteShardThreatApi,
  fetchRefineryJobs,
  markRefineryJobCollectedApi,
  publishShardThreatApi,
  subscribeLiveStream,
} from './services/opsClient';
import {
  getBodySpecs,
  solvePlanetaryRoute,
  stepDeadReckoning,
} from './services/navigation';
import type {
  AltarState,
  BrotherSummary,
  CatalogPoi,
  CatalogSearchItem,
  GameLogState,
  GrimoireCatalogCache,
  LocationFix,
  NavHudState,
  NavMode,
  NavTarget,
  OverlayConfig,
  PartyHudState,
  PartyMemberState,
  PartyMemberStatus,
  RefineryJob,
  RouteSolution,
  SavedPoi,
  SessionRecord,
  ShardThreat,
  ShardThreatKind,
  SquadWaypoint,
  SquadWaypointKind,
  TelemetrySnapshot,
} from './types';

const ALTAR_KV_KEY = 'altar_state_v1';
const POIS_KV_KEY = 'saved_pois_v1';
const REFINERY_KV_KEY = 'refinery_jobs_v1';
const EMPTY_ALTAR: AltarState = { entries: [], collected: {} };

const EMPTY_TELEMETRY: TelemetrySnapshot = {
  connected: false,
  ship_name: '',
  manufacturer: '',
  speed: 0,
  altitude: 0,
  radar_altitude: null,
  vertical_speed: 0,
  heading: 0,
  gpws_warning: 'none',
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
  const [locationFix, setLocationFix] = useState<LocationFix | null>(null);
  const [locationHistory, setLocationHistory] = useState<LocationFix[]>([]);
  const [savedPois, setSavedPois] = useState<SavedPoi[]>([]);
  const [poiCatalog, setPoiCatalog] = useState<CatalogPoi[]>([]);
  const [discoveredPois, setDiscoveredPois] = useState<CatalogPoi[]>([]);

  // Sprint 2: Navegador de rutas, Dead Reckoning y Quantum Travel stale
  const [navTarget, setNavTarget] = useState<NavTarget | null>(null);
  const [navMode, setNavMode] = useState<NavMode>('great_circle');
  const [navHud, setNavHud] = useState<NavHudState | null>(null);
  const [staleQt, setStaleQt] = useState(false);
  const [driftM, setDriftM] = useState(0);
  const drPosRef = useRef<{ latDeg: number; lonDeg: number; lastTs: number } | null>(null);
  const [routeSolution, setRouteSolution] = useState<RouteSolution | null>(null);
  const savedPoisRef = useRef<SavedPoi[]>([]);
  const navAlertsRef = useRef<{
    targetKey: string;
    lastDistM: number | null;
    notified5km: boolean;
    notified1km: boolean;
    notifiedArrived: boolean;
    lastRecalibrateTs: number;
    offCourseSinceTs: number | null;
    lastOffCourseTs: number;
  }>({
    targetKey: '',
    lastDistM: null,
    notified5km: false,
    notified1km: false,
    notifiedArrived: false,
    lastRecalibrateTs: 0,
    offCourseSinceTs: null,
    lastOffCourseTs: 0,
  });

  // Fase 4: Escuadra en vivo
  const [partyHud, setPartyHud] = useState<PartyHudState | null>(null);
  const [partyConnected, setPartyConnected] = useState(false);
  const [partyRoom, setPartyRoom] = useState('');
  const [partyMembers, setPartyMembers] = useState<PartyMemberState[]>([]);
  const [partyWaypoints, setPartyWaypoints] = useState<SquadWaypoint[]>([]);
  const [refineryJobs, setRefineryJobs] = useState<RefineryJob[]>([]);
  const [threats, setThreats] = useState<ShardThreat[]>([]);
  const [beaconActive, setBeaconActive] = useState(false);
  const [beaconNote, setBeaconNote] = useState('');
  const notifiedRefineryIdsRef = useRef<Set<string>>(new Set());
  const partyRoomRef = useRef<string>('');

  const partySelfIdRef = useRef<string>(
    (() => {
      if (typeof window === 'undefined') return 'pilot-local';
      const saved = localStorage.getItem('ancalagon_party_uid');
      if (saved) return saved;
      const gen = `anc-${Math.random().toString(36).slice(2, 10)}`;
      localStorage.setItem('ancalagon_party_uid', gen);
      return gen;
    })(),
  );
  const partyUnsubRef = useRef<(() => void) | null>(null);
  const lastAlertMapRef = useRef<Record<string, number>>({});
  const configRef = useRef<OverlayConfig>(DEFAULT_CONFIG);
  const brotherRef = useRef<BrotherSummary | null>(null);
  const beaconRef = useRef<{ active: boolean; note: string }>({ active: false, note: '' });

  const toastTimerRef = useRef<number | null>(null);
  const telemetryRef = useRef<TelemetrySnapshot>(EMPTY_TELEMETRY);
  const gameLogRef = useRef<GameLogState>(EMPTY_GAMELOG);
  const locationFixRef = useRef<LocationFix | null>(null);
  const staleQtRef = useRef<boolean>(false);

  useEffect(() => {
    locationFixRef.current = locationFix;
  }, [locationFix]);

  useEffect(() => {
    staleQtRef.current = staleQt;
  }, [staleQt]);

  useEffect(() => {
    savedPoisRef.current = savedPois;
  }, [savedPois]);

  useEffect(() => {
    partyRoomRef.current = partyRoom;
  }, [partyRoom]);

  useEffect(() => {
    configRef.current = config;
  }, [config]);

  useEffect(() => {
    brotherRef.current = brother;
  }, [brother]);

  useEffect(() => {
    beaconRef.current = { active: beaconActive, note: beaconNote };
  }, [beaconActive, beaconNote]);

  useEffect(() => {
    telemetryRef.current = telemetry;
  }, [telemetry]);

  useEffect(() => {
    gameLogRef.current = gameLog;
  }, [gameLog]);

  // Evita que el Dock robe foco/audio a Star Citizen: solo activa foco de teclado al hacer clic en
  // campos de texto/select y devuelve el foco al juego al terminar de escribir o salir del campo.
  useEffect(() => {
    if (viewMode === 'hud') return;

    const isTextInput = (el: EventTarget | null): boolean => {
      if (!(el instanceof HTMLElement)) return false;
      const tag = el.tagName;
      if (tag === 'TEXTAREA' || tag === 'SELECT') return true;
      if (tag === 'INPUT') {
        const type = (el as HTMLInputElement).type.toLowerCase();
        return !['checkbox', 'radio', 'range', 'button', 'submit', 'reset'].includes(type);
      }
      return el.isContentEditable;
    };

    const onPointerDown = (ev: PointerEvent) => {
      if (isTextInput(ev.target)) {
        void bridgeFocusDockWindow();
      } else {
        // Si veníamos de escribir en un input y ahora pulsamos un botón/pestaña, devolver foco al juego
        if (isTextInput(document.activeElement)) {
          (document.activeElement as HTMLElement).blur();
          window.setTimeout(() => void bridgeReturnFocusToGame(), 30);
        }
      }
    };

    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape' && isTextInput(ev.target)) {
        (ev.target as HTMLElement).blur();
        void bridgeReturnFocusToGame();
      }
    };

    const onFocusOut = (ev: FocusEvent) => {
      if (isTextInput(ev.target) && !isTextInput(ev.relatedTarget)) {
        window.setTimeout(() => {
          if (!isTextInput(document.activeElement)) {
            void bridgeReturnFocusToGame();
          }
        }, 40);
      }
    };

    window.addEventListener('pointerdown', onPointerDown, true);
    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('focusout', onFocusOut, true);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('focusout', onFocusOut, true);
    };
  }, [viewMode]);

  const showCabinToast = useCallback((text: string) => {
    setToastText(text);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToastText(null), 3600);
  }, []);

  const triggerNavVoice = useCallback(
    (eventId: string, toastOverride?: string) => {
      const cfg = configRef.current;
      const meta = CABIN_EVENTS.find((e) => e.id === eventId);
      const line = meta ? (cfg.voice_pack === 'eva_es' ? meta.sampleEs : meta.sample) : eventId;
      showCabinToast(toastOverride || line);
      if (cfg.voice_enabled && !cfg.disabled_events.includes(eventId)) {
        void bridgeTestVoice(eventId, cfg.voice_pack, line);
      }
    },
    [showCabinToast],
  );

  const handleGlobalOcrPoi = useCallback(async () => {
    if (viewMode === 'hud') return;
    try {
      const extraSaved: CatalogPoi[] = savedPoisRef.current.map((sp) => ({
        id: sp.id,
        name: sp.label,
        body_name: sp.bodyName,
        system: sp.system,
        category: 'saved',
        lat_deg: sp.latDeg,
        lon_deg: sp.lonDeg,
        alt_m: sp.altM,
        scar: sp.scar,
        om_km: sp.omKm ?? null,
        source: 'saved',
      }));
      const fix = locationFixRef.current;
      const hint = fix && !fix.in_space ? fix.body_name : null;
      const res = await bridgeScanPoiScreen(extraSaved, hint);
      if (res.matches.length > 0) {
        const best = res.matches[0].poi;
        const specs = getBodySpecs(best.body_name, best.om_km);
        setNavTarget({
          label: best.name,
          bodyName: best.body_name,
          system: best.system,
          latDeg: best.lat_deg,
          lonDeg: best.lon_deg,
          altM: best.alt_m || 0,
          scar: best.scar || 'POI',
          omKm: best.om_km ?? specs.omKm,
        });
        triggerNavVoice('ubicacion_registrada', `OCR DESTINO: ${best.name} · ${best.body_name}`);
      } else {
        showCabinToast('OCR: sin POI reconocido en pantalla');
      }
    } catch {
      showCabinToast('OCR: error al leer pantalla');
    }
  }, [showCabinToast, triggerNavVoice, viewMode]);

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

  const refreshLocationHistory = useCallback(async () => {
    const [last, hist] = await Promise.all([
      bridgeGetLastLocationFix(),
      bridgeGetLocationHistory(),
    ]);
    if (last) setLocationFix(last);
    setLocationHistory(hist);
  }, []);

  const refreshPoiCatalog = useCallback(async () => {
    const [cat, disc] = await Promise.all([
      bridgeGetPoiCatalog(),
      bridgeGetDiscoveredPois(),
    ]);
    setPoiCatalog(cat);
    setDiscoveredPois(disc);
  }, []);

  const refreshRefineryJobs = useCallback(async (baseUrl?: string, token?: string) => {
    const url = baseUrl ?? configRef.current.grimoire_url;
    const tok = token ?? configRef.current.grimoire_token;
    const remote = await fetchRefineryJobs(url, tok);
    if (remote) {
      setRefineryJobs(remote);
      void bridgeKvSet(REFINERY_KV_KEY, remote);
    }
  }, []);

  // Carga inicial desde SQLite + sc.ancalagongames.com
  useEffect(() => {
    void (async () => {
      const [cfg, cachedCat, savedAltar, storedPois, storedRefinery, initGameLog] = await Promise.all([
        bridgeGetConfig(),
        readCachedCatalog(),
        bridgeKvGet<AltarState>(ALTAR_KV_KEY),
        bridgeKvGet<SavedPoi[]>(POIS_KV_KEY),
        bridgeKvGet<RefineryJob[]>(REFINERY_KV_KEY),
        bridgeGetGameLogState(),
      ]);
      setConfig(cfg);
      if (cachedCat) setCatalog(cachedCat);
      if (savedAltar) setAltar(savedAltar);
      if (Array.isArray(storedPois)) setSavedPois(storedPois);
      if (Array.isArray(storedRefinery)) setRefineryJobs(storedRefinery);
      if (initGameLog) setGameLog(initGameLog);
      void refreshSessions();
      void refreshLocationHistory();
      void refreshPoiCatalog();
      void refreshRefineryJobs(cfg.grimoire_url, cfg.grimoire_token);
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
      onPartyHudState: setPartyHud,
      onNavHudState: setNavHud,
      onLocationFix: (fix) => {
        setLocationFix(fix);
        setStaleQt(false);
        setDriftM(0);
        drPosRef.current = fix.in_space
          ? null
          : { latDeg: fix.lat_deg, lonDeg: fix.lon_deg, lastTs: Date.now() };
        void bridgeGetLocationHistory().then(setLocationHistory);
        if (!configRef.current.streamer_opsec_mode) {
          const msg = fix.in_space
            ? `${fix.body_name} (${Math.round(fix.distance_km)} km)`
            : `${fix.body_name} · ${fix.scar} · ${fix.sun.summary}`;
          showCabinToast(msg);
        }
      },
      onPoiDiscovered: () => {
        void refreshPoiCatalog();
      },
      onTriggerOcrPoi: () => {
        void handleGlobalOcrPoi();
      },
      onSwitchTab: (tab) => {
        if (
          tab === 'codice' ||
          tab === 'campo' ||
          tab === 'escuadra' ||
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
            shard: gameLogRef.current.shard,
            uecBalance: telemetryRef.current.uec_balance,
            addSeconds: 0,
            addDissolutions: 1,
          }).then(() => refreshSessions());
        }
      },
    }).then((fn) => {
      cleanup = fn;
    });

    return () => cleanup();
  }, [handleGlobalOcrPoi, handleSyncCatalog, refreshLocationHistory, refreshPoiCatalog, refreshSessions, showCabinToast, viewMode]);

  // Re-sincronizar POIs descubiertos en Game.log en cuanto se detecta el log (evita race condition al arrancar)
  useEffect(() => {
    if (gameLog.log_found) {
      void refreshPoiCatalog();
    }
  }, [gameLog.log_found, refreshPoiCatalog]);

  // Guardar el servidor/shard en la Bitácora inmediatamente al detectarlo en Game.log
  useEffect(() => {
    if (viewMode === 'hud' || !gameLog.shard) return;
    void bridgeRecordSessionTick({
      shipName: telemetryRef.current.ship_name,
      location: gameLog.location,
      shard: gameLog.shard,
      uecBalance: telemetryRef.current.uec_balance,
      addSeconds: 0,
      addDissolutions: 0,
    }).then(() => refreshSessions());
  }, [gameLog.shard, gameLog.location, refreshSessions, viewMode]);

  // Registrar 30s de vuelo en SQLite automáticamente cuando hay telemetría activa (solo en ventana dock)
  useEffect(() => {
    if (viewMode === 'hud') return;
    const id = window.setInterval(() => {
      if (!telemetryRef.current.connected) return;
      void bridgeRecordSessionTick({
        shipName: telemetryRef.current.ship_name,
        location: gameLogRef.current.location,
        shard: gameLogRef.current.shard,
        uecBalance: telemetryRef.current.uec_balance,
        addSeconds: 30,
        addDissolutions: 0,
      }).then(() => refreshSessions());
    }, 30_000);
    return () => window.clearInterval(id);
  }, [refreshSessions, viewMode]);

  // Vigilar trabajos de refinería terminados -> alerta EVA `refineria_lista`
  useEffect(() => {
    if (viewMode === 'hud') return;
    const check = () => {
      const now = Date.now();
      for (const job of refineryJobs) {
        if (!job.collected && job.finishes_at <= now && !notifiedRefineryIdsRef.current.has(job.id)) {
          notifiedRefineryIdsRef.current.add(job.id);
          triggerNavVoice(
            'refineria_lista',
            `REFINERÍA LISTA: ${job.mineral} (${job.scu} SCU) en ${job.station}`,
          );
        }
      }
    };
    check();
    const id = window.setInterval(check, 15_000);
    return () => window.clearInterval(id);
  }, [refineryJobs, triggerNavVoice, viewMode]);

  // (El canal SSE unificado /api/live/stream se monta debajo de syncHudFromRoster)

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

  const handleSubmitShowLocation = async (text: string) => {
    const fix = await bridgeSubmitShowLocation(text);
    setLocationFix(fix);
    const hist = await bridgeGetLocationHistory();
    setLocationHistory(hist);
  };

  // Fase 4: Enviar latido de telemetría a la sala de Escuadra cada 2.5s
  const buildSelfPartyMember = useCallback((): Omit<PartyMemberState, 'updated_at'> => {
    const tel = telemetryRef.current;
    const gl = gameLogRef.current;
    const cfg = configRef.current;
    const br = brotherRef.current;
    const hp = tel.connected ? tel.health_pct : 100;

    let status: PartyMemberStatus = 'ok';
    if (hp <= 0) status = 'disuelto';
    else if (hp <= 30) status = 'critico';
    else if (hp <= 70) status = 'herido';

    return {
      id: partySelfIdRef.current,
      name: br?.display_name || cfg.party_callsign || 'Hermano del Vacío',
      role: cfg.party_role || 'Centinela del Vacío',
      ship_name: tel.ship_name || '',
      location: gl.location || '',
      shard: gl.shard || '',
      health_pct: hp,
      shield_pct: tel.connected ? tel.shield_pct : 100,
      oxygen_pct: tel.connected ? tel.oxygen_pct : 100,
      in_combat: tel.in_combat,
      status,
      rescue_beacon: beaconRef.current.active,
      beacon_note: beaconRef.current.active ? beaconRef.current.note : undefined,
      fix:
        !cfg.streamer_opsec_mode &&
        !staleQtRef.current &&
        locationFixRef.current &&
        !locationFixRef.current.in_space
          ? {
              system: locationFixRef.current.system,
              body_name: locationFixRef.current.body_name,
              lat_deg: locationFixRef.current.lat_deg,
              lon_deg: locationFixRef.current.lon_deg,
              alt_m: locationFixRef.current.alt_m,
              scar: locationFixRef.current.scar,
              om_km: locationFixRef.current.om_km ?? null,
              in_space: false,
            }
          : undefined,
    };
  }, []);

  const syncHudFromRoster = useCallback(
    (connected: boolean, roomCode: string, list: PartyMemberState[]) => {
      const criticals = list.filter(
        (m) => m.rescue_beacon || m.status === 'critico' || m.status === 'disuelto',
      );
      const firstAlert = criticals[0];
      const alertText = firstAlert
        ? `BALIZA VIGILIA: ${firstAlert.name} (${firstAlert.rescue_beacon ? 'SOS' : firstAlert.status.toUpperCase()})${
            !configRef.current.streamer_opsec_mode && firstAlert.location
              ? ` · ${firstAlert.location}`
              : ''
          }`
        : null;
      const nextHud: PartyHudState = {
        connected,
        room: roomCode,
        count: list.length,
        critical_count: criticals.length,
        alert_text: alertText,
      };
      setPartyHud(nextHud);
      void bridgeEmitPartyHudState(nextHud);
    },
    [],
  );

  const handleLeaveParty = useCallback(() => {
    if (partyUnsubRef.current) {
      partyUnsubRef.current();
      partyUnsubRef.current = null;
    }
    if (partyRoom) {
      void leavePartyRoom(configRef.current.grimoire_url, partyRoom, partySelfIdRef.current);
    }
    setPartyConnected(false);
    setPartyRoom('');
    setPartyMembers([]);
    setPartyWaypoints([]);
    setBeaconActive(false);
    syncHudFromRoster(false, '', []);
  }, [partyRoom, syncHudFromRoster]);

  const handleJoinParty = useCallback(
    (roomCode: string) => {
      if (partyUnsubRef.current) {
        partyUnsubRef.current();
        partyUnsubRef.current = null;
      }
      const clean = roomCode.trim().toUpperCase() || 'OBLIVION-ALPHA';
      setPartyRoom(clean);
      void sendPartyHeartbeat(configRef.current.grimoire_url, clean, buildSelfPartyMember());
    },
    [buildSelfPartyMember],
  );

  // Canal SSE unificado (`/api/live/stream`) con reconexión exponencial:
  // multiplexa Escuadra (roster, waypoints, rescue_alert) + Amenazas por Shard + Refinerías en 1 sola conexión.
  // Siempre escucha `partyRoom || config.party_room || 'OBLIVION-ALPHA'` para recibir Waypoints del Nexo Estelar incluso sin unirse manualmente a la Escuadra.
  const effectiveLiveRoom = (partyRoom || config.party_room || 'OBLIVION-ALPHA').trim().toUpperCase();
  useEffect(() => {
    if (viewMode === 'hud') return;
    const unsub = subscribeLiveStream(config.grimoire_url, effectiveLiveRoom, {
      onConnectionChange: (ok) => {
        if (partyRoom) setPartyConnected(ok);
      },
      onRoster: (rCode, list) => {
        if (!partyRoom) return;
        setPartyMembers(list);
        syncHudFromRoster(true, rCode, list);
      },
      onWaypoints: (_rCode, list) => {
        setPartyWaypoints(list);
      },
      onWaypointAdded: (_rCode, wp) => {
        const selfName = brotherRef.current?.display_name || configRef.current.party_callsign || '';
        if (wp.source === 'overlay' && selfName && wp.created_by === selfName) return;

        // Si viene del Nexo Estelar Web, activar automáticamente como destino en la Brújula HUD
        if (wp.source === 'web') {
          const specs = getBodySpecs(wp.body_name, wp.om_km);
          setNavTarget({
            label: wp.label,
            bodyName: wp.body_name,
            system: wp.system,
            latDeg: wp.lat_deg,
            lonDeg: wp.lon_deg,
            altM: wp.alt_m || 0,
            scar: wp.scar || 'WPT',
            omKm: wp.om_km ?? specs.omKm,
          });
        }

        showCabinToast(
          `${wp.source === 'web' ? 'NEXO ESTELAR → RUMBO FIJADO' : 'WAYPOINT ESCUADRA'}: ${wp.label} · ${wp.body_name}`,
        );
        if (configRef.current.voice_enabled) {
          void bridgeTestVoice(
            'ubicacion_registrada',
            configRef.current.voice_pack,
            configRef.current.voice_pack === 'eva_es' ? 'Coordenadas fijadas.' : 'Coordinates locked.',
          );
        }
      },
      onRescueAlert: (_rCode, member) => {
        if (!partyRoom || member.id === partySelfIdRef.current) return;
        const now = Date.now();
        const last = lastAlertMapRef.current[member.id] || 0;
        if (now - last < 15_000) return;
        lastAlertMapRef.current[member.id] = now;

        const loc = configRef.current.streamer_opsec_mode
          ? ''
          : member.location
            ? ` en ${member.location}`
            : '';
        showCabinToast(`VIGILIA DE LA SANGRE VIVA: ${member.name} solicita auxilio${loc}`);
        if (configRef.current.voice_enabled) {
          void bridgeTestVoice(
            'hermano_caido',
            configRef.current.voice_pack,
            `Alerta médica. El hermano ${member.name} roza la disolución${loc}.`,
          );
        }
      },
      onThreats: setThreats,
      onThreatAdded: (threat) => {
        const myShard = gameLogRef.current.shard;
        const myRoom = partyRoomRef.current;
        const selfName = brotherRef.current?.display_name || configRef.current.party_callsign || '';
        if (selfName && threat.reported_by === selfName) return;
        const sameShard = Boolean(myShard && threat.shard && myShard === threat.shard);
        const sameRoom = Boolean(myRoom && threat.room_code && myRoom === threat.room_code);
        if (sameShard || sameRoom) {
          triggerNavVoice(
            'peligro_shard',
            `PELIGRO EN SHARD: ${threat.location_label}${threat.note ? ` · ${threat.note}` : ''}`,
          );
        }
      },
      onRefineryUpdated: () => {
        void refreshRefineryJobs();
      },
    });
    return () => unsub();
  }, [
    config.grimoire_url,
    effectiveLiveRoom,
    partyRoom,
    refreshRefineryJobs,
    showCabinToast,
    syncHudFromRoster,
    triggerNavVoice,
    viewMode,
  ]);

  useEffect(() => {
    if (!partyRoom || viewMode === 'hud') return;
    const id = window.setInterval(() => {
      void sendPartyHeartbeat(configRef.current.grimoire_url, partyRoom, buildSelfPartyMember());
    }, 2500);
    return () => window.clearInterval(id);
  }, [partyRoom, viewMode, buildSelfPartyMember]);

  const handleToggleBeacon = useCallback(
    (active: boolean, note?: string) => {
      setBeaconActive(active);
      if (partyRoom) {
        void sendPartyBeacon(
          configRef.current.grimoire_url,
          partyRoom,
          partySelfIdRef.current,
          active,
          note,
        );
      }
    },
    [partyRoom],
  );

  const handleShareWaypoint = useCallback(
    async (target: NavTarget, kind: SquadWaypointKind = 'rally') => {
      const targetRoom = (partyRoom || configRef.current.party_room || 'OBLIVION-ALPHA')
        .trim()
        .toUpperCase();
      const author =
        brotherRef.current?.display_name ||
        configRef.current.party_callsign ||
        'Hermano del Vacío';
      const ok = await publishPartyWaypoint(configRef.current.grimoire_url, targetRoom, {
        label: target.label,
        system: target.system,
        body_name: target.bodyName,
        lat_deg: target.latDeg,
        lon_deg: target.lonDeg,
        alt_m: target.altM,
        scar: target.scar,
        om_km: target.omKm ?? null,
        kind,
        created_by: author,
      });
      if (ok) {
        showCabinToast(`Waypoint publicado en Nexo Estelar (${targetRoom}): ${target.label}`);
      }
    },
    [partyRoom, showCabinToast],
  );

  const handleDeleteWaypoint = useCallback(
    (waypointId: string) => {
      if (!partyRoom) return;
      void removePartyWaypoint(configRef.current.grimoire_url, partyRoom, waypointId);
    },
    [partyRoom],
  );

  const handleSavePoi = useCallback(
    (target: NavTarget) => {
      const nextItem: SavedPoi = {
        ...target,
        id: `poi-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        createdAt: Date.now(),
      };
      setSavedPois((prev) => {
        const next = [nextItem, ...prev].slice(0, 60);
        void bridgeKvSet(POIS_KV_KEY, next);
        return next;
      });
      showCabinToast(`POI guardado: ${target.label}`);
    },
    [showCabinToast],
  );

  const handleDeletePoi = useCallback((id: string) => {
    setSavedPois((prev) => {
      const next = prev.filter((p) => p.id !== id);
      void bridgeKvSet(POIS_KV_KEY, next);
      return next;
    });
  }, []);

  const handleCreateRefineryJob = useCallback(
    async (payload: {
      station: string;
      mineral: string;
      scu: number;
      method: string;
      duration_mins: number;
      is_fleet_offering: boolean;
    }) => {
      const ownerName =
        brotherRef.current?.display_name ||
        configRef.current.party_callsign ||
        'Hermano del Vacío';
      const created = await createRefineryJobApi(
        configRef.current.grimoire_url,
        configRef.current.grimoire_token,
        { ...payload, owner_name: ownerName },
      );
      if (created) {
        await refreshRefineryJobs();
      } else {
        const now = Date.now();
        const localJob: RefineryJob = {
          id: `local-${now}`,
          ...payload,
          started_at: now,
          finishes_at: now + payload.duration_mins * 60_000,
          collected: false,
          owner_name: ownerName,
        };
        setRefineryJobs((prev) => {
          const next = [localJob, ...prev];
          void bridgeKvSet(REFINERY_KV_KEY, next);
          return next;
        });
      }
      showCabinToast(`Orden de refinería registrada: ${payload.mineral} (${payload.scu} SCU)`);
    },
    [refreshRefineryJobs, showCabinToast],
  );

  const handleCollectRefineryJob = useCallback(
    async (job: RefineryJob) => {
      await markRefineryJobCollectedApi(
        configRef.current.grimoire_url,
        configRef.current.grimoire_token,
        job.id,
      );
      setRefineryJobs((prev) => {
        const next = prev.map((j) => (j.id === job.id ? { ...j, collected: true } : j));
        void bridgeKvSet(REFINERY_KV_KEY, next);
        return next;
      });
      // Sumar SCU refinados directamente al Altar si coincide con algún material
      const key = job.mineral.trim().toLowerCase();
      const nextCollected = {
        ...altar.collected,
        [key]: (altar.collected[key] || 0) + job.scu,
      };
      await handleChangeAltar({ ...altar, collected: nextCollected });
      showCabinToast(`+${job.scu} SCU de ${job.mineral} sumados al Altar`);
    },
    [altar, showCabinToast],
  );

  const handleDeleteRefineryJob = useCallback(async (id: string) => {
    await deleteRefineryJobApi(
      configRef.current.grimoire_url,
      configRef.current.grimoire_token,
      id,
    );
    setRefineryJobs((prev) => {
      const next = prev.filter((j) => j.id !== id);
      void bridgeKvSet(REFINERY_KV_KEY, next);
      return next;
    });
  }, []);

  const handleReportThreat = useCallback(
    async (payload: { location_label: string; kind: ShardThreatKind; note: string }) => {
      const fix = locationFixRef.current;
      const author =
        brotherRef.current?.display_name ||
        configRef.current.party_callsign ||
        'Centinela del Vacío';
      const created = await publishShardThreatApi(configRef.current.grimoire_url, {
        shard: gameLogRef.current.shard,
        system: fix?.system || 'STANTON',
        location_label: payload.location_label,
        lat_deg: fix && !fix.in_space ? fix.lat_deg : null,
        lon_deg: fix && !fix.in_space ? fix.lon_deg : null,
        kind: payload.kind,
        note: payload.note,
        reported_by: author,
        room_code: partyRoomRef.current || undefined,
      });
      if (created) {
        showCabinToast(`Alerta de peligro emitida: ${payload.location_label}`);
      }
    },
    [showCabinToast],
  );

  const handleDeleteThreat = useCallback(async (id: string) => {
    await deleteShardThreatApi(configRef.current.grimoire_url, id);
  }, []);

  // Sprint 2: Detección de salto Quantum Travel (incluye Spline QT orbital > 1,600 m/s)
  useEffect(() => {
    if (telemetry.in_quantum || telemetry.speed > 1_600) {
      if (locationFix && !staleQt) {
        setStaleQt(true);
        if (navTarget && viewMode !== 'hud') {
          const now = Date.now();
          if (now - navAlertsRef.current.lastRecalibrateTs > 30_000) {
            navAlertsRef.current.lastRecalibrateTs = now;
            triggerNavVoice('nav_recalibrar', 'Salto Quantum: ejecuta /showlocation para recalibrar');
          }
        }
      }
    }
  }, [telemetry.in_quantum, telemetry.speed, locationFix, staleQt, navTarget, triggerNavVoice, viewMode]);

  // Sprint 2: Dead Reckoning + cálculo de ruta en vivo + sincronización a GhostHud
  useEffect(() => {
    if (viewMode === 'hud') return;
    const tick = () => {
      if (!navTarget) {
        setRouteSolution(null);
        const off: NavHudState = {
          active: false,
          target_label: '',
          target_bearing: 0,
          distance_m: 0,
          eta_seconds: null,
          arrived: false,
          stale_qt: false,
          drift_m: 0,
          mode: navMode,
        };
        setNavHud(off);
        void bridgeEmitNavHudState(off);
        return;
      }

      const tel = telemetryRef.current;
      let curLat: number | null = null;
      let curLon: number | null = null;
      let nextDrift = driftM;

      if (locationFix && !locationFix.in_space) {
        const specs = getBodySpecs(locationFix.body_name, locationFix.om_km);
        if (!drPosRef.current) {
          drPosRef.current = {
            latDeg: locationFix.lat_deg,
            lonDeg: locationFix.lon_deg,
            lastTs: Date.now(),
          };
        }
        const now = Date.now();
        const dt = Math.min(2.0, Math.max(0, (now - drPosRef.current.lastTs) / 1000));
        drPosRef.current.lastTs = now;

        const isGroundVehicle =
          tel.vehicle_type === 'ground' || tel.vehicle_type === 'gravlev';
        const moving = isGroundVehicle
          ? tel.speed > 0.5 && tel.speed <= 250
          : !tel.is_landed && tel.speed > 2 && tel.speed <= 1_600;

        if (!staleQt && tel.connected && moving) {
          const stepM = tel.speed * dt;
          const next = stepDeadReckoning(
            drPosRef.current.latDeg,
            drPosRef.current.lonDeg,
            tel.heading,
            stepM,
            specs.radiusKm,
          );
          drPosRef.current.latDeg = next.latDeg;
          drPosRef.current.lonDeg = next.lonDeg;
          nextDrift = driftM + stepM * (isGroundVehicle ? 0.03 : 0.06);
          setDriftM(nextDrift);
        }
        curLat = drPosRef.current.latDeg;
        curLon = drPosRef.current.lonDeg;
      }

      if (curLat != null && curLon != null) {
        const specs = getBodySpecs(navTarget.bodyName, navTarget.omKm);
        const sol = solvePlanetaryRoute(
          curLat,
          curLon,
          navTarget.latDeg,
          navTarget.lonDeg,
          specs.radiusKm,
          navMode,
          tel.connected ? tel.speed : 0,
        );
        setRouteSolution(sol);

        // Alertas de voz EVA de navegación (5 km, 1 km, llegada, deriva alta, desvío de rumbo)
        const targetKey = `${navTarget.bodyName}:${navTarget.latDeg.toFixed(4)}:${navTarget.lonDeg.toFixed(4)}`;
        const st = navAlertsRef.current;
        if (st.targetKey !== targetKey) {
          st.targetKey = targetKey;
          st.lastDistM = sol.distanceM;
          st.notified5km = sol.distanceM <= 5000;
          st.notified1km = sol.distanceM <= 1000;
          st.notifiedArrived = sol.arrived;
          st.offCourseSinceTs = null;
        } else {
          const now = Date.now();
          const prevDist = st.lastDistM ?? sol.distanceM;
          if (!st.notifiedArrived && sol.arrived) {
            st.notifiedArrived = true;
            triggerNavVoice('nav_llegada', `Destino alcanzado: ${navTarget.label}`);
          } else if (!st.notified1km && prevDist > 1000 && sol.distanceM <= 1000 && sol.distanceM > 500) {
            st.notified1km = true;
            triggerNavVoice('nav_1km', `1 km hacia ${navTarget.label}`);
          } else if (!st.notified5km && prevDist > 5000 && sol.distanceM <= 5000 && sol.distanceM > 1200) {
            st.notified5km = true;
            triggerNavVoice('nav_5km', `5 km hacia ${navTarget.label}`);
          }
          st.lastDistM = sol.distanceM;

          if (!staleQt && nextDrift >= 1500 && now - st.lastRecalibrateTs > 60_000) {
            st.lastRecalibrateTs = now;
            triggerNavVoice('nav_recalibrar', `Deriva ${Math.round(nextDrift)}m: recalibra con /showlocation`);
          }

          if (!staleQt && tel.connected && tel.speed > 15 && sol.distanceM > 1500) {
            const rawDiff = Math.abs(((tel.heading - sol.bearingDeg + 540) % 360) - 180);
            if (rawDiff > 28) {
              if (st.offCourseSinceTs == null) st.offCourseSinceTs = now;
              if (now - st.offCourseSinceTs >= 10_000 && now - st.lastOffCourseTs > 35_000) {
                st.lastOffCourseTs = now;
                st.offCourseSinceTs = now;
                triggerNavVoice(
                  'nav_desvio',
                  `Fuera de curso (${Math.round(rawDiff)}°): corrige a ${Math.round(sol.bearingDeg)}°`,
                );
              }
            } else {
              st.offCourseSinceTs = null;
            }
          } else {
            st.offCourseSinceTs = null;
          }
        }

        const hudPayload: NavHudState = {
          active: true,
          target_label: navTarget.label,
          target_bearing: sol.bearingDeg,
          distance_m: sol.distanceM,
          eta_seconds: sol.etaSeconds,
          arrived: sol.arrived,
          stale_qt: staleQt,
          drift_m: nextDrift,
          mode: navMode,
        };
        setNavHud(hudPayload);
        void bridgeEmitNavHudState(hudPayload);
      } else {
        setRouteSolution(null);
      }
    };

    tick();
    const id = window.setInterval(tick, 500);
    return () => window.clearInterval(id);
  }, [navTarget, navMode, locationFix, staleQt, driftM, triggerNavVoice, viewMode]);

  return (
    <div className={`overlay-root view-${viewMode}`}>
      {(viewMode === 'hud' || viewMode === 'both') && (
        <GhostHud
          config={config}
          telemetry={telemetry}
          gameLog={gameLog}
          partyHud={partyHud}
          locationFix={locationFix}
          navHud={navHud}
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
          partyConnected={partyConnected}
          partyRoom={partyRoom}
          partyMembers={partyMembers}
          partyWaypoints={partyWaypoints}
          refineryJobs={refineryJobs}
          threats={threats}
          partySelfId={partySelfIdRef.current}
          beaconActive={beaconActive}
          beaconNote={beaconNote}
          locationFix={locationFix}
          locationHistory={locationHistory}
          savedPois={savedPois}
          poiCatalog={poiCatalog}
          discoveredPois={discoveredPois}
          onReloadPoiCatalog={() => void refreshPoiCatalog()}
          navTarget={navTarget}
          navMode={navMode}
          routeSolution={routeSolution}
          staleQt={staleQt}
          driftM={driftM}
          onSetNavTarget={setNavTarget}
          onSetNavMode={setNavMode}
          onSavePoi={handleSavePoi}
          onDeletePoi={handleDeletePoi}
          onShareWaypoint={handleShareWaypoint}
          onDeleteWaypoint={handleDeleteWaypoint}
          onCreateRefineryJob={handleCreateRefineryJob}
          onCollectRefineryJob={handleCollectRefineryJob}
          onDeleteRefineryJob={handleDeleteRefineryJob}
          onReportThreat={handleReportThreat}
          onDeleteThreat={handleDeleteThreat}
          onSubmitShowLocation={handleSubmitShowLocation}
          requestedTab={requestedTab}
          onRequestedTabHandled={() => setRequestedTab(null)}
          onJoinParty={handleJoinParty}
          onLeaveParty={handleLeaveParty}
          onToggleBeacon={handleToggleBeacon}
          onChangeBeaconNote={setBeaconNote}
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
