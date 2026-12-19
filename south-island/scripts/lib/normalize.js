// Shared normalisation helpers. Every source is converted into this common record shape:
// {
//   id, name, network, operator, host, address, lat, lng, island,
//   maxKw, ccsCount, ccsConnectors: [{ kw, count, status }], otherConnectors: [{ type, kw, count }],
//   ccsAssumed, status, statusDetail, live, price, hours, phone, url, links, notes,
//   sources: [sourceId], sourceIds: { [sourceId]: rawId }, connectorSource
// }

export const STATUS = Object.freeze({
  OPERATIONAL: 'operational',
  PARTIAL: 'partial',
  DOWN: 'down',
  PLANNED: 'planned',
  UNKNOWN: 'unknown',
});

// Rough South Island test: everything south of Cook Strait. Wellington sits east of 174.45°E,
// while the top of the South Island (Marlborough Sounds / Cape Campbell) sits west of it.
export function islandOf(lat, lng) {
  if (lat < -46.6) return 'Stewart';
  if (lat < -40.3 && (lng < 174.45 || lat < -41.8)) return 'South';
  return 'North';
}

const NETWORK_RULES = [
  [/chargenet/i, 'ChargeNet'],
  [/tesla|supercharger/i, 'Tesla'],
  [/meridian|^zero\b/i, 'Zero (Meridian)'],
  [/^z\b|z energy/i, 'Z Energy'],
  [/^bp\b|bp pulse|bp charge/i, 'BP pulse'],
  [/jolt/i, 'JOLT'],
  [/evnex/i, 'Evnex'],
];

export function normalizeNetwork(operator) {
  const s = String(operator ?? '').trim();
  if (!s) return 'Unknown';
  for (const [re, name] of NETWORK_RULES) if (re.test(s)) return name;
  return s;
}

// Fuel-station / retail host brands, detected from the site name or address.
const HOST_RULES = [
  [/\bz\s+(energy|station|truck stop)?\b|^z\s/i, 'Z'],
  [/\bbp\b/i, 'BP'],
  [/\bmobil\b/i, 'Mobil'],
  [/\bnpd\b/i, 'NPD'],
  [/\bwaitomo\b(?!\s*caves)/i, 'Waitomo'],
  [/\bgull\b/i, 'Gull'],
  [/\bcaltex\b/i, 'Caltex'],
  [/\bchallenge\b/i, 'Challenge'],
  [/\ballied\b/i, 'Allied'],
  [/mcdonald/i, "McDonald's"],
];

export function detectHost(...texts) {
  const s = texts.filter(Boolean).join(' ');
  for (const [re, name] of HOST_RULES) if (re.test(s)) return name;
  return null;
}

// Collapse per-connector statuses into a site-level status.
export function combineStatus(connectors) {
  if (!connectors.length) return STATUS.UNKNOWN;
  let up = 0;
  let down = 0;
  let unknown = 0;
  for (const c of connectors) {
    const n = c.count ?? 1;
    if (c.status === 'operative') up += n;
    else if (c.status === 'inoperative') down += n;
    else unknown += n;
  }
  if (up && !down) return STATUS.OPERATIONAL;
  if (up && down) return STATUS.PARTIAL;
  if (down && !up && !unknown) return STATUS.DOWN;
  if (down) return STATUS.PARTIAL;
  return STATUS.UNKNOWN;
}

export function round(n, dp = 6) {
  const f = 10 ** dp;
  return Math.round(n * f) / f;
}

export function makeRecord(source, rawId, fields) {
  const lat = Number(fields.lat);
  const lng = Number(fields.lng);
  const ccsConnectors = fields.ccsConnectors ?? [];
  const ccsCount = fields.ccsCount !== undefined ? fields.ccsCount : ccsConnectors.reduce((a, c) => a + (c.count ?? 1), 0);
  const kws = ccsConnectors.map((c) => c.kw).filter((k) => Number.isFinite(k) && k > 0);
  const maxKw = fields.maxKw ?? (kws.length ? Math.max(...kws) : null);
  const network = fields.network ?? normalizeNetwork(fields.operator);
  return {
    id: `${source}:${rawId}`,
    name: (fields.name ?? '').trim() || 'Unnamed charger',
    network,
    operator: fields.operator ?? network,
    host: fields.host ?? detectHost(fields.name, fields.address),
    address: fields.address?.trim() || null,
    lat: round(lat),
    lng: round(lng),
    island: islandOf(lat, lng),
    maxKw,
    ccsCount,
    countReports: fields.countReports ?? (ccsCount > 0 && fields.countKind ? [{ source, kind: fields.countKind, count: ccsCount }] : []),
    ccsConnectors,
    otherConnectors: fields.otherConnectors ?? [],
    ccsAssumed: Boolean(fields.ccsAssumed),
    status: fields.status ?? combineStatus(ccsConnectors),
    statusDetail: fields.statusDetail ?? null,
    live: fields.live ?? null,
    price: fields.price ?? null,
    hours: fields.hours ?? null,
    phone: fields.phone ?? null,
    url: fields.url ?? null,
    links: fields.links ?? {},
    notes: fields.notes ?? null,
    sources: [source],
    sourceIds: { [source]: String(rawId) },
    connectorSource: ccsConnectors.length ? source : null,
  };
}

export function isValidCoord(lat, lng) {
  return Number.isFinite(lat) && Number.isFinite(lng) && lat < -30 && lat > -53 && ((lng > 165 && lng <= 180) || lng < -175);
}

export function haversineKm(lat1, lng1, lat2, lng2) {
  const toRad = Math.PI / 180;
  const dLat = (lat2 - lat1) * toRad;
  const dLng = (lng2 - lng1) * toRad;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * toRad) * Math.cos(lat2 * toRad) * Math.sin(dLng / 2) ** 2;
  return 2 * 6371.0088 * Math.asin(Math.min(1, Math.sqrt(a)));
}
