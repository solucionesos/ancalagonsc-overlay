import type {
  CatalogPoi,
  GameLogState,
  LocationFix,
  MonitorInfo,
  NavHudState,
  OverlayConfig,
  PartyHudState,
  PoiOcrScanResult,
  RoiRect,
  RsScanResult,
  SessionRecord,
  SolarInfo,
  TelemetrySnapshot,
} from '../types';

export const DEFAULT_ROI: RoiRect = {
  x: 1120,
  y: 360,
  width: 340,
  height: 220,
};

export const DEFAULT_CONFIG: OverlayConfig = {
  grimoire_url: 'https://sc.ancalagongames.com',
  voice_pack: 'eva',
  voice_enabled: true,
  master_volume: 0.85,
  disabled_events: [],
  overlay_opacity: 0.88,
  combat_auto_fade: true,
  ghost_hud_visible: true,
  telemetry_endpoint: 'http://127.0.0.1:2942',
  telemetry_key: '',
  sc_folder: '',
  streamer_opsec_mode: false,
  grimoire_token: '',
  pyam_offset_secs: 0,
  mining_roi: DEFAULT_ROI,
  party_room: 'OBLIVION-ALPHA',
  party_callsign: '',
  party_role: 'Centinela del Vacío',
  auto_start_with_sc: false,
  auto_start_channel: 'live',
  hotkey_toggle_overlay: 'Alt+1',
  hotkey_ghost_mode: 'Alt+0',
  hotkey_ocr_poi: 'Alt+F',
  cockpit_enabled: false,
  cockpit_preview_mode: false,
  cockpit_monitor_name: '',
  cockpit_brightness: 0.85,
  cockpit_auto_context: true,
  cockpit_restore_cursor: true,
  cockpit_keybinds: {
    power: 'U',
    engines: 'I',
    gear: 'N',
    atc: 'Alt+N',
    coupled: 'C',
    vtol: 'K',
    lights: 'L',
    doors: 'Alt+K',
    lock_doors: 'Alt+L',
    master_mode: 'B',
    cruise: 'Alt+C',
    self_destruct: 'Backspace',
    pwr_weapons: 'F5',
    pwr_engines: 'F6',
    pwr_shields: 'F7',
    pwr_reset: 'F8',
    decoy: 'H',
    noise: 'J',
    lock_target: 'T',
    cycle_hostile: '5',
    missile_spacing: 'G',
    scan_ping: 'Tab',
    mining_mode: 'M',
    mining_mod_1: 'Alt+1',
    mining_mod_2: 'Alt+2',
    mining_mod_3: 'Alt+3',
    jettison: 'Alt+J',
    eject: 'Alt+Y',
  },
};

