import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { USER_AGENT, fetchJson } from './http.js';
import { resamplePolyline, smooth } from '../../js/planner.js';

const OSRM_URL = process.env.OSRM_URL ?? 'https://router.project-osrm.org';
const VALHALLA_URL = process.env.VALHALLA_URL ?? 'https://valhalla1.openstreetmap.de';
const VALHALLA_CHUNK = 4000;
const OPEN_METEO_URL = 'https://api.open-meteo.com/v1/elevation';
const NOMINATIM_URL = process.env.NOMINATIM_URL ?? 'https://nominatim.openstreetmap.org';
const SAMPLE_SPACING_M = 500;
const ROUTE_CACHE_VERSION = 2;
const CHECK_EVERY = 20; // samples between Copernicus spot checks (~10 km)
const CHECK_TOLERANCE_M = 40;

// Valhalla's /height takes a whole shape in one request (SRTM-based DEM).
async function valhallaHeights(points) {
  const res = await fetchJson(`${VALHALLA_URL}/height`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ shape: points.map((p) => ({ lat: p.lat, lon: p.lng })), range: false }),
    timeoutMs: 60000,
    retries: 1,
  });
  if (!Array.isArray(res.height) || res.height.length !== points.length) throw new Error('unexpected /height response');
  return res.height;
}

// Fallback: Open-Meteo (100 points per call, small per-minute quota, so go slowly).
async function openMeteoHeights(points) {
  const out = [];
  for (let i = 0; i < points.length; i += 100) {
    if (i > 0) await new Promise((r) => setTimeout(r, 1500));
    const batch = points.slice(i, i + 100);
    const params = new URLSearchParams({
      latitude: batch.map((p) => p.lat.toFixed(5)).join(','),
      longitude: batch.map((p) => p.lng.toFixed(5)).join(','),
    });
    const res = await fetchJson(`${OPEN_METEO_URL}?${params}`, { retries: 1 });
    out.push(...batch.map((_, k) => res.elevation?.[k] ?? null));
  }
  return out;
}

