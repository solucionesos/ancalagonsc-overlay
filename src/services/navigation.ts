import type {
  LocationFix,
  NavMode,
  NavTarget,
  OmApproachGuide,
  OmDistance,
  RouteSolution,
} from '../types';

const DEG2RAD = Math.PI / 180;
const RAD2DEG = 180 / Math.PI;

// Radios superficiales (km) y radios OM (km) comunitarios abiertos (Stanton + Pyro)
const BODY_SPECS: Record<string, { radiusKm: number; omKm: number }> = {
  hurston: { radiusKm: 1000, omKm: 1437 },
  arial: { radiusKm: 344.5, omKm: 495 },
  aberdeen: { radiusKm: 274, omKm: 394 },
  magda: { radiusKm: 340.8, omKm: 490 },
  ita: { radiusKm: 325, omKm: 467 },
  crusader: { radiusKm: 7450, omKm: 10700 },
  cellin: { radiusKm: 260, omKm: 374 },
  daymar: { radiusKm: 295, omKm: 424 },
  yela: { radiusKm: 313, omKm: 450 },
  arccorp: { radiusKm: 800, omKm: 1150 },
  lyria: { radiusKm: 223, omKm: 321 },
  wala: { radiusKm: 283, omKm: 407 },
  microtech: { radiusKm: 1000, omKm: 1437 },
  calliope: { radiusKm: 240, omKm: 345 },
  clio: { radiusKm: 337.2, omKm: 485 },
  euterpe: { radiusKm: 213, omKm: 306 },
  'pyro i': { radiusKm: 650, omKm: 935 },
  monox: { radiusKm: 800, omKm: 1150 },
  bloom: { radiusKm: 1000, omKm: 1437 },
  'pyro iv': { radiusKm: 650, omKm: 935 },
  'pyro v': { radiusKm: 6500, omKm: 9350 },
  terminus: { radiusKm: 1000, omKm: 1437 },
  'nyx i': { radiusKm: 1000, omKm: 1437 },
  'delamar (levski)': { radiusKm: 75, omKm: 150 },
  delamar: { radiusKm: 75, omKm: 150 },
};

export function getBodySpecs(bodyName: string, omKmHint?: number | null): {
  radiusKm: number;
  omKm: number;
} {
  const key = bodyName.trim().toLowerCase();
  const known = BODY_SPECS[key];
  if (known) {
    return {
      radiusKm: known.radiusKm,
      omKm: omKmHint && omKmHint > 0 ? omKmHint : known.omKm,
    };
  }
  const om = omKmHint && omKmHint > 0 ? omKmHint : 450;
  return { radiusKm: Math.round(om / 1.437), omKm: om };
}

export function normalizeBearing(deg: number): number {
  return ((deg % 360) + 360) % 360;
}

/**
 * Calcula la ruta planetaria entre (lat1, lon1) y (lat2, lon2) sobre un cuerpo de radio `radiusKm`.
 * Soporta Gran Círculo (Great Circle) y Rumbo Constante (Rhumb Line).
 */
