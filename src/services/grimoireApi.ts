import type {
  AltarEntry,
  BrotherSummary,
  CatalogCategory,
  CatalogPrice,
  CatalogSearchItem,
  GrimoireCatalogCache,
} from '../types';
import { bridgeKvGet, bridgeKvSet } from './bridge';

const CATALOG_KV_KEY = 'grimoire_catalog_v3';

function decodeHtml(str: unknown): string {
  return String(str || '')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .trim();
}

function classifyMissionGuild(faction: string, missionType: string, illegal: boolean): string {
  const f = faction.toLowerCase();
  const t = missionType.toLowerCase();
  if (f.includes('bounty') || t.includes('bounty')) {
    return 'Cazarrecompensas';
  }
  if (
    f.includes('transport') ||
    f.includes('covalex') ||
    f.includes('red wind') ||
    f.includes('ling') ||
    f.includes('courier') ||
    t.includes('hauling') ||
    t.includes('delivery') ||
    t.includes('courier')
  ) {
    return 'Transporte y Carga';
  }
  if (
    f.includes('headhunter') ||
    f.includes('nine tails') ||
    f.includes('vaughn') ||
    f.includes('xenothreat') ||
    f.includes('dead saints') ||
    f.includes('bit zeros') ||
    f.includes('rough') ||
    illegal
  ) {
    return 'Sindicatos / Forajidos';
  }
  if (
    f.includes('mercenary') ||
    f.includes('eckhart') ||
    f.includes('foxwell') ||
    f.includes('intersec') ||
    f.includes('security') ||
    f.includes('defense') ||
    f.includes('northrock') ||
    f.includes('blackjack') ||
    f.includes('protection') ||
    t.includes('mercenary') ||
    t.includes('pvp')
  ) {
    return 'Mercenarios / Seguridad';
  }
  if (t.includes('mining') || t.includes('salvage') || t.includes('collection')) {
    return 'Industrial (Minería / Salv.)';
  }
  if (
    f.includes('prosperity') ||
    f.includes('highpoint') ||
    f.includes('cornerstone') ||
    f.includes('adagio') ||
    f.includes('hockrow')
  ) {
    return 'Gremios Civiles';
  }
  return 'Independiente';
}

function classifyBlueprintType(rawType: unknown, rawTag: unknown, rawName: unknown): string {
  const t = String(rawType || '').toLowerCase().trim();
  const tag = String(rawTag || '').toLowerCase();
  const name = String(rawName || '').toLowerCase();

  if (t === 'weapons') {
    const isVehicle =
      /_s[1-9]\b/.test(tag) ||
      tag.includes('cannon') ||
      tag.includes('gatling') ||
      tag.includes('repeater') ||
      tag.includes('scattergun') ||
      tag.includes('massdriver') ||
      tag.includes('tachyon') ||
      tag.includes('turret') ||
      tag.includes('vehicle') ||
      name.includes('cannon') ||
      name.includes('gatling') ||
      name.includes('repeater');
    return isVehicle ? 'Arma Vehículo' : 'Arma FPS';
  }

  const map: Record<string, string> = {
    armour: 'Armadura',
    ammo: 'Munición',
    attachments: 'Accesorios FPS',
    cooler: 'Refrigeración',
    mininglaser: 'Cabeza Minería',
    miningmodule: 'Módulo Minería',
    orepod: 'Contenedor Mineral',
    powerplant: 'Planta de Poder',
    quantumdrive: 'Motor Cuántico',
    radar: 'Radar',
    refuelling: 'Repostaje',
    salvage: 'Salvamento',
    shield: 'Escudo',
    tractorbeam: 'Rayo Tractor',
    utility: 'Utilidad',
  };
  if (t && map[t]) return map[t];

  if (tag.includes('collectormaterial') || tag.includes('carryable')) return 'Material / Reliquia';
  if (tag.includes('armour') || tag.includes('armor')) return 'Armadura';
  return 'Otro';
}

function classifyMiningType(rawType: unknown): string {
  const t = String(rawType || '').toLowerCase().trim();
  if (t === 'ship') return 'Minería Nave';
  if (t === 'fps') return 'Minería a Pie';
  if (t === 'harvest') return 'Recolección';
  return 'Minería Nave';
}

