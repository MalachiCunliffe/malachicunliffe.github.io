// Trip-planning core. Pure functions, shared by the browser UI and the Node tests.

// 2022 Model Y as sold in NZ (Shanghai-built, CCS2 port). Figures are realistic approximations:
// usable capacity from owner/teardown data, consumption for ~100 km/h open-road driving, and
// simplified DC charging curves (kW the car accepts at a given state of charge).
export const VEHICLES = {
  'my22-rwd': {
    label: '2022 Model Y RWD (LFP, ~57.5 kWh usable)',
    usableKwh: 57.5,
    whPerKm: 150,
    massKg: 1909,
    wltpKm: 455,
    peakKw: 170,
    curve: [[0, 110], [5, 160], [10, 170], [25, 165], [35, 140], [45, 115], [55, 95], [65, 75], [75, 55], [85, 38], [90, 28], [95, 18], [100, 8]],
  },
  'my22-lr': {
    label: '2022 Model Y Long Range AWD (~75 kWh usable)',
    usableKwh: 75,
    whPerKm: 160,
    massKg: 1979,
    wltpKm: 533,
    peakKw: 250,
    curve: [[0, 170], [5, 250], [20, 250], [30, 200], [40, 160], [50, 125], [60, 100], [70, 75], [80, 50], [90, 30], [95, 20], [100, 8]],
  },
  'my22-perf': {
    label: '2022 Model Y Performance (~75 kWh usable, 21" wheels)',
    usableKwh: 75,
    whPerKm: 175,
    massKg: 1997,
    wltpKm: 514,
    peakKw: 250,
    curve: [[0, 170], [5, 250], [20, 250], [30, 200], [40, 160], [50, 125], [60, 100], [70, 75], [80, 50], [90, 30], [95, 20], [100, 8]],
  },
};

export const DEFAULT_SETTINGS = {
  vehicleId: 'my22-rwd',
  whPerKm: null, // null = use the vehicle default
  conditionsFactor: 1.0,
  payloadKg: 200,
  startSoc: 90,
  reserveSoc: 10,
  arrivalSoc: 15,
  maxChargeSoc: 100,
  minChargerKw: 20,
  maxDetourKm: 2,
  unknownKw: 50,
  includeDown: false,
  includePlanned: false,
  stopOverheadMin: 5,
};

const G = 9.81;
const DRIVETRAIN_EFF = 0.9;
const REGEN_EFF = 0.65;
const CHARGER_EFF = 0.92;
const DETOUR_ROAD_FACTOR = 1.3;
const DETOUR_SPEED_KMH = 40;
const SOC_STEP_TARGETS = 5;

const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));

export function resolveSettings(settings = {}) {
  const s = { ...DEFAULT_SETTINGS, ...settings };
  const vehicle = VEHICLES[s.vehicleId] ?? VEHICLES[DEFAULT_SETTINGS.vehicleId];
  return { ...s, vehicle, baseWhPerKm: s.whPerKm || vehicle.whPerKm };
}

// ---------- geometry ----------

export function haversineKm(lat1, lng1, lat2, lng2) {
  const r = Math.PI / 180;
  const a = Math.sin(((lat2 - lat1) * r) / 2) ** 2 + Math.cos(lat1 * r) * Math.cos(lat2 * r) * Math.sin(((lng2 - lng1) * r) / 2) ** 2;
  return 2 * 6371.0088 * Math.asin(Math.min(1, Math.sqrt(a)));
}

// Resample a polyline (with per-segment distance/duration) at a fixed spacing.
// coords: [[lng, lat], ...]; segDist (m) / segDur (s) have length coords.length - 1.
export function resamplePolyline(coords, segDist, segDur, spacingM = 500) {
  const out = [];
  let cumM = 0;
  let cumS = 0;
  let next = 0;
  for (let i = 0; i < coords.length - 1; i++) {
    const d = segDist[i] ?? 0;
    const t = segDur[i] ?? 0;
    while (next <= cumM + d) {
      const f = d > 0 ? (next - cumM) / d : 0;
      out.push({
        lng: coords[i][0] + (coords[i + 1][0] - coords[i][0]) * f,
        lat: coords[i][1] + (coords[i + 1][1] - coords[i][1]) * f,
        km: next / 1000,
        s: cumS + t * f,
      });
      next += spacingM;
    }
    cumM += d;
    cumS += t;
  }
  const last = coords[coords.length - 1];
  if (!out.length || out[out.length - 1].km < cumM / 1000 - 1e-6) out.push({ lng: last[0], lat: last[1], km: cumM / 1000, s: cumS });
  return out;
}