export function createRouting(cacheDir) {
  const routeDir = path.join(cacheDir, 'routes');
  const elevFile = path.join(cacheDir, 'elevation.json');
  const geoFile = path.join(cacheDir, 'geocode.json');
  let elevCache = null;
  let geoCache = null;
  let lastNominatim = 0;

  async function loadJson(file, fallback) {
    try {
      return JSON.parse(await readFile(file, 'utf8'));
    } catch {
      return fallback;
    }
  }

  const elevKey = (lat, lng) => `${lat.toFixed(4)},${lng.toFixed(4)}`;

  async function elevations(points) {
    elevCache ??= await loadJson(elevFile, {});
    const missing = [];
    const seen = new Set();
    for (const p of points) {
      const k = elevKey(p.lat, p.lng);
      if (!(k in elevCache) && !seen.has(k)) {
        seen.add(k);
        missing.push(p);
      }
    }
    const batches = [];
    for (let i = 0; i < missing.length; i += VALHALLA_CHUNK) batches.push(missing.slice(i, i + VALHALLA_CHUNK));
    for (const batch of batches) {
      let heights;
      try {
        heights = await valhallaHeights(batch);
      } catch (err) {
        console.warn(`Valhalla elevation failed (${err.message}); falling back to Open-Meteo`);
        heights = await openMeteoHeights(batch);
      }
      batch.forEach((p, k) => {
        elevCache[elevKey(p.lat, p.lng)] = heights[k] ?? null;
      });
    }
    if (missing.length) await writeFile(elevFile, JSON.stringify(elevCache));
    return points.map((p) => elevCache[elevKey(p.lat, p.lng)]);
  }

  async function copernicusElevations(points) {
    elevCache ??= await loadJson(elevFile, {});
    const key = (p) => `cop:${elevKey(p.lat, p.lng)}`;
    const missing = [...new Map(points.filter((p) => !(key(p) in elevCache)).map((p) => [key(p), p])).values()];
    if (missing.length) {
      const heights = await openMeteoHeights(missing);
      missing.forEach((p, k) => {
        elevCache[key(p)] = heights[k];
      });
      await writeFile(elevFile, JSON.stringify(elevCache));
    }
    return points.map((p) => elevCache[key(p)]);
  }

  // Valhalla's public DEM is up to ~250 m too high in some steep valleys (e.g. the Cleddau valley down to
  // Milford Sound, which hides ~5 % of battery on that round trip). Spot-check it against Copernicus GLO-90
  // (Open-Meteo) and, wherever they disagree, re-sample that stretch from both and keep the lower value:
  // DEM errors on roads in steep terrain come from cells averaging in the valley sides, so they're upward.
  async function crossCheckElevation(samples, heights) {
    const n = samples.length;
    const checks = [];
    for (let i = 0; i < n; i += CHECK_EVERY) checks.push(i);
    if (checks.at(-1) !== n - 1) checks.push(n - 1);
    const ref = await copernicusElevations(checks.map((i) => samples[i]));
    const suspect = new Set();
    checks.forEach((i, k) => {
      if (ref[k] == null || heights[i] == null || Math.abs(heights[i] - ref[k]) <= CHECK_TOLERANCE_M) return;
      for (let j = Math.max(0, i - CHECK_EVERY); j <= Math.min(n - 1, i + CHECK_EVERY); j++) suspect.add(j);
    });
    if (!suspect.size) return { heights, correctedKm: 0 };
    const idx = [...suspect].sort((a, b) => a - b);
    const cop = await copernicusElevations(idx.map((i) => samples[i]));
    const out = heights.slice();
    idx.forEach((i, k) => {
      if (cop[k] != null) out[i] = out[i] == null ? cop[k] : Math.min(out[i], cop[k]);
    });
    return { heights: out, correctedKm: (idx.length * SAMPLE_SPACING_M) / 1000 };
  }

  async function roadRoute(points) {
    if (points.length < 2) throw new Error('Need at least two points');
    const coordStr = points.map((p) => `${p.lng.toFixed(5)},${p.lat.toFixed(5)}`).join(';');
    const url = `${OSRM_URL}/route/v1/driving/${coordStr}?overview=full&geometries=geojson&steps=false`;
    const data = await fetchJson(url, { timeoutMs: 60000 });
    if (data.code !== 'Ok' || !data.routes?.length) throw new Error(`Routing failed: ${data.code} ${data.message ?? ''}`.trim());
    const coords = data.routes[0].geometry?.coordinates;
    if (!Array.isArray(coords) || coords.length < 2 || coords.some((c) =>
      !Array.isArray(c) || !Number.isFinite(c[0]) || !Number.isFinite(c[1]))) {
      throw new Error('Unexpected routing response (invalid road geometry)');
    }
    return { geometry: coords.map(([lng, lat]) => [lat, lng]) };
  }

  async function route(points) {
    if (points.length < 2) throw new Error('Need at least two points');
    const coordStr = points.map((p) => `${p.lng.toFixed(5)},${p.lat.toFixed(5)}`).join(';');
    const key = createHash('sha1').update(`${ROUTE_CACHE_VERSION}|${OSRM_URL}|${coordStr}`).digest('hex');
    const cacheFile = path.join(routeDir, `${key}.json`);
    const cached = await loadJson(cacheFile, null);
    if (cached) return { ...cached, cached: true };

    const url = `${OSRM_URL}/route/v1/driving/${coordStr}?overview=full&geometries=geojson&annotations=distance,duration&steps=false`;
    const data = await fetchJson(url, { timeoutMs: 60000 });
    if (data.code !== 'Ok' || !data.routes?.length) throw new Error(`Routing failed: ${data.code} ${data.message ?? ''}`.trim());
    const r = data.routes[0];
    const coords = r.geometry.coordinates;
    const segDist = r.legs.flatMap((l) => l.annotation.distance);
    const segDur = r.legs.flatMap((l) => l.annotation.duration);
    if (segDist.length !== coords.length - 1) throw new Error('Unexpected routing response (annotation/geometry mismatch)');

    const samples = resamplePolyline(coords, segDist, segDur, SAMPLE_SPACING_M);
    let eles = [];
    let elevationOk = true;
    let elevationChecked = false;
    let correctedKm = 0;
    try {
      let raw = await elevations(samples);
      try {
        ({ heights: raw, correctedKm } = await crossCheckElevation(samples, raw));
        elevationChecked = true;
      } catch (err) {
        console.warn(`Elevation cross-check failed (${err.message}); using Valhalla heights only (not cached)`);
      }
      eles = smooth(raw, 5);
    } catch (err) {
      console.warn(`Elevation lookup failed (${err.message}); planning without elevation`);
      elevationOk = false;
    }
    const result = {
      distanceKm: r.distance / 1000,
      durationS: r.duration,
      legs: r.legs.map((l) => ({ km: l.distance / 1000, s: l.duration })),
      snapped: data.waypoints.map((w) => ({ lat: w.location[1], lng: w.location[0], offsetM: w.distance, name: w.name })),
      geometry: coords.map(([lng, lat]) => [Math.round(lat * 1e5) / 1e5, Math.round(lng * 1e5) / 1e5]),
      samples: samples.map((p, i) => ({
        lat: Math.round(p.lat * 1e5) / 1e5,
        lng: Math.round(p.lng * 1e5) / 1e5,
        km: Math.round(p.km * 1000) / 1000,
        s: Math.round(p.s),
        ele: elevationOk && Number.isFinite(eles[i]) ? Math.round(eles[i]) : null,
      })),
      elevation: elevationOk,
      elevationChecked,
      elevationCorrectedKm: correctedKm,
      router: OSRM_URL,
      createdAt: new Date().toISOString(),
    };
    if (elevationOk && elevationChecked) {
      await mkdir(routeDir, { recursive: true });
      await writeFile(cacheFile, JSON.stringify(result));
    }
    return result;
  }

  async function geocode(q) {
    const query = String(q ?? '').trim();
    if (!query) return [];
    geoCache ??= await loadJson(geoFile, {});
    const k = query.toLowerCase();
    if (geoCache[k]) return geoCache[k];
    // Nominatim usage policy: max 1 request/second, identify the application.
    const wait = lastNominatim + 1100 - Date.now();
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    lastNominatim = Date.now();
    const params = new URLSearchParams({
      q: query,
      countrycodes: 'nz',
      format: 'jsonv2',
      limit: '6',
      viewbox: '166.0,-40.3,174.6,-47.5',
      bounded: '0',
    });
    const rows = await fetchJson(`${NOMINATIM_URL}/search?${params}`, { headers: { 'User-Agent': USER_AGENT, 'Accept-Language': 'en' } });
    const results = rows.map((r) => ({ name: r.name || r.display_name.split(',')[0], label: r.display_name, lat: Number(r.lat), lng: Number(r.lon) }));
    geoCache[k] = results;
    await writeFile(geoFile, JSON.stringify(geoCache));
    return results;
  }

  return { route, roadRoute, geocode };
}
