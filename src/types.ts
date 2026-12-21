export type VoicePackId = 'masculina' | 'femenina';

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
}

export interface TelemetrySnapshot {
  connected: boolean;
  ship_name: string;
  manufacturer: string;
  speed: number;
  altitude: number;
  heading: number;
  hydrogen_fuel: number;
  quantum_fuel: number;
  shield_pct: number;
  power_on: boolean;
  engines_on: boolean;
  gear_down: boolean;
  is_landed: boolean;
  coupled: boolean;
  lights_on: boolean;
  in_combat: boolean;
  pilot_seated: boolean;
  health_pct: number;
  oxygen_pct: number;
  last_error: string;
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

export interface CatalogSearchItem {
  id: string;
  category: CatalogCategory;
  name: string;
  subtitle: string;
  meta: string;
}

export interface GrimoireCatalogCache {
  version: string;
  synced_at: string;
  items: CatalogSearchItem[];
  counts: Record<CatalogCategory, number>;
}
