import { fetchJson } from '../http.js';
import { STATUS, isValidCoord, makeRecord } from '../normalize.js';

// ChargeNet's own public map (https://map.charge.net.nz) talks to this unauthenticated API.
// It includes live per-charger status and pricing, plus partner-owned sites run on ChargeNet.
const API = 'https://api.charge.net.nz/v1';
const CONNECTOR = { 3: 'CHAdeMO', 7: 'Type 2 AC', 13: 'CCS' };

export const id = 'chargenet';
export const label = 'ChargeNet (live)';
export const attribution = 'ChargeNet NZ public network map';

export async function fetchRaw() {
  const headers = { Origin: 'https://map.charge.net.nz', Referer: 'https://map.charge.net.nz/' };
  const locations = await fetchJson(`${API}/locations?showChargeNowDiscount=false`, { browser: true, headers });
  let planned = [];
  try {
    const res = await fetchJson(`${API}/sites?status=UnderConstruction,Planned`, { browser: true, headers });
    planned = res.sites ?? [];
  } catch (err) {
    console.warn(`  chargenet: planned sites unavailable (${err.message})`);
  }
  return { locations, planned };
}

const chargerStatus = (s) => {
  if (s === 'Available' || s === 'Charging' || s === 'Occupied') return 'operative';
  if (s === 'Faulted' || s === 'Unavailable' || s === 'Offline') return 'inoperative';
  return 'unknown';
};

function groupConnectors(items) {
  const map = new Map();
  for (const it of items) {
    const key = `${it.type ?? ''}|${it.kw}|${it.status ?? ''}`;
    const prev = map.get(key);
    if (prev) prev.count += 1;
    else map.set(key, { ...it, count: 1 });
  }
  return [...map.values()];
}

export function normalize({ locations = [], planned = [] }, { fetchedAt = null } = {}) {
  const out = [];
  for (const site of locations) {
    if (!isValidCoord(site.latitude, site.longitude) || site.publiclyVisible === false) continue;
    const ccs = [];
    const other = [];
    let available = 0;
    let inUse = 0;
    let faulted = 0;
    const prices = new Set();
    for (const ch of site.chargers ?? []) {
      const outlets = ch.outlets ?? [];
      const ccsOutlet = outlets.find((o) => o.connector === 13);
      if (ch.costDescription) prices.add(ch.costDescription);
      if (ccsOutlet) {
        // Count ChargeNet's CCS-capable charger entries, not all outlet types.
        ccs.push({ kw: Math.round(ccsOutlet.power / 1000), status: chargerStatus(ch.status) });
        if (ch.status === 'Available') available++;
        else if (ch.status === 'Charging' || ch.status === 'Occupied') inUse++;
        else if (chargerStatus(ch.status) === 'inoperative') faulted++;
      }
      for (const o of outlets) {
        if (o.connector !== 13) other.push({ type: CONNECTOR[o.connector] ?? `Connector ${o.connector}`, kw: Math.round(o.power / 1000) });
      }
    }
    out.push(
      makeRecord(id, site.id, {
        name: site.name,
        network: 'ChargeNet',
        operator: site.owner && site.owner !== 'ChargeNet NZ' ? `ChargeNet (owner: ${site.owner})` : 'ChargeNet NZ',
        address: site.address,
        lat: site.latitude,
        lng: site.longitude,
        ccsConnectors: groupConnectors(ccs),
        countKind: 'ccs-chargepoints',
        otherConnectors: groupConnectors(other),
        live: ccs.length ? { available, inUse, faulted, at: fetchedAt } : null,
        price: [...prices].join(' / ') || null,
        hours: site.open247 ? '24/7' : site.hours ?? null,
        phone: site.phone ?? null,
        notes: [site.access === 'Restricted' ? 'Restricted access' : null, site.note].filter(Boolean).join('; ') || null,
        url: 'https://map.charge.net.nz/',
      }),
    );
  }
  for (const site of planned) {
    if (!isValidCoord(site.latitude, site.longitude)) continue;
    const a = site.address;
    const address = typeof a === 'object' && a ? [a.street, [a.city, a.zip].filter(Boolean).join(' ')].filter(Boolean).join(', ') : a;
    out.push(
      makeRecord(id, `planned-${site.siteId ?? site.id}`, {
        name: site.longName ? `${site.shortName} – ${site.longName}` : site.shortName,
        network: 'ChargeNet',
        operator: 'ChargeNet NZ',
        address,
        lat: site.latitude,
        lng: site.longitude,
        ccsAssumed: true,
        ccsCount: null,
        status: STATUS.PLANNED,
        statusDetail: site.status === 'UnderConstruction' ? 'Under construction' : 'Planned',
        url: 'https://charge.net.nz/our-network/coming-soon/',
      }),
    );
  }
  return out;
}
