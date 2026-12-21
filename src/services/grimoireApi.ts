import type {
  AltarEntry,
  BrotherSummary,
  CatalogCategory,
  CatalogPrice,
  CatalogSearchItem,
  GrimoireCatalogCache,
} from '../types';
import { bridgeKvGet, bridgeKvSet } from './bridge';

const CATALOG_KV_KEY = 'grimoire_catalog_v2';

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
    const minPrice =
      prices.length > 0
        ? `${Math.min(...prices.map((p) => p.price_buy)).toLocaleString('es-ES')} aUEC`
        : 'No comprable in-game';
    items.push({
      id: `ship-${s.id || s.name}`,
      raw_id: String(s.id || s.name),
      category: 'ships',
      name: String(s.name || 'Arca'),
      subtitle: `${s.manufacturer || 'Fabricante'} · ${s.cargo_capacity || 0} SCU`,
      meta: minPrice,
      description: typeof s.description === 'string' ? s.description : '',
      stats: [
        { label: 'Fabricante', value: String(s.manufacturer || 'Desconocido') },
        { label: 'Carga', value: `${s.cargo_capacity || 0} SCU` },
        { label: 'Velocidad', value: `${s.speed?.scm || 0} / ${s.speed?.max || 0} m/s` },
        { label: 'Armamento', value: String(s.component_sizes?.weapon || '?') },
        { label: 'Escudos', value: String(s.component_sizes?.shield || '?') },
      ],
      prices,
    });
  }

  for (const m of Array.isArray(missions) ? missions : []) {
    items.push({
      id: `mission-${m.id || m.name}`,
      raw_id: String(m.id || m.name),
      category: 'missions',
      name: String(m.name || 'Mandato'),
      subtitle: `${m.system || 'Sistema'} · ${m.faction || 'Facción'}`,
      meta: m.credits ? `${Number(m.credits).toLocaleString('es-ES')} aUEC` : (m.mission_type || 'Contrato'),
      description: typeof m.overview === 'string' ? m.overview : '',
      stats: [
        { label: 'Sistema', value: String(m.system || 'Desconocido') },
        { label: 'Facción', value: String(m.faction || 'Independiente') },
        { label: 'Recompensa', value: m.credits ? `${Number(m.credits).toLocaleString('es-ES')} aUEC` : 'Variable' },
        { label: 'Tipo', value: String(m.mission_type || 'Contrato') },
        { label: 'Reputación', value: String(m.reputation_required || 'Neutral') },
      ],
    });
  }

  for (const b of Array.isArray(blueprints) ? blueprints : []) {
    const parts = Array.isArray(b.parts)
      ? b.parts
          .filter((p: any) => p && p.label)
          .map((p: any) => ({ label: String(p.label), amount: Number(p.amount) || 1 }))
      : [];
    items.push({
      id: `bp-${b.id || b.name}`,
      raw_id: String(b.id || b.name),
      category: 'blueprints',
      name: String(b.name || 'Tecnomilagro'),
      subtitle: `${b.type || 'Blueprint'} · ${parts.length} ofrendas`,
      meta: b.tag || 'Forja',
      description: typeof b.description_lore === 'string' ? b.description_lore : '',
      parts,
      stats: [
        { label: 'Tipo', value: String(b.type || 'Blueprint') },
        { label: 'Etiqueta', value: String(b.tag || 'Forja') },
        { label: 'Ofrendas', value: String(parts.length) },
      ],
    });
  }

  for (const r of Array.isArray(resources) ? resources : []) {
    const locs = Array.isArray(r.locations) ? r.locations.map((l: unknown) => String(l)).slice(0, 12) : [];
    items.push({
      id: `res-${r.id || r.name}`,
      raw_id: String(r.id || r.name),
      category: 'resources',
      name: String(r.name || 'Ofrenda'),
      subtitle: `${r.parent || 'Stanton/Pyro'} · ${r.type || 'Minería'}`,
      meta: `${r.rarity || 'Common'} · Firma ${r.baseEmission || '?'}`,
      stats: [
        { label: 'Rareza', value: String(r.rarity || 'Common') },
        { label: 'Firma RS Base', value: String(r.baseEmission || '?') },
        { label: 'Tipo', value: String(r.type || 'Ship') },
        { label: 'Sistemas', value: String(r.parent || 'Stanton') },
      ],
      locations: locs,
    });
  }

  for (const w of Array.isArray(weapons) ? weapons : []) {
    const prices = mapUexPrices(w.uex_prices);
    items.push({
      id: `wpn-${w.id || w.name}`,
      raw_id: String(w.id || w.name),
      category: 'weapons',
      name: String(w.name || 'Armamento'),
      subtitle: `S${w.size || '?'} · ${w.type || 'Arma'}`,
      meta: w.dps ? `${Math.round(Number(w.dps))} DPS` : 'Armamento',
      stats: [
        { label: 'Tamaño', value: `S${w.size || '?'}` },
        { label: 'Tipo', value: String(w.type || 'Arma') },
        { label: 'DPS', value: w.dps ? `${Math.round(Number(w.dps))}` : 'N/D' },
        { label: 'Alcance', value: w.range ? `${Math.round(Number(w.range))} m` : 'N/D' },
      ],
      prices,
    });
  }

  for (const c of Array.isArray(components) ? components : []) {
    const prices = mapUexPrices(c.uex_prices);
    items.push({
      id: `cmp-${c.id || c.name}`,
      raw_id: String(c.id || c.name),
      category: 'components',
      name: String(c.name || 'Módulo'),
      subtitle: `S${c.size || '?'} · ${c.type || 'Componente'} · ${c.manufacturer || ''}`.trim(),
      meta: c.grade ? `Grado ${c.grade}` : 'Módulo',
      stats: [
        { label: 'Tamaño', value: `S${c.size || '?'}` },
        { label: 'Grado / Clase', value: `${c.grade || '?'} · ${c.class || '?'}` },
        { label: 'Fabricante', value: String(c.manufacturer || 'Desconocido') },
      ],
      prices,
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