export function solvePlanetaryRoute(
  fromLatDeg: number,
  fromLonDeg: number,
  toLatDeg: number,
  toLonDeg: number,
  radiusKm: number,
  mode: NavMode,
  speedMs: number,
): RouteSolution {
  const rM = Math.max(10_000, radiusKm * 1000);
  const phi1 = fromLatDeg * DEG2RAD;
  const phi2 = toLatDeg * DEG2RAD;
  const dPhi = (toLatDeg - fromLatDeg) * DEG2RAD;
  let dLambda = (toLonDeg - fromLonDeg) * DEG2RAD;

  // Gran Círculo (Haversine + rumbo inicial)
  const sinDPhi = Math.sin(dPhi / 2);
  const sinDLambda = Math.sin(dLambda / 2);
  const a =
    sinDPhi * sinDPhi + Math.cos(phi1) * Math.cos(phi2) * sinDLambda * sinDLambda;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(Math.max(0, 1 - a)));
  const gcDistanceM = rM * c;

  const yGc = Math.sin(dLambda) * Math.cos(phi2);
  const xGc =
    Math.cos(phi1) * Math.sin(phi2) -
    Math.sin(phi1) * Math.cos(phi2) * Math.cos(dLambda);
  const gcBearingDeg = normalizeBearing(Math.atan2(yGc, xGc) * RAD2DEG);

  // Rumbo Constante (Rhumb Line / Loxodrómica)
  if (Math.abs(dLambda) > Math.PI) {
    dLambda = dLambda > 0 ? -(2 * Math.PI - dLambda) : 2 * Math.PI + dLambda;
  }
  const safePhi1 = Math.max(-89.5 * DEG2RAD, Math.min(89.5 * DEG2RAD, phi1));
  const safePhi2 = Math.max(-89.5 * DEG2RAD, Math.min(89.5 * DEG2RAD, phi2));
  const dPsi = Math.log(
    Math.tan(Math.PI / 4 + safePhi2 / 2) / Math.tan(Math.PI / 4 + safePhi1 / 2),
  );
  const q = Math.abs(dPsi) > 1e-10 ? dPhi / dPsi : Math.cos(safePhi1);
  const rhumbDistanceM = Math.hypot(dPhi, q * dLambda) * rM;
  const rhumbBearingDeg = normalizeBearing(Math.atan2(dLambda, dPsi) * RAD2DEG);

  const distanceM = mode === 'rhumb' ? rhumbDistanceM : gcDistanceM;
  const bearingDeg = mode === 'rhumb' ? rhumbBearingDeg : gcBearingDeg;
  const etaSeconds = speedMs > 5 ? Math.round(distanceM / speedMs) : null;

  return {
    mode,
    bearingDeg,
    distanceM,
    etaSeconds,
    arrived: distanceM < 500,
    gcBearingDeg,
    rhumbBearingDeg,
  };
}

/**
 * Avanza una posición (lat, lon) mediante Dead Reckoning dado rumbo (grados) y distancia recorrida (m).
 */
export function stepDeadReckoning(
  latDeg: number,
  lonDeg: number,
  headingDeg: number,
  distanceM: number,
  radiusKm: number,
): { latDeg: number; lonDeg: number } {
  if (distanceM <= 0.1 || radiusKm <= 0) return { latDeg, lonDeg };
  const angularDist = distanceM / (radiusKm * 1000);
  const brng = headingDeg * DEG2RAD;
  const phi1 = latDeg * DEG2RAD;
  const lam1 = lonDeg * DEG2RAD;

  const sinPhi2 =
    Math.sin(phi1) * Math.cos(angularDist) +
    Math.cos(phi1) * Math.sin(angularDist) * Math.cos(brng);
  const phi2 = Math.asin(Math.max(-1, Math.min(1, sinPhi2)));
  const lam2 =
    lam1 +
    Math.atan2(
      Math.sin(brng) * Math.sin(angularDist) * Math.cos(phi1),
      Math.cos(angularDist) - Math.sin(phi1) * Math.sin(phi2),
    );

  let nextLon = lam2 * RAD2DEG;
  if (nextLon > 180) nextLon -= 360;
  if (nextLon < -180) nextLon += 360;

  return {
    latDeg: phi2 * RAD2DEG,
    lonDeg: nextLon,
  };
}

/**
 * Calcula distancias 3D desde un punto planetario (lat, lon, altM) a los 6 Orbital Markers (OM-1..OM-6).
 */
