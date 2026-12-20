// Rebuild the public charger snapshot and precomputed road geometries.
// Usage, from the repository root: node south-island/scripts/generate-static-data.mjs
// Town centres and route waypoints come from the public guide modules. Nothing in this
// script reads private accommodation records.

import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DAILY_GUIDE_DAYS } from '../js/daily-guide-data.js';
import { dailyChargingRoutes } from '../js/daily-chargers.js';
import { roadKey } from '../js/static-data.js';
import { JOURNEY_STAGES } from '../js/trip.js';
import { createRouting } from './lib/routing.js';
import { DATA_DIR, scrape } from './lib/scrape.js';
import { sanitizeChargers } from './sanitize-chargers.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const routeFile = path.join(root, 'data', 'routes', 'index.json');
const cacheDir = path.join('/tmp', 'south-island-route-cache');
const routing = createRouting(cacheDir);

function roundGeometry(geometry) {
  return geometry.map(([lat, lng]) => [
    Math.round(lat * 1e5) / 1e5,
    Math.round(lng * 1e5) / 1e5,
  ]);
}

async function loadRoads() {
  try {
    const saved = JSON.parse(await readFile(routeFile, 'utf8'));
    return saved.roads ?? {};
  } catch {
    return {};
  }
}

const roads = await loadRoads();
const sections = [];

async function ensureRoad(points, id, labels) {
  const key = roadKey(points);
  sections.push({ id, labels, key });
  if (roads[key]) {
    console.log(`Cached ${id}`);
    return;
  }
  let lastError;
  for (let attempt = 1; attempt <= 4; attempt++) {
    try {
      console.log(`Routing ${id}: ${labels.filter(Boolean).join(' → ')}`);
      const result = await routing.roadRoute(points);
      roads[key] = roundGeometry(result.geometry);
      await mkdir(path.dirname(routeFile), { recursive: true });
      await writeFile(routeFile, JSON.stringify({ generatedAt: new Date().toISOString(), sections, roads }));
      await new Promise((resolve) => setTimeout(resolve, 1200));
      return;
    } catch (error) {
      lastError = error;
      console.warn(`  attempt ${attempt} failed: ${error.message}`);
      await new Promise((resolve) => setTimeout(resolve, 3000 * attempt));
    }
  }
  throw lastError;
}

console.log('Scraping public CCS charger sources…');
const scraped = await scrape({ log: (message) => console.log(message) });
const chargers = sanitizeChargers(scraped);
if (!chargers.count) {
  console.error('Scrape produced no chargers.');
  process.exitCode = 1;
} else {
  await writeFile(path.join(DATA_DIR, 'chargers.json'), JSON.stringify(chargers));
  console.log(`Wrote ${chargers.count} public charger sites.`);
}

for (const day of DAILY_GUIDE_DAYS) {
  const outings = day.date === '2026-12-24' || day.date === '2026-12-25'
    ? ['queenstown', 'glenorchy', 'arrowtown']
    : ['queenstown'];
  for (const outing of outings) {
    const routes = dailyChargingRoutes(day, outing);
    for (const [index, route] of routes.entries()) {
      const labels = route.points.map((point) => point.label);
      const suffix = routes.length > 1 ? `-${index + 1}` : '';
      const outingSuffix = outings.length > 1 ? `-${outing}` : '';
      await ensureRoad(route.points, `${day.date}${outingSuffix}${suffix}`, labels);
    }
  }
}

for (const [id, stage] of Object.entries(JOURNEY_STAGES)) {
  await ensureRoad(stage.stops, `journey-${id}`, stage.stops.map((stop) => stop.name));
}

await mkdir(path.dirname(routeFile), { recursive: true });
await writeFile(routeFile, JSON.stringify({
  generatedAt: new Date().toISOString(),
  note: 'Precomputed OSRM driving geometries for the published town-level itinerary, Kingston outings, and full map route.',
  sections,
  roads,
}));
await rm(path.join(DATA_DIR, 'cache'), { recursive: true, force: true });
await rm(path.join(DATA_DIR, 'chargers.geojson'), { force: true });
console.log(`Wrote ${Object.keys(roads).length} road geometries to ${path.relative(process.cwd(), routeFile)}`);
