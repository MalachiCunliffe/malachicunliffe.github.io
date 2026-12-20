import { ACTIVITIES, JOURNEY_STAGES, TOWNS } from './trip.js';
import { chargersAlongRoute, haversineKm, resamplePolyline } from './planner.js';
import { loadChargersData, loadRoadGeometry } from './static-data.js';

export const CHARGER_CORRIDOR_KM = 2;

const logo = (file) => new URL(`../assets/charging/${file}`, import.meta.url).href;
export const CHARGING_NETWORK_LOGOS = Object.freeze({
  Tesla: logo('tesla.svg'),
  ChargeNet: logo('chargenet.svg'),
  'Zero (Meridian)': logo('zero.svg'),
  'Z Energy': logo('z-energy.ico'),
  'BP pulse': logo('bp-pulse.svg'),
  JOLT: logo('jolt.svg'),
  'Thundergrid Ltd': logo('thundergrid.svg'),
  Vector: logo('vector.svg'),
  'WEL Networks Ltd': logo('wel.svg'),
  'The Lines Company': logo('lines-company.png'),
});

const places = new Map(Object.entries(TOWNS));
for (const stop of Object.values(JOURNEY_STAGES).flatMap((stage) => stage.stops)) places.set(stop.name, stop);
for (const activity of ACTIVITIES) places.set(activity.name, activity);

function point(label, place = label) {
  const location = places.get(place);
  if (!location) throw new Error(`Charging route location not found: ${place}`);
  return { label, lat: location.lat, lng: location.lng };
}

function stopIndex(day, label) {
  const index = day.stops.findIndex((stop) => stop.name === label);
  if (index < 0) throw new Error(`Charging route stop not found on ${day.date}: ${label}`);
  return index;
}

export function dailyChargingRoutes(day, outing = 'queenstown') {
  const auckland = (label) => point(label, 'Auckland');
  const taupo = (label) => point(label, 'Taupō');
  const wellington = (label) => point(label, 'Wellington ferry terminal');
  const picton = (label) => point(label, 'Picton ferry terminal');
  const kingston = (label) => point(label, 'Kingston');
  const queenstown = (label) => point(label, 'Queenstown');
  let routes;
  switch (day.date) {
    case '2026-12-18': routes = [[auckland('Leave Auckland at 7 pm'), taupo('Arrive in Taupō')]]; break;
    case '2026-12-19': return [];
    case '2026-12-20': routes = [[taupo('Taupō'), wellington('Wellington')]]; break;
    case '2026-12-21':
      routes = [[picton('Picton'), point('Pancake Rocks & Blowholes'), point('Hokitika Gorge'), point('Hokitika')]];
      break;
    case '2026-12-22':
      routes = [[point('Hokitika'), point('Franz Josef viewpoint', 'Franz Josef'), point('Fox Glacier'), point('Haast')]];
      break;
    case '2026-12-23':
      routes = [[point('Haast'), point('Wānaka'), queenstown('Queenstown'), kingston('Kingston')]];
      break;
    case '2026-12-24':
    case '2026-12-25': {
      const points = [kingston('Kingston'), queenstown('Queenstown waterfront')];
      if (outing === 'glenorchy') points.push(point('Bobs Cove'), point('Glenorchy waterfront & lagoon'), queenstown(null));
      else if (outing === 'arrowtown') points.push(point('Arrowtown Chinese Settlement'), queenstown(null));
      else if (outing !== 'queenstown') throw new Error(`Unknown charging outing: ${outing}`);
      points.push(kingston(null));
      routes = [points];
      break;
    }
    case '2026-12-26':
      routes = [[kingston('Kingston'), point('Ōmarama'), point('Aoraki / Mount Cook', 'Hooker Valley Track'), point('Lake Tekapo'), point('Geraldine')]];
      break;
    case '2026-12-27': routes = [[point('Geraldine'), point('Christchurch')]]; break;
    case '2026-12-28': routes = [[point('Christchurch'), point('Kaikōura'), point('Blenheim')]]; break;
    case '2026-12-29':
      routes = [[point('Blenheim'), picton('Picton ferry terminal')], [wellington('Wellington'), taupo('Taupō')]];
      break;
    case '2026-12-30': routes = [[taupo('Taupō'), auckland('Arrive in Auckland')]]; break;
    default: throw new Error(`Charging route not defined for ${day.date}`);
  }
  return routes.map((points) => ({
    points,
    startIndex: stopIndex(day, points[0].label),
    endIndex: points.at(-1).label === null ? day.stops.length : stopIndex(day, points.at(-1).label),
  }));
}

