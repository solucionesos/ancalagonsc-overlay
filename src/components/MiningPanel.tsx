import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Crosshair,
  Flame,
  Pickaxe,
  Plus,
  Radio,
  ScanLine,
  SlidersHorizontal,
  Trash2,
  Users,
} from 'lucide-react';
import { bridgeScanMiningRs, DEFAULT_ROI } from '../services/bridge';
import type { AltarState, OverlayConfig, RefineryJob, RoiRect, RsScanResult } from '../types';

interface MineralSignature {
  name: string;
  rs: number;
  tier: 'mitico' | 'raro' | 'comun';
  group: string;
}

// Tabla oficial de firmas RS base por mineral (Star Citizen LIVE)
const EMISSION_DATA: MineralSignature[] = [
  { name: 'Quantainium', rs: 3170, tier: 'mitico', group: 'Espacio / Superficie' },
  { name: 'Stileron', rs: 3200, tier: 'mitico', group: 'Pyro / Raro' },
  { name: 'Riccite', rs: 3230, tier: 'mitico', group: 'Pyro / Raro' },
  { name: 'Bexalite', rs: 3260, tier: 'raro', group: 'Alta Pureza' },
  { name: 'Taranite', rs: 3290, tier: 'raro', group: 'Alta Pureza' },
  { name: 'Borase', rs: 3320, tier: 'raro', group: 'Media-Alta' },
  { name: 'Gold', rs: 3350, tier: 'raro', group: 'Media-Alta' },
  { name: 'Laranite', rs: 3380, tier: 'raro', group: 'Media-Alta' },
  { name: 'Beryl', rs: 3410, tier: 'raro', group: 'Media' },
  { name: 'Agricium', rs: 3440, tier: 'raro', group: 'Media' },
  { name: 'Hephaestanite', rs: 3470, tier: 'comun', group: 'Media' },
  { name: 'Tungsten', rs: 3500, tier: 'comun', group: 'Común' },
  { name: 'Titanium', rs: 3530, tier: 'comun', group: 'Común' },
  { name: 'Iron', rs: 3560, tier: 'comun', group: 'Común' },
  { name: 'Quartz', rs: 3590, tier: 'comun', group: 'Común' },
  { name: 'Corundum', rs: 3620, tier: 'comun', group: 'Común' },
  { name: 'Copper', rs: 3650, tier: 'comun', group: 'Común' },
  { name: 'Tin', rs: 3680, tier: 'comun', group: 'Común' },
  { name: 'Aluminum', rs: 3710, tier: 'comun', group: 'Común' },
  { name: 'Silicon', rs: 3740, tier: 'comun', group: 'Común' },
  { name: 'Savrilium', rs: 3800, tier: 'mitico', group: 'Pyro / Especial' },
  { name: 'Lindinium', rs: 3850, tier: 'raro', group: 'Pyro / Especial' },
  { name: 'Torite', rs: 3900, tier: 'raro', group: 'Pyro / Especial' },
  { name: 'Janalite', rs: 4000, tier: 'mitico', group: 'Cueva / Mano' },
  { name: 'Hadanite', rs: 4150, tier: 'raro', group: 'ROC / Superficie' },
  { name: 'Ice', rs: 4300, tier: 'comun', group: 'Cinturón / Hielo' },
];

interface RsMatch {
  mineral: MineralSignature;
  count: number;
  expected: number;
  delta: number;
}

function solveRsSignature(rsValue: number): RsMatch[] {
  if (!Number.isFinite(rsValue) || rsValue < 3000 || rsValue > 70000) return [];
  const matches: RsMatch[] = [];
  for (const mineral of EMISSION_DATA) {
    const count = Math.round(rsValue / mineral.rs);
    if (count < 1 || count > 16) continue;
    const expected = count * mineral.rs;
    const delta = Math.abs(rsValue - expected);
    if (delta <= 25) {
      matches.push({ mineral, count, expected, delta });
    }
  }
  return matches.sort((a, b) => {
    if (a.delta !== b.delta) return a.delta - b.delta;
    const tierOrder = { mitico: 0, raro: 1, comun: 2 };
    return tierOrder[a.mineral.tier] - tierOrder[b.mineral.tier];
  });
}

