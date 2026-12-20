import { fetchJson } from '../http.js';
import { isValidCoord, makeRecord } from '../normalize.js';

// NZTA / EECA EVRoam: the government register of public chargers, fed by operators via API.
// Published as an ArcGIS feature service (CC-BY 4.0). Does NOT include Tesla Superchargers.
const SERVICE =
  'https://services.arcgis.com/CXBb7LAjgIIdcsPt/arcgis/rest/services/EV_Roam_charging_stations/FeatureServer/0/query';

export const id = 'evroam';
export const label = 'NZTA EVRoam (all operators)';
export const attribution = 'EVRoam charging stations © NZ Transport Agency Waka Kotahi, CC-BY 4.0';

export async function fetchRaw() {
  const features = [];
  const pageSize = 1000;
  for (let offset = 0; ; offset += pageSize) {
    const params = new URLSearchParams({
      where: '1=1',
      outFields: '*',
      returnGeometry: 'false',
      orderByFields: 'OBJECTID',
      resultOffset: String(offset),
      resultRecordCount: String(pageSize),
      f: 'json',
    });
    const page = await fetchJson(`${SERVICE}?${params}`);
    if (page.error) throw new Error(`EVRoam query failed: ${JSON.stringify(page.error)}`);
    features.push(...(page.features ?? []).map((f) => f.attributes));
    if (!page.exceededTransferLimit || !page.features?.length) break;
  }
  return features;
}

const CONNECTOR_RE = /\{\s*(AC|DC)\s*,\s*([\d.]+)\s*kW\s*,\s*([^,}]+?)\s*,\s*Status:\s*([^,}]+?)\s*,\s*Count:\s*(\d+)\s*\}/gi;

export function parseConnectors(list) {
  const out = [];
  for (const m of String(list ?? '').matchAll(CONNECTOR_RE)) {
    out.push({
      current: m[1].toUpperCase(),
      kw: Number(m[2]),
      type: m[3].trim(),
      status: m[4].trim().toLowerCase(),
      count: Number(m[5]),
    });
  }
  return out;
}

// Only CCS2 ("Type 2 CCS") fits a NZ-new Model Y; "Type 1 CCS" (CCS1) does not.
export const isCcs2 = (type) => /type\s*2\s*ccs|^ccs\s*2?$|ccs2/i.test(type);

export function normalize(rows) {
  const out = [];
  for (const r of rows) {
    if (!isValidCoord(r.latitude, r.longitude)) continue;
    const conns = parseConnectors(r.connectorsList);
    const ccs = conns.filter((c) => c.current === 'DC' && isCcs2(c.type));
    const other = conns.filter((c) => !ccs.includes(c));
    out.push(
      makeRecord(id, r.GlobalID ?? r.OBJECTID, {
        name: r.name,
        operator: r.operator,
        address: r.address,
        lat: r.latitude,
        lng: r.longitude,
        ccsConnectors: ccs.map(({ kw, count, status }) => ({ kw, count, status })),
        countKind: 'ccs-connectors',
        otherConnectors: other.map(({ type, kw, count, current }) => ({ type, kw, count, current })),
        price: r.hasChargingCost === 'False' ? 'Free' : null,
        hours: r.is24Hours === 'True' ? '24/7' : null,
        notes:
          [r.maxTimeLimit && !/unlimited|no limit/i.test(r.maxTimeLimit) ? `Time limit: ${r.maxTimeLimit}` : null, r.hasCarparkCost === 'True' ? 'Paid parking' : null]
            .filter(Boolean)
            .join('; ') || null,
        url: 'https://evroam.co.nz/',
      }),
    );
  }
  return out;
}