function classifyWeaponKind(rawType: unknown): string {
  const t = String(rawType || '').toLowerCase();
  if (t.includes('repeater')) return 'Repetidor';
  if (t.includes('gatling')) return 'Gatling';
  if (t.includes('scattergun')) return 'Escopeta';
  if (t.includes('beam')) return 'Rayo';
  if (t.includes('mass driver') || t.includes('cannon')) return 'Cañón';
  if (t.includes('turret')) return 'Torreta';
  return 'Otro';
}

function classifyDamageKind(rawType: unknown): string {
  const t = String(rawType || '').toLowerCase();
  if (t.includes('distortion')) return 'Distorsión';
  if (t.includes('ballistic') || t.includes('mass driver')) return 'Balística';
  if (t.includes('laser') || t.includes('tachyon') || t.includes('neutron') || t.includes('plasma')) {
    return 'Láser';
  }
  return 'Otro';
}

function translateComponentType(rawType: unknown): string {
  const t = String(rawType || '').toLowerCase().trim();
  if (t === 'shield') return 'Escudo';
  if (t === 'cooler') return 'Refrigeración';
  if (t === 'power plant') return 'Planta de Poder';
  if (t === 'quantum drive') return 'Motor Cuántico';
  return decodeHtml(rawType) || 'Módulo';
}

function translateComponentClass(rawClass: unknown): string {
  const c = String(rawClass || '').toLowerCase().trim();
  if (c === 'military') return 'Militar';
  if (c === 'industrial') return 'Industrial';
  if (c === 'civilian') return 'Civil';
  if (c === 'stealth') return 'Sigilo';
  if (c === 'competition') return 'Competición';
  return decodeHtml(rawClass) || 'Estándar';
}

function mapUexPrices(raw: unknown): CatalogPrice[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((p) => p && Number(p.price_buy) > 0)
    .slice(0, 8)
    .map((p) => ({
      terminal: String(p.terminal_name || p.starmap_location?.name || 'Terminal UEX'),
      price_buy: Number(p.price_buy) || 0,
    }));
}

export async function readCachedCatalog(): Promise<GrimoireCatalogCache | null> {
  return bridgeKvGet<GrimoireCatalogCache>(CATALOG_KV_KEY);
}

