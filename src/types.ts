export type VoicePackId = 'eva' | 'eva_es';

export interface RoiRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface RsScanResult {
  raw_text: string;
  numbers: number[];
  best_rs: number | null;
}

export type ScLaunchChannel = 'live' | 'ptu' | 'both';

export interface OverlayConfig {
  grimoire_url: string;
  voice_pack: VoicePackId;
  voice_enabled: boolean;
  master_volume: number;
  disabled_events: string[];
  overlay_opacity: number;
  combat_auto_fade: boolean;
  ghost_hud_visible: boolean;
  telemetry_endpoint: string;
  telemetry_key: string;
  sc_folder: string;
  streamer_opsec_mode: boolean;
  grimoire_token: string;
  pyam_offset_secs: number;
  mining_roi: RoiRect;
  party_room: string;
  party_callsign: string;
  party_role: string;
  auto_start_with_sc: boolean;
  auto_start_channel: ScLaunchChannel;
  hotkey_toggle_overlay: string;
  hotkey_ghost_mode: string;
  hotkey_ocr_poi: string;
  cockpit_enabled: boolean;
  cockpit_preview_mode: boolean;
  cockpit_monitor_name: string;
  cockpit_brightness: number;
  cockpit_auto_context: boolean;
  cockpit_restore_cursor: boolean;
  cockpit_keybinds: Record<string, string>;
}

export interface MonitorInfo {
  id: string;
  name: string;
  width: number;
  height: number;
  x: number;
  y: number;
  scale_factor: number;
  is_primary: boolean;
  is_bar_display: boolean;
}

export type GpwsWarning = 'none' | 'too_low' | 'sink_rate' | 'pull_up';

export interface TelemetrySnapshot {
  connected: boolean;
  ship_name: string;
  manufacturer: string;
  vehicle_type?: 'spaceship' | 'ground' | 'gravlev' | 'boat' | 'unknown';
  speed: number;
  altitude: number;
  radar_altitude: number | null;
  vertical_speed: number;
  heading: number;
  gpws_warning: GpwsWarning;
  hydrogen_fuel: number;
  quantum_fuel: number;
  shield_pct: number;
  power_on: boolean;
  engines_on: boolean;
  weapons_on?: boolean;
  shields_on?: boolean;
  gear_down: boolean;
  is_landed: boolean;
  coupled: boolean;
  esp_enabled?: boolean;
  gimbals_locked?: boolean;
  weapons_count?: number;
  weapons_powered_count?: number;
  lights_on: boolean;
  in_combat: boolean;
  in_quantum?: boolean;
  pilot_seated: boolean;
  health_pct: number;
  oxygen_pct: number;
  heart_rate?: number;
  hunger_pct?: number;
  thirst_pct?: number;
  body_temp_c?: number;
  external_temp_c?: number;
  radiation_rate?: number;
  breathable_atmosphere?: boolean;
  uec_balance?: number | null;
  missile_alert?: 'none' | 'lock' | 'incoming';
  under_fire?: boolean;
  proximity_warn?: boolean;
  decoy_count?: number | null;
  noise_count?: number | null;
  last_error: string;
}

export interface SolarInfo {
  known: boolean;
  is_day: boolean;
  polar: 'day' | 'night' | null;
  elev_deg: number;
  sunrise_in_s: number | null;
  sunset_in_s: number | null;
  day_length_s: number | null;
  summary: string;
}

export interface LocationFix {
  timestamp_ms: number;
  source: 'clipboard' | 'manual' | string;
  raw_text: string;
  raw: { x: number; y: number; z: number };
  in_space: boolean;
  system: string;
  body_code: string;
  body_name: string;
  body_type: string;
  lat_deg: number;
  lon_deg: number;
  alt_m: number;
  distance_km: number;
  scar: string;
  om_km: number | null;
  sun: SolarInfo;
}

export interface GameLogState {
  log_found: boolean;
  log_path: string;
  shard: string;
  location: string;
  in_armistice: boolean;
  in_monitored_space: boolean;
  last_event: string;
}

export type CatalogCategory = 'ships' | 'missions' | 'blueprints' | 'resources' | 'weapons' | 'components';

export interface CatalogPart {
  label: string;
  amount: number;
}

export interface CatalogPrice {
  terminal: string;
  price_buy: number;
}

export interface CatalogFiltersMeta {
  // Mandatos
  faction?: string;
  system?: string;
  missionType?: string;
  guild?: string;
  // Arcas
  manufacturer?: string;
  // Tecnomilagros
  objectType?: string;
  // Ofrendas
  miningType?: string;
  systems?: string[];
  rsBase?: number;
  // Armas
  size?: string;
  weaponKind?: string;
  damageKind?: string;
  // Módulos
  grade?: string;
  componentType?: string;
  componentClass?: string;
}

export interface CatalogSearchItem {
  id: string;
  raw_id: string;
  category: CatalogCategory;
  name: string;
  subtitle: string;
  meta: string;
  description?: string;
  stats?: Array<{ label: string; value: string }>;
  parts?: CatalogPart[];
  locations?: string[];
  prices?: CatalogPrice[];
  filters?: CatalogFiltersMeta;
}