export function isTauriRuntime(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

export async function bridgeGetConfig(): Promise<OverlayConfig> {
  if (isTauriRuntime()) {
    const { invoke } = await import('@tauri-apps/api/core');
    return invoke<OverlayConfig>('get_config');
  }
  try {
    const raw = localStorage.getItem('ancalagon_overlay_cfg');
    return raw ? { ...DEFAULT_CONFIG, ...JSON.parse(raw) } : DEFAULT_CONFIG;
  } catch {
    return DEFAULT_CONFIG;
  }
}

export async function bridgeUpdateConfig(next: OverlayConfig): Promise<OverlayConfig> {
  if (isTauriRuntime()) {
    const { invoke } = await import('@tauri-apps/api/core');
    return invoke<OverlayConfig>('update_config', { next });
  }
  localStorage.setItem('ancalagon_overlay_cfg', JSON.stringify(next));
  return next;
}

export async function bridgeSetInteractive(interactive: boolean): Promise<boolean> {
  if (isTauriRuntime()) {
    const { invoke } = await import('@tauri-apps/api/core');
    return invoke<boolean>('set_interactive_mode', { interactive });
  }
  return interactive;
}

export async function bridgeKvGet<T>(key: string): Promise<T | null> {
  try {
    if (isTauriRuntime()) {
      const { invoke } = await import('@tauri-apps/api/core');
      const raw = await invoke<string | null>('db_kv_get', { key });
      return raw ? (JSON.parse(raw) as T) : null;
    }
    const raw = localStorage.getItem(`ancalagon_kv_${key}`);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

export async function bridgeKvSet(key: string, value: unknown): Promise<void> {
  const serialized = JSON.stringify(value);
  try {
    if (isTauriRuntime()) {
      const { invoke } = await import('@tauri-apps/api/core');
      await invoke('db_kv_set', { key, value: serialized });
      return;
    }
    localStorage.setItem(`ancalagon_kv_${key}`, serialized);
  } catch {
    // Ignorar cuota en navegador
  }
}

export async function bridgeGetSessions(): Promise<SessionRecord[]> {
  if (isTauriRuntime()) {
    const { invoke } = await import('@tauri-apps/api/core');
    return invoke<SessionRecord[]>('get_session_history');
  }
  return [];
}

export async function bridgeRecordSessionTick(payload: {
  shipName?: string;
  location?: string;
  shard?: string;
  uecBalance?: number | null;
  addSeconds: number;
  addDissolutions: number;
}): Promise<void> {
  if (!isTauriRuntime()) return;
  const { invoke } = await import('@tauri-apps/api/core');
  await invoke('record_session_progress', {
    shipName: payload.shipName || null,
    location: payload.location || null,
    shard: payload.shard || null,
    uecBalance: payload.uecBalance ?? null,
    addSeconds: payload.addSeconds,
    addDissolutions: payload.addDissolutions,
  });
}

export async function bridgeOpenExternal(url: string): Promise<void> {
  if (isTauriRuntime()) {
    const { openUrl } = await import('@tauri-apps/plugin-opener');
    await openUrl(url);
    return;
  }
  window.open(url, '_blank', 'noopener,noreferrer');
}

export async function bridgeTestVoice(
  eventId: string,
  packOverride?: string,
  fallbackText?: string,
): Promise<boolean> {
  if (isTauriRuntime()) {
    const { invoke } = await import('@tauri-apps/api/core');
    const played = await invoke<boolean>('test_cabin_voice', {
      eventId,
      packOverride: packOverride ?? null,
    });
    if (played) return true;
  }

  if (typeof window !== 'undefined' && 'speechSynthesis' in window && fallbackText) {
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(fallbackText);
    utter.lang = 'en-US';
    utter.rate = 0.96;
    utter.pitch = 0.88;
    window.speechSynthesis.speak(utter);
    return true;
  }
  return false;
}

export async function bridgeScanMiningRs(roi?: RoiRect): Promise<RsScanResult> {
  if (isTauriRuntime()) {
    const { invoke } = await import('@tauri-apps/api/core');
    return invoke<RsScanResult>('scan_mining_rs', { roi: roi ?? null });
  }
  return { raw_text: '', numbers: [], best_rs: null };
}

export async function bridgeEmitPartyHudState(payload: PartyHudState): Promise<void> {
  if (isTauriRuntime()) {
    const { invoke } = await import('@tauri-apps/api/core');
    await invoke('emit_party_hud_state', { payload });
  }
}

export async function bridgeEmitNavHudState(payload: NavHudState): Promise<void> {
  if (isTauriRuntime()) {
    const { invoke } = await import('@tauri-apps/api/core');
    await invoke('emit_nav_hud_state', { payload });
  }
}

export async function bridgeFocusDockWindow(): Promise<void> {
  if (isTauriRuntime()) {
    const { invoke } = await import('@tauri-apps/api/core');
    await invoke('focus_dock_window');
  }
}

export async function bridgeReturnFocusToGame(): Promise<void> {
  if (isTauriRuntime()) {
    const { invoke } = await import('@tauri-apps/api/core');
    await invoke('return_focus_to_game');
  }
}

export async function bridgeListCockpitMonitors(): Promise<MonitorInfo[]> {
  if (isTauriRuntime()) {
    const { invoke } = await import('@tauri-apps/api/core');
    return invoke<MonitorInfo[]>('list_cockpit_monitors');
  }
  return [];
}

export async function bridgeSyncCockpit(): Promise<boolean> {
  if (isTauriRuntime()) {
    const { invoke } = await import('@tauri-apps/api/core');
    return invoke<boolean>('sync_cockpit');
  }
  return false;
}

export async function bridgeCloseCockpit(): Promise<OverlayConfig | null> {
  if (isTauriRuntime()) {
    const { invoke } = await import('@tauri-apps/api/core');
    return invoke<OverlayConfig>('close_cockpit');
  }
  return null;
}

export async function bridgeTriggerCockpitAction(
  actionId: string,
  holdMs?: number,
): Promise<string> {
  if (isTauriRuntime()) {
    const { invoke } = await import('@tauri-apps/api/core');
    return invoke<string>('trigger_cockpit_action', { actionId, holdMs: holdMs ?? null });
  }
  return '';
}

export async function bridgeImportActionmaps(): Promise<OverlayConfig> {
  if (isTauriRuntime()) {
    const { invoke } = await import('@tauri-apps/api/core');
    return invoke<OverlayConfig>('import_actionmaps_keybinds');
  }
  throw new Error('La importación de actionmaps.xml requiere ejecutar el Overlay en Windows.');
}

export async function bridgeSubmitShowLocation(text: string): Promise<LocationFix> {
  if (isTauriRuntime()) {
    const { invoke } = await import('@tauri-apps/api/core');
    return invoke<LocationFix>('submit_showlocation', { text });
  }
  throw new Error('La decodificación nativa de /showlocation requiere ejecutar el Overlay en Tauri.');
}

export async function bridgeGetLastLocationFix(): Promise<LocationFix | null> {
  if (isTauriRuntime()) {
    const { invoke } = await import('@tauri-apps/api/core');
    return invoke<LocationFix | null>('get_last_location_fix');
  }
  return null;
}

export async function bridgeGetLocationHistory(): Promise<LocationFix[]> {
  if (isTauriRuntime()) {
    const { invoke } = await import('@tauri-apps/api/core');
    return invoke<LocationFix[]>('get_location_history');
  }
  return [];
}

export async function bridgeGetPoiCatalog(): Promise<CatalogPoi[]> {
  if (isTauriRuntime()) {
    const { invoke } = await import('@tauri-apps/api/core');
    return invoke<CatalogPoi[]>('get_poi_catalog');
  }
  return [];
}

export async function bridgeGetDiscoveredPois(): Promise<CatalogPoi[]> {
  if (isTauriRuntime()) {
    const { invoke } = await import('@tauri-apps/api/core');
    return invoke<CatalogPoi[]>('get_discovered_pois');
  }
  return [];
}

export async function bridgeGetGameLogState(): Promise<GameLogState | null> {
  if (isTauriRuntime()) {
    const { invoke } = await import('@tauri-apps/api/core');
    return invoke<GameLogState>('get_gamelog_state');
  }
  return null;
}

export async function bridgeGetCustomPoisPath(): Promise<string> {
  if (isTauriRuntime()) {
    const { invoke } = await import('@tauri-apps/api/core');
    return invoke<string>('get_custom_pois_path');
  }
  return '%APPDATA%\\AncalagonOverlay\\pois.json';
}

export async function bridgeImportScunpackedStarmap(rawJson: string): Promise<number> {
  if (isTauriRuntime()) {
    const { invoke } = await import('@tauri-apps/api/core');
    return invoke<number>('import_scunpacked_starmap', { rawJson });
  }
  return 0;
}

export async function bridgeGetTargetSolar(
  bodyName: string,
  latDeg: number,
  lonDeg: number,
  altM = 0,
): Promise<SolarInfo> {
  if (isTauriRuntime()) {
    const { invoke } = await import('@tauri-apps/api/core');
    return invoke<SolarInfo>('get_target_solar', {
      bodyName,
      latDeg,
      lonDeg,
      altM,
    });
  }
  return {
    known: false,
    is_day: true,
    polar: null,
    elev_deg: 0,
    sunrise_in_s: null,
    sunset_in_s: null,
    day_length_s: null,
    summary: 'Ciclo solar no disponible',
  };
}

export async function bridgeScanPoiScreen(
  extraPois: CatalogPoi[],
  currentBodyHint?: string | null,
): Promise<PoiOcrScanResult> {
  if (isTauriRuntime()) {
    const { invoke } = await import('@tauri-apps/api/core');
    return invoke<PoiOcrScanResult>('scan_poi_from_screen', {
      extraPois,
      currentBodyHint: currentBodyHint || null,
    });
  }
  return { raw_text: '', matches: [] };
}

export async function subscribeTauriEvents(handlers: {
  onInteractive: (val: boolean) => void;
  onTelemetry: (snap: TelemetrySnapshot) => void;
  onGameLog: (state: GameLogState) => void;
  onCabinEvent: (eventId: string) => void;
  onConfigUpdated: (cfg: OverlayConfig) => void;
  onSwitchTab?: (tab: string) => void;
  onPartyHudState?: (state: PartyHudState) => void;
  onNavHudState?: (state: NavHudState) => void;
  onLocationFix?: (fix: LocationFix) => void;
  onPoiDiscovered?: (poi: CatalogPoi) => void;
  onTriggerOcrPoi?: () => void;
}): Promise<() => void> {
  if (!isTauriRuntime()) {
    return () => {};
  }
  const { listen } = await import('@tauri-apps/api/event');
  const unsubs = await Promise.all([
    listen<boolean>('overlay:interactive', (e) => handlers.onInteractive(e.payload)),
    listen<TelemetrySnapshot>('telemetry:frame', (e) => handlers.onTelemetry(e.payload)),
    listen<GameLogState>('gamelog:state', (e) => handlers.onGameLog(e.payload)),
    listen<string>('cabin:event', (e) => handlers.onCabinEvent(e.payload)),
    listen<OverlayConfig>('config:updated', (e) => handlers.onConfigUpdated(e.payload)),
    listen<string>('overlay:switch_tab', (e) => handlers.onSwitchTab?.(e.payload)),
    listen<PartyHudState>('party:hud_state', (e) => handlers.onPartyHudState?.(e.payload)),
    listen<NavHudState>('nav:hud_state', (e) => handlers.onNavHudState?.(e.payload)),
    listen<LocationFix>('location:fix', (e) => handlers.onLocationFix?.(e.payload)),
    listen<CatalogPoi>('poi:discovered', (e) => handlers.onPoiDiscovered?.(e.payload)),
    listen<boolean>('overlay:trigger_ocr_poi', () => handlers.onTriggerOcrPoi?.()),
  ]);
  return () => {
    for (const u of unsubs) u();
  };
}
