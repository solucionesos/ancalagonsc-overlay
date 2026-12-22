import React, { useMemo, useState } from 'react';
import { ArrowLeft, Filter, Plus, RefreshCw, RotateCcw, Search } from 'lucide-react';
import type { CatalogCategory, CatalogSearchItem, GrimoireCatalogCache } from '../types';

const CATEGORY_LABELS: Record<CatalogCategory | 'all', string> = {
  all: 'Todo',
  ships: 'Arcas',
  missions: 'Mandatos',
  blueprints: 'Tecnomilagros',
  resources: 'Ofrendas',
  weapons: 'Armas',
  components: 'Módulos',
};

const PLACEHOLDERS: Record<CatalogCategory | 'all', string> = {
  all: 'Buscar nave, misión, plano, ofrenda o firma RS…',
  ships: 'Buscar Arca por nombre o modelo…',
  missions: 'Buscar Mandato por nombre o descripción…',
  blueprints: 'Buscar Tecnomilagro por nombre o etiqueta…',
  resources: 'Buscar mineral, ubicación o Firma RS (ej. 6340)…',
  weapons: 'Buscar arma por nombre…',
  components: 'Buscar módulo por nombre o fabricante…',
};

interface CodicePanelProps {
  catalog: GrimoireCatalogCache | null;
  syncingCatalog: boolean;
  onSyncCatalog: () => void;
  onAddBlueprintToAltar: (item: CatalogSearchItem) => void;
  onNavigateAltar: () => void;
}

interface FilterState {
  // Mandatos
  faction: string;
  system: string;
  missionType: string;
  guild: string;
  // Arcas
  manufacturer: string;
  // Tecnomilagros
  objectType: string;
  // Ofrendas
  miningType: string;
  resSystem: string;
  resLocation: string;
  // Armas
  weaponSize: string;
  weaponKind: string;
  damageKind: string;
  // Módulos
  compGrade: string;
  compType: string;
  compClass: string;
  compSize: string;
}

const EMPTY_FILTERS: FilterState = {
  faction: '',
  system: '',
  missionType: '',
  guild: '',
  manufacturer: '',
  objectType: '',
  miningType: '',
  resSystem: '',
  resLocation: '',
  weaponSize: '',
  weaponKind: '',
  damageKind: '',
  compGrade: '',
  compType: '',
  compClass: '',
  compSize: '',
};

function sortSizes(values: string[]): string[] {
  return [...values].sort((a, b) => {
    const na = Number(a.replace(/[^\d]/g, '')) || 999;
    const nb = Number(b.replace(/[^\d]/g, '')) || 999;
    return na - nb;
  });
}

function matchRsMultiple(queryNum: number, rsBase?: number): { count: number; delta: number } | null {
  if (!rsBase || rsBase < 1000 || queryNum < 1000) return null;
  const count = Math.round(queryNum / rsBase);
  if (count < 1 || count > 16) return null;
  const delta = Math.abs(queryNum - count * rsBase);
  return delta <= 25 ? { count, delta } : null;
}

