import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowRight, Coins, Flame, PackageCheck, RefreshCw, Search, Trophy, Truck } from 'lucide-react';
import type { CommodityQuote, OverlayConfig, TradeRoute } from '../types';

const SHIP_SCU_PRESETS = [
  { label: '46 SCU', scu: 46 },
  { label: '96 SCU', scu: 96 },
  { label: '174 SCU', scu: 174 },
  { label: '696 SCU', scu: 696 },
];

const QUICK_SELL_COMMODITIES = [
  'Quantainium',
  'Savrilium',
  'Bexalite',
  'Gold',
  'Laranite',
  'RMC',
  'Construction Materials',
  'Agricium',
];

interface RefineryStation {
  name: string;
  system: 'Stanton' | 'Pyro' | 'Nyx';
  bonuses: Record<string, number>; // mineral -> % bonus rendimiento (+ positivo, - negativo)
}

const REFINERY_STATIONS: RefineryStation[] = [
  {
    name: 'ARC-L1 Wide Forest Station',
    system: 'Stanton',
    bonuses: { Quantainium: 3, Bexalite: 1, Laranite: 2, Agricium: -1, Titanium: 3, Copper: 1, Tungsten: 1 },
  },
  {
    name: 'ARC-L2 Lively Pathway Station',
    system: 'Stanton',
    bonuses: { Quantainium: 3, Gold: 1, Laranite: 1, Hephaestanite: 2, Borase: 1, Titanium: 1 },
  },
  {
    name: 'ARC-L4 Faint Glen Station',
    system: 'Stanton',
    bonuses: { Taranite: 3, Gold: 2, Beryl: 2, Bexalite: 1, Tungsten: 2, Corundum: 1 },
  },
  {
    name: 'CRU-L1 Ambitious Dream Station',
    system: 'Stanton',
    bonuses: { Agricium: 7, Bexalite: 1, Beryl: 4, Borase: 2, Laranite: 1, Quartz: 2, Copper: 2 },
  },
  {
    name: 'HUR-L1 Green Glade Station',
    system: 'Stanton',
    bonuses: { Quantainium: 2, Bexalite: 1, Taranite: 2, Gold: 1, Borase: 3, Corundum: 3, Iron: 2 },
  },
  {
    name: 'HUR-L2 Faithful Dream Station',
    system: 'Stanton',
    bonuses: { Quantainium: 2, Taranite: 2, Gold: 2, Hephaestanite: 3, Tungsten: 2, Titanium: 1 },
  },
  {
    name: 'MIC-L1 Shallow Frontier Station',
    system: 'Stanton',
    bonuses: { Gold: 4, Laranite: 4, Agricium: 2, Bexalite: 2, Titanium: 2, Quartz: 3, Aluminium: 2 },
  },
  {
    name: 'MIC-L2 Long Forest Station',
    system: 'Stanton',
    bonuses: { Quantainium: 1, Bexalite: 3, Taranite: 2, Borase: 2, Beryl: 3, Iron: 3 },
  },
  {
    name: 'MIC-L5 Modern Icarus Station',
    system: 'Stanton',
    bonuses: { Gold: 3, Hephaestanite: 4, Agricium: 3, Copper: 3, Aluminium: 3, Tungsten: 1 },
  },
  {
    name: 'Checkmate Station',
    system: 'Pyro',
    bonuses: { Savrilium: 4, Lindinium: 3, Torite: 3, Quantainium: 2, Gold: 2, Bexalite: 2, Stileron: 3 },
  },
  {
    name: 'Orbituary Station',
    system: 'Pyro',
    bonuses: { Savrilium: 3, Riccite: 4, Stileron: 4, Bexalite: 2, Taranite: 3, Laranite: 2 },
  },
  {
    name: 'Ruin Station',
    system: 'Pyro',
    bonuses: { Lindinium: 4, Torite: 4, Savrilium: 2, Quantainium: 2, Gold: 3, Borase: 2 },
  },
  {
    name: 'Stanton Gateway (Pyro)',
    system: 'Pyro',
    bonuses: { Quantainium: 3, Bexalite: 2, Gold: 2, Agricium: 2, Titanium: 2 },
  },
  {
    name: 'Levski — Borehole Refinery',
    system: 'Nyx',
    bonuses: { Savrilium: 5, Lindinium: 4, Torite: 4, Bexalite: 3, Gold: 2, Borase: 3, Tungsten: 2 },
  },
];