function roadSamples(geometry) {
  if (!Array.isArray(geometry) || geometry.length < 2 || geometry.some((p) =>
    !Array.isArray(p) || !Number.isFinite(p[0]) || !Number.isFinite(p[1]))) {
    throw new Error('The saved road geometry is invalid.');
  }
  const distances = geometry.slice(1).map((p, i) => haversineKm(...geometry[i], ...p) * 1000);
  return resamplePolyline(geometry.map(([lat, lng]) => [lng, lat]), distances, [], 200);
}

function stopProgress(day, route, samples) {
  const positions = [];
  let previousKm = 0;
  for (let index = route.startIndex; index <= route.endIndex; index++) {
    const name = day.stops[index]?.name;
    const location = route.points.find((p) => p.label === name) ?? day.stops[index];
    if (Number.isFinite(location?.lat) && Number.isFinite(location?.lng)) {
      const passes = chargersAlongRoute(samples, [location], CHARGER_CORRIDOR_KM);
      const next = passes.find((pass) => pass.km >= previousKm - 0.2);
      if (next) previousKm = Math.max(previousKm, next.km);
    }
    positions.push({ index, km: previousKm });
  }
  positions[0].km = 0;
  positions.at(-1).km = samples.at(-1).km;
  return positions;
}

export function matchDailyChargers(day, routes, geometries, chargers) {
  if (geometries.length !== routes.length) throw new Error('Not every road section was loaded.');
  const eligible = chargers.filter((charger) => charger.status !== 'down' && charger.status !== 'planned');
  return routes.flatMap((route, sectionIndex) => {
    const samples = roadSamples(geometries[sectionIndex]);
    const positions = stopProgress(day, route, samples);
    return chargersAlongRoute(samples, eligible, CHARGER_CORRIDOR_KM).map((match) => ({
      ...match.charger,
      kind: 'charger',
      label: 'Optional charger',
      sectionIndex,
      routeKm: match.km,
      offsetKm: match.offsetKm,
      beforeIndex: positions.find((position) => position.km > match.km + 0.001)?.index ?? route.endIndex,
    }));
  });
}

export function mixChargingStops(day, options) {
  const mixed = [];
  for (let index = 0; index <= day.stops.length; index++) {
    mixed.push(...options.filter((option) => option.beforeIndex === index));
    if (index < day.stops.length) mixed.push(day.stops[index]);
  }
  return mixed;
}

export function chargerPowerLabel(charger) {
  return Number.isFinite(charger.maxKw) && charger.maxKw > 0
    ? `${charger.maxKw} kW`
    : 'Power unknown';
}

export function chargerStatusLabel(charger) {
  if (charger.status === 'operational') return 'Reported working';
  if (charger.status === 'partial') return 'Reported partial fault';
  return 'Status unknown';
}

export async function loadDailyChargers(day, outing = 'queenstown', { signal } = {}) {
  const routes = dailyChargingRoutes(day, outing);
  if (!routes.length) return { options: [], noDriving: true, recordedAt: null };
  if (signal?.aborted) throw new Error('Loading charging options was cancelled.');
  const data = await loadChargersData();
  if (signal?.aborted) throw new Error('Loading charging options was cancelled.');
  const roads = [];
  for (const route of routes) {
    if (signal?.aborted) throw new Error('Loading charging options was cancelled.');
    roads.push(await loadRoadGeometry(route.points));
  }
  if (!Array.isArray(data.chargers) || !Number.isFinite(Date.parse(data.generatedAt))
    || data.chargers.some((charger) => !charger || typeof charger.name !== 'string' || !Number.isFinite(charger.lat) || !Number.isFinite(charger.lng))) {
    throw new Error('The saved charger file is invalid.');
  }
  return {
    recordedAt: data.generatedAt,
    options: matchDailyChargers(day, routes, roads.map((road) => road.geometry), data.chargers),
    offline: false,
    saved: true,
    warning: '',
  };
}
