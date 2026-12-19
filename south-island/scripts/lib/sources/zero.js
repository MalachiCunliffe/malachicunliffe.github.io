import { fetchText } from '../http.js';
import { STATUS, isValidCoord, makeRecord } from '../normalize.js';

// Meridian's "Zero" network. The locations page is a Next.js page with every site embedded in
// __NEXT_DATA__ (acCount/dcCount only, no kW or connector detail — EVRoam fills those in on merge).
const PAGE = 'https://zero.meridianenergy.co.nz/locations';

export const id = 'zero';
export const label = 'Zero (Meridian)';
export const attribution = 'Zero EV charging network, Meridian Energy';

export function extractLocations(html) {
  const m = html.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/);
  if (!m) throw new Error('Zero: __NEXT_DATA__ not found (page layout changed?)');
  const data = JSON.parse(m[1]);
  const locations = [];
  let springsJunction = null;
  const walk = (o) => {
    if (Array.isArray(o)) o.forEach(walk);
    else if (o && typeof o === 'object') {
      if (o.springsJunctionStatus && !springsJunction) springsJunction = o.springsJunctionStatus;
      if (Array.isArray(o.chargerLocations)) locations.push(...o.chargerLocations);
      else Object.values(o).forEach(walk);
    }
  };
  walk(data);
  if (!locations.length) throw new Error('Zero: no chargerLocations in page data');
  // Springs Junction (Lewis Pass) runs off a battery bank; the page publishes its live state.
  return { locations, springsJunction };
}

export async function fetchRaw() {
  return extractLocations(await fetchText(PAGE, { browser: true }));
}

const STATUS_MAP = { available: STATUS.OPERATIONAL, unavailable: STATUS.DOWN, soon: STATUS.PLANNED };

export function normalize(raw) {
  const rows = Array.isArray(raw) ? raw : raw?.locations ?? [];
  const sj = Array.isArray(raw) ? null : raw?.springsJunction;
  const out = [];
  for (const r of rows) {
    const lat = Number(r.lat);
    const lng = Number(r.lon);
    // AC-only sites are irrelevant (CCS is DC); all Zero DC units are CCS2 (+ CHAdeMO).
    if (!(r.dcCount > 0) || !isValidCoord(lat, lng)) continue;
    const status = STATUS_MAP[r.status] ?? STATUS.UNKNOWN;
    const isSpringsJunction = sj && /springs junction/i.test(`${r.name} ${r.address}`);
    out.push(
      makeRecord(id, `${lat.toFixed(5)},${lng.toFixed(5)}`, {
        name: r.name,
        network: 'Zero (Meridian)',
        operator: 'Meridian Energy (Zero)',
        address: String(r.address ?? '').replace(/,\s*$/, ''),
        lat,
        lng,
        ccsAssumed: true,
        ccsCount: null,
        countReports: [{ source: id, kind: 'dc-total', count: r.dcCount }],
        status,
        statusDetail: r.status === 'soon' ? 'Coming soon' : null,
        otherConnectors: r.acCount > 0 ? [{ type: 'Type 2 AC', kw: null, count: r.acCount }] : [],
        notes:
          [
            r.maxTimeLimit ? `Time limit: ${r.maxTimeLimit} min` : null,
            isSpringsJunction ? 'Battery-backed site: available power depends on battery state' : null,
          ]
            .filter(Boolean)
            .join('; ') || null,
        live: isSpringsJunction
          ? { available: sj.unitsAvailable ?? null, inUse: null, faulted: null, batteryKw: sj.kw ?? null, at: sj.timestamp ?? null }
          : null,
        url: 'https://zero.meridianenergy.co.nz/locations',
      }),
    );
  }
  return out;
}