export function smooth(values, window = 5) {
  const half = Math.floor(window / 2);
  return values.map((_, i) => {
    let sum = 0;
    let n = 0;
    for (let k = Math.max(0, i - half); k <= Math.min(values.length - 1, i + half); k++) {
      if (Number.isFinite(values[k])) {
        sum += values[k];
        n++;
      }
    }
    return n ? sum / n : values[i];
  });
}

// ---------- energy ----------

// kWh for one stretch of road. Base consumption is for 100 km/h on the flat; aero drag scales
// with speed², elevation gain costs potential energy and descents recover part of it via regen.
export function segmentEnergyKwh(km, speedKmh, dElevM, cfg) {
  const v = clamp(speedKmh || 80, 20, 120);
  const speedFactor = 0.6 + 0.4 * (v / 100) ** 2;
  let wh = km * cfg.baseWhPerKm * speedFactor * cfg.conditionsFactor;
  const potentialWh = ((cfg.vehicle.massKg + cfg.payloadKg) * G * dElevM) / 3600;
  wh += dElevM > 0 ? potentialWh / DRIVETRAIN_EFF : potentialWh * REGEN_EFF;
  return wh / 1000;
}

// Adds cumulative energy (kWh) to each route sample.
export function buildEnergyProfile(samples, cfg) {
  const cum = new Float64Array(samples.length);
  for (let i = 1; i < samples.length; i++) {
    const a = samples[i - 1];
    const b = samples[i];
    const km = b.km - a.km;
    const hours = (b.s - a.s) / 3600;
    const speed = hours > 0 ? km / hours : 80;
    const dEle = Number.isFinite(a.ele) && Number.isFinite(b.ele) ? b.ele - a.ele : 0;
    cum[i] = cum[i - 1] + segmentEnergyKwh(km, speed, dEle, cfg);
  }
  return cum;
}

function sampleIndexAtKm(samples, km) {
  let lo = 0;
  let hi = samples.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (samples[mid].km <= km) lo = mid;
    else hi = mid - 1;
  }
  return lo;
}

export function interpAtKm(samples, values, km) {
  const i = sampleIndexAtKm(samples, km);
  if (i >= samples.length - 1) return values[samples.length - 1];
  const a = samples[i];
  const b = samples[i + 1];
  const f = b.km > a.km ? (km - a.km) / (b.km - a.km) : 0;
  return values[i] + (values[i + 1] - values[i]) * clamp(f, 0, 1);
}

// ---------- charging ----------

export function vehicleKwAt(vehicle, soc) {
  const c = vehicle.curve;
  if (soc <= c[0][0]) return c[0][1];
  for (let i = 1; i < c.length; i++) {
    if (soc <= c[i][0]) {
      const [s0, k0] = c[i - 1];
      const [s1, k1] = c[i];
      return k0 + ((k1 - k0) * (soc - s0)) / (s1 - s0);
    }
  }
  return c[c.length - 1][1];
}

// Cumulative minutes to charge from 0% to each integer SoC on a charger of `chargerKw`.
export function chargeTimeTable(vehicle, chargerKw) {
  const table = new Float64Array(101);
  const kwhPerPct = vehicle.usableKwh / 100;
  for (let s = 0; s < 100; s++) {
    const kw = Math.max(1, Math.min(vehicleKwAt(vehicle, s + 0.5), chargerKw * CHARGER_EFF));
    table[s + 1] = table[s] + (kwhPerPct / kw) * 60;
  }
  return table;
}

export function chargeMinutes(vehicle, chargerKw, fromSoc, toSoc) {
  if (toSoc <= fromSoc) return 0;
  const t = chargeTimeTable(vehicle, chargerKw);
  const lo = clamp(Math.floor(fromSoc), 0, 100);
  const hi = clamp(Math.ceil(toSoc), 0, 100);
  return t[hi] - t[lo];
}

// ---------- chargers along the route ----------

export function effectiveKw(charger, cfg) {
  return charger.maxKw > 0 ? charger.maxKw : cfg.unknownKw;
}

export function isPlannable(charger, cfg) {
  if (charger.status === 'planned' && !cfg.includePlanned) return false;
  if (charger.status === 'down' && !cfg.includeDown) return false;
  return effectiveKw(charger, cfg) >= cfg.minChargerKw;
}

