import { fetchJson } from '../http.js';
import { STATUS, isValidCoord, makeRecord } from '../normalize.js';

// Optional: Open Charge Map (crowd-sourced, global). Requires a free API key from
// https://openchargemap.org/site/develop/api — set OCM_API_KEY to enable.
const API = 'https://api.openchargemap.io/v3/poi/';
const CCS2_TYPE_IDS = new Set([33]); // 33 = CCS (Type 2); 32 = CCS (Type 1) is not usable on a NZ Model Y

export const id = 'ocm';
export const label = 'Open Charge Map (optional, needs OCM_API_KEY)';
export const attribution = 'Open Charge Map contributors, CC-BY 4.0';
export const enabled = () => Boolean(process.env.OCM_API_KEY);

export async function fetchRaw() {
  const params = new URLSearchParams({
    output: 'json',
    countrycode: 'NZ',
    maxresults: '10000',
    compact: 'false',
    verbose: 'false',
    key: process.env.OCM_API_KEY,
  });
  return fetchJson(`${API}?${params}`, { timeoutMs: 60000 });
}

const statusOf = (statusTypeId) => {
  if (statusTypeId == null) return 'unknown';
  if (statusTypeId === 50 || statusTypeId === 75) return 'operative';
  if (statusTypeId >= 100) return 'inoperative';
  return 'unknown';
};

export function normalize(pois) {
  const out = [];
  for (const p of pois) {
    const a = p.AddressInfo ?? {};
    if (!isValidCoord(a.Latitude, a.Longitude)) continue;
    if (p.StatusTypeID === 200) continue; // removed
    const conns = p.Connections ?? [];
    const ccs = conns
      .filter((c) => CCS2_TYPE_IDS.has(c.ConnectionTypeID))
      .map((c) => ({ kw: c.PowerKW ?? null, count: c.Quantity ?? null, status: statusOf(c.StatusTypeID ?? p.StatusTypeID) }));
    if (!ccs.length) continue;
    const planned = p.StatusTypeID === 150;
    out.push(
      makeRecord(id, p.ID, {
        name: a.Title,
        operator: p.OperatorInfo?.Title ?? null,
        address: [a.AddressLine1, a.AddressLine2, a.Town, a.Postcode].filter(Boolean).join(', '),
        lat: a.Latitude,
        lng: a.Longitude,
        ccsConnectors: ccs,
        ccsCount: ccs.every((c) => Number.isInteger(c.count) && c.count > 0) ? ccs.reduce((sum, c) => sum + c.count, 0) : null,
        countKind: 'ccs-connectors',
        status: planned ? STATUS.PLANNED : undefined,
        price: p.UsageCost || null,
        url: `https://map.openchargemap.io/?id=${p.ID}`,
      }),
    );
  }
  return out;
}