export interface GrimoireCatalogCache {
  version: string;
  synced_at: string;
  items: CatalogSearchItem[];
  counts: Record<CatalogCategory, number>;
}

export interface AltarEntry {
  id: string;
  name: string;
  quantity: number;
  parts: CatalogPart[];
}

export interface AltarState {
  entries: AltarEntry[];
  collected: Record<string, number>; // material label lowercase -> cantidad recolectada
}

export interface BrotherSummary {
  id: string;
  display_name: string;
  cargo?: string;
  role?: string;
  rank?: { name?: string; color?: string };
}

export interface SessionRecord {
  id: number;
  started_at: string;
  last_updated: string;
  ship_name: string;
  location: string;
  shard: string;
  flight_seconds: number;
  dissolutions: number;
  uec_delta: number;
}

export interface CommodityQuote {
  commodity_name: string;
  terminal_name: string;
  star_system_name?: string;
  planet_name?: string;
  price_buy: number;
  price_sell: number;
  scu_buy?: number;
  scu_sell?: number;
  is_auto_load?: number | boolean;
}

export interface TradeRoute {
  commodity: string;
  buyTerminal: string;
  buySystem: string;
  sellTerminal: string;
  sellSystem: string;
  buyPrice: number;
  sellPrice: number;
  profitPerScu: number;
  scuToCarry: number;
  investment: number;
  netProfit: number;
  marginPct: number;
  buyAutoLoad: boolean;
  sellAutoLoad: boolean;
}

export type PartyMemberStatus = 'ok' | 'herido' | 'critico' | 'disuelto';

export interface PartyMemberFix {
  system: string;
  body_name: string;
  lat_deg: number;
  lon_deg: number;
  alt_m: number;
  scar: string;
  om_km?: number | null;
  in_space: boolean;
}

export interface PartyMemberState {
  id: string;
  name: string;
  role: string;
  ship_name: string;
  location: string;
  shard: string;
  health_pct: number;
  shield_pct: number;
  oxygen_pct: number;
  in_combat: boolean;
  status: PartyMemberStatus;
  rescue_beacon: boolean;
  beacon_note?: string;
  fix?: PartyMemberFix;
  updated_at: number;
}

export type SquadWaypointKind = 'rally' | 'extraction' | 'mining' | 'target';

export interface SquadWaypoint {
  id: string;
  label: string;
  system: string;
  body_name: string;
  lat_deg: number;
  lon_deg: number;
  alt_m: number;
  scar: string;
  om_km?: number | null;
  kind: SquadWaypointKind;
  created_by: string;
  source: 'overlay' | 'web';
  created_at: number;
}

export interface PartyRoomSummary {
  code: string;
  count: number;
  has_alert: boolean;
}

export interface PartyHudState {
  connected: boolean;
  room: string;
  count: number;
  critical_count: number;
  alert_text: string | null;
}

export type NavMode = 'great_circle' | 'rhumb';

export interface NavTarget {
  label: string;
  bodyName: string;
  system: string;
  latDeg: number;
  lonDeg: number;
  altM: number;
  scar: string;
  omKm?: number | null;
}

export interface SavedPoi extends NavTarget {
  id: string;
  createdAt: number;
}

export interface CatalogPoi {
  id: string;
  name: string;
  body_name: string;
  system: string;
  category: string;
  lat_deg: number;
  lon_deg: number;
  alt_m: number;
  scar: string;
  om_km?: number | null;
  source: 'builtin' | 'custom' | 'gamelog' | 'saved' | string;
}

export interface PoiOcrMatch {
  poi: CatalogPoi;
  score: number;
}

export interface PoiOcrScanResult {
  raw_text: string;
  matches: PoiOcrMatch[];
}

export interface RouteSolution {
  mode: NavMode;
  bearingDeg: number;
  distanceM: number;
  etaSeconds: number | null;
  arrived: boolean;
  gcBearingDeg: number;
  rhumbBearingDeg: number;
}

export interface OmDistance {
  id: string;
  distanceKm: number;
}

export interface OmApproachGuide {
  nearestOm: string;
  distanceFromOmKm: number;
  headingFromOmDeg: number;
  descentStartKm: number;
  summary: string;
}

export interface NavHudState {
  active: boolean;
  target_label: string;
  target_bearing: number;
  distance_m: number;
  eta_seconds: number | null;
  arrived: boolean;
  stale_qt: boolean;
  drift_m: number;
  mode: NavMode;
}

export interface RefineryJob {
  id: string;
  station: string;
  mineral: string;
  scu: number;
  method: string;
  duration_mins: number;
  started_at: number;
  finishes_at: number;
  is_fleet_offering: boolean;
  collected: boolean;
  owner_id?: string;
  owner_name?: string;
}

export type ShardThreatKind = 'pirates' | 'interdiction' | 'camped' | 'pvp';

export interface ShardThreat {
  id: string;
  shard: string;
  system: string;
  location_label: string;
  lat_deg?: number | null;
  lon_deg?: number | null;
  kind: ShardThreatKind;
  note: string;
  reported_by: string;
  room_code?: string;
  created_at: number;
  expires_at: number;
}