// Every pass of the route near a charger becomes a candidate (out-and-back roads pass twice).
export function chargersAlongRoute(samples, chargers, maxOffsetKm) {
  if (samples.length < 2) return [];
  const kmPerDegLat = 111.2;
  // Grid index: each route segment is registered in every cell its bbox (padded by the
  // detour radius) touches, so a charger only has to check segments in its own cell.
  const CELL = 0.05;
  const grid = new Map();
  const key = (lat, lng) => `${Math.floor(lat / CELL)}:${Math.floor(lng / CELL)}`;
  const padLat = (maxOffsetKm / kmPerDegLat) * 1.05;
  for (let i = 0; i < samples.length - 1; i++) {
    const a = samples[i];
    const b = samples[i + 1];
    const padLng = (maxOffsetKm / (111.32 * Math.cos((a.lat * Math.PI) / 180))) * 1.05;
    const y0 = Math.floor((Math.min(a.lat, b.lat) - padLat) / CELL);
    const y1 = Math.floor((Math.max(a.lat, b.lat) + padLat) / CELL);
    const x0 = Math.floor((Math.min(a.lng, b.lng) - padLng) / CELL);
    const x1 = Math.floor((Math.max(a.lng, b.lng) + padLng) / CELL);
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const k = `${y}:${x}`;
        const list = grid.get(k);
        if (list) list.push(i);
        else grid.set(k, [i]);
      }
    }
  }
  const out = [];
  for (const c of chargers) {
    const segs = grid.get(key(c.lat, c.lng));
    if (!segs) continue;
    const kmPerDegLng = 111.32 * Math.cos((c.lat * Math.PI) / 180);
    const passes = [];
    let run = null;
    const flush = () => {
      if (!run) return;
      const prev = passes[passes.length - 1];
      // A winding road can briefly leave the detour radius; treat nearby re-entries as one pass.
      if (prev && run.km - prev.km < 5) {
        if (run.d < prev.offsetKm) Object.assign(prev, { km: run.km, offsetKm: run.d });
      } else {
        passes.push({ charger: c, km: run.km, offsetKm: run.d });
      }
      run = null;
    };
    let prevSeg = -2;
    // segs is in ascending order; a gap means the skipped segments were out of range.
    for (const i of segs) {
      if (i !== prevSeg + 1) flush();
      prevSeg = i;
      const a = samples[i];
      const b = samples[i + 1];
      // Project the charger onto segment a→b in a local planar frame.
      const ax = (a.lng - c.lng) * kmPerDegLng;
      const ay = (a.lat - c.lat) * kmPerDegLat;
      const bx = (b.lng - c.lng) * kmPerDegLng;
      const by = (b.lat - c.lat) * kmPerDegLat;
      const dx = bx - ax;
      const dy = by - ay;
      const len2 = dx * dx + dy * dy;
      const t = len2 > 0 ? clamp(-(ax * dx + ay * dy) / len2, 0, 1) : 0;
      const px = ax + t * dx;
      const py = ay + t * dy;
      const d = Math.hypot(px, py);
      if (d <= maxOffsetKm) {
        if (!run || d < run.d) run = { d, km: a.km + (b.km - a.km) * t };
      } else {
        flush();
      }
    }
    flush();
    out.push(...passes);
  }
  return out.sort((x, y) => x.km - y.km);
}

// ---------- planning ----------

function buildNodes(route, waypoints, candidates, cfg) {
  const nodes = [{ type: 'start', km: 0, offsetKm: 0, mandatory: true, name: waypoints[0]?.name ?? 'Start', wpIndex: 0 }];
  let km = 0;
  for (let k = 1; k < waypoints.length; k++) {
    km += route.legs[k - 1].km;
    const last = k === waypoints.length - 1;
    nodes.push({
      type: last ? 'end' : 'waypoint',
      km: last ? route.distanceKm : km,
      offsetKm: 0,
      mandatory: true,
      name: waypoints[k].name,
      chargeTo: last ? null : waypoints[k].chargeTo ?? null,
      wpIndex: k,
    });
  }
  for (const cand of candidates) {
    nodes.push({ type: 'charger', km: cand.km, offsetKm: cand.offsetKm, mandatory: false, charger: cand.charger, kw: effectiveKw(cand.charger, cfg), name: cand.charger.name });
  }
  const rank = { start: 0, waypoint: 1, charger: 2, end: 3 };
  nodes.sort((a, b) => (a.type === 'end') - (b.type === 'end') || a.km - b.km || rank[a.type] - rank[b.type]);
  return nodes;
}