interface LaserHead {
  id: string;
  label: string;
  size: 1 | 2;
  power: number;
  resMod: number; // ej. -0.30 reduce resistencia 30%
  instMod: number;
}

const LASER_HEADS: LaserHead[] = [
  { id: 'helix1', label: 'Helix I (S1)', size: 1, power: 3150, resMod: -0.3, instMod: 0 },
  { id: 'helix2', label: 'Helix II (S2)', size: 2, power: 4080, resMod: -0.3, instMod: 0 },
  { id: 'hof1', label: 'Hofstede-S1', size: 1, power: 2100, resMod: -0.3, instMod: -0.1 },
  { id: 'hof2', label: 'Hofstede-S2', size: 2, power: 3360, resMod: -0.3, instMod: -0.1 },
  { id: 'klein1', label: 'Klein-S1', size: 1, power: 2400, resMod: -0.45, instMod: 0.1 },
  { id: 'klein2', label: 'Klein-S2', size: 2, power: 3600, resMod: -0.45, instMod: 0.1 },
  { id: 'impact1', label: 'Impact I (S1)', size: 1, power: 2250, resMod: 0.1, instMod: -0.1 },
  { id: 'impact2', label: 'Impact II (S2)', size: 2, power: 3300, resMod: 0.1, instMod: -0.1 },
  { id: 'arbor1', label: 'Arbor MH1', size: 1, power: 1890, resMod: 0.25, instMod: -0.35 },
  { id: 'arbor2', label: 'Arbor MH2', size: 2, power: 2400, resMod: 0.25, instMod: -0.35 },
  { id: 'lancet1', label: 'Lancet MH1', size: 1, power: 1680, resMod: -0.25, instMod: -0.2 },
  { id: 'lancet2', label: 'Lancet MH2', size: 2, power: 2520, resMod: -0.25, instMod: -0.2 },
];

interface MiningModule {
  id: string;
  label: string;
  powerMult: number;
  resMod: number;
}

const MINING_MODULES: MiningModule[] = [
  { id: 'surge', label: 'Surge (+50% pot)', powerMult: 1.5, resMod: -0.15 },
  { id: 'stampede', label: 'Stampede (+35% pot)', powerMult: 1.35, resMod: 0 },
  { id: 'sabir', label: 'Sabir (-50% res)', powerMult: 1.0, resMod: -0.5 },
  { id: 'rieger3', label: 'Rieger-C3 (+25% pot)', powerMult: 1.25, resMod: 0 },
  { id: 'focus3', label: 'Focus III (-15% res)', powerMult: 0.95, resMod: -0.15 },
  { id: 'brandt', label: 'Brandt (estab.)', powerMult: 1.0, resMod: -0.1 },
];

const ROI_PRESETS: Array<{ label: string; roi: RoiRect }> = [
  { label: '1080p', roi: { x: 1120, y: 360, width: 340, height: 220 } },
  { label: '1440p', roi: { x: 1490, y: 480, width: 460, height: 290 } },
  { label: '4K', roi: { x: 2240, y: 720, width: 680, height: 440 } },
];

const REFINERY_STATIONS = [
  'ARC-L1 Wide Forest',
  'ARC-L2 Lively Pathway',
  'CRU-L1 Ambitious Dream',
  'HUR-L1 Green Glade',
  'HUR-L2 Faithful Dream',
  'MIC-L1 Shallow Frontier',
  'MIC-L2 Long Forest',
  'Pyro — Checkmate',
  'Pyro — Orbituary',
  'Pyro — Ruin Station',
  'Nyx — Levski',
];

function formatRemShort(ms: number): string {
  if (ms <= 0) return 'LISTA';
  const s = Math.floor(ms / 1000);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return h > 0 ? `${h}h ${String(m).padStart(2, '0')}m` : `${m}m ${String(s % 60).padStart(2, '0')}s`;
}

