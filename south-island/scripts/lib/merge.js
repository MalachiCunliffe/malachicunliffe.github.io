import { STATUS, combineStatus, haversineKm } from './normalize.js';

// Source priority: earlier sources own a site; later sources enrich it (or add new sites).
export const PRIORITY = ['tesla', 'chargenet', 'zero', 'z', 'evroam', 'ocm'];
export const MATCH_RADIUS_KM = 0.25;

const isBlank = (v) => v == null || v === '' || (Array.isArray(v) && !v.length);

function mergeInto(target, rec) {
  for (const s of rec.sources) if (!target.sources.includes(s)) target.sources.push(s);
  Object.assign(target.sourceIds, { ...rec.sourceIds, ...target.sourceIds });
  target.countReports.push(...rec.countReports);

  const recSource = rec.sources[0];
  if (rec.ccsConnectors.length) {
    if (target.ccsAssumed || !target.ccsConnectors.length) {
      // Fill in real connector detail (e.g. kW for Zero/Z sites from EVRoam).
      // Use the detailed count: Zero's dcCount also counts CHAdeMO plugs.
      target.ccsConnectors = rec.ccsConnectors.map((c) => ({ ...c }));
      target.ccsCount = rec.ccsCount;
      target.ccsAssumed = false;
      target.connectorSource = recSource;
      if (target.status === STATUS.UNKNOWN) target.status = combineStatus(target.ccsConnectors);
    }
    const kws = target.ccsConnectors.map((c) => c.kw).filter((k) => k > 0);
    if (kws.length) target.maxKw = Math.max(target.maxKw ?? 0, ...kws);
  }
  if (target.maxKw == null && rec.maxKw != null) target.maxKw = rec.maxKw;
  for (const key of ['address', 'price', 'hours', 'phone', 'host', 'notes', 'otherConnectors']) {
    if (isBlank(target[key]) && !isBlank(rec[key])) target[key] = rec[key];
  }
  if (target.status === STATUS.UNKNOWN && rec.status !== STATUS.UNKNOWN) target.status = rec.status;
}

export function mergeRecords(recordsBySource) {
  const merged = [];
  const order = [...PRIORITY, ...Object.keys(recordsBySource).filter((s) => !PRIORITY.includes(s))];
  for (const source of order) {
    const recs = recordsBySource[source] ?? [];
    const candidates = [];
    for (let i = 0; i < recs.length; i++) {
      const rec = recs[i];
      for (let j = 0; j < merged.length; j++) {
        const cand = merged[j];
        if (cand.network !== rec.network || isCcsSite(cand) !== isCcsSite(rec) || Math.abs(cand.lat - rec.lat) > 0.01 || Math.abs(cand.lng - rec.lng) > 0.015) continue;
        const distance = haversineKm(cand.lat, cand.lng, rec.lat, rec.lng);
        if (distance <= MATCH_RADIUS_KM) candidates.push({ i, j, distance });
      }
    }
    candidates.sort((a, b) => a.distance - b.distance || a.i - b.i || a.j - b.j);
    const matchedRecords = new Set();
    const matchedSites = new Set();
    for (const { i, j } of candidates) {
      if (matchedRecords.has(i) || matchedSites.has(j)) continue;
      mergeInto(merged[j], recs[i]);
      matchedRecords.add(i);
      matchedSites.add(j);
    }
    merged.push(...recs.filter((_, i) => !matchedRecords.has(i)).map((rec) => structuredClone(rec)));
  }
  return merged;
}

export function isCcsSite(rec) {
  return rec.ccsCount > 0 || rec.ccsAssumed || rec.ccsConnectors.length > 0;
}

export function finalize(merged) {
  return merged
    .filter(isCcsSite)
    .sort((a, b) => a.island.localeCompare(b.island) || b.lat - a.lat)
    .map((r) => ({ ...r, maxKw: r.maxKw ?? null }));
}