function detour(node, cfg) {
  if (!node.offsetKm) return { kwh: 0, min: 0 };
  const km = node.offsetKm * DETOUR_ROAD_FACTOR;
  return { kwh: segmentEnergyKwh(km, DETOUR_SPEED_KMH, 0, cfg), min: (km / DETOUR_SPEED_KMH) * 60 };
}

/**
 * Plans charging stops for a route.
 * route: { distanceKm, durationS, legs: [{ km, s }], samples: [{ lat, lng, km, s, ele }] }
 * waypoints: [{ name, chargeTo? }] (first = start, last = destination)
 * chargers: normalised charger records.
 */
export function planTrip(route, waypoints, chargers, settings = {}) {
  const cfg = resolveSettings(settings);
  const cap = cfg.vehicle.usableKwh;
  const samples = route.samples;
  const cumE = buildEnergyProfile(samples, cfg);
  const cumT = samples.map((p) => p.s);
  const eAt = (km) => interpAtKm(samples, cumE, km);
  const tAt = (km) => interpAtKm(samples, cumT, km);

  const usable = chargers.filter((c) => isPlannable(c, cfg));
  const candidates = chargersAlongRoute(samples, usable, cfg.maxDetourKm);
  const nodes = buildNodes(route, waypoints, candidates, cfg);
  const N = nodes.length;
  const det = nodes.map((n) => detour(n, cfg));
  const tables = new Map();
  const tableFor = (kw) => {
    if (!tables.has(kw)) tables.set(kw, chargeTimeTable(cfg.vehicle, kw));
    return tables.get(kw);
  };

  // Precompute the onward edges from each node: energy (kWh) and drive time (min).
  const maxCharge = clamp(cfg.maxChargeSoc, 1, 100);
  const edges = nodes.map((ni, i) => {
    const list = [];
    const best = Math.max(maxCharge, cfg.startSoc, ni.chargeTo ?? 0);
    const budget = (best / 100) * cap + 3;
    for (let j = i + 1; j < N; j++) {
      const nj = nodes[j];
      const kwh = eAt(nj.km) - eAt(ni.km) + det[i].kwh + det[j].kwh;
      if (kwh > budget) {
        if (nj.mandatory) break;
        continue;
      }
      list.push({ j, kwh, min: (tAt(nj.km) - tAt(ni.km)) / 60 + det[i].min + det[j].min });
      if (nj.mandatory) break;
    }
    return list;
  });

  // DP over (node, arrival SoC %) minimising total trip time.
  const INF = Infinity;
  const cost = Array.from({ length: N }, () => new Float64Array(101).fill(INF));
  const parent = Array.from({ length: N }, () => new Array(101).fill(null));
  const startSoc = clamp(Math.round(cfg.startSoc), 0, 100);
  cost[0][startSoc] = 0;

  for (let i = 0; i < N; i++) {
    const ni = nodes[i];
    let bestHigher = INF;
    for (let s = 100; s >= 0; s--) {
      const c0 = cost[i][s];
      if (c0 === INF) continue;
      // A state with less charge that is not quicker to reach can never be better.
      if (c0 >= bestHigher) continue;
      bestHigher = c0;
      const departures = [];
      if (ni.type === 'charger') {
        departures.push({ t: s, extra: 0 });
        const table = tableFor(ni.kw);
        const targets = new Set();
        for (let t = Math.ceil((s + 1) / SOC_STEP_TARGETS) * SOC_STEP_TARGETS; t <= maxCharge; t += SOC_STEP_TARGETS) targets.add(t);
        if (maxCharge > s) targets.add(maxCharge);
        for (const t of targets) departures.push({ t, extra: table[t] - table[s] + cfg.stopOverheadMin, charged: true });
      } else if (ni.chargeTo != null && ni.chargeTo > s) {
        departures.push({ t: ni.chargeTo, extra: 0, overnight: true });
      } else {
        departures.push({ t: s, extra: 0 });
      }
      for (const dep of departures) {
        for (const e of edges[i]) {
          const nj = nodes[e.j];
          const arrival = Math.floor(dep.t - (e.kwh / cap) * 100 + 1e-9);
          const minArrival = nj.type === 'end' ? cfg.arrivalSoc : cfg.reserveSoc;
          if (arrival < minArrival) continue;
          const a = Math.min(100, arrival);
          const c = c0 + dep.extra + e.min;
          if (c < cost[e.j][a]) {
            cost[e.j][a] = c;
            parent[e.j][a] = { i, s, t: dep.t, chargeMin: dep.charged ? dep.extra - cfg.stopOverheadMin : 0, overnight: Boolean(dep.overnight) };
          }
        }
      }
    }
  }

  const end = N - 1;
  let bestSoc = -1;
  for (let s = 100; s >= 0; s--) if (cost[end][s] < INF && (bestSoc < 0 || cost[end][s] < cost[end][bestSoc] - 1e-6)) bestSoc = s;

  const ctx = { cfg, nodes, samples, cumE, eAt, cap, candidates, det };
  const gaps = gapAnalysis(ctx);
  if (bestSoc < 0) return { feasible: false, ...diagnose(ctx, edges), gaps, candidates, settings: cfg, route };

  // Reconstruct the chosen path.
  const steps = [];
  let j = end;
  let a = bestSoc;
  while (j !== 0 || parent[j][a]) {
    const p = parent[j][a];
    if (!p) break;
    steps.unshift({ from: p.i, to: j, arriveSoc: a, prevArrive: p.s, depart: p.t, chargeMin: p.chargeMin, overnight: p.overnight });
    j = p.i;
    a = p.s;
  }

  const stops = [
    {
      ...stopInfo(nodes[0]),
      arriveSoc: null,
      departSoc: steps[0]?.depart ?? startSoc,
      chargeMin: steps[0]?.chargeMin ?? 0,
      overnight: steps[0]?.overnight ?? false,
    },
  ];
  let driveMin = 0;
  let chargeMin = 0;
  let energyKwh = 0;
  let chargeCount = 0;
  for (let k = 0; k < steps.length; k++) {
    const st = steps[k];
    const edge = edges[st.from].find((e) => e.j === st.to);
    driveMin += edge.min;
    energyKwh += edge.kwh;
    const next = steps[k + 1];
    const node = nodes[st.to];
    const stop = {
      ...stopInfo(node),
      legKm: node.km - nodes[st.from].km + (nodes[st.from].offsetKm + node.offsetKm) * DETOUR_ROAD_FACTOR,
      legMin: edge.min,
      legKwh: edge.kwh,
      arriveSoc: st.arriveSoc,
      departSoc: next ? next.depart : st.arriveSoc,
      chargeMin: next ? next.chargeMin : 0,
      overnight: next ? next.overnight : false,
    };
    if (stop.chargeMin > 0) {
      chargeMin += stop.chargeMin;
      chargeCount++;
    }
    stops.push(stop);
  }

  return {
    feasible: true,
    stops,
    totals: {
      km: route.distanceKm,
      driveMin,
      chargeMin,
      overheadMin: chargeCount * cfg.stopOverheadMin,
      totalMin: cost[end][bestSoc],
      energyKwh,
      chargeStops: chargeCount,
      arriveSoc: bestSoc,
    },
    socProfile: socProfile(ctx, stops),
    gaps,
    candidates,
    settings: cfg,
    route,
  };
}