export async function syncGrimoireCatalog(
  baseUrl: string,
  force = false,
): Promise<GrimoireCatalogCache> {
  const cleanBase = baseUrl.replace(/\/+$/, '');
  const versionRes = await fetch(`${cleanBase}/api/version`);
  const versionJson = (await versionRes.json()) as { version?: string };
  const remoteVersion = versionJson.version || 'unknown';

  const existing = await readCachedCatalog();
  if (!force && existing && existing.version === remoteVersion && existing.items.length > 0) {
    return existing;
  }

  const [ships, missions, blueprints, resources, weapons, components] = await Promise.all([
    fetch(`${cleanBase}/api/ships`).then((r) => r.json()).catch(() => []),
    fetch(`${cleanBase}/api/missions`).then((r) => r.json()).catch(() => []),
    fetch(`${cleanBase}/api/blueprints`).then((r) => r.json()).catch(() => []),
    fetch(`${cleanBase}/api/resources`).then((r) => r.json()).catch(() => []),
    fetch(`${cleanBase}/api/weapons`).then((r) => r.json()).catch(() => []),
    fetch(`${cleanBase}/api/components`).then((r) => r.json()).catch(() => []),
  ]);

  const items: CatalogSearchItem[] = [];

  for (const s of Array.isArray(ships) ? ships : []) {
    const prices = mapUexPrices(s.uex_prices);
    const manufacturer = decodeHtml(s.manufacturer) || 'Desconocido';
    const minPrice =
      prices.length > 0
        ? `${Math.min(...prices.map((p) => p.price_buy)).toLocaleString('es-ES')} aUEC`
        : 'No comprable in-game';
    items.push({
      id: `ship-${s.id || s.name}`,
      raw_id: String(s.id || s.name),
      category: 'ships',
      name: decodeHtml(s.name) || 'Arca',
      subtitle: `${manufacturer} · ${s.cargo_capacity || 0} SCU`,
      meta: minPrice,
      description: typeof s.description === 'string' ? s.description : '',
      stats: [
        { label: 'Fabricante', value: manufacturer },
        { label: 'Carga', value: `${s.cargo_capacity || 0} SCU` },
        { label: 'Velocidad', value: `${s.speed?.scm || 0} / ${s.speed?.max || 0} m/s` },
        { label: 'Armamento', value: String(s.component_sizes?.weapon || '?') },
        { label: 'Escudos', value: String(s.component_sizes?.shield || '?') },
      ],
      prices,
      filters: {
        manufacturer,
      },
    });
  }

  for (const m of Array.isArray(missions) ? missions : []) {
    const faction = decodeHtml(m.faction) || 'Independiente';
    const system = decodeHtml(m.system) || 'Desconocido';
    const missionType = decodeHtml(m.mission_type) || 'Contrato';
    const guild = classifyMissionGuild(faction, missionType, Boolean(m.illegal));
    items.push({
      id: `mission-${m.id || m.name}`,
      raw_id: String(m.id || m.name),
      category: 'missions',
      name: decodeHtml(m.name) || 'Mandato',
      subtitle: `${system} · ${faction} · ${missionType}`,
      meta: m.credits ? `${Number(m.credits).toLocaleString('es-ES')} aUEC` : missionType,
      description: typeof m.overview === 'string' ? m.overview : '',
      stats: [
        { label: 'Sistema', value: system },
        { label: 'Facción', value: faction },
        { label: 'Gremio', value: guild },
        { label: 'Tipo', value: missionType },
        { label: 'Recompensa', value: m.credits ? `${Number(m.credits).toLocaleString('es-ES')} aUEC` : 'Variable' },
        { label: 'Reputación', value: decodeHtml(m.reputation_required) || 'Neutral' },
      ],
      filters: {
        faction,
        system,
        missionType,
        guild,
      },
    });
  }

  for (const b of Array.isArray(blueprints) ? blueprints : []) {
    const parts = Array.isArray(b.parts)
      ? b.parts
          .filter((p: any) => p && p.label)
          .map((p: any) => ({ label: String(p.label), amount: Number(p.amount) || 1 }))
      : [];
    const objectType = classifyBlueprintType(b.type, b.tag, b.name);
    items.push({
      id: `bp-${b.id || b.name}`,
      raw_id: String(b.id || b.name),
      category: 'blueprints',
      name: decodeHtml(b.name) || 'Tecnomilagro',
      subtitle: `${objectType} · ${parts.length} ofrendas`,
      meta: b.tag ? String(b.tag).replace(/^BP_CRAFT_/, '') : 'Forja',
      description: typeof b.description_lore === 'string' ? b.description_lore : '',
      parts,
      stats: [
        { label: 'Tipo de Objeto', value: objectType },
        { label: 'Etiqueta', value: String(b.tag || 'Forja') },
        { label: 'Ofrendas', value: String(parts.length) },
      ],
      filters: {
        objectType,
      },
    });
  }

  for (const r of Array.isArray(resources) ? resources : []) {
    const locs = Array.isArray(r.locations)
      ? r.locations.map((l: unknown) => decodeHtml(l)).filter(Boolean)
      : [];
    const miningType = classifyMiningType(r.type);
    const systemSet = new Set<string>();
    const rawParent = decodeHtml(r.parent);
    if (rawParent) {
      for (const part of rawParent.split('/')) {
        const clean = part.trim();
        if (clean) systemSet.add(clean);
      }
    }
    for (const loc of locs) {
      const prefix = loc.split(':')[0]?.trim();
      if (prefix && ['Stanton', 'Pyro', 'Nyx'].includes(prefix)) {
        systemSet.add(prefix);
      }
    }
    const systems = Array.from(systemSet);
    const rsBaseNum = Number(r.baseEmission);
    const rsBase = Number.isFinite(rsBaseNum) && rsBaseNum > 0 ? rsBaseNum : undefined;

    items.push({
      id: `res-${r.id || r.name}`,
      raw_id: String(r.id || r.name),
      category: 'resources',
      name: decodeHtml(r.name) || 'Ofrenda',
      subtitle: `${systems.join(' / ') || 'Stanton'} · ${miningType}`,
      meta: `${decodeHtml(r.rarity) || 'Common'} · Firma ${rsBase ?? '?'}`,
      stats: [
        { label: 'Rareza', value: decodeHtml(r.rarity) || 'Common' },
        { label: 'Firma RS Base', value: rsBase ? String(rsBase) : '?' },
        { label: 'Modalidad', value: miningType },
        { label: 'Sistemas', value: systems.join(', ') || 'Stanton' },
      ],
      locations: locs,
      filters: {
        miningType,
        systems,
        rsBase,
      },
    });
  }

  for (const w of Array.isArray(weapons) ? weapons : []) {
    const prices = mapUexPrices(w.uex_prices);
    const sizeLabel = w.size ? `S${w.size}` : 'S?';
    const weaponKind = classifyWeaponKind(w.type);
    const damageKind = classifyDamageKind(w.type);
    items.push({
      id: `wpn-${w.id || w.name}`,
      raw_id: String(w.id || w.name),
      category: 'weapons',
      name: decodeHtml(w.name) || 'Armamento',
      subtitle: `${sizeLabel} · ${weaponKind} · ${damageKind}`,
      meta: w.dps ? `${Math.round(Number(w.dps))} DPS` : 'Armamento',
      stats: [
        { label: 'Tamaño', value: sizeLabel },
        { label: 'Tipo', value: weaponKind },
        { label: 'Daño', value: damageKind },
        { label: 'DPS', value: w.dps ? `${Math.round(Number(w.dps))}` : 'N/D' },
        { label: 'Alcance', value: w.range ? `${Math.round(Number(w.range))} m` : 'N/D' },
      ],
      prices,
      filters: {
        size: sizeLabel,
        weaponKind,
        damageKind,
      },
    });
  }

  for (const c of Array.isArray(components) ? components : []) {
    const prices = mapUexPrices(c.uex_prices);
    const sizeLabel = c.size ? `S${c.size}` : 'S?';
    const grade = decodeHtml(c.grade).toUpperCase() || '?';
    const componentType = translateComponentType(c.type);
    const componentClass = translateComponentClass(c.class);
    const manufacturer = decodeHtml(c.manufacturer) || 'Desconocido';
    items.push({
      id: `cmp-${c.id || c.name}`,
      raw_id: String(c.id || c.name),
      category: 'components',
      name: decodeHtml(c.name) || 'Módulo',
      subtitle: `${sizeLabel} · ${componentType} · ${componentClass}`,
      meta: `Grado ${grade}`,
      stats: [
        { label: 'Tamaño', value: sizeLabel },
        { label: 'Tipo', value: componentType },
        { label: 'Grado', value: grade },
        { label: 'Clase', value: componentClass },
        { label: 'Fabricante', value: manufacturer },
      ],
      prices,
      filters: {
        grade,
        componentType,
        componentClass,
        size: sizeLabel,
      },
    });
  }

  const counts: Record<CatalogCategory, number> = {
    ships: Array.isArray(ships) ? ships.length : 0,
    missions: Array.isArray(missions) ? missions.length : 0,
    blueprints: Array.isArray(blueprints) ? blueprints.length : 0,
    resources: Array.isArray(resources) ? resources.length : 0,
    weapons: Array.isArray(weapons) ? weapons.length : 0,
    components: Array.isArray(components) ? components.length : 0,
  };

  const payload: GrimoireCatalogCache = {
    version: remoteVersion,
    synced_at: new Date().toISOString(),
    items,
    counts,
  };

  await bridgeKvSet(CATALOG_KV_KEY, payload);
  return payload;
}

