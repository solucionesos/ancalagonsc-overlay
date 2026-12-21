import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowRight, Coins, PackageCheck, RefreshCw, Search, Truck } from 'lucide-react';
import type { CommodityQuote, OverlayConfig, TradeRoute } from '../types';

const SHIP_SCU_PRESETS = [
  { label: '46 SCU', scu: 46 },
  { label: '96 SCU', scu: 96 },
  { label: '174 SCU', scu: 174 },
  { label: '696 SCU', scu: 696 },
];

const QUICK_COMMODITIES = ['RMC', 'Construction Materials', 'Quantainium', 'Gold', 'Beryl'];

interface TradePanelProps {
  config: OverlayConfig;
}

function isAutoLoadTerminal(q: CommodityQuote): boolean {
  return q.is_auto_load === 1 || q.is_auto_load === true;
}

export const TradePanel: React.FC<TradePanelProps> = ({ config }) => {
  const [mode, setMode] = useState<'routes' | 'prices'>('routes');
  const [quotes, setQuotes] = useState<CommodityQuote[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Filtros de rutas
  const [scuCapacity, setScuCapacity] = useState<number>(96);
  const [maxBudget, setMaxBudget] = useState<number>(0);
  const [onlyAutoLoad, setOnlyAutoLoad] = useState<boolean>(false);
  const [sameSystemOnly, setSameSystemOnly] = useState<boolean>(true);

  // Buscador de precios / salvamento
  const [priceQuery, setPriceQuery] = useState<string>('RMC');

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
      // Tomamos los 3 más baratos de compra y 3 mejores de venta para rapidez en overlay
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

  const priceMatches = useMemo(() => {
    const q = priceQuery.trim().toLowerCase();
    if (!q) return [];
    return quotes
      .filter((item) => {
        const name = item.commodity_name.toLowerCase();
        if (q === 'rmc') return name.includes('recycled') || name.includes('rmc');
        return name.includes(q) || item.terminal_name.toLowerCase().includes(q);
      })
      .sort((a, b) => b.price_sell - a.price_sell)
      .slice(0, 25);
  }, [quotes, priceQuery]);

  return (
    <div className="dock-section">
      <div className="row-between">
        <div className="pill-row">
          <button
            type="button"
            className={`pill-btn ${mode === 'routes' ? 'active' : ''}`}
            onClick={() => setMode('routes')}
          >
            <Truck size={11} style={{ verticalAlign: 'middle', marginRight: 4 }} />
            Rutas SCU
          </button>
          <button
            type="button"
            className={`pill-btn ${mode === 'prices' ? 'active' : ''}`}
            onClick={() => setMode('prices')}
          >
            <Coins size={11} style={{ verticalAlign: 'middle', marginRight: 4 }} />
            Precios / Salvamento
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

      {mode === 'routes' ? (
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
      ) : (
        <>
          <div className="search-box">
            <Search size={14} />
            <input
              type="text"
              value={priceQuery}
              onChange={(e) => setPriceQuery(e.target.value)}
              placeholder="Buscar mercancía o terminal (RMC, Quantainium…)"
            />
          </div>

          <div className="pill-row">
            {QUICK_COMMODITIES.map((c) => (
              <button
                key={c}
                type="button"
                className={`pill-btn ${priceQuery.toLowerCase() === c.toLowerCase() ? 'active' : ''}`}
                onClick={() => setPriceQuery(c)}
              >
                {c}
              </button>
            ))}
          </div>

          <div className="results-list">
            {priceMatches.length === 0 ? (
              <div className="empty-state">Sin cotizaciones para “{priceQuery}”.</div>
            ) : (
              priceMatches.map((q, idx) => (
                <div key={`${q.commodity_name}-${q.terminal_name}-${idx}`} className="result-card">
                  <div className="result-top">
                    <span className="result-name">{q.terminal_name}</span>
                    {isAutoLoadTerminal(q) && <span className="result-tag">Auto-Load</span>}
                  </div>
                  <div className="result-bottom">
                    <span>
                      {q.commodity_name} · {q.star_system_name}
                    </span>
                    <span className="result-meta tabular-nums">
                      {q.price_sell > 0
                        ? `Vende ${q.price_sell.toLocaleString('es-ES')}`
                        : `Compra ${q.price_buy.toLocaleString('es-ES')}`}{' '}
                      aUEC
                    </span>
                  </div>
                </div>
              ))
            )}
          </div>
        </>
      )}
    </div>
  );
};