function stopInfo(node) {
  return {
    type: node.type,
    km: node.km,
    name: node.name,
    charger: node.charger ?? null,
    kw: node.kw ?? null,
    offsetKm: node.offsetKm ?? 0,
    wpIndex: node.wpIndex ?? null,
    chargeTo: node.chargeTo ?? null,
  };
}

function socProfile({ samples, eAt, cap }, stops) {
  const pts = [];
  for (let k = 1; k < stops.length; k++) {
    const from = stops[k - 1];
    const to = stops[k];
    const e0 = eAt(from.km);
    for (const p of samples) {
      if (p.km < from.km || p.km > to.km) continue;
      pts.push({ km: p.km, soc: from.departSoc - ((eAt(p.km) - e0) / cap) * 100 });
    }
    pts.push({ km: to.km, soc: to.arriveSoc });
    if (to.departSoc !== to.arriveSoc) pts.push({ km: to.km, soc: to.departSoc });
  }
  return pts;
}

// Battery % available for a stretch that starts at `from` and ends at `to`.
function gapBudget(from, to, cfg) {
  const depart = from.type === 'start' ? cfg.startSoc : from.type === 'charger' ? cfg.maxChargeSoc : from.chargeTo ?? 0;
  return depart - (to.type === 'end' ? cfg.arrivalSoc : cfg.reserveSoc);
}