export async function fetchGrimoireProfile(
  baseUrl: string,
  token: string,
): Promise<BrotherSummary | null> {
  if (!token.trim()) return null;
  const cleanBase = baseUrl.replace(/\/+$/, '');
  const res = await fetch(`${cleanBase}/api/auth/me`, {
    headers: { Authorization: `Bearer ${token.trim()}` },
  });
  if (!res.ok) return null;
  const data = (await res.json()) as { user?: BrotherSummary } | BrotherSummary;
  const user = 'user' in data && data.user ? data.user : (data as BrotherSummary);
  return user && user.id ? user : null;
}

export async function syncRemoteAltar(
  baseUrl: string,
  token: string,
  entries?: AltarEntry[],
): Promise<AltarEntry[] | null> {
  if (!token.trim()) return null;
  const cleanBase = baseUrl.replace(/\/+$/, '');
  const headers: Record<string, string> = {
    Authorization: `Bearer ${token.trim()}`,
    'Content-Type': 'application/json',
  };

  if (entries) {
    const res = await fetch(`${cleanBase}/api/me/altar`, {
      method: 'PUT',
      headers,
      body: JSON.stringify({ items: entries }),
    });
    return res.ok ? entries : null;
  }

  const res = await fetch(`${cleanBase}/api/me/altar`, { headers });
  if (!res.ok) return null;
  const data = (await res.json()) as { items?: AltarEntry[] } | AltarEntry[];
  const list = Array.isArray(data) ? data : (data.items || []);
  return Array.isArray(list) ? list : null;
}