const REFINERY_MINERALS = [
  'Quantainium',
  'Savrilium',
  'Bexalite',
  'Taranite',
  'Gold',
  'Laranite',
  'Lindinium',
  'Torite',
  'Borase',
  'Beryl',
  'Agricium',
  'Hephaestanite',
  'Stileron',
  'Riccite',
  'Titanium',
  'Tungsten',
  'Copper',
  'Iron',
  'Quartz',
  'Corundum',
  'Aluminium',
];

const REFINERY_METHODS = [
  { name: 'Dinyx Solventation', yieldLabel: 'Máximo (95%)', speed: 'Lento', cost: 'Bajo' },
  { name: 'Ferron Exchange', yieldLabel: 'Muy Alto (92%)', speed: 'Medio', cost: 'Medio' },
  { name: 'Cormack Method', yieldLabel: 'Medio (80%)', speed: 'Muy Rápido', cost: 'Bajo' },
];

interface TradePanelProps {
  config: OverlayConfig;
}

function isAutoLoadTerminal(q: CommodityQuote): boolean {
  return q.is_auto_load === 1 || q.is_auto_load === true;
}

export const TradePanel: React.FC<TradePanelProps> = ({ config }) => {
  const [mode, setMode] = useState<'routes' | 'best_sell' | 'refinery'>('routes');
  const [quotes, setQuotes] = useState<CommodityQuote[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Filtros de rutas
  const [scuCapacity, setScuCapacity] = useState<number>(96);
  const [maxBudget, setMaxBudget] = useState<number>(0);
  const [onlyAutoLoad, setOnlyAutoLoad] = useState<boolean>(false);
  const [sameSystemOnly, setSameSystemOnly] = useState<boolean>(true);

  // Buscador de Mejor Venta
  const [sellQuery, setSellQuery] = useState<string>('Quantainium');
  const [sellSystemFilter, setSellSystemFilter] = useState<string>('');

  // Refinerías
  const [refMineral, setRefMineral] = useState<string>('Quantainium');
  const [refSystem, setRefSystem] = useState<'Todos' | 'Stanton' | 'Pyro' | 'Nyx'>('Todos');

  const fetchCommodities = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const base = config.grimoire_url.replace(/\/+$/, '');
      const res = await fetch(`${base}/api/commodities`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = await res.json();
      const rawList: unknown[] = Array.isArray(json)
        ? json
        : Array.isArray(json?.data)
          ? json.data
          : Array.isArray(json?.commodities)
            ? json.commodities
            : [];

      const normalized: CommodityQuote[] = rawList
        .map((item) => {
          const r = item as Record<string, unknown>;
          return {
            commodity_name: String(r.commodity_name || r.name || ''),
            terminal_name: String(r.terminal_name || r.terminal || ''),
            star_system_name: String(r.star_system_name || r.system || 'Stanton'),
            planet_name: String(r.planet_name || ''),
            price_buy: Number(r.price_buy || 0),
            price_sell: Number(r.price_sell || 0),
            scu_buy: Number(r.scu_buy || 0),
            scu_sell: Number(r.scu_sell || 0),
            is_auto_load: r.is_auto_load as number | boolean | undefined,
          };
        })
        .filter((q) => q.commodity_name && q.terminal_name);

      setQuotes(normalized);
    } catch (e) {
      setError(
        `No se pudo consultar UEX en sc.ancalagongames.com (${e instanceof Error ? e.message : String(e)})`,
      );
    } finally {
      setLoading(false);
    }
  }, [config.grimoire_url]);

  useEffect(() => {
    void fetchCommodities();
  }, [fetchCommodities]);

  const topRoutes = useMemo<TradeRoute[]>(() => {
    if (quotes.length === 0 || scuCapacity <= 0) return [];
    const byCommodity = new Map<string, { buys: CommodityQuote[]; sells: CommodityQuote[] }>();

    for (const q of quotes) {
      if (onlyAutoLoad && !isAutoLoadTerminal(q)) continue;
      let bucket = byCommodity.get(q.commodity_name);
      if (!bucket) {
        bucket = { buys: [], sells: [] };
        byCommodity.set(q.commodity_name, bucket);
      }
      if (q.price_buy > 0) bucket.buys.push(q);
      if (q.price_sell > 0) bucket.sells.push(q);
    }

    const routes: TradeRoute[] = [];
    for (const [commodity, { buys, sells }] of byCommodity.entries()) {
      if (buys.length === 0 || sells.length === 0) continue;
      const bestBuys = [...buys].sort((a, b) => a.price_buy - b.price_buy).slice(0, 3);
      const bestSells = [...sells].sort((a, b) => b.price_sell - a.price_sell).slice(0, 3);

      for (const b of bestBuys) {
        for (const s of bestSells) {
          if (b.terminal_name === s.terminal_name) continue;
          const bSys = b.star_system_name || 'Stanton';
          const sSys = s.star_system_name || 'Stanton';
          if (sameSystemOnly && bSys !== sSys) continue;

          const profitPerScu = s.price_sell - b.price_buy;
          if (profitPerScu <= 0) continue;

          const maxByBudget =
            maxBudget > 0 ? Math.floor(maxBudget / b.price_buy) : scuCapacity;
          const scuToCarry = Math.min(scuCapacity, maxByBudget);
          if (scuToCarry <= 0) continue;

          const investment = scuToCarry * b.price_buy;
          const netProfit = scuToCarry * profitPerScu;
          const marginPct = (profitPerScu / b.price_buy) * 100;

          routes.push({
            commodity,
            buyTerminal: b.terminal_name,
            buySystem: bSys,
            sellTerminal: s.terminal_name,
            sellSystem: sSys,
            buyPrice: b.price_buy,
            sellPrice: s.price_sell,
            profitPerScu,
            scuToCarry,
            investment,
            netProfit,
            marginPct,
            buyAutoLoad: isAutoLoadTerminal(b),
            sellAutoLoad: isAutoLoadTerminal(s),
          });
        }
      }
    }

    return routes.sort((a, b) => b.netProfit - a.netProfit).slice(0, 22);
  }, [quotes, scuCapacity, maxBudget, onlyAutoLoad, sameSystemOnly]);

  const bestSellTerminals = useMemo(() => {
    const q = sellQuery.trim().toLowerCase();
    if (!q) return [];
    return quotes
      .filter((item) => {
        if (item.price_sell <= 0) return false;
        if (sellSystemFilter && (item.star_system_name || '').toLowerCase() !== sellSystemFilter.toLowerCase()) {
          return false;
        }
        const name = item.commodity_name.toLowerCase();
        if (q === 'rmc') return name.includes('recycled') || name.includes('rmc');
        return name.includes(q);
      })
      .sort((a, b) => b.price_sell - a.price_sell)
      .slice(0, 18);
  }, [quotes, sellQuery, sellSystemFilter]);

  const refineryRanking = useMemo(() => {
    return REFINERY_STATIONS.filter((st) => refSystem === 'Todos' || st.system === refSystem)
      .map((st) => ({
        ...st,
        bonus: st.bonuses[refMineral] ?? 0,
      }))
      .sort((a, b) => b.bonus - a.bonus);
  }, [refMineral, refSystem]);

  return (
    <div className="dock-section">
      <div className="row-between">
        <div className="pill-row">
          <button
            type="button"
            className={`pill-btn ${mode === 'routes' ? 'active' : ''}`}
            onClick={() => setMode('routes')}
          >
            <Truck size={11} style={{ verticalAlign: 'middle', marginRight: 3 }} />
            Rutas SCU
          </button>
          <button
            type="button"
            className={`pill-btn ${mode === 'best_sell' ? 'active' : ''}`}
            onClick={() => setMode('best_sell')}
          >
            <Coins size={11} style={{ verticalAlign: 'middle', marginRight: 3 }} />
            Mejor Venta
          </button>
          <button
            type="button"
            className={`pill-btn ${mode === 'refinery' ? 'active' : ''}`}
            onClick={() => setMode('refinery')}
          >
            <Flame size={11} style={{ verticalAlign: 'middle', marginRight: 3 }} />
            Refinerías
          </button>
        </div>

        <button
          type="button"
          className="icon-btn"
          onClick={() => void fetchCommodities()}
          disabled={loading}
          title="Actualizar cotizaciones UEX desde Star Grimoire"
        >
          <RefreshCw size={13} className={loading ? 'spin' : ''} />
        </button>
      </div>

      {error && (
        <div className="status-card" style={{ borderColor: 'var(--crimson)', color: '#fca5a5' }}>
          {error}
        </div>
      )}

      {mode === 'routes' && (
        <>
          <div className="status-card">
            <div className="field-label" style={{ marginBottom: 6 }}>
              CUSTODIOS DE LA SENDA OCULTA · OPTIMIZADOR SCU
            </div>
            <div className="fracture-grid">
              <label className="roi-field">
                <span>Capacidad (SCU)</span>
                <input
                  type="number"
                  className="text-input tabular-nums"
                  min={1}
                  max={4000}
                  value={scuCapacity}
                  onChange={(e) => setScuCapacity(Math.max(1, Number(e.target.value)))}
                />
              </label>
              <label className="roi-field">
                <span>Presupuesto aUEC (0 = libre)</span>
                <input
                  type="number"
                  className="text-input tabular-nums"
                  min={0}
                  step={50000}
                  value={maxBudget}
                  onChange={(e) => setMaxBudget(Math.max(0, Number(e.target.value)))}
                />
              </label>
            </div>

            <div className="pill-row" style={{ marginTop: 6 }}>
              {SHIP_SCU_PRESETS.map((p) => (
                <button
                  key={p.label}
                  type="button"
                  className={`pill-btn tabular-nums ${scuCapacity === p.scu ? 'active' : ''}`}
                  onClick={() => setScuCapacity(p.scu)}
                >
                  {p.label}
                </button>
              ))}
            </div>

            <div className="row-between" style={{ marginTop: 8 }}>
              <label className="toggle-inline" style={{ fontSize: '0.75rem' }}>
                <input
                  type="checkbox"
                  checked={onlyAutoLoad}
                  onChange={(e) => setOnlyAutoLoad(e.target.checked)}
                />
                <span>Solo Auto-Load</span>
              </label>
              <label className="toggle-inline" style={{ fontSize: '0.75rem' }}>
                <input
                  type="checkbox"
                  checked={sameSystemOnly}
                  onChange={(e) => setSameSystemOnly(e.target.checked)}
                />
                <span>Mismo sistema</span>
              </label>
            </div>
          </div>

          <div className="results-list">
            {loading && quotes.length === 0 ? (
              <div className="empty-state">Consultando terminales UEX…</div>
            ) : topRoutes.length === 0 ? (
              <div className="empty-state">
                Sin rutas rentables con los filtros actuales. Prueba subir presupuesto o desactivar
                Auto-Load.
              </div>
            ) : (
              topRoutes.map((r, i) => (
                <div
                  key={`${r.commodity}-${r.buyTerminal}-${r.sellTerminal}-${i}`}
                  className="result-card"
                >
                  <div className="result-top">
                    <span className="result-name">{r.commodity}</span>
                    <span className="result-meta tabular-nums" style={{ color: 'var(--ok)' }}>
                      +{Math.round(r.netProfit).toLocaleString('es-ES')} aUEC
                    </span>
                  </div>
                  <div className="route-leg">
                    <span>
                      {r.buyTerminal} ({r.buyPrice.toLocaleString('es-ES')})
                    </span>
                    <ArrowRight size={11} style={{ flexShrink: 0, color: 'var(--gold)' }} />
                    <span>
                      {r.sellTerminal} ({r.sellPrice.toLocaleString('es-ES')})
                    </span>
                  </div>
                  <div className="result-bottom">
                    <span className="tabular-nums">
                      {r.scuToCarry} SCU · Inv: {Math.round(r.investment).toLocaleString('es-ES')} ·
                      +{r.marginPct.toFixed(1)}%
                    </span>
                    {(r.buyAutoLoad || r.sellAutoLoad) && (
                      <span className="result-tag" style={{ display: 'inline-flex', gap: 3 }}>
                        <PackageCheck size={10} /> Auto-Load
                      </span>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        </>
      )}

      {mode === 'best_sell' && (
        <>
          <div className="status-card">
            <div className="field-label" style={{ marginBottom: 6 }}>
              DÓNDE VENDER AL MEJOR PRECIO (UEX EN VIVO)
            </div>
            <div className="search-row">
              <div className="search-box">
                <Search size={14} />
                <input
                  type="text"
                  value={sellQuery}
                  onChange={(e) => setSellQuery(e.target.value)}
                  placeholder="Mercancía o mineral (Quantainium, RMC, Gold…)"
                />
              </div>
              <select
                className="filter-select"
                style={{ width: 95 }}
                value={sellSystemFilter}
                onChange={(e) => setSellSystemFilter(e.target.value)}
              >
                <option value="">Todos</option>
                <option value="Stanton">Stanton</option>
                <option value="Pyro">Pyro</option>
                <option value="Nyx">Nyx</option>
              </select>
            </div>

            <div className="pill-row" style={{ marginTop: 6 }}>
              {QUICK_SELL_COMMODITIES.map((c) => (
                <button
                  key={c}
                  type="button"
                  className={`pill-btn ${sellQuery.toLowerCase() === c.toLowerCase() ? 'active' : ''}`}
                  onClick={() => setSellQuery(c)}
                >
                  {c}
                </button>
              ))}
            </div>
          </div>

          <div className="results-list">
            {bestSellTerminals.length === 0 ? (
              <div className="empty-state">Sin compradores registrados para “{sellQuery}”.</div>
            ) : (
              bestSellTerminals.map((q, idx) => (
                <div
                  key={`${q.commodity_name}-${q.terminal_name}-${idx}`}
                  className="result-card"
                  style={idx === 0 ? { borderColor: 'rgba(212, 175, 55, 0.55)' } : undefined}
                >
                  <div className="result-top">
                    <span className="result-name">
                      {idx === 0 && (
                        <Trophy
                          size={12}
                          style={{ color: 'var(--gold)', verticalAlign: 'middle', marginRight: 4 }}
                        />
                      )}
                      #{idx + 1} {q.terminal_name}
                    </span>
                    <span className="result-meta tabular-nums" style={{ color: 'var(--ok)' }}>
                      {q.price_sell.toLocaleString('es-ES')} aUEC/SCU
                    </span>
                  </div>
                  <div className="result-bottom">
                    <span>
                      {q.commodity_name} · {q.star_system_name}
                      {q.planet_name ? ` (${q.planet_name})` : ''}
                    </span>
                    <div style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                      <span className="tabular-nums" style={{ color: 'var(--muted)' }}>
                        {scuCapacity} SCU ={' '}
                        {Math.round(q.price_sell * scuCapacity).toLocaleString('es-ES')}
                      </span>
                      {isAutoLoadTerminal(q) && <span className="result-tag">Auto-Load</span>}
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        </>
      )}

      {mode === 'refinery' && (
        <>
          <div className="status-card">
            <div className="field-label" style={{ marginBottom: 6 }}>
              DÓNDE REFINAR CON MAYOR RENDIMIENTO (+YIELD %)
            </div>
            <div className="fracture-grid">
              <label className="roi-field">
                <span>Mineral a refinar</span>
                <select
                  className="filter-select"
                  value={refMineral}
                  onChange={(e) => setRefMineral(e.target.value)}
                >
                  {REFINERY_MINERALS.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              </label>
              <label className="roi-field">
                <span>Sistema Solar</span>
                <select
                  className="filter-select"
                  value={refSystem}
                  onChange={(e) =>
                    setRefSystem(e.target.value as 'Todos' | 'Stanton' | 'Pyro' | 'Nyx')
                  }
                >
                  <option value="Todos">Todos</option>
                  <option value="Stanton">Stanton</option>
                  <option value="Pyro">Pyro</option>
                  <option value="Nyx">Nyx</option>
                </select>
              </label>
            </div>

            {/* Métodos óptimos de refinación */}
            <div className="om-grid" style={{ marginTop: 8 }}>
              {REFINERY_METHODS.map((m) => (
                <div key={m.name} className="om-chip om-nearest" style={{ flexDirection: 'column', alignItems: 'flex-start', gap: 1 }}>
                  <strong style={{ fontSize: '0.66rem' }}>{m.name.split(' ')[0]}</strong>
                  <span style={{ fontSize: '0.64rem', color: 'var(--ok)' }}>{m.yieldLabel}</span>
                  <span style={{ fontSize: '0.6rem', color: 'var(--muted)' }}>{m.speed}</span>
                </div>
              ))}
            </div>
          </div>

          <div className="results-list">
            {refineryRanking.map((st, idx) => (
              <div
                key={st.name}
                className="result-card row-between"
                style={idx === 0 && st.bonus > 0 ? { borderColor: 'rgba(212, 175, 55, 0.55)' } : undefined}
              >
                <div>
                  <div className="result-name">
                    {idx === 0 && st.bonus > 0 && (
                      <Trophy
                        size={12}
                        style={{ color: 'var(--gold)', verticalAlign: 'middle', marginRight: 4 }}
                      />
                    )}
                    {st.name}
                  </div>
                  <div className="muted-sm">Sistema {st.system} · Mineral: {refMineral}</div>
                </div>
                <span
                  className="result-meta tabular-nums"
                  style={{
                    color:
                      st.bonus > 0 ? 'var(--ok)' : st.bonus < 0 ? '#fca5a5' : 'var(--muted)',
                    fontSize: '0.9rem',
                  }}
                >
                  {st.bonus > 0 ? `+${st.bonus}%` : `${st.bonus}%`}
                </span>
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
};
