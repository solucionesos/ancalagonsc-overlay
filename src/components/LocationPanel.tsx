import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Bookmark,
  Check,
  Compass,
  Copy,
  Crosshair,
  Moon,
  Navigation,
  Radar,
  RefreshCw,
  ScanText,
  Search,
  Send,
  Sun,
  Trash2,
  X,
} from 'lucide-react';
import {
  bridgeGetCustomPoisPath,
  bridgeGetTargetSolar,
  bridgeImportScunpackedStarmap,
  bridgeScanPoiScreen,
} from '../services/bridge';
import {
  computeOmApproach,
  computeOmTriangulation,
  createTargetFromFix,
  formatDistance,
  formatEta,
  getBodySpecs,
} from '../services/navigation';
import type {
  CatalogPoi,
  LocationFix,
  NavMode,
  NavTarget,
  PoiOcrScanResult,
  RouteSolution,
  SavedPoi,
  SolarInfo,
  SquadWaypointKind,
} from '../types';

interface LocationPanelProps {
  lastFix: LocationFix | null;
  history: LocationFix[];
  savedPois: SavedPoi[];
  poiCatalog: CatalogPoi[];
  discoveredPois: CatalogPoi[];
  ocrHotkey: string;
  onReloadPoiCatalog: () => void;
  navTarget: NavTarget | null;
  navMode: NavMode;
  routeSolution: RouteSolution | null;
  staleQt: boolean;
  driftM: number;
  partyConnected: boolean;
  partyRoom: string;
  onSetNavTarget: (target: NavTarget | null) => void;
  onSetNavMode: (mode: NavMode) => void;
  onSavePoi: (target: NavTarget) => void;
  onDeletePoi: (id: string) => void;
  onShareWaypoint: (target: NavTarget, kind?: SquadWaypointKind) => Promise<void>;
  onSubmitManual: (text: string) => Promise<void>;
}

const DEMO_DAYMAR =
  'Coordinates: x:-18930792611.932774 y:-2610256018.262890 z:117322.252668';

function formatAlt(altM: number): string {
  if (Math.abs(altM) >= 1000) {
    return `${(altM / 1000).toFixed(2)} km`;
  }
  return `${Math.round(altM)} m`;
}

function formatFixSummary(fix: LocationFix): string {
  if (fix.in_space) {
    return `[${fix.system}] ${fix.body_name} (${Math.round(fix.distance_km)} km) | ${fix.raw_text}`;
  }
  return `[${fix.system}] ${fix.body_name} · SCAR ${fix.scar} · ${fix.lat_deg.toFixed(2)}°, ${fix.lon_deg.toFixed(2)}° · Alt ${formatAlt(fix.alt_m)} · ${fix.sun.summary}`;
}

function catalogPoiToTarget(poi: CatalogPoi): NavTarget {
  const specs = getBodySpecs(poi.body_name, poi.om_km);
  return {
    label: poi.name,
    bodyName: poi.body_name,
    system: poi.system,
    latDeg: poi.lat_deg,
    lonDeg: poi.lon_deg,
    altM: poi.alt_m || 0,
    scar: poi.scar || 'POI',
    omKm: poi.om_km ?? specs.omKm,
  };
}