export function computeOmTriangulation(
  latDeg: number,
  lonDeg: number,
  altM: number,
  bodyName: string,
  omKmHint?: number | null,
): OmDistance[] {
  const { radiusKm, omKm } = getBodySpecs(bodyName, omKmHint);
  const rKm = radiusKm + altM / 1000;
  const phi = latDeg * DEG2RAD;
  const lam = lonDeg * DEG2RAD;

  const px = rKm * Math.cos(phi) * Math.cos(lam);
  const py = rKm * Math.cos(phi) * Math.sin(lam);
  const pz = rKm * Math.sin(phi);

  const oms: Array<{ id: string; x: number; y: number; z: number }> = [
    { id: 'OM-1', x: 0, y: 0, z: omKm },
    { id: 'OM-2', x: 0, y: 0, z: -omKm },
    { id: 'OM-3', x: omKm, y: 0, z: 0 },
    { id: 'OM-4', x: -omKm, y: 0, z: 0 },
    { id: 'OM-5', x: 0, y: omKm, z: 0 },
    { id: 'OM-6', x: 0, y: -omKm, z: 0 },
  ];

  return oms
    .map((om) => ({
      id: om.id,
      distanceKm: Math.hypot(px - om.x, py - om.y, pz - om.z),
    }))
    .sort((a, b) => a.distanceKm - b.distanceKm);
}

/**
 * Calcula una guía táctica de aproximación desde el OM más cercano al destino:
 * OM recomendado, rumbo de salida desde ese OM y distancia sugerida de inicio de descenso.
 */
export function computeOmApproach(
  latDeg: number,
  lonDeg: number,
  altM: number,
  bodyName: string,
  omKmHint?: number | null,
): OmApproachGuide {
  const { radiusKm } = getBodySpecs(bodyName, omKmHint);
  const oms = computeOmTriangulation(latDeg, lonDeg, altM, bodyName, omKmHint);
  const best = oms[0] || { id: 'OM-1', distanceKm: 0 };

  let headingFromOmDeg = 0;
  if (best.id === 'OM-1') {
    headingFromOmDeg = 180;
  } else if (best.id === 'OM-2') {
    headingFromOmDeg = 0;
  } else {
    const subOm: Record<string, { lat: number; lon: number }> = {
      'OM-3': { lat: 0, lon: 0 },
      'OM-4': { lat: 0, lon: 180 },
      'OM-5': { lat: 0, lon: 90 },
      'OM-6': { lat: 0, lon: -90 },
    };
    const origin = subOm[best.id] || { lat: 0, lon: 0 };
    const sol = solvePlanetaryRoute(
      origin.lat,
      origin.lon,
      latDeg,
      lonDeg,
      radiusKm,
      'great_circle',
      0,
    );
    headingFromOmDeg = Math.round(sol.bearingDeg);
  }

  const descentStartKm = radiusKm >= 600 ? 45 : 25;
  const hdgStr = String(Math.round(headingFromOmDeg) % 360).padStart(3, '0');
  const distStr = best.distanceKm.toFixed(0);
  return {
    nearestOm: best.id,
    distanceFromOmKm: best.distanceKm,
    headingFromOmDeg,
    descentStartKm,
    summary: `Salta a ${best.id} (${distStr} km) · Rumbo ${hdgStr}° · Descenso a ${descentStartKm} km`,
  };
}

export function createTargetFromFix(fix: LocationFix, label?: string): NavTarget {
  return {
    label: label || `${fix.body_name} ${fix.scar}`,
    bodyName: fix.body_name,
    system: fix.system,
    latDeg: fix.lat_deg,
    lonDeg: fix.lon_deg,
    altM: fix.alt_m,
    scar: fix.scar,
    omKm: fix.om_km ?? null,
  };
}

export function formatDistance(meters: number): string {
  if (meters >= 1000) {
    return `${(meters / 1000).toFixed(2)} km`;
  }
  return `${Math.round(meters)} m`;
}

export function formatEta(secs: number | null): string {
  if (secs == null || !Number.isFinite(secs)) return '--:--';
  if (secs < 60) return `${secs}s`;
  const m = Math.floor(secs / 60);
  const s = secs % 60;
  if (m < 60) return `${m}m ${String(s).padStart(2, '0')}s`;
  const h = Math.floor(m / 60);
  return `${h}h ${String(m % 60).padStart(2, '0')}m`;
}