interface MiningPanelProps {
  config: OverlayConfig;
  altar: AltarState;
  refineryJobs: RefineryJob[];
  onCreateRefineryJob: (payload: {
    station: string;
    mineral: string;
    scu: number;
    method: string;
    duration_mins: number;
    is_fleet_offering: boolean;
  }) => Promise<void>;
  onCollectRefineryJob: (job: RefineryJob) => Promise<void>;
  onDeleteRefineryJob: (id: string) => Promise<void>;
  onUpdateConfig: (next: OverlayConfig) => void;
}

export const MiningPanel: React.FC<MiningPanelProps> = ({
  config,
  altar,
  refineryJobs,
  onCreateRefineryJob,
  onCollectRefineryJob,
  onDeleteRefineryJob,
  onUpdateConfig,
}) => {
  const [rsInput, setRsInput] = useState<string>('');
  const [scanning, setScanning] = useState(false);
  const [autoScan, setAutoScan] = useState(false);
  const [lastOcr, setLastOcr] = useState<RsScanResult | null>(null);
  const [ocrError, setOcrError] = useState<string | null>(null);
  const [showRoi, setShowRoi] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const [showRefForm, setShowRefForm] = useState(false);
  const [refStation, setRefStation] = useState(REFINERY_STATIONS[0]);
  const [refMineral, setRefMineral] = useState('Quantainium');
  const [refScu, setRefScu] = useState('16');
  const [refMins, setRefMins] = useState('180');
  const [refFleet, setRefFleet] = useState(false);
  const [savingRef, setSavingRef] = useState(false);

  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 5000);
    return () => window.clearInterval(id);
  }, []);

  // Mapa de materiales faltantes en el Altar de Blueprints
  const altarMissingByName = useMemo(() => {
    const totals: Record<string, number> = {};
    for (const entry of altar.entries) {
      for (const p of entry.parts) {
        const key = p.label.toLowerCase();
        totals[key] = (totals[key] || 0) + p.amount * entry.quantity;
      }
    }
    const missing: Array<{ key: string; rem: number }> = [];
    for (const [key, req] of Object.entries(totals)) {
      const have = altar.collected[key] || 0;
      const rem = Math.max(0, req - have);
      if (rem > 0) missing.push({ key, rem });
    }
    return missing;
  }, [altar]);

  const getAltarMissingForMineral = (mineralName: string): number => {
    const low = mineralName.toLowerCase();
    return altarMissingByName
      .filter((m) => m.key.includes(low) || low.includes(m.key))
      .reduce((acc, m) => acc + m.rem, 0);
  };

  // Calculadora de Fractura
  const [laserId, setLaserId] = useState<string>('helix1');
  const [activeMods, setActiveMods] = useState<string[]>(['rieger3']);
  const [lasersCount, setLasersCount] = useState<number>(1);
  const [rockMass, setRockMass] = useState<number>(14500);
  const [rockRes, setRockRes] = useState<number>(28);

  const roi = config.mining_roi || DEFAULT_ROI;
  const scanningRef = useRef(false);

  const runOcrScan = async () => {
    if (scanningRef.current) return;
    scanningRef.current = true;
    setScanning(true);
    setOcrError(null);
    try {
      const res = await bridgeScanMiningRs(roi);
      setLastOcr(res);
      if (res.best_rs) {
        setRsInput(String(res.best_rs));
      }
    } catch (e) {
      setOcrError(e instanceof Error ? e.message : String(e));
    } finally {
      scanningRef.current = false;
      setScanning(false);
    }
  };

  useEffect(() => {
    if (!autoScan) return;
    void runOcrScan();
    const id = window.setInterval(() => {
      void runOcrScan();
    }, 2600);
    return () => window.clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoScan, roi.x, roi.y, roi.width, roi.height]);

  const parsedRs = Number(rsInput.replace(/[^\d]/g, ''));
  const matches = useMemo(() => solveRsSignature(parsedRs), [parsedRs]);

  const toggleModule = (modId: string) => {
    setActiveMods((prev) =>
      prev.includes(modId) ? prev.filter((id) => id !== modId) : [...prev, modId],
    );
  };

  const fractureStats = useMemo(() => {
    const head = LASER_HEADS.find((l) => l.id === laserId) || LASER_HEADS[0];
    let powerMult = 1;
    let resDelta = head.resMod;
    for (const mid of activeMods) {
      const mod = MINING_MODULES.find((m) => m.id === mid);
      if (!mod) continue;
      powerMult *= mod.powerMult;
      resDelta += mod.resMod;
    }
    const rawPower = head.power * powerMult * lasersCount;
    const effectiveRes = Math.max(0, Math.min(0.95, rockRes / 100 + resDelta));
    const effectivePower = rawPower * (1 - effectiveRes);
    // Heurística calibrada para SC 4.x/5.x: masa rompible ≈ potencia efectiva × 5.2
    const maxCrackableMass = Math.round(effectivePower * 5.2);
    const ratio = rockMass > 0 ? maxCrackableMass / rockMass : 1;

    let verdict: { label: string; color: string; hint: string };
    if (ratio >= 1.15) {
      verdict = {
        label: 'FRACTURA SEGURA',
        color: 'var(--ok)',
        hint: 'Potencia sobrada para romper la veta con control.',
      };
    } else if (ratio >= 0.9) {
      verdict = {
        label: 'FRACTURA JUSTA — USA MÓDULOS',
        color: 'var(--warn)',
        hint: 'Activa Surge/Sabir o acércate al rango óptimo del láser.',
      };
    } else {
      verdict = {
        label: 'REQUIERE APOYO DE LA COFRADÍA',
        color: 'var(--crimson)',
        hint: `Masa excede tu láser (${Math.round(ratio * 100)}%). Suma otra Prospector o MOLE.`,
      };
    }

    return {
      effectivePower: Math.round(effectivePower),
      effectiveResPct: Math.round(effectiveRes * 100),
      maxCrackableMass,
      verdict,
    };
  }, [laserId, activeMods, lasersCount, rockMass, rockRes]);

  const updateRoiField = (field: keyof RoiRect, value: number) => {
    onUpdateConfig({
      ...config,
      mining_roi: {
        ...roi,
        [field]: Number.isFinite(value) ? value : 0,
      },
    });
  };

  return (
    <div className="dock-section">
      {/* ── ESCÁNER DE FIRMAS RS (COFRADÍA DE LA VETA OSCURA) ── */}
      <div className="status-card">
        <div className="row-between">
          <span className="field-label" style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
            <Pickaxe size={13} /> COFRADÍA DE LA VETA OSCURA · ESCÁNER RS
          </span>
          <button
            type="button"
            className="mini-btn"
            onClick={() => setShowRoi((v) => !v)}
            title="Calibrar región OCR en pantalla"
          >
            <SlidersHorizontal size={11} style={{ marginRight: 3 }} />
            ROI
          </button>
        </div>

        <div className="search-row" style={{ marginTop: 8 }}>
          <div className="search-box">
            <Radio size={14} />
            <input
              type="text"
              inputMode="numeric"
              value={rsInput}
              onChange={(e) => setRsInput(e.target.value)}
              placeholder="Firma RS (ej. 6340, 12680…)"
            />
          </div>
          <button
            type="button"
            className="btn-gold-sm"
            onClick={() => void runOcrScan()}
            disabled={scanning}
            title="Capturar pantalla y leer RS con OCR nativo de Windows"
          >
            <ScanLine size={13} className={scanning ? 'spin' : ''} />
            {scanning ? 'OCR…' : 'OCR'}
          </button>
          <button
            type="button"
            className={`mini-btn ${autoScan ? 'active-gold' : ''}`}
            onClick={() => setAutoScan((v) => !v)}
            title="Escanear automáticamente cada 2.6 segundos"
          >
            {autoScan ? 'Auto ON' : 'Auto'}
          </button>
        </div>

        {showRoi && (
          <div className="roi-box">
            <div className="row-between">
              <span style={{ fontSize: '0.72rem', color: 'var(--muted)' }}>
                Región de captura OCR (píxeles):
              </span>
              <div className="pill-row">
                {ROI_PRESETS.map((p) => (
                  <button
                    key={p.label}
                    type="button"
                    className="pill-btn"
                    onClick={() => onUpdateConfig({ ...config, mining_roi: p.roi })}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            </div>
            <div className="roi-grid">
              {(['x', 'y', 'width', 'height'] as Array<keyof RoiRect>).map((k) => (
                <label key={k} className="roi-field">
                  <span>{k.toUpperCase()}</span>
                  <input
                    type="number"
                    className="text-input"
                    value={roi[k]}
                    onChange={(e) => updateRoiField(k, Number(e.target.value))}
                  />
                </label>
              ))}
            </div>
          </div>
        )}

        {ocrError && (
          <div style={{ fontSize: '0.72rem', color: '#fca5a5', marginTop: 6 }}>{ocrError}</div>
        )}

        {lastOcr && lastOcr.numbers.length > 0 && (
          <div className="pill-row" style={{ marginTop: 6 }}>
            <span style={{ fontSize: '0.7rem', color: 'var(--muted)' }}>Detectados:</span>
            {lastOcr.numbers.slice(0, 6).map((num) => (
              <button
                key={num}
                type="button"
                className={`pill-btn tabular-nums ${parsedRs === num ? 'active' : ''}`}
                onClick={() => setRsInput(String(num))}
              >
                {num.toLocaleString('es-ES')}
              </button>
            ))}
          </div>
        )}

        {matches.length > 0 ? (
          <div className="results-list" style={{ marginTop: 8 }}>
            {matches.slice(0, 5).map((m) => {
              const missingInAltar = getAltarMissingForMineral(m.mineral.name);
              return (
                <div
                  key={`${m.mineral.name}-${m.count}`}
                  className="result-card row-between"
                  style={missingInAltar > 0 ? { borderColor: 'var(--gold)' } : undefined}
                >
                  <div>
                    <div className="result-name">
                      {m.mineral.name}{' '}
                      <span className={`tier-badge tier-${m.mineral.tier}`}>
                        {m.mineral.tier === 'mitico'
                          ? 'MÍTICO'
                          : m.mineral.tier === 'raro'
                            ? 'RARO'
                            : 'COMÚN'}
                      </span>
                      {missingInAltar > 0 && (
                        <span className="tier-badge tier-mitico" title="Requerido por tus blueprints en el Altar">
                          ALTAR (-{missingInAltar})
                        </span>
                      )}
                    </div>
                    <div style={{ fontSize: '0.72rem', color: 'var(--muted)' }}>
                      {m.mineral.group} · Base {m.mineral.rs} RS (Δ {m.delta})
                    </div>
                  </div>
                  <div style={{ textAlign: 'right' }}>
                    <div className="result-meta tabular-nums" style={{ fontSize: '0.95rem' }}>
                      {m.count} {m.count === 1 ? 'roca' : 'rocas'}
                    </div>
                    <div style={{ fontSize: '0.68rem', color: 'var(--muted)' }}>
                      Exacto: {m.expected}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div style={{ fontSize: '0.75rem', color: 'var(--muted)', marginTop: 8 }}>
            {parsedRs >= 3000
              ? 'Sin coincidencia exacta (±25 RS). Verifica que sea una firma de grupo minero.'
              : 'Escribe la firma RS del escáner o pulsa OCR para identificar la veta al instante.'}
          </div>
        )}
      </div>

      {/* ── CALCULADORA DE FRACTURA RÁPIDA ── */}
      <div className="status-card">
        <div className="row-between">
          <span className="field-label" style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
            <Flame size={13} /> CALCULADORA DE FRACTURA
          </span>
          <span style={{ fontSize: '0.7rem', color: 'var(--muted)' }}>
            Láseres activos: {lasersCount}
          </span>
        </div>

        <div className="fracture-grid" style={{ marginTop: 8 }}>
          <label className="roi-field">
            <span>Cabezal Láser</span>
            <select
              className="text-input"
              value={laserId}
              onChange={(e) => setLaserId(e.target.value)}
            >
              {LASER_HEADS.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.label} ({l.power})
                </option>
              ))}
            </select>
          </label>

          <label className="roi-field">
            <span>Naves / Láseres</span>
            <div className="pill-row" style={{ marginTop: 2 }}>
              {[1, 2, 3, 4].map((n) => (
                <button
                  key={n}
                  type="button"
                  className={`pill-btn tabular-nums ${lasersCount === n ? 'active' : ''}`}
                  onClick={() => setLasersCount(n)}
                >
                  ×{n}
                </button>
              ))}
            </div>
          </label>

          <label className="roi-field">
            <span>Masa Roca (t)</span>
            <input
              type="number"
              className="text-input tabular-nums"
              value={rockMass}
              step={500}
              min={500}
              onChange={(e) => setRockMass(Math.max(0, Number(e.target.value)))}
            />
          </label>

          <label className="roi-field">
            <span>Resistencia (%)</span>
            <input
              type="number"
              className="text-input tabular-nums"
              value={rockRes}
              min={0}
              max={95}
              onChange={(e) => setRockRes(Math.max(0, Math.min(95, Number(e.target.value))))}
            />
          </label>
        </div>

        <div className="pill-row" style={{ marginTop: 8 }}>
          {MINING_MODULES.map((m) => (
            <button
              key={m.id}
              type="button"
              className={`pill-btn ${activeMods.includes(m.id) ? 'active' : ''}`}
              onClick={() => toggleModule(m.id)}
            >
              {m.label}
            </button>
          ))}
        </div>

        <div
          className="verdict-box"
          style={{ borderColor: fractureStats.verdict.color, marginTop: 8 }}
        >
          <div className="row-between">
            <strong style={{ color: fractureStats.verdict.color, fontSize: '0.82rem' }}>
              <Crosshair size={12} style={{ verticalAlign: 'middle', marginRight: 4 }} />
              {fractureStats.verdict.label}
            </strong>
            <span className="tabular-nums" style={{ fontSize: '0.74rem', color: 'var(--gold)' }}>
              Máx ~{fractureStats.maxCrackableMass.toLocaleString('es-ES')} t
            </span>
          </div>
          <div style={{ fontSize: '0.72rem', color: 'var(--silver)', marginTop: 3 }}>
            {fractureStats.verdict.hint}
          </div>
          <div style={{ fontSize: '0.68rem', color: 'var(--muted)', marginTop: 3 }}>
            Potencia efectiva: {fractureStats.effectivePower.toLocaleString('es-ES')} · Resistencia
            neta: {fractureStats.effectiveResPct}%
          </div>
        </div>
      </div>

      {/* ── ÓRDENES DE REFINERÍA CONECTADAS AL ALTAR ── */}
      <div className="status-card">
        <div className="row-between" style={{ marginBottom: 6 }}>
          <span className="field-label" style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
            <Clock size={13} /> ÓRDENES DE REFINERÍA ({refineryJobs.filter((j) => !j.collected).length})
          </span>
          <button
            type="button"
            className="btn-gold-sm"
            onClick={() => setShowRefForm((v) => !v)}
          >
            <Plus size={11} /> {showRefForm ? 'Cerrar' : 'Nueva'}
          </button>
        </div>

        {showRefForm && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginBottom: 8 }}>
            <div className="fracture-grid">
              <select
                className="text-input"
                style={{ padding: '0.3rem', fontSize: '0.74rem' }}
                value={refStation}
                onChange={(e) => setRefStation(e.target.value)}
              >
                {REFINERY_STATIONS.map((s) => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </select>
              <input
                type="text"
                className="text-input"
                style={{ padding: '0.3rem 0.45rem', fontSize: '0.74rem' }}
                placeholder="Mineral (ej. Quantainium)"
                value={refMineral}
                onChange={(e) => setRefMineral(e.target.value)}
              />
              <input
                type="number"
                className="text-input tabular-nums"
                style={{ padding: '0.3rem 0.45rem', fontSize: '0.74rem' }}
                placeholder="SCU"
                value={refScu}
                onChange={(e) => setRefScu(e.target.value)}
              />
              <input
                type="number"
                className="text-input tabular-nums"
                style={{ padding: '0.3rem 0.45rem', fontSize: '0.74rem' }}
                placeholder="Minutos"
                value={refMins}
                onChange={(e) => setRefMins(e.target.value)}
              />
            </div>
            <div className="row-between">
              <label className="toggle-inline" style={{ fontSize: '0.72rem' }}>
                <input
                  type="checkbox"
                  checked={refFleet}
                  onChange={(e) => setRefFleet(e.target.checked)}
                />
                <span>Ofrenda para la Flota</span>
              </label>
              <button
                type="button"
                className="btn-gold-sm"
                disabled={savingRef}
                onClick={async () => {
                  if (!refMineral.trim()) return;
                  setSavingRef(true);
                  try {
                    await onCreateRefineryJob({
                      station: refStation,
                      mineral: refMineral.trim(),
                      scu: Math.max(0.5, Number(refScu) || 1),
                      method: 'Dinyx Solventation',
                      duration_mins: Math.max(1, Number(refMins) || 60),
                      is_fleet_offering: refFleet,
                    });
                    setShowRefForm(false);
                  } finally {
                    setSavingRef(false);
                  }
                }}
              >
                {savingRef ? 'Guardando…' : 'Registrar'}
              </button>
            </div>
          </div>
        )}

        {refineryJobs.length === 0 ? (
          <div className="muted-sm">
            Registra tus trabajos de refinería para recibir aviso EVA al terminar y sumarlos al
            Altar en 1 clic.
          </div>
        ) : (
          <div className="results-list" style={{ maxHeight: 170, overflowY: 'auto' }}>
            {refineryJobs.slice(0, 10).map((job) => {
              const remMs = job.finishes_at - now;
              const ready = !job.collected && remMs <= 0;
              return (
                <div
                  key={job.id}
                  className="result-card row-between"
                  style={{
                    borderColor: ready ? 'var(--ok)' : undefined,
                    opacity: job.collected ? 0.5 : 1,
                  }}
                >
                  <div style={{ minWidth: 0 }}>
                    <div className="result-name">
                      {job.mineral} ({job.scu} SCU)
                      {job.is_fleet_offering && (
                        <span className="tier-badge tier-raro">
                          <Users size={9} style={{ verticalAlign: 'middle', marginRight: 2 }} />
                          FLOTA
                        </span>
                      )}
                    </div>
                    <div className="muted-sm tabular-nums">
                      {job.station} ·{' '}
                      <strong style={{ color: ready ? 'var(--ok)' : 'var(--gold)' }}>
                        {job.collected ? 'Recolectada' : formatRemShort(remMs)}
                      </strong>
                    </div>
                  </div>
                  <div style={{ display: 'inline-flex', gap: 4, flexShrink: 0 }}>
                    {!job.collected && (
                      <button
                        type="button"
                        className="btn-gold-sm"
                        title="Marcar recolectada y sumar al Altar"
                        onClick={() => void onCollectRefineryJob(job)}
                      >
                        <CheckCircle2 size={11} /> Altar
                      </button>
                    )}
                    <button
                      type="button"
                      className="mini-btn danger"
                      title="Eliminar orden"
                      onClick={() => void onDeleteRefineryJob(job.id)}
                    >
                      <Trash2 size={11} />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