export const LocationPanel: React.FC<LocationPanelProps> = ({
  lastFix,
  history,
  savedPois,
  poiCatalog,
  discoveredPois,
  ocrHotkey,
  onReloadPoiCatalog,
  navTarget,
  navMode,
  routeSolution,
  staleQt,
  driftM,
  partyConnected,
  partyRoom,
  onSetNavTarget,
  onSetNavMode,
  onSavePoi,
  onDeletePoi,
  onShareWaypoint,
  onSubmitManual,
}) => {
  const [input, setInput] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Destino manual (Lat / Lon sobre el cuerpo actual)
  const [destLat, setDestLat] = useState('');
  const [destLon, setDestLon] = useState('');
  const [destLabel, setDestLabel] = useState('');

  // Publicar waypoint desde el juego al Nexo Estelar
  const [wpName, setWpName] = useState('');
  const [wpKind, setWpKind] = useState<SquadWaypointKind>('rally');
  const [sendingWp, setSendingWp] = useState(false);

  // Buscador de POIs + Escáner OCR de Starmap/HUD
  const [poiQuery, setPoiQuery] = useState('');
  const [poiOnlyCurrentBody, setPoiOnlyCurrentBody] = useState(false);
  const [poiCategory, setPoiCategory] = useState<string>('all');
  const [customPoisPath, setCustomPoisPath] = useState('');
  const [ocrScanning, setOcrScanning] = useState(false);
  const [ocrResult, setOcrResult] = useState<PoiOcrScanResult | null>(null);
  const [ocrError, setOcrError] = useState<string | null>(null);
  const [targetSolar, setTargetSolar] = useState<SolarInfo | null>(null);
  const [syncingPois, setSyncingPois] = useState(false);
  const [syncPoisMsg, setSyncPoisMsg] = useState<string | null>(null);

  const handleSyncScunpackedPois = async () => {
    setSyncingPois(true);
    setSyncPoisMsg(null);
    try {
      const res = await fetch(
        'https://raw.githubusercontent.com/StarCitizenWiki/scunpacked-data/master/starmap_positions.json',
      );
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const rawJson = await res.text();
      const count = await bridgeImportScunpackedStarmap(rawJson);
      onReloadPoiCatalog();
      setSyncPoisMsg(`✓ ${count} POIs actualizados desde scunpacked-data`);
    } catch (err) {
      setSyncPoisMsg(
        `Error sincronizando: ${err instanceof Error ? err.message : String(err)}`,
      );
    } finally {
      setSyncingPois(false);
    }
  };

  useEffect(() => {
    void bridgeGetCustomPoisPath().then(setCustomPoisPath);
  }, []);

  useEffect(() => {
    if (!navTarget) {
      setTargetSolar(null);
      return;
    }
    let cancelled = false;
    const loadSolar = () => {
      void bridgeGetTargetSolar(
        navTarget.bodyName,
        navTarget.latDeg,
        navTarget.lonDeg,
        navTarget.altM,
      ).then((info) => {
        if (!cancelled) setTargetSolar(info);
      });
    };
    loadSolar();
    const id = window.setInterval(loadSolar, 30_000);
    return () => {
      cancelled = true;
      window.clearInterval(id);
    };
  }, [navTarget]);

  const omApproach = useMemo(() => {
    if (!navTarget) return null;
    return computeOmApproach(
      navTarget.latDeg,
      navTarget.lonDeg,
      navTarget.altM,
      navTarget.bodyName,
      navTarget.omKm,
    );
  }, [navTarget]);

  const filteredCatalogPois = useMemo(() => {
    const q = poiQuery.trim().toLowerCase();
    const curBody =
      lastFix && !lastFix.in_space ? lastFix.body_name.trim().toLowerCase() : '';
    return poiCatalog
      .filter((p) => {
        if (poiOnlyCurrentBody && curBody && p.body_name.toLowerCase() !== curBody) {
          return false;
        }
        if (poiCategory !== 'all') {
          if (
            poiCategory === 'gamelog' ||
            poiCategory === 'custom' ||
            poiCategory === 'scunpacked'
          ) {
            if (p.source !== poiCategory) return false;
          } else if (p.category !== poiCategory) {
            return false;
          }
        }
        if (!q) return true;
        return (
          p.name.toLowerCase().includes(q) ||
          p.body_name.toLowerCase().includes(q) ||
          p.system.toLowerCase().includes(q) ||
          p.scar.toLowerCase().includes(q)
        );
      })
      .slice(0, 18);
  }, [poiCatalog, poiQuery, poiOnlyCurrentBody, poiCategory, lastFix]);

  const handleScanPoiOcr = async () => {
    setOcrScanning(true);
    setOcrError(null);
    try {
      const extraSaved: CatalogPoi[] = savedPois.map((sp) => ({
        id: sp.id,
        name: sp.label,
        body_name: sp.bodyName,
        system: sp.system,
        category: 'saved',
        lat_deg: sp.latDeg,
        lon_deg: sp.lonDeg,
        alt_m: sp.altM,
        scar: sp.scar,
        om_km: sp.omKm ?? null,
        source: 'saved',
      }));
      const hint = lastFix && !lastFix.in_space ? lastFix.body_name : null;
      const res = await bridgeScanPoiScreen(extraSaved, hint);
      setOcrResult(res);
      if (res.matches.length > 0 && res.matches[0].score >= 85) {
        onSetNavTarget(catalogPoiToTarget(res.matches[0].poi));
      } else if (res.matches.length === 0) {
        setOcrError('No se reconoció ningún POI del catálogo en pantalla. Abre el Starmap o apunta al marcador.');
      }
    } catch (err) {
      setOcrError(err instanceof Error ? err.message : String(err));
    } finally {
      setOcrScanning(false);
    }
  };

  const omDistances = useMemo(() => {
    const refTarget = navTarget;
    if (refTarget) {
      return computeOmTriangulation(
        refTarget.latDeg,
        refTarget.lonDeg,
        refTarget.altM,
        refTarget.bodyName,
        refTarget.omKm,
      );
    }
    if (lastFix && !lastFix.in_space) {
      return computeOmTriangulation(
        lastFix.lat_deg,
        lastFix.lon_deg,
        lastFix.alt_m,
        lastFix.body_name,
        lastFix.om_km,
      );
    }
    return [];
  }, [navTarget, lastFix]);

  const handleSubmit = async (rawText: string) => {
    const trimmed = rawText.trim();
    if (!trimmed) return;
    setError(null);
    setBusy(true);
    try {
      await onSubmitManual(trimmed);
      setInput('');
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const handleCopy = async (text: string, key: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      // Ignorar si el portapapeles no está disponible
    }
  };

  const handleSetManualTarget = () => {
    const lat = Number(destLat);
    const lon = Number(destLon);
    if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) {
      setError('Latitud (-90..90) o Longitud (-180..180) inválida.');
      return;
    }
    setError(null);
    const bodyName = lastFix?.body_name || 'Daymar';
    const system = lastFix?.system || 'STANTON';
    const specs = getBodySpecs(bodyName, lastFix?.om_km);
    onSetNavTarget({
      label: destLabel.trim() || `${bodyName} (${lat.toFixed(1)}°, ${lon.toFixed(1)}°)`,
      bodyName,
      system,
      latDeg: lat,
      lonDeg: lon,
      altM: 0,
      scar: 'WPT',
      omKm: specs.omKm,
    });
  };

  return (
    <div className="dock-section">
      {/* Posición actual (/showlocation) */}
      {lastFix ? (
        <div className="location-card">
          <div className="row-between" style={{ marginBottom: '0.35rem' }}>
            <div>
              <div className="location-body">
                {lastFix.body_name}
                <span className="location-system"> · {lastFix.system}</span>
              </div>
              <div className="muted-sm">
                {lastFix.source === 'clipboard' ? 'Captura automática SC' : 'Entrada manual'}
                {staleQt ? (
                  <span style={{ color: '#fca5a5', marginLeft: 6, fontWeight: 700 }}>
                    · STALE (Salto QT)
                  </span>
                ) : driftM > 500 ? (
                  <span style={{ color: 'var(--warn)', marginLeft: 6, fontWeight: 700 }}>
                    · Deriva {Math.round(driftM)}m
                  </span>
                ) : null}
              </div>
            </div>
            <span className="scar-badge tabular-nums">{lastFix.scar}</span>
          </div>

          {!lastFix.in_space ? (
            <>
              <div className="location-grid tabular-nums">
                <div>
                  <span className="loc-label">LAT</span>
                  <strong>{lastFix.lat_deg.toFixed(3)}°</strong>
                </div>
                <div>
                  <span className="loc-label">LON</span>
                  <strong>{lastFix.lon_deg.toFixed(3)}°</strong>
                </div>
                <div>
                  <span className="loc-label">ALT</span>
                  <strong>{formatAlt(lastFix.alt_m)}</strong>
                </div>
              </div>

              <div className="location-sun-row">
                {lastFix.sun.is_day ? (
                  <Sun size={14} style={{ color: 'var(--gold)', flexShrink: 0 }} />
                ) : (
                  <Moon size={14} style={{ color: '#93c5fd', flexShrink: 0 }} />
                )}
                <span>{lastFix.sun.summary}</span>
                {lastFix.sun.known && (
                  <span className="muted-sm tabular-nums" style={{ marginLeft: 'auto' }}>
                    Elev. {lastFix.sun.elev_deg.toFixed(1)}°
                  </span>
                )}
              </div>
            </>
          ) : (
            <div className="muted-sm tabular-nums" style={{ marginBottom: '0.45rem' }}>
              Distancia al cuerpo más cercano: {Math.round(lastFix.distance_km).toLocaleString()} km
            </div>
          )}

          <div className="row-between" style={{ gap: '0.4rem', marginTop: '0.5rem' }}>
            <button
              type="button"
              className="btn-secondary"
              style={{ flex: 1, justifyContent: 'center' }}
              onClick={() => void handleCopy(formatFixSummary(lastFix), 'summary')}
            >
              {copiedKey === 'summary' ? <Check size={13} /> : <Copy size={13} />}
              <span>{copiedKey === 'summary' ? 'Copiado' : 'Copiar para Escuadra'}</span>
            </button>
            {!lastFix.in_space && (
              <button
                type="button"
                className="btn-gold-sm"
                onClick={() => onSetNavTarget(createTargetFromFix(lastFix))}
                title="Guardar posición actual como destino de regreso"
              >
                <Navigation size={12} /> Fijar Destino
              </button>
            )}
          </div>

          {!lastFix.in_space && (
            <div
              style={{
                marginTop: '0.55rem',
                paddingTop: '0.5rem',
                borderTop: '1px solid rgba(212, 175, 55, 0.2)',
              }}
            >
              <div className="muted-sm" style={{ marginBottom: 4 }}>
                Publicar Waypoint en Nexo Estelar (Sala {partyRoom || 'OBLIVION-ALPHA'}):
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 0.78fr auto auto', gap: '0.28rem' }}>
                <input
                  type="text"
                  className="text-input"
                  style={{ padding: '0.3rem 0.45rem', fontSize: '0.74rem' }}
                  placeholder={`Ej. Veta ${lastFix.body_name}…`}
                  value={wpName}
                  onChange={(e) => setWpName(e.target.value)}
                />
                <select
                  className="text-input"
                  style={{ padding: '0.3rem 0.35rem', fontSize: '0.72rem' }}
                  value={wpKind}
                  onChange={(e) => setWpKind(e.target.value as SquadWaypointKind)}
                >
                  <option value="rally">Reagrup.</option>
                  <option value="mining">Veta Minera</option>
                  <option value="extraction">Extracción</option>
                  <option value="target">Objetivo</option>
                </select>
                <button
                  type="button"
                  className="mini-btn"
                  title="Guardar como Punto de Interés personal (POI)"
                  onClick={() => {
                    onSavePoi(createTargetFromFix(lastFix, wpName.trim() || undefined));
                    setWpName('');
                  }}
                >
                  <Bookmark size={11} style={{ marginRight: 2 }} /> POI
                </button>
                <button
                  type="button"
                  className="btn-gold-sm"
                  disabled={sendingWp}
                  onClick={async () => {
                    setSendingWp(true);
                    try {
                      await onShareWaypoint(
                        createTargetFromFix(lastFix, wpName.trim() || undefined),
                        wpKind,
                      );
                      setWpName('');
                    } finally {
                      setSendingWp(false);
                    }
                  }}
                >
                  <Send size={11} /> {sendingWp ? '…' : 'Nexo'}
                </button>
              </div>
            </div>
          )}
        </div>
      ) : (
        <div className="info-box">
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', marginBottom: '0.2rem' }}>
            <Crosshair size={13} style={{ color: 'var(--gold)' }} />
            <strong>Listener automático `/showlocation` activo</strong>
          </div>
          <div className="muted-sm">
            Escribe <code>/showlocation</code> en el chat de Star Citizen para fijar tu posición
            planetaria, código SCAR, ciclo solar y activar la brújula de rutas.
          </div>
        </div>
      )}

      {/* ── SPRINT 2: NAVEGADOR DE RUTAS & BRÚJULA (HEADING GUIDE) ── */}
      <div className="status-card">
        <div className="row-between" style={{ marginBottom: 6 }}>
          <span
            className="field-label"
            style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}
          >
            <Navigation size={13} /> NAVEGADOR DE RUTAS (HEADING GUIDE)
          </span>
          <div className="pill-row">
            <button
              type="button"
              className={`pill-btn ${navMode === 'great_circle' ? 'active' : ''}`}
              onClick={() => onSetNavMode('great_circle')}
            >
              Gran Círculo
            </button>
            <button
              type="button"
              className={`pill-btn ${navMode === 'rhumb' ? 'active' : ''}`}
              onClick={() => onSetNavMode('rhumb')}
            >
              Constante
            </button>
          </div>
        </div>

        {navTarget ? (
          <div className="route-active-box">
            <div className="row-between">
              <strong style={{ color: 'var(--gold)', fontSize: '0.84rem' }}>
                Destino: {navTarget.label}
              </strong>
              <div style={{ display: 'inline-flex', gap: 4 }}>
                <button
                  type="button"
                  className="mini-btn"
                  onClick={() => onSavePoi(navTarget)}
                  title="Guardar este destino en Mis Puntos de Interés"
                >
                  <Bookmark size={11} />
                </button>
                {partyConnected && (
                  <button
                    type="button"
                    className="mini-btn active-gold"
                    onClick={() => void onShareWaypoint(navTarget)}
                    title={`Compartir destino con la sala ${partyRoom}`}
                  >
                    <Send size={11} />
                  </button>
                )}
                <button
                  type="button"
                  className="mini-btn danger"
                  onClick={() => onSetNavTarget(null)}
                  title="Cancelar ruta"
                >
                  <X size={11} />
                </button>
              </div>
            </div>

            {routeSolution ? (
              <div className="location-grid tabular-nums" style={{ marginTop: 6 }}>
                <div>
                  <span className="loc-label">RUMBO</span>
                  <strong style={{ color: 'var(--gold)' }}>
                    {Math.round(routeSolution.bearingDeg).toString().padStart(3, '0')}°
                  </strong>
                </div>
                <div>
                  <span className="loc-label">DISTANCIA</span>
                  <strong style={{ color: routeSolution.arrived ? 'var(--ok)' : 'var(--text)' }}>
                    {routeSolution.arrived ? 'LLEGADA' : formatDistance(routeSolution.distanceM)}
                  </strong>
                </div>
                <div>
                  <span className="loc-label">ETA</span>
                  <strong>{formatEta(routeSolution.etaSeconds)}</strong>
                </div>
              </div>
            ) : (
              <div className="muted-sm" style={{ marginTop: 5 }}>
                Haz <code>/showlocation</code> en {navTarget.bodyName} para calcular rumbo y
                distancia en vivo.
              </div>
            )}

            {targetSolar && targetSolar.known && (
              <div className="location-sun-row" style={{ marginTop: 6, fontSize: '0.73rem' }}>
                {targetSolar.is_day ? (
                  <Sun size={13} style={{ color: 'var(--gold)', flexShrink: 0 }} />
                ) : (
                  <Moon size={13} style={{ color: '#93c5fd', flexShrink: 0 }} />
                )}
                <span>Destino: {targetSolar.summary}</span>
                <span className="muted-sm tabular-nums" style={{ marginLeft: 'auto' }}>
                  Elev. {targetSolar.elev_deg.toFixed(1)}°
                </span>
              </div>
            )}

            {(staleQt || driftM > 500) && (
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 5,
                  marginTop: 6,
                  fontSize: '0.72rem',
                  color: staleQt ? '#fca5a5' : 'var(--warn)',
                }}
              >
                <AlertTriangle size={12} />
                <span>
                  {staleQt
                    ? 'Salto Quantum detectado: ejecuta /showlocation para recalibrar.'
                    : `Deriva Dead Reckoning (${Math.round(driftM)}m): haz /showlocation para precisión exacta.`}
                </span>
              </div>
            )}
          </div>
        ) : (
          <div className="muted-sm" style={{ marginBottom: 6 }}>
            Fija un destino desde tu historial o ingresa Lat/Lon para activar la cinta de brújula en
            el HUD.
          </div>
        )}

        {/* Destino manual Lat / Lon */}
        <div className="roi-grid" style={{ marginTop: 6, gridTemplateColumns: '1fr 1fr 1.2fr auto' }}>
          <input
            type="number"
            step="0.01"
            className="text-input tabular-nums"
            style={{ padding: '0.3rem 0.45rem', fontSize: '0.76rem' }}
            placeholder="Lat°"
            value={destLat}
            onChange={(e) => setDestLat(e.target.value)}
          />
          <input
            type="number"
            step="0.01"
            className="text-input tabular-nums"
            style={{ padding: '0.3rem 0.45rem', fontSize: '0.76rem' }}
            placeholder="Lon°"
            value={destLon}
            onChange={(e) => setDestLon(e.target.value)}
          />
          <input
            type="text"
            className="text-input"
            style={{ padding: '0.3rem 0.45rem', fontSize: '0.76rem' }}
            placeholder="Etiqueta…"
            value={destLabel}
            onChange={(e) => setDestLabel(e.target.value)}
          />
          <button type="button" className="btn-gold-sm" onClick={handleSetManualTarget}>
            Ir
          </button>
        </div>

        {/* Triangulación OM-1..OM-6 + Asistente de Aproximación */}
        {omDistances.length > 0 && (
          <div style={{ marginTop: 8 }}>
            {omApproach && (
              <div
                style={{
                  padding: '0.32rem 0.48rem',
                  marginBottom: 6,
                  borderRadius: 4,
                  background: 'rgba(212, 175, 55, 0.12)',
                  border: '1px solid rgba(212, 175, 55, 0.35)',
                  fontSize: '0.72rem',
                  color: 'var(--gold)',
                  fontWeight: 600,
                }}
              >
                {omApproach.summary}
              </div>
            )}
            <div className="muted-sm" style={{ marginBottom: 4 }}>
              Triangulación OM ({navTarget ? `hacia ${navTarget.label}` : lastFix?.body_name}):
            </div>
            <div className="om-grid tabular-nums">
              {omDistances.map((om, idx) => (
                <div key={om.id} className={`om-chip ${idx < 3 ? 'om-nearest' : ''}`}>
                  <strong>{om.id}</strong>
                  <span>{om.distanceKm.toFixed(1)} km</span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* ── BUSCADOR DE POIs, DETECTOR GAME.LOG (SURROGATE) Y ESCÁNER OCR STARMAP/HUD ── */}
      <div className="status-card">
        <div className="row-between" style={{ marginBottom: 6 }}>
          <span
            className="field-label"
            style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}
          >
            <Search size={13} /> DESTINOS Y POIs ({poiCatalog.length})
          </span>
          <button
            type="button"
            className="btn-gold-sm"
            disabled={ocrScanning}
            onClick={() => void handleScanPoiOcr()}
            title={`Lee el nombre del POI visible en el Starmap o HUD con OCR nativo (${ocrHotkey})`}
          >
            <ScanText size={12} />
            {ocrScanning ? 'Escaneando…' : `OCR Starmap (${ocrHotkey})`}
          </button>
        </div>

        {/* Resultados de OCR en pantalla */}
        {ocrError && (
          <div style={{ color: '#fca5a5', fontSize: '0.72rem', marginBottom: 6 }}>
            {ocrError}
            {ocrResult && (
              <div className="muted-sm" style={{ marginTop: 3, fontSize: '0.66rem', wordBreak: 'break-word' }}>
                OCR leyó:{' '}
                <code>
                  {ocrResult.raw_text ? ocrResult.raw_text.slice(0, 140) : '(vacío — verifica modo Ventana sin bordes)'}
                </code>
              </div>
            )}
          </div>
        )}
        {ocrResult && ocrResult.matches.length > 0 && (
          <div className="route-active-box" style={{ marginBottom: 8 }}>
            <div className="row-between" style={{ marginBottom: 4 }}>
              <span className="muted-sm" style={{ color: 'var(--gold)' }}>
                OCR detectó {ocrResult.matches.length} coincidencia(s):
              </span>
              <button
                type="button"
                className="mini-btn"
                onClick={() => setOcrResult(null)}
                title="Cerrar resultado OCR"
              >
                <X size={10} />
              </button>
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
              {ocrResult.matches.map((m) => (
                <button
                  key={`${m.poi.id}-${m.poi.source}`}
                  type="button"
                  className="mini-btn active-gold"
                  onClick={() => onSetNavTarget(catalogPoiToTarget(m.poi))}
                  title={`Fijar rumbo a ${m.poi.name} (${m.poi.body_name})`}
                >
                  <Navigation size={10} style={{ marginRight: 3 }} />
                  {m.poi.name} · {m.poi.body_name}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* POIs detectados automáticamente desde Game.log (SURROGATE Alpha 5.0+) */}
        {discoveredPois.length > 0 && (
          <div style={{ marginBottom: 8 }}>
            <div
              className="muted-sm"
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 4,
                color: 'var(--ok)',
                marginBottom: 4,
              }}
            >
              <Radar size={12} />
              <span>Detectados en Game.log ({discoveredPois.length}):</span>
            </div>
            <div className="results-list" style={{ maxHeight: 130, overflowY: 'auto' }}>
              {discoveredPois.slice(0, 8).map((poi) => (
                <div key={poi.id} className="result-card row-between">
                  <div style={{ minWidth: 0 }}>
                    <div className="result-name">{poi.name}</div>
                    <div className="muted-sm tabular-nums">
                      {poi.body_name} · {poi.scar} · {poi.lat_deg.toFixed(2)}°,{' '}
                      {poi.lon_deg.toFixed(2)}°
                    </div>
                  </div>
                  <div style={{ display: 'inline-flex', gap: 4, flexShrink: 0 }}>
                    <button
                      type="button"
                      className="btn-gold-sm"
                      onClick={() => onSetNavTarget(catalogPoiToTarget(poi))}
                    >
                      <Navigation size={11} /> Ir
                    </button>
                    <button
                      type="button"
                      className="mini-btn"
                      title="Guardar en Mis Puntos de Interés"
                      onClick={() => onSavePoi(catalogPoiToTarget(poi))}
                    >
                      <Bookmark size={11} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Buscador del Catálogo de POIs */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: '1fr auto',
            gap: '0.35rem',
            marginBottom: 6,
          }}
        >
          <input
            type="text"
            className="text-input"
            style={{ padding: '0.32rem 0.5rem', fontSize: '0.76rem' }}
            placeholder="Buscar POI (ej. Nam's Hub, Jumptown, Daymar)…"
            value={poiQuery}
            onChange={(e) => setPoiQuery(e.target.value)}
          />
          <select
            className="filter-select"
            style={{ width: 'auto', fontSize: '0.72rem' }}
            value={poiCategory}
            onChange={(e) => setPoiCategory(e.target.value)}
          >
            <option value="all">Todos</option>
            <option value="settlement">Asentamientos</option>
            <option value="outpost">Outposts</option>
            <option value="city">Ciudades</option>
            <option value="cave">Cuevas</option>
            <option value="wreck">Naufragios</option>
            <option value="bunker">Búnkeres</option>
            <option value="scunpacked">scunpacked</option>
            <option value="gamelog">Game.log</option>
            <option value="custom">Custom JSON</option>
          </select>
        </div>

        <div className="row-between" style={{ marginBottom: 6, gap: 6, flexWrap: 'wrap' }}>
          <label className="toggle-inline" style={{ fontSize: '0.72rem' }}>
            <input
              type="checkbox"
              checked={poiOnlyCurrentBody}
              disabled={!lastFix || lastFix.in_space}
              onChange={(e) => setPoiOnlyCurrentBody(e.target.checked)}
            />
            <span>
              Solo planeta actual
              {lastFix && !lastFix.in_space ? ` (${lastFix.body_name})` : ''}
            </span>
          </label>
          <div style={{ display: 'inline-flex', gap: 8, alignItems: 'center' }}>
            <button
              type="button"
              className="link-btn"
              disabled={syncingPois}
              onClick={() => void handleSyncScunpackedPois()}
              title="Descarga la última biblioteca de POIs desde StarCitizenWiki/scunpacked-data"
            >
              <RefreshCw
                size={10}
                className={syncingPois ? 'spin' : ''}
                style={{ verticalAlign: 'middle', marginRight: 3 }}
              />
              {syncingPois ? 'Sincronizando…' : 'Sync POIs'}
            </button>
            <button
              type="button"
              className="link-btn"
              onClick={onReloadPoiCatalog}
              title={`Recargar catálogo y ${customPoisPath}`}
            >
              JSON
            </button>
          </div>
        </div>
        {syncPoisMsg && (
          <div
            className="muted-sm"
            style={{
              marginBottom: 6,
              color: syncPoisMsg.startsWith('✓') ? 'var(--ok)' : '#fca5a5',
            }}
          >
            {syncPoisMsg}
          </div>
        )}

        <div className="results-list" style={{ maxHeight: 195, overflowY: 'auto' }}>
          {filteredCatalogPois.length === 0 ? (
            <div className="muted-sm">Sin POIs para ese filtro.</div>
          ) : (
            filteredCatalogPois.map((poi) => (
              <div key={`${poi.id}-${poi.source}`} className="result-card row-between">
                <div style={{ minWidth: 0 }}>
                  <div className="result-name">
                    {poi.name}
                    {poi.source === 'gamelog' && (
                      <span className="tier-badge tier-mitico">LOG</span>
                    )}
                    {poi.source === 'custom' && (
                      <span className="tier-badge tier-raro">JSON</span>
                    )}
                  </div>
                  <div className="muted-sm tabular-nums">
                    {poi.body_name} ({poi.system}) · {poi.scar} · {poi.lat_deg.toFixed(1)}°,{' '}
                    {poi.lon_deg.toFixed(1)}°
                  </div>
                </div>
                <div style={{ display: 'inline-flex', gap: 4, flexShrink: 0 }}>
                  <button
                    type="button"
                    className="btn-gold-sm"
                    title="Fijar como destino de navegación"
                    onClick={() => onSetNavTarget(catalogPoiToTarget(poi))}
                  >
                    <Navigation size={11} /> Ir
                  </button>
                  <button
                    type="button"
                    className="mini-btn"
                    title="Guardar en Mis Puntos de Interés"
                    onClick={() => onSavePoi(catalogPoiToTarget(poi))}
                  >
                    <Bookmark size={11} />
                  </button>
                  <button
                    type="button"
                    className="mini-btn"
                    title={`Enviar al Nexo Estelar (${partyRoom || 'OBLIVION-ALPHA'})`}
                    onClick={() => void onShareWaypoint(catalogPoiToTarget(poi), 'rally')}
                  >
                    <Send size={11} />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>

        {customPoisPath && (
          <div className="muted-sm" style={{ marginTop: 6, fontSize: '0.66rem', wordBreak: 'break-all' }}>
            POIs propios de la flota: <code>{customPoisPath}</code>
          </div>
        )}
      </div>

      {/* Mis Puntos de Interés (POIs personales guardados en SQLite) */}
      <div className="status-card">
        <div className="row-between" style={{ marginBottom: 6 }}>
          <span
            className="field-label"
            style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}
          >
            <Bookmark size={13} /> MIS PUNTOS DE INTERÉS ({savedPois.length})
          </span>
        </div>
        {savedPois.length === 0 ? (
          <div className="muted-sm">
            Guarda tus ubicaciones favoritas (vetas, búnkeres, bases) pulsando <strong>POI</strong>{' '}
            para fijarlas como destino en 1 clic cuando quieras.
          </div>
        ) : (
          <div className="results-list">
            {savedPois.map((poi) => (
              <div key={poi.id} className="result-card row-between">
                <div style={{ minWidth: 0 }}>
                  <div className="result-name">{poi.label}</div>
                  <div className="muted-sm tabular-nums">
                    {poi.bodyName} · {poi.scar} · {poi.latDeg.toFixed(2)}°, {poi.lonDeg.toFixed(2)}°
                  </div>
                </div>
                <div style={{ display: 'inline-flex', gap: 4, flexShrink: 0 }}>
                  <button
                    type="button"
                    className="btn-gold-sm"
                    title="Fijar como destino de navegación"
                    onClick={() => onSetNavTarget(poi)}
                  >
                    <Navigation size={11} /> Ir
                  </button>
                  <button
                    type="button"
                    className="mini-btn"
                    title={`Enviar al Nexo Estelar (${partyRoom || 'OBLIVION-ALPHA'})`}
                    onClick={() => void onShareWaypoint(poi, 'rally')}
                  >
                    <Send size={11} />
                  </button>
                  <button
                    type="button"
                    className="mini-btn danger"
                    title="Eliminar POI"
                    onClick={() => onDeletePoi(poi.id)}
                  >
                    <Trash2 size={11} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Entrada manual /showlocation */}
      <div className="field-group">
        <label className="field-label">Decodificar `/showlocation` manual / prueba</label>
        <div style={{ display: 'flex', gap: '0.35rem' }}>
          <input
            type="text"
            className="text-input"
            placeholder="Coordinates: x:... y:... z:..."
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') void handleSubmit(input);
            }}
          />
          <button
            type="button"
            className="btn-primary"
            disabled={busy || !input.trim()}
            onClick={() => void handleSubmit(input)}
          >
            <Compass size={13} />
          </button>
        </div>
        <div className="row-between" style={{ marginTop: '0.35rem' }}>
          <button
            type="button"
            className="btn-ghost"
            disabled={busy}
            onClick={() => void handleSubmit(DEMO_DAYMAR)}
          >
            Simular Daymar
          </button>
          {error && <span style={{ color: '#fca5a5', fontSize: '0.72rem' }}>{error}</span>}
        </div>
      </div>

      {/* Historial reciente con botón 1-clic para fijar como destino */}
      {history.length > 0 && (
        <div className="field-group">
          <div className="field-label">Historial reciente ({history.length})</div>
          <div className="location-history">
            {history.slice(0, 8).map((item, idx) => (
              <div key={`${item.timestamp_ms}-${idx}`} className="location-history-row">
                <button
                  type="button"
                  className="link-btn"
                  style={{ flex: 1, textAlign: 'left', color: 'var(--text)' }}
                  onClick={() => void handleCopy(formatFixSummary(item), `h-${idx}`)}
                  title="Clic para copiar resumen"
                >
                  <span className="loc-hist-name">
                    {item.body_name} <strong style={{ color: 'var(--gold)' }}>{item.scar}</strong>
                  </span>{' '}
                  <span className="muted-sm tabular-nums">
                    {copiedKey === `h-${idx}`
                      ? '· Copiado'
                      : item.in_space
                        ? '· SPACE'
                        : `· ${item.lat_deg.toFixed(1)}°, ${item.lon_deg.toFixed(1)}°`}
                  </span>
                </button>
                {!item.in_space && (
                  <button
                    type="button"
                    className="mini-btn"
                    title="Fijar como destino de navegación"
                    onClick={() => onSetNavTarget(createTargetFromFix(item))}
                  >
                    <Navigation size={11} />
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