export const CodicePanel: React.FC<CodicePanelProps> = ({
  catalog,
  syncingCatalog,
  onSyncCatalog,
  onAddBlueprintToAltar,
  onNavigateAltar,
}) => {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<CatalogCategory | 'all'>('all');
  const [filters, setFilters] = useState<FilterState>(EMPTY_FILTERS);
  const [selectedItem, setSelectedItem] = useState<CatalogSearchItem | null>(null);

  const items = catalog?.items ?? [];

  const setFilter = <K extends keyof FilterState>(key: K, value: FilterState[K]) => {
    setFilters((prev) => {
      const next = { ...prev, [key]: value };
      // Si cambia el sistema solar de Ofrendas, limpiamos la ubicación para evitar combinaciones vacías
      if (key === 'resSystem') next.resLocation = '';
      return next;
    });
  };

  // Opciones dinámicas por categoría
  const options = useMemo(() => {
    const uniq = (arr: Array<string | undefined>) =>
      Array.from(new Set(arr.filter((v): v is string => Boolean(v && v.trim())))).sort((a, b) =>
        a.localeCompare(b, 'es'),
      );

    const missions = items.filter((i) => i.category === 'missions');
    const ships = items.filter((i) => i.category === 'ships');
    const blueprints = items.filter((i) => i.category === 'blueprints');
    const resources = items.filter((i) => i.category === 'resources');
    const weapons = items.filter((i) => i.category === 'weapons');
    const components = items.filter((i) => i.category === 'components');

    const resSystems = uniq(resources.flatMap((r) => r.filters?.systems ?? []));
    const resLocations = uniq(
      resources.flatMap((r) =>
        (r.locations ?? []).filter((loc) =>
          filters.resSystem ? loc.toLowerCase().startsWith(`${filters.resSystem.toLowerCase()}:`) : true,
        ),
      ),
    );

    return {
      factions: uniq(missions.map((m) => m.filters?.faction)),
      missionSystems: uniq(missions.map((m) => m.filters?.system)),
      missionTypes: uniq(missions.map((m) => m.filters?.missionType)),
      guilds: uniq(missions.map((m) => m.filters?.guild)),
      manufacturers: uniq(ships.map((s) => s.filters?.manufacturer)),
      objectTypes: uniq(blueprints.map((b) => b.filters?.objectType)),
      miningTypes: uniq(resources.map((r) => r.filters?.miningType)),
      resSystems,
      resLocations,
      weaponSizes: sortSizes(uniq(weapons.map((w) => w.filters?.size))),
      weaponKinds: uniq(weapons.map((w) => w.filters?.weaponKind)),
      damageKinds: uniq(weapons.map((w) => w.filters?.damageKind)),
      compGrades: uniq(components.map((c) => c.filters?.grade)),
      compTypes: uniq(components.map((c) => c.filters?.componentType)),
      compClasses: uniq(components.map((c) => c.filters?.componentClass)),
      compSizes: sortSizes(uniq(components.map((c) => c.filters?.size))),
    };
  }, [items, filters.resSystem]);

  const hasActiveFilter = useMemo(() => {
    if (category === 'missions') {
      return Boolean(filters.faction || filters.system || filters.missionType || filters.guild);
    }
    if (category === 'ships') return Boolean(filters.manufacturer);
    if (category === 'blueprints') return Boolean(filters.objectType);
    if (category === 'resources') {
      return Boolean(filters.miningType || filters.resSystem || filters.resLocation);
    }
    if (category === 'weapons') {
      return Boolean(filters.weaponSize || filters.weaponKind || filters.damageKind);
    }
    if (category === 'components') {
      return Boolean(
        filters.compGrade || filters.compType || filters.compClass || filters.compSize,
      );
    }
    return false;
  }, [category, filters]);

  const resetCategoryFilters = () => {
    setFilters(EMPTY_FILTERS);
  };

  // Detectar si el usuario escribió una Firma RS numérica en el buscador
  const numericRsQuery = useMemo(() => {
    const cleaned = query.trim().replace(/[.,\s]/g, '');
    if (/^\d{4,5}$/.test(cleaned)) {
      const n = Number(cleaned);
      if (n >= 1000 && n <= 70000) return n;
    }
    return null;
  }, [query]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const matched: Array<{ item: CatalogSearchItem; rsMatch?: { count: number; delta: number } }> =
      [];

    for (const item of items) {
      if (category !== 'all' && item.category !== category) continue;

      const f = item.filters;

      // Filtros específicos por categoría
      if (category === 'missions') {
        if (filters.faction && f?.faction !== filters.faction) continue;
        if (filters.system && f?.system !== filters.system) continue;
        if (filters.missionType && f?.missionType !== filters.missionType) continue;
        if (filters.guild && f?.guild !== filters.guild) continue;
      } else if (category === 'ships') {
        if (filters.manufacturer && f?.manufacturer !== filters.manufacturer) continue;
      } else if (category === 'blueprints') {
        if (filters.objectType && f?.objectType !== filters.objectType) continue;
      } else if (category === 'resources') {
        if (filters.miningType && f?.miningType !== filters.miningType) continue;
        if (filters.resSystem && !(f?.systems ?? []).includes(filters.resSystem)) continue;
        if (filters.resLocation && !(item.locations ?? []).includes(filters.resLocation)) continue;
      } else if (category === 'weapons') {
        if (filters.weaponSize && f?.size !== filters.weaponSize) continue;
        if (filters.weaponKind && f?.weaponKind !== filters.weaponKind) continue;
        if (filters.damageKind && f?.damageKind !== filters.damageKind) continue;
      } else if (category === 'components') {
        if (filters.compGrade && f?.grade !== filters.compGrade) continue;
        if (filters.compType && f?.componentType !== filters.compType) continue;
        if (filters.compClass && f?.componentClass !== filters.compClass) continue;
        if (filters.compSize && f?.size !== filters.compSize) continue;
      }

      // Búsqueda textual o por Firma RS
      if (!q) {
        matched.push({ item });
        continue;
      }

      let rsMatch: { count: number; delta: number } | undefined;
      if (numericRsQuery && item.category === 'resources' && f?.rsBase) {
        const hit = matchRsMultiple(numericRsQuery, f.rsBase);
        if (hit) rsMatch = hit;
      }

      const textHit =
        item.name.toLowerCase().includes(q) ||
        item.subtitle.toLowerCase().includes(q) ||
        item.meta.toLowerCase().includes(q) ||
        (item.locations?.some((loc) => loc.toLowerCase().includes(q)) ?? false);

      if (rsMatch || textHit) {
        matched.push({ item, rsMatch });
      }
    }

    // Si hay búsqueda numérica RS, priorizamos los minerales con menor delta
    if (numericRsQuery) {
      matched.sort((a, b) => {
        if (a.rsMatch && !b.rsMatch) return -1;
        if (!a.rsMatch && b.rsMatch) return 1;
        if (a.rsMatch && b.rsMatch) return a.rsMatch.delta - b.rsMatch.delta;
        return 0;
      });
    }

    return matched;
  }, [items, category, filters, query, numericRsQuery]);

  if (selectedItem) {
    return (
      <div className="dock-section">
        <div className="detail-panel">
          <div className="row-between">
            <button
              type="button"
              className="link-btn"
              onClick={() => setSelectedItem(null)}
              style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}
            >
              <ArrowLeft size={13} /> Volver al Códice
            </button>
            <span className="result-tag">{CATEGORY_LABELS[selectedItem.category]}</span>
          </div>

          <h3 className="detail-title">{selectedItem.name}</h3>
          <div className="detail-sub">{selectedItem.subtitle}</div>

          {selectedItem.stats && selectedItem.stats.length > 0 && (
            <div className="stats-grid">
              {selectedItem.stats.map((st) => (
                <div key={st.label} className="stat-box">
                  <span className="stat-label">{st.label}</span>
                  <span className="stat-value">{st.value}</span>
                </div>
              ))}
            </div>
          )}

          {selectedItem.description && (
            <p className="detail-desc">{selectedItem.description}</p>
          )}

          {selectedItem.parts && selectedItem.parts.length > 0 && (
            <div className="detail-block">
              <div className="row-between">
                <span className="field-label">Ofrendas requeridas</span>
                <button
                  type="button"
                  className="btn-gold-sm"
                  onClick={() => {
                    onAddBlueprintToAltar(selectedItem);
                    onNavigateAltar();
                  }}
                >
                  <Plus size={12} /> Añadir al Altar
                </button>
              </div>
              <div className="results-list" style={{ marginTop: 6 }}>
                {selectedItem.parts.map((p, i) => (
                  <div key={`${p.label}-${i}`} className="result-card row-between">
                    <span>{p.label}</span>
                    <span className="result-meta tabular-nums">×{p.amount}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {selectedItem.prices && selectedItem.prices.length > 0 && (
            <div className="detail-block">
              <span className="field-label">Terminales de Compra (UEX)</span>
              <div className="results-list" style={{ marginTop: 6 }}>
                {selectedItem.prices.map((pr, i) => (
                  <div key={`${pr.terminal}-${i}`} className="result-card row-between">
                    <span>{pr.terminal}</span>
                    <span className="result-meta tabular-nums">
                      {pr.price_buy.toLocaleString('es-ES')} aUEC
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {selectedItem.locations && selectedItem.locations.length > 0 && (
            <div className="detail-block">
              <span className="field-label">Ubicaciones de Extracción</span>
              <div className="pill-row" style={{ marginTop: 6 }}>
                {selectedItem.locations.slice(0, 24).map((loc) => (
                  <span key={loc} className="pill-btn">
                    {loc}
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="dock-section">
      {/* Buscador + Sincronizar */}
      <div className="search-row">
        <div className="search-box">
          <Search size={14} />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={PLACEHOLDERS[category]}
            autoFocus
          />
        </div>
        <button
          type="button"
          className="icon-btn"
          onClick={onSyncCatalog}
          disabled={syncingCatalog}
          title="Sincronizar con sc.ancalagongames.com"
        >
          <RefreshCw size={14} className={syncingCatalog ? 'spin' : ''} />
        </button>
      </div>

      {/* Categorías */}
      <div className="pill-row">
        {(Object.keys(CATEGORY_LABELS) as Array<CatalogCategory | 'all'>).map((cat) => (
          <button
            key={cat}
            type="button"
            className={`pill-btn ${category === cat ? 'active' : ''}`}
            onClick={() => setCategory(cat)}
          >
            {CATEGORY_LABELS[cat]}
          </button>
        ))}
      </div>

      {/* Filtros contextuales por categoría */}
      {category !== 'all' && (
        <div className="codice-filters-box">
          <div className="row-between" style={{ marginBottom: 4 }}>
            <span className="filter-caption">
              <Filter size={11} /> Filtros de {CATEGORY_LABELS[category]} ({filtered.length})
            </span>
            {hasActiveFilter && (
              <button type="button" className="link-btn" onClick={resetCategoryFilters}>
                <RotateCcw size={10} style={{ verticalAlign: 'middle', marginRight: 3 }} />
                Limpiar
              </button>
            )}
          </div>

          {category === 'missions' && (
            <div className="codice-filters-grid">
              <select
                className="filter-select"
                value={filters.faction}
                onChange={(e) => setFilter('faction', e.target.value)}
              >
                <option value="">Facción: Todas</option>
                {options.factions.map((v) => (
                  <option key={v} value={v}>
                    {v}
                  </option>
                ))}
              </select>
              <select
                className="filter-select"
                value={filters.system}
                onChange={(e) => setFilter('system', e.target.value)}
              >
                <option value="">Sistema: Todos</option>
                {options.missionSystems.map((v) => (
                  <option key={v} value={v}>
                    {v}
                  </option>
                ))}
              </select>
              <select
                className="filter-select"
                value={filters.missionType}
                onChange={(e) => setFilter('missionType', e.target.value)}
              >
                <option value="">Tipo: Todos</option>
                {options.missionTypes.map((v) => (
                  <option key={v} value={v}>
                    {v}
                  </option>
                ))}
              </select>
              <select
                className="filter-select"
                value={filters.guild}
                onChange={(e) => setFilter('guild', e.target.value)}
              >
                <option value="">Gremio: Todos</option>
                {options.guilds.map((v) => (
                  <option key={v} value={v}>
                    {v}
                  </option>
                ))}
              </select>
            </div>
          )}

          {category === 'ships' && (
            <div className="codice-filters-grid codice-filters-1">
              <select
                className="filter-select"
                value={filters.manufacturer}
                onChange={(e) => setFilter('manufacturer', e.target.value)}
              >
                <option value="">Marca / Fabricante: Todas</option>
                {options.manufacturers.map((v) => (
                  <option key={v} value={v}>
                    {v}
                  </option>
                ))}
              </select>
            </div>
          )}

          {category === 'blueprints' && (
            <div className="codice-filters-grid codice-filters-1">
              <select
                className="filter-select"
                value={filters.objectType}
                onChange={(e) => setFilter('objectType', e.target.value)}
              >
                <option value="">Tipo de Objeto: Todos</option>
                {options.objectTypes.map((v) => (
                  <option key={v} value={v}>
                    {v}
                  </option>
                ))}
              </select>
            </div>
          )}

          {category === 'resources' && (
            <div className="codice-filters-grid">
              <select
                className="filter-select"
                value={filters.miningType}
                onChange={(e) => setFilter('miningType', e.target.value)}
              >
                <option value="">Modalidad: Todas</option>
                {options.miningTypes.map((v) => (
                  <option key={v} value={v}>
                    {v}
                  </option>
                ))}
              </select>
              <select
                className="filter-select"
                value={filters.resSystem}
                onChange={(e) => setFilter('resSystem', e.target.value)}
              >
                <option value="">Sistema: Todos</option>
                {options.resSystems.map((v) => (
                  <option key={v} value={v}>
                    {v}
                  </option>
                ))}
              </select>
              <select
                className="filter-select filter-span-2"
                value={filters.resLocation}
                onChange={(e) => setFilter('resLocation', e.target.value)}
              >
                <option value="">Ubicación: Todas ({options.resLocations.length})</option>
                {options.resLocations.map((v) => (
                  <option key={v} value={v}>
                    {v}
                  </option>
                ))}
              </select>
            </div>
          )}

          {category === 'weapons' && (
            <div className="codice-filters-grid codice-filters-3">
              <select
                className="filter-select"
                value={filters.weaponSize}
                onChange={(e) => setFilter('weaponSize', e.target.value)}
              >
                <option value="">Tamaño</option>
                {options.weaponSizes.map((v) => (
                  <option key={v} value={v}>
                    {v}
                  </option>
                ))}
              </select>
              <select
                className="filter-select"
                value={filters.weaponKind}
                onChange={(e) => setFilter('weaponKind', e.target.value)}
              >
                <option value="">Tipo</option>
                {options.weaponKinds.map((v) => (
                  <option key={v} value={v}>
                    {v}
                  </option>
                ))}
              </select>
              <select
                className="filter-select"
                value={filters.damageKind}
                onChange={(e) => setFilter('damageKind', e.target.value)}
              >
                <option value="">Daño</option>
                {options.damageKinds.map((v) => (
                  <option key={v} value={v}>
                    {v}
                  </option>
                ))}
              </select>
            </div>
          )}

          {category === 'components' && (
            <div className="codice-filters-grid">
              <select
                className="filter-select"
                value={filters.compGrade}
                onChange={(e) => setFilter('compGrade', e.target.value)}
              >
                <option value="">Grado: Todos</option>
                {options.compGrades.map((v) => (
                  <option key={v} value={v}>
                    Grado {v}
                  </option>
                ))}
              </select>
              <select
                className="filter-select"
                value={filters.compType}
                onChange={(e) => setFilter('compType', e.target.value)}
              >
                <option value="">Tipo: Todos</option>
                {options.compTypes.map((v) => (
                  <option key={v} value={v}>
                    {v}
                  </option>
                ))}
              </select>
              <select
                className="filter-select"
                value={filters.compClass}
                onChange={(e) => setFilter('compClass', e.target.value)}
              >
                <option value="">Clase: Todas</option>
                {options.compClasses.map((v) => (
                  <option key={v} value={v}>
                    {v}
                  </option>
                ))}
              </select>
              <select
                className="filter-select"
                value={filters.compSize}
                onChange={(e) => setFilter('compSize', e.target.value)}
              >
                <option value="">Tamaño: Todos</option>
                {options.compSizes.map((v) => (
                  <option key={v} value={v}>
                    {v}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>
      )}

      {/* Resultados */}
      <div className="results-list">
        {filtered.length === 0 ? (
          <div className="empty-state">
            {syncingCatalog
              ? 'Sincronizando Códice desde sc.ancalagongames.com…'
              : 'Sin coincidencias. Ajusta los filtros o pulsa actualizar.'}
          </div>
        ) : (
          filtered.slice(0, 60).map(({ item, rsMatch }) => (
            <button
              key={item.id}
              type="button"
              className="result-card result-clickable"
              onClick={() => setSelectedItem(item)}
            >
              <div className="result-top">
                <span className="result-name">{item.name}</span>
                <div style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                  {rsMatch && (
                    <span className="tier-badge tier-mitico tabular-nums">
                      RS · {rsMatch.count} {rsMatch.count === 1 ? 'roca' : 'rocas'}
                    </span>
                  )}
                  <span className="result-tag">{CATEGORY_LABELS[item.category]}</span>
                </div>
              </div>
              <div className="result-bottom">
                <span>{item.subtitle}</span>
                <span className="result-meta tabular-nums">{item.meta}</span>
              </div>
            </button>
          ))
        )}
      </div>
    </div>
  );
};
