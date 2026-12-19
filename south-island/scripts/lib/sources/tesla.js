import { fetchJson } from '../http.js';
import { STATUS, isValidCoord, makeRecord } from '../normalize.js';

// Tesla's own find-us API sits behind bot protection, so we use the community-maintained
// supercharge.info dataset. NZ Superchargers use CCS2 and are open to all EVs.
const API = 'https://supercharge.info/service/supercharge/allSites';

export const id = 'tesla';
export const label = 'Tesla Superchargers (supercharge.info)';
export const attribution = 'Supercharger data from supercharge.info';

export async function fetchRaw() {
  const all = await fetchJson(API, { timeoutMs: 60000 });
  return all.filter((s) => s.address?.country === 'New Zealand');
}

const STATUS_MAP = {
  OPEN: [STATUS.OPERATIONAL, null],
  EXPANDING: [STATUS.OPERATIONAL, 'Open (expanding)'],
  CLOSED_TEMP: [STATUS.DOWN, 'Temporarily closed'],
  CONSTRUCTION: [STATUS.PLANNED, 'Under construction'],
  PERMIT: [STATUS.PLANNED, 'Permit stage'],
  PLAN: [STATUS.PLANNED, 'Planned'],
  VOTING: [STATUS.PLANNED, 'Proposed (voting)'],
};

export function normalize(sites) {
  const out = [];
  for (const s of sites) {
    const mapped = STATUS_MAP[s.status];
    if (!mapped) continue; // CLOSED_PERM or unknown
    const lat = s.gps?.latitude;
    const lng = s.gps?.longitude;
    if (!isValidCoord(lat, lng)) continue;
    const a = s.address ?? {};
    const stalls = s.plugs?.ccs2 ?? null;
    const operational = mapped[0] === STATUS.OPERATIONAL;
    out.push(
      makeRecord(id, s.id, {
        name: `Tesla Supercharger ${String(s.name).replace(/,\s*(NZ|New Zealand)\b.*$/i, '')}`,
        network: 'Tesla',
        operator: 'Tesla',
        address: [a.street, a.city, a.state, a.zip].filter(Boolean).join(', '),
        lat,
        lng,
        ccsConnectors: operational && stalls ? [{ kw: s.powerKilowatt ?? null, count: stalls, status: 'operative' }] : [],
        ccsAssumed: !operational || stalls == null,
        ccsCount: stalls,
        countKind: 'ccs-stalls',
        countReports: stalls == null && s.stallCount > 0 ? [{ source: id, kind: 'total-stalls', count: s.stallCount }] : undefined,
        maxKw: s.powerKilowatt ?? null,
        status: mapped[0],
        statusDetail: mapped[1] ?? (s.dateOpened ? `Opened ${s.dateOpened}` : null),
        price: 'See Tesla app (non-Tesla pricing may differ)',
        hours: '24/7',
        url: s.locationId ? `https://www.tesla.com/en_nz/findus/location/supercharger/${s.locationId}` : 'https://supercharge.info/map',
        links: s.plugshareId ? { plugshare: `https://www.plugshare.com/location/${s.plugshareId}` } : {},
      }),
    );
  }
  return out;
}
