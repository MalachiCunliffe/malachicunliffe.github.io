import { fetchText } from '../http.js';
import { STATUS, isValidCoord, makeRecord } from '../normalize.js';

// Z Energy's station finder embeds every station (with a services list) in the page as
// __PROPS['locator']['Locator'] = {...}. EV sites are flagged by the "evcharging" service.
const PAGE = 'https://www.z.co.nz/find-a-station';
const MARKER = "__PROPS['locator']['Locator'] = ";

export const id = 'z';
export const label = 'Z Energy';
export const attribution = 'Z Energy station finder';

export function extractStations(html) {
  const i = html.indexOf(MARKER);
  if (i < 0) throw new Error('Z: station locator data not found (page layout changed?)');
  const text = html.slice(i + MARKER.length);
  // Find the end of the JSON object by brace matching (respecting strings).
  let depth = 0;
  let inStr = false;
  let esc = false;
  for (let k = 0; k < text.length; k++) {
    const ch = text[k];
    if (inStr) {
      if (esc) esc = false;
      else if (ch === '\\') esc = true;
      else if (ch === '"') inStr = false;
    } else if (ch === '"') inStr = true;
    else if (ch === '{') depth++;
    else if (ch === '}' && --depth === 0) return JSON.parse(text.slice(0, k + 1)).stations ?? [];
  }
  throw new Error('Z: could not parse station data');
}

export async function fetchRaw() {
  return extractStations(await fetchText(PAGE, { browser: true }));
}

function summariseHours(hours = []) {
  if (!hours.length) return null;
  if (hours.every((h) => /24 hours/i.test(h.hours))) return '24/7';
  return hours.map((h) => `${h.day.slice(0, 3)} ${h.hours}`).join('; ');
}

export function normalize(stations) {
  const out = [];
  for (const s of stations) {
    const codes = new Set((s.services ?? []).map((v) => v.code));
    const live = codes.has('evcharging') || s.type === 'EV charging';
    const soon = !live && codes.has('evchargingcomingsoon');
    if ((!live && !soon) || !s.is_active) continue;
    const lat = Number(s.location?.latitude);
    const lng = Number(s.location?.longitude);
    if (!isValidCoord(lat, lng)) continue;
    const loc = s.location;
    out.push(
      makeRecord(id, s.site_id ?? s.uuid, {
        name: s.name,
        network: 'Z Energy',
        operator: 'Z Energy',
        host: 'Z',
        address: [loc.address, loc.suburb, loc.city, loc.postcode].filter(Boolean).join(', '),
        lat,
        lng,
        ccsAssumed: true,
        ccsCount: null,
        status: soon ? STATUS.PLANNED : STATUS.OPERATIONAL,
        statusDetail: soon ? 'Coming soon' : null,
        hours: summariseHours(s.opening_hours),
        phone: s.phone || null,
        notes: s.public_notes || s.closed_message || null,
        url: s.link ? new URL(s.link, PAGE).href : PAGE,
      }),
    );
  }
  return out;
}