// Longest stretches between usable charging opportunities (start, chargers, overnight stops).
function gapAnalysis({ nodes, eAt, cap, cfg }) {
  const points = nodes.filter((n) => n.type === 'start' || n.type === 'charger' || n.type === 'end' || n.chargeTo != null);
  const gaps = [];
  for (let k = 1; k < points.length; k++) {
    const a = points[k - 1];
    const b = points[k];
    const km = b.km - a.km;
    if (km < 1) continue;
    const kwh = eAt(b.km) - eAt(a.km);
    const pct = (kwh / cap) * 100;
    const budget = gapBudget(a, b, cfg);
    gaps.push({ from: a.name, to: b.name, fromKm: a.km, toKm: b.km, km, kwh, pct, budget, tooFar: pct > budget, fromType: a.type, toType: b.type });
  }
  return gaps.sort((x, y) => y.pct - x.pct).slice(0, 6);
}

// When no plan exists, find where the trip breaks: the furthest point reachable even when
// charging to the maximum at every opportunity.
function diagnose({ nodes, cfg, cap, eAt }, edges) {
  const N = nodes.length;
  const best = new Float64Array(N).fill(-Infinity);
  best[0] = cfg.startSoc;
  for (let i = 0; i < N; i++) {
    if (best[i] === -Infinity) continue;
    const ni = nodes[i];
    const dep = ni.type === 'charger' ? Math.max(best[i], cfg.maxChargeSoc) : ni.chargeTo != null ? Math.max(best[i], ni.chargeTo) : best[i];
    for (const e of edges[i]) {
      const nj = nodes[e.j];
      const arr = dep - (e.kwh / cap) * 100;
      if (arr >= (nj.type === 'end' ? cfg.arrivalSoc : cfg.reserveSoc)) best[e.j] = Math.max(best[e.j], arr);
    }
  }
  let lastReach = 0;
  for (let i = 0; i < N; i++) if (best[i] > -Infinity) lastReach = i;
  const from = nodes[lastReach];
  const next = nodes.slice(lastReach + 1).find((n) => n.type !== 'charger' || n.km > from.km + 0.5) ?? nodes[N - 1];
  const nextMandatory = nodes.slice(lastReach + 1).find((n) => n.mandatory) ?? nodes[N - 1];
  const needPct = ((eAt(next.km) - eAt(from.km)) / cap) * 100;
  const departPct = from.type === 'charger' ? Math.max(best[lastReach], cfg.maxChargeSoc) : from.chargeTo != null ? Math.max(best[lastReach], from.chargeTo) : best[lastReach];
  const minArrive = next.type === 'end' ? cfg.arrivalSoc : cfg.reserveSoc;
  const reason =
    `Can't get beyond ${from.name} (km ${from.km.toFixed(0)}). ` +
    `The next stretch to ${next.name} is ${(next.km - from.km).toFixed(0)} km and needs ~${needPct.toFixed(0)}% battery, ` +
    `but leaving at ${departPct.toFixed(0)}% and keeping a ${minArrive}% reserve only allows ${(departPct - minArrive).toFixed(0)}%.`;
  return {
    failure: { reason, needPct, availablePct: departPct - minArrive, fromNode: stopInfo(from), nextNode: stopInfo(next), blockedAt: stopInfo(nextMandatory) },
  };
}

// Summarise what would make an infeasible trip work.
export function suggestFixes(plan) {
  const s = plan.settings;
  const tips = [];
  if (s.maxChargeSoc < 100) tips.push('Allow charging to 100% (Max charge).');
  if (s.reserveSoc > 5) tips.push('Lower the reserve at chargers (e.g. 5%).');
  if (s.minChargerKw > 0) tips.push('Allow slower chargers (lower Min charger kW).');
  if (s.maxDetourKm < 5) tips.push('Allow a bigger detour to reach chargers (e.g. 5 km).');
  if (!s.includeDown) tips.push('Include chargers currently reported faulty (only if you have confirmed they work).');
  tips.push('Add an overnight stop with destination (AC) charging, e.g. at your accommodation.');
  if (s.vehicleId === 'my22-rwd') tips.push('Check your variant: the Long Range has ~30% more usable battery.');
  return tips;
}

export function formatDuration(min) {
  const m = Math.round(min);
  if (m < 60) return `${m} min`;
  return `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')} min`;
}
