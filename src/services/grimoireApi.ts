import type { CatalogCategory, CatalogSearchItem, GrimoireCatalogCache } from '../types';

const CACHE_KEY = 'ancalagon_overlay_grimoire_cache_v1';

export function readCachedCatalog(): GrimoireCatalogCache | null {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as GrimoireCatalogCache;
  } catch {
    return null;
  }
}

export async function syncGrimoireCatalog(
  baseUrl: string,
  force = false,
): Promise<GrimoireCatalogCache> {
  const cleanBase = baseUrl.replace(/\/+$/, '');
  const versionRes = await fetch(`${cleanBase}/api/version`);
  const versionJson = (await versionRes.json()) as { version?: string };
  const remoteVersion = versionJson.version || 'unknown';

  const existing = readCachedCatalog();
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
    const minPrice = Array.isArray(s.uex_prices) && s.uex_prices.length > 0
      ? `${Number(s.uex_prices[0].price_buy || 0).toLocaleString('es-ES')} aUEC`
      : 'No comprable in-game';
    items.push({
      id: `ship-${s.id || s.name}`,
      category: 'ships',
      name: String(s.name || 'Arca'),
      subtitle: `${s.manufacturer || 'Fabricante'} · ${s.cargo_capacity || 0} SCU`,
      meta: minPrice,
    });
  }

  for (const m of Array.isArray(missions) ? missions : []) {
    items.push({
      id: `mission-${m.id || m.name}`,
      category: 'missions',
      name: String(m.name || 'Mandato'),
      subtitle: `${m.system || 'Sistema'} · ${m.faction || 'Facción'}`,
      meta: m.credits ? `${Number(m.credits).toLocaleString('es-ES')} aUEC` : (m.mission_type || 'Contrato'),
    });
  }

  for (const b of Array.isArray(blueprints) ? blueprints : []) {
    const partsCount = Array.isArray(b.parts) ? b.parts.length : 0;
    items.push({
      id: `bp-${b.id || b.name}`,
      category: 'blueprints',
      name: String(b.name || 'Tecnomilagro'),
      subtitle: `${b.type || 'Blueprint'} · ${partsCount} ofrendas`,
      meta: b.tag || 'Forja',
    });
  }

  for (const r of Array.isArray(resources) ? resources : []) {
    items.push({
      id: `res-${r.id || r.name}`,
      category: 'resources',
      name: String(r.name || 'Ofrenda'),
      subtitle: `${r.parent || 'Stanton/Pyro'} · ${r.type || 'Minería'}`,
      meta: `${r.rarity || 'Common'} · Firma ${r.baseEmission || '?'}`,
    });
  }

  for (const w of Array.isArray(weapons) ? weapons : []) {
    items.push({
      id: `wpn-${w.id || w.name}`,
      category: 'weapons',
      name: String(w.name || 'Armamento'),
      subtitle: `S${w.size || '?'} · ${w.type || 'Arma'}`,
      meta: w.dps ? `${Math.round(Number(w.dps))} DPS` : 'Armamento',
    });
  }

  for (const c of Array.isArray(components) ? components : []) {
    items.push({
      id: `cmp-${c.id || c.name}`,
      category: 'components',
      name: String(c.name || 'Módulo'),
      subtitle: `S${c.size || '?'} · ${c.type || 'Componente'} · ${c.manufacturer || ''}`.trim(),
      meta: c.grade ? `Grado ${c.grade}` : 'Módulo',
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

  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify(payload));
  } catch {
    // Si excede cuota en web preview, mantener en memoria
  }

  return payload;
}
