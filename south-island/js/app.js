import { VEHICLES, DEFAULT_SETTINGS, planTrip, suggestFixes, formatDuration, resolveSettings } from './planner.js';
import { DEFAULT_JOURNEY, calculateJourney, formatJourneyDate, parseNZDate, validateVisitDates } from './journey.js';
import { JOURNEY_STAGES, updateSavedSouthStops, ITINERARY, ACTIVITIES, ACCOMMODATION, ACCOMMODATION_LEADS, ACCOMMODATION_BANDS, accommodationBand, accommodationNeedsApproval, accommodationSelectionPrompts, accommodationMapProperties, accommodationMapPrice, availableAccommodationOptions, compareAccommodation, preferredEnsuites, googleMapsUrl, FERRIES, FERRY_OPERATORS, FERRY_GUIDANCE, RETURN_UPGRADES, RESEARCH_CHECKED } from './trip.js';
import { overnightGroups } from './route-overview.js';
import { loadChargersData, loadRoadGeometry } from './static-data.js';
import { initMobileMapUi, mobileFitOptions, popupLayoutOptions } from './map-mobile.js';

/* global L */

// ---------- constants ----------

const NETWORK_COLOURS = {
  ChargeNet: '#16a34a',
  Tesla: '#e11d48',
  'Zero (Meridian)': '#7c3aed',
  'Z Energy': '#f97316',
  'BP pulse': '#84cc16',
  JOLT: '#ca8a04',
};
const OTHER_COLOUR = '#64748b';

const STATUS_LABELS = {
  operational: 'Working',
  partial: 'Partly working',
  down: 'Faulty / closed',
  planned: 'Planned / coming soon',
  unknown: 'Status unknown',
};

const SOURCE_LABELS = { tesla: 'Tesla (supercharge.info)', chargenet: 'ChargeNet', zero: 'Zero', z: 'Z Energy', evroam: 'EVRoam (NZTA)', ocm: 'Open Charge Map' };
const SOURCE_CREDITS = {
  evroam: '<a href="https://www.nzta.govt.nz/" target="_blank" rel="noopener">NZTA EVRoam</a> (CC BY 4.0)',
  chargenet: 'ChargeNet',
  zero: 'Meridian Zero',
  z: 'Z Energy',
  tesla: '<a href="https://supercharge.info" target="_blank" rel="noopener">supercharge.info</a>',
  ocm: '<a href="https://openchargemap.org" target="_blank" rel="noopener">Open Charge Map</a> (CC BY 4.0)',
};
const ROUTE_CREDIT =
  'Route: <a href="https://project-osrm.org" target="_blank" rel="noopener">OSRM</a> · Elevation: <a href="https://valhalla.github.io/valhalla/" target="_blank" rel="noopener">Valhalla</a>, <a href="https://open-meteo.com" target="_blank" rel="noopener">Open-Meteo</a> (Copernicus DEM)';

const P = (name, lat, lng, chargeTo = null) => ({ name, lat, lng, chargeTo });
const EXAMPLE_TRIPS = [
  {
    label: 'Grand loop: Picton → Christchurch → Queenstown → Milford → West Coast → Christchurch',
    stops: [
      P('Picton', -41.2906, 174.001),
      P('Kaikōura', -42.4008, 173.6814),
      P('Christchurch', -43.5321, 172.6362, 90),
      P('Lake Tekapo', -44.0047, 170.4772),
      P('Queenstown', -45.0312, 168.6626, 90),
      P('Te Anau', -45.4145, 167.718, 90),
      P('Milford Sound', -44.6717, 167.9254),
      P('Te Anau', -45.4145, 167.718),
      P('Wānaka', -44.7032, 169.1321, 90),
      P('Haast', -43.8806, 169.0428),
      P('Franz Josef', -43.3874, 170.1819, 90),
      P('Hokitika', -42.7167, 170.9667),
      P("Arthur's Pass", -42.942, 171.5625),
      P('Christchurch', -43.5321, 172.6362),
    ],
  },
  {
    label: 'Christchurch → Lake Tekapo → Queenstown',
    stops: [P('Christchurch', -43.5321, 172.6362), P('Lake Tekapo', -44.0047, 170.4772), P('Queenstown', -45.0312, 168.6626)],
  },
  {
    label: 'Queenstown → Te Anau → Milford Sound and back',
    stops: [P('Queenstown', -45.0312, 168.6626), P('Te Anau', -45.4145, 167.718), P('Milford Sound', -44.6717, 167.9254), P('Te Anau', -45.4145, 167.718)],
  },
  {
    label: 'West Coast: Nelson → Greymouth → Franz Josef → Wānaka',
    stops: [P('Nelson', -41.2706, 173.284), P('Greymouth', -42.4504, 171.2108), P('Franz Josef', -43.3874, 170.1819, 90), P('Wānaka', -44.7032, 169.1321)],
  },
  {
    label: 'Southern Scenic: Dunedin → Catlins → Invercargill → Te Anau',
    stops: [P('Dunedin', -45.8788, 170.5028), P('Owaka (Catlins)', -46.4497, 169.6588), P('Invercargill', -46.4132, 168.3538), P('Te Anau', -45.4145, 167.718)],
  },
];

const SETTING_INPUTS = [
  ['s-vehicle', 'vehicleId', 'text'],
  ['s-whperkm', 'whPerKm', 'numOrNull'],
  ['s-conditions', 'conditionsFactor', 'num'],
  ['s-payload', 'payloadKg', 'num'],
  ['s-startsoc', 'startSoc', 'num'],
  ['s-reserve', 'reserveSoc', 'num'],
  ['s-arrival', 'arrivalSoc', 'num'],
  ['s-maxcharge', 'maxChargeSoc', 'num'],
  ['s-minkw', 'minChargerKw', 'num'],
  ['s-detour', 'maxDetourKm', 'num'],
  ['s-unknownkw', 'unknownKw', 'num'],
  ['s-overhead', 'stopOverheadMin', 'num'],
  ['s-includedown', 'includeDown', 'bool'],
  ['s-includeplanned', 'includePlanned', 'bool'],
];

const STORE = {
  trip: 'si-public.v1.trip', settings: 'si-public.v1.settings', filters: 'si-public.v2.filters',
  journey: 'si-public.v1.journey', journeyRoutes: 'si-public.v1.journey-routes', journeyStage: 'si-public.v1.journey-stage',
  accommodation: 'si-public.v1.accommodation',
  accommodationApprovals: 'si-public.v1.accommodation-approvals',
};

// ---------- helpers ----------

const $ = (sel) => document.querySelector(sel);
const esc = (v) =>
  String(v ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);
const colourFor = (network) => NETWORK_COLOURS[network] ?? OTHER_COLOUR;
const load = (key, fallback) => {
  try {
    return JSON.parse(localStorage.getItem(key)) ?? fallback;
  } catch {
    return fallback;
  }
};
const save = (key, value) => localStorage.setItem(key, JSON.stringify(value));
const isSouth = (c) => c.island === 'South' || c.island === 'Stewart';
const northIsland = (lat, lng) => !(lat < -40.3 && (lng < 174.45 || lat < -41.8));
const fmtKw = (c) => (c.maxKw ? `${c.maxKw} kW` : '? kW');
const fmtTime = (iso) => (iso ? new Date(iso).toLocaleString('en-NZ', { dateStyle: 'medium', timeStyle: 'short' }) : '');

async function api(path) {
  const url = new URL(path, 'https://static.invalid');
  if (url.pathname === '/api/chargers') return loadChargersData();
  if (url.pathname === '/api/road-route') {
    const points = String(url.searchParams.get('points') ?? '').split(';').filter(Boolean).map((pair) => {
      const [lng, lat] = pair.split(',').map(Number);
      return { lat, lng };
    });
    return loadRoadGeometry(points);
  }
  throw new Error('Live re-scraping, place search and custom routing are not available in this static guide.');
}

// ---------- state ----------

const state = {
  data: null,
  chargers: [],
  byId: new Map(),
  markers: new Map(),
  accommodationMarkers: new Map(),
  activityMarkers: new Map(),
  filters: {
    showChargers: false,
    showAccommodation: false,
    showActivities: false,
    showJourney: true,
    activityDay: 'all',
    accommodationStay: 'all',
    island: 'all',
    search: '',
    minKw: 0,
    statuses: ['operational', 'partial', 'unknown', 'down'],
    hiddenNetworks: [],
    ...load(STORE.filters, {}),
  },
  settings: { ...DEFAULT_SETTINGS, ...load(STORE.settings, {}) },
  stops: load(STORE.trip, JOURNEY_STAGES.south.stops.map((s) => ({ ...s }))),
  journey: { ...DEFAULT_JOURNEY, ...load(STORE.journey, {}) },
  journeyRoutes: load(STORE.journeyRoutes, {}),
  journeyStage: load(STORE.journeyStage, localStorage.getItem(STORE.trip) === null ? 'south' : null),
  showRouteOverview: false,
  accommodation: load(STORE.accommodation, {}),
  accommodationApprovals: load(STORE.accommodationApprovals, {}),
  addMode: false,
  route: null,
  routeKey: null,
  plan: null,
  attribution: null,
  routeCredit: false,
};

// ---------- map ----------

const map = L.map('map', { preferCanvas: true, zoomControl: true }).setView([-43.6, 170.8], 7);
const mobileMapUi = initMobileMapUi({ map });
let mapFocusRevision = 0;
const popupOpts = (opts = {}) => popupLayoutOptions({ maxWidth: 340, minWidth: 260, ...opts });
const fitMapBounds = (bounds, extra = {}) => map.fitBounds(bounds, mobileFitOptions(extra));
map.on('movestart', () => { mapFocusRevision++; });
L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
  maxZoom: 18,
  attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
}).addTo(map);
const canvas = L.canvas({ padding: 0.5 });
const chargerLayer = L.layerGroup();
const accommodationLayer = L.layerGroup().addTo(map);
const activityLayer = L.layerGroup();
const journeyLayer = L.layerGroup().addTo(map);
const routeLayer = L.layerGroup().addTo(map);
const stopLayer = L.layerGroup().addTo(map);
const hoverMarker = L.circleMarker([0, 0], { radius: 7, color: '#111', weight: 2, fillColor: '#fff', fillOpacity: 1, interactive: false });

function markerStyle(c) {
  const colour = colourFor(c.network);
  const radius = !c.maxKw ? 5 : c.maxKw >= 150 ? 9 : c.maxKw >= 75 ? 7.5 : c.maxKw >= 50 ? 6 : 4.5;
  const base = { renderer: canvas, radius, color: '#fff', weight: 1.5, fillColor: colour, fillOpacity: 0.9, dashArray: null, bubblingMouseEvents: false };
  switch (c.status) {
    case 'partial':
      return { ...base, color: '#d97706', weight: 2.5 };
    case 'down':
      return { ...base, color: '#dc2626', weight: 2, fillOpacity: 0.3, dashArray: '3 3' };
    case 'planned':
      return { ...base, color: colour, weight: 2, fillColor: '#fff', fillOpacity: 0.8, dashArray: '3 3' };
    case 'unknown':
      return { ...base, fillOpacity: 0.55 };
    default:
      return base;
  }
}

function connectorText(c) {
  if (!c.ccsConnectors.length) return c.ccsCount > 0
    ? `${c.ccsCount} reported CCS stalls <span class="small">(not currently operating)</span>`
    : 'CCS assumed; count not published';
  return c.ccsConnectors
    .map((k) => `${k.count ?? '?'} × ${k.kw ? `${k.kw} kW` : '? kW'}${k.status && k.status !== 'operative' ? ` <span class="small">(${esc(k.status)})</span>` : ''}`)
    .join('<br>');
}

function countReportsText(c) {
  const labels = {
    'ccs-chargepoints': 'CCS-capable charger entries',
    'ccs-connectors': 'CCS connectors',
    'ccs-stalls': 'CCS stalls',
    'total-stalls': 'total stalls (CCS count not published)',
    'dc-total': 'DC total (may include other plugs; CCS count unknown)',
  };
  if (!c.countReports?.length) return 'CCS count not published';
  const ccsCounts = c.countReports.filter((r) => r.kind.startsWith('ccs-')).map((r) => r.count);
  const differs = new Set(ccsCounts).size > 1;
  const reports = c.countReports.map((r) => {
    const source = state.data?.sources?.[r.source];
    const date = source?.fetchedAt ? `; fetched ${fmtTime(source.fetchedAt)}${source.stale ? ', cached' : ''}` : '';
    return `${esc(SOURCE_LABELS[r.source] ?? r.source)}: ${esc(r.count)} ${esc(labels[r.kind] ?? r.kind)}${esc(date)}`;
  }).join('<br>');
  return reports + (differs ? '<br><span class="small">Counts differ between sources; definitions and update dates can differ. Check the operator.</span>' : '');
}

function liveText(c) {
  const l = c.live;
  if (!l) return null;
  const parts = [];
  if (l.batteryKw != null) parts.push(`battery bank can supply ~${l.batteryKw} kW`);
  if (l.available != null) parts.push(`${l.available} available`);
  if (l.inUse) parts.push(`${l.inUse} in use`);
  if (l.faulted) parts.push(`<b style="color:#dc2626">${l.faulted} faulted</b>`);
  return `${parts.join(' · ')}${l.at ? ` <span class="small">(${esc(fmtTime(l.at))})</span>` : ''}`;
}

function popupHtml(c) {
  const rows = [
    ['Place', esc(c.address ?? '')],
    ['CCS2', connectorText(c)],
    ['Reported counts', countReportsText(c)],
    ['Live', liveText(c)],
    ['Other plugs', c.otherConnectors?.map((o) => `${esc(o.type)}${o.kw ? ` ${o.kw} kW` : ''}${o.count > 1 ? ` × ${o.count}` : ''}`).join(', ')],
    ['Price', esc(c.price ?? '')],
    ['Hours', esc(c.hours ?? '')],
    ['Phone', c.phone ? `<a href="tel:${esc(c.phone.replace(/\s/g, ''))}">${esc(c.phone)}</a>` : ''],
    ['Operator', c.operator !== c.network ? esc(c.operator) : ''],
    ['Status', [esc(STATUS_LABELS[c.status] ?? c.status), esc(c.statusDetail ?? '')].filter(Boolean).join(' – ')],
    ['Notes', esc(c.notes ?? '')],
    ['Data from', c.sources.map((s) => esc(SOURCE_LABELS[s] ?? s)).join(', ')],
  ].filter(([, v]) => v);
  const links = [
    `<a href="https://www.google.com/maps/dir/?api=1&destination=${c.lat},${c.lng}" target="_blank" rel="noopener">Directions</a>`,
    c.links?.plugshare ? `<a href="${esc(c.links.plugshare)}" target="_blank" rel="noopener">PlugShare</a>` : '',
    c.url ? `<a href="${esc(c.url)}" target="_blank" rel="noopener">Operator page</a>` : '',
  ].filter(Boolean);
  return `<div class="charger-popup">
    <h3>${esc(c.name)}</h3>
    <div class="chips">
      <span class="chip"><span class="swatch" style="background:${colourFor(c.network)}"></span>${esc(c.network)}</span>
      <span class="chip"><span class="status-dot st-${esc(c.status)}"></span>${esc(STATUS_LABELS[c.status] ?? c.status)}</span>
      <span class="chip"><b>${fmtKw(c)}</b></span>
      ${c.host ? `<span class="chip">⛽ ${esc(c.host)}</span>` : ''}
    </div>
    <table>${rows.map(([k, v]) => `<tr><th>${k}</th><td>${v}</td></tr>`).join('')}</table>
    <div class="actions">${links.join('')}</div>
  </div>`;
}

function markerFor(c) {
  let m = state.markers.get(c.id);
  if (!m) {
    m = L.circleMarker([c.lat, c.lng], markerStyle(c));
    m.bindTooltip(`${esc(c.name)} · ${fmtKw(c)}`, { direction: 'top', offset: [0, -6] });
    m.bindPopup(() => popupHtml(c), popupOpts());
    state.markers.set(c.id, m);
  }
  return m;
}

map.on('popupopen', (e) => {
  const btn = e.popup.getElement()?.querySelector('[data-add-charger]');
  if (!btn) return;
  btn.addEventListener('click', () => {
    const c = state.byId.get(btn.dataset.addCharger);
    if (!c) return;
    addStop({ name: c.name, lat: c.lat, lng: c.lng, chargeTo: null });
    switchTab('trip');
    map.closePopup();
  });
});

function openCharger(c) {
  if (!state.filters.showChargers) {
    state.filters.showChargers = true;
    saveFilters();
    renderMapLayers();
    renderLegend();
  }
  const m = markerFor(c);
  if (!chargerLayer.hasLayer(m)) chargerLayer.addLayer(m);
  map.setView([c.lat, c.lng], Math.max(map.getZoom(), 12));
  m.openPopup();
}

// ---------- accommodation map ----------

function accommodationPopupHtml(property) {
  return `<div class="charger-popup accommodation-popup">
    <h3>${esc(property.name)}</h3>
    <p>${esc(property.address)}</p>
    <ol>${property.quotes.map(({ stay, option }) => `<li>
      <strong>${esc(option.name)}</strong><br>
      ${esc(formatJourneyDate(stay.arrival))}–${esc(formatJourneyDate(stay.departure))};
      NZ$${option.total.toFixed(2)} ${option.calculated ? 'approximate calculated ' : ''}total for ${stay.nights} night${stay.nights === 1 ? '' : 's'}, two adults
      ${stay.nights > 1 ? `(NZ$${(option.total / stay.nights).toFixed(2)}/night)` : ''}.
      ${esc(option.bathroom)} bathroom.<br>
      ${esc(ACCOMMODATION_BANDS[accommodationBand(stay, option)])}.
      ${option.camping ? '<strong>Tesla sleeping and hot-shower permission unconfirmed; powered sites do not authorise EV charging.</strong>' : ''}
      ${option.routeChange ? '<strong>Alternative overnight: selecting this does not change the route; reassess driving and charging.</strong>' : ''}
      <p>Checked ${esc(formatJourneyDate(option.checked ?? RESEARCH_CHECKED))}. ${esc(option.note)}</p>
      <a href="${esc(option.url)}" target="_blank" rel="noopener">Check availability / request booking</a>
    </li>`).join('')}</ol>
    <p class="small">Dated quotes, not live availability. The rates shown here are not reservations.
      Approximate property pin; confirm the vehicle entrance. No overnight charging assumed.</p>
    <div class="actions"><a href="${esc(googleMapsUrl(property))}" target="_blank" rel="noopener">Google Maps listing</a> · <a href="${esc(googleMapsUrl(property, { directions: true }))}" target="_blank" rel="noopener">Directions</a></div>
  </div>`;
}

function renderMapLayers() {
  const f = state.filters;
  $('#f-show-chargers').checked = f.showChargers;
  $('#f-show-accommodation').checked = f.showAccommodation;
  $('#f-show-activities').checked = f.showActivities;
  $('#f-show-journey').checked = f.showJourney;
  const activityDates = [...new Set(ACTIVITIES.flatMap((activity) => activity.dates))].sort();
  if (f.activityDay !== 'all' && f.activityDay !== 'unscheduled' && !activityDates.includes(f.activityDay)) {
    activityDates.push(f.activityDay);
    activityDates.sort();
  }
  $('#f-activity-day').innerHTML = '<option value="all">All activities</option><option value="unscheduled">Unscheduled activities</option>'
    + activityDates.map((date) => `<option value="${date}">${esc(formatJourneyDate(date))}</option>`).join('');
  $('#f-activity-day').value = f.activityDay;
  $('#f-accommodation-stay').value = f.accommodationStay;
  if (f.showChargers) chargerLayer.addTo(map);
  else chargerLayer.remove();
  if (f.showActivities) activityLayer.addTo(map);
  else activityLayer.remove();
  accommodationLayer.clearLayers();
  state.accommodationMarkers.clear();
  const stays = ACCOMMODATION.filter((stay) => f.accommodationStay === 'all' || stay.id === f.accommodationStay);
  const properties = accommodationMapProperties(stays);
  if (f.showAccommodation && !state.showRouteOverview) {
    for (const property of properties) {
      const { camping, nightly } = accommodationMapPrice(property);
      const text = `$${nightly.toLocaleString('en-NZ', { maximumFractionDigits: 2 })}`;
      const label = `${property.name} — ${camping ? 'campsite' : 'room/cabin'} from NZ${text} per night`;
      const marker = L.marker([property.lat, property.lng], {
        icon: L.divIcon({ className: `accommodation-marker${camping ? ' camping' : ''}`, html: esc(text), iconSize: [58, 26] }),
        title: label,
        alt: label,
        zIndexOffset: 1800,
      }).bindTooltip(esc(label), { direction: 'top', offset: [0, -12] })
        .bindPopup(() => accommodationPopupHtml(property), popupOpts({ maxWidth: 360, maxHeight: 360 }))
        .addTo(accommodationLayer);
      marker.getElement().setAttribute('aria-label', label);
      state.accommodationMarkers.set(property.id, marker);
    }
  }
  $('#accommodation-map-status').textContent = state.showRouteOverview
    ? 'Accommodation pins hidden in route overview'
    : !f.showAccommodation ? 'Accommodation hidden'
    : stays.length === 1 && stays[0].booking ? 'Booked stay — no alternative quotes shown'
    : `${properties.length} accommodation properties shown`;
  $('#fit-accommodation').disabled = state.showRouteOverview || !f.showAccommodation || properties.length === 0;
  activityLayer.clearLayers();
  state.activityMarkers.clear();
  if (f.showActivities) {
    ACTIVITIES.forEach((activity, index) => {
      const { dates } = activity;
      if (f.activityDay === 'unscheduled' && dates.length) return;
      if (f.activityDay !== 'all' && f.activityDay !== 'unscheduled' && !dates.includes(f.activityDay)) return;
      const marker = L.marker([activity.lat, activity.lng], {
        icon: L.divIcon({ className: 'activity-marker', html: 'A', iconSize: [26, 26] }),
        title: activity.name, alt: activity.name, zIndexOffset: 1600,
      }).bindTooltip(esc(activity.name), { direction: 'top', offset: [0, -12] })
        .bindPopup(`<div class="charger-popup"><h3>${esc(activity.name)}</h3>
          <p>Optional · ${dates.length ? `suggested ${dates.map((date) => esc(formatJourneyDate(date))).join(' or ')}` : 'unscheduled'}</p>
          <p>${esc(activity.description)}</p>
          ${activity.url ? `<p><a href="${esc(activity.url)}" target="_blank" rel="noopener">Activity details</a></p>` : ''}
          <p class="small">Approximate location, not necessarily the entrance or parking. Not automatically added to your route.</p></div>`, popupOpts({ maxWidth: 360, minWidth: 220 }))
        .addTo(activityLayer);
      marker.getElement().setAttribute('aria-label', activity.name);
      state.activityMarkers.set(index, marker);
    });
  }
}

function fitAccommodation() {
  const points = [...state.accommodationMarkers.values()].map((marker) => marker.getLatLng());
  if (points.length) fitMapBounds(L.latLngBounds(points), { padding: [40, 40], maxZoom: 13 });
}

function bindMapFilters() {
  $('#f-accommodation-stay').innerHTML = '<option value="all">All unbooked stays</option>'
    + ACCOMMODATION.map((stay) => `<option value="${stay.id}">${esc(stay.location)} · ${esc(formatJourneyDate(stay.arrival))}–${esc(formatJourneyDate(stay.departure))}${stay.booking ? ' · Booked' : ''}</option>`).join('');
  for (const [selector, key] of [['#f-show-chargers', 'showChargers'], ['#f-show-accommodation', 'showAccommodation'], ['#f-show-activities', 'showActivities']]) {
    $(selector).addEventListener('change', (e) => {
      if (key === 'showActivities') map.closePopup();
      state.filters[key] = e.target.checked;
      saveFilters();
      renderMapLayers();
      renderLegend();
    });
  }
  $('#f-activity-day').addEventListener('change', (e) => {
    map.closePopup();
    state.filters.activityDay = e.target.value;
    saveFilters();
    renderMapLayers();
  });
  $('#f-accommodation-stay').addEventListener('change', (e) => {
    state.filters.accommodationStay = e.target.value;
    saveFilters();
    renderMapLayers();
    fitAccommodation();
  });
  $('#fit-accommodation').addEventListener('click', fitAccommodation);
  $('#f-show-journey').addEventListener('change', (e) => {
    state.filters.showJourney = e.target.checked;
    saveFilters();
    refreshJourneyMap();
    renderLegend();
  });
  $('#fit-journey').addEventListener('click', fitJourney);
  $('#retry-journey').addEventListener('click', refreshJourneyMap);
  renderMapLayers();
}

// ---------- charger filters ----------

function passesFilters(c, f = state.filters, { ignoreNetwork = false } = {}) {
  if (f.island === 'south' && !isSouth(c)) return false;
  if (!ignoreNetwork && f.hiddenNetworks.includes(c.network)) return false;
  if (!f.statuses.includes(c.status)) return false;
  if (f.minKw > 0 && (c.maxKw ?? state.settings.unknownKw) < f.minKw) return false;
  if (f.search) {
    const hay = `${c.name} ${c.address ?? ''} ${c.network} ${c.host ?? ''} ${c.operator ?? ''}`.toLowerCase();
    if (!f.search.toLowerCase().split(/\s+/).every((w) => hay.includes(w))) return false;
  }
  return true;
}

function renderNetworkFilters() {
  const counts = new Map();
  for (const c of state.chargers) if (state.filters.island === 'all' || isSouth(c)) counts.set(c.network, (counts.get(c.network) ?? 0) + 1);
  const names = [...counts.keys()].sort((a, b) => counts.get(b) - counts.get(a));
  $('#f-networks').innerHTML = names
    .map(
      (n) => `<label><input type="checkbox" data-network="${esc(n)}" ${state.filters.hiddenNetworks.includes(n) ? '' : 'checked'} />
        <span class="swatch" style="background:${colourFor(n)}"></span>${esc(n)}<span class="count">${counts.get(n)}</span></label>`,
    )
    .join('');
}

function renderChargers() {
  const visible = state.chargers.filter((c) => passesFilters(c));
  chargerLayer.clearLayers();
  for (const c of visible) chargerLayer.addLayer(markerFor(c));

  const pool = state.chargers.filter((c) => state.filters.island === 'all' || isSouth(c));
  const up = visible.filter((c) => c.status === 'operational').length;
  const fast = visible.filter((c) => c.maxKw >= 100).length;
  $('#charger-stats').textContent = `Showing ${visible.length} of ${pool.length} CCS sites · ${up} working · ${fast} at 100 kW+`;

  const sorted = [...visible].sort((a, b) => a.name.localeCompare(b.name));
  const LIMIT = 400;
  $('#charger-list').innerHTML =
    sorted
      .slice(0, LIMIT)
      .map(
        (c) => `<li data-id="${esc(c.id)}" title="${esc(c.address ?? '')}">
          <span class="swatch" style="background:${colourFor(c.network)}"></span>
          <span class="name"><span class="status-dot st-${esc(c.status)}" title="${esc(STATUS_LABELS[c.status])}"></span> ${esc(c.name)}</span>
          <span class="kw">${fmtKw(c)}</span>
          <span class="meta">${esc(c.network)}${c.host ? ` · ⛽ ${esc(c.host)}` : ''} · ${c.ccsCount != null && c.ccsCount > 0 ? `${c.ccsCount} reported CCS` : 'CCS count unknown'} · ${esc(c.address ?? '')}</span>
        </li>`,
      )
      .join('') + (sorted.length > LIMIT ? `<li class="small">…and ${sorted.length - LIMIT} more – narrow the filters</li>` : '');
}

function renderLegend() {
  const present = new Set(state.chargers.map((c) => c.network));
  const nets = Object.keys(NETWORK_COLOURS).filter((n) => present.has(n));
  const chargerKey = state.filters.showChargers
    ? `${nets.map((n) => `<div><span class="swatch" style="background:${colourFor(n)}"></span>${esc(n)}</div>`).join('')}
    <div><span class="swatch" style="background:${OTHER_COLOUR}"></span>Other networks</div>
    <div class="small">Bigger dot = faster charger</div>
    <div class="small">Red dashed ring = faulty · white = planned</div>`
    : '<div class="small">CCS chargers are hidden. Turn them on in Map layers.</div>';
  const activityKey = state.filters.showActivities
    ? '<div><span class="activity-key">A</span>Optional activity</div>'
    : '';
  const journeyKey = state.filters.showJourney
    ? `<div><span class="swatch" style="background:#2563eb"></span>North Island outbound</div>
    <div><span class="swatch" style="background:#7c3aed"></span>South Island road loop</div>
    <div><span class="swatch" style="background:#0891b2"></span>North Island return</div>`
    : '';
  $('#legend').innerHTML = `${chargerKey}${activityKey}${journeyKey}`;
}

function saveFilters() {
  save(STORE.filters, state.filters);
}

function bindFilters() {
  const f = state.filters;
  $('#f-island').value = f.island;
  $('#f-search').value = f.search;
  $('#f-minkw').value = f.minKw;
  $('#f-minkw-out').textContent = `${f.minKw} kW`;
  document.querySelectorAll('[data-status]').forEach((el) => {
    el.checked = f.statuses.includes(el.dataset.status);
  });
  const update = () => {
    saveFilters();
    renderChargers();
  };
  $('#f-island').addEventListener('change', (e) => {
    f.island = e.target.value;
    renderNetworkFilters();
    update();
  });
  $('#f-search').addEventListener('input', (e) => {
    f.search = e.target.value.trim();
    update();
  });
  $('#f-minkw').addEventListener('input', (e) => {
    f.minKw = Number(e.target.value);
    $('#f-minkw-out').textContent = `${f.minKw} kW`;
    update();
  });
  document.querySelectorAll('[data-status]').forEach((el) =>
    el.addEventListener('change', () => {
      f.statuses = [...document.querySelectorAll('[data-status]:checked')].map((x) => x.dataset.status);
      update();
    }),
  );
  $('#f-networks').addEventListener('change', (e) => {
    const n = e.target.dataset.network;
    if (!n) return;
    f.hiddenNetworks = e.target.checked ? f.hiddenNetworks.filter((x) => x !== n) : [...f.hiddenNetworks, n];
    update();
    if (state.route) replan();
  });
  $('#charger-list').addEventListener('click', (e) => {
    const li = e.target.closest('li[data-id]');
    if (li) openCharger(state.byId.get(li.dataset.id));
  });
}

// ---------- data loading ----------

function renderDataStatus() {
  const d = state.data;
  if (!d) return;
  const srcs = Object.entries(d.sources ?? {});
  const okSrc = srcs.filter(([, s]) => s.ok);
  const stale = srcs.filter(([, s]) => s.stale);
  const el = $('#data-status');
  el.textContent = `${d.count} CCS sites in NZ · updated ${fmtTime(d.generatedAt)}${stale.length ? ` · ⚠ ${stale.length} source(s) stale` : ''}`;
  el.title = srcs
    .map(([id, s]) => `${s.label ?? id}: ${s.skipped ? 'skipped' : s.ok ? `${s.count} sites${s.stale ? ` (stale, from ${fmtTime(s.fetchedAt)})` : ''}` : `failed – ${s.error ?? ''}`}`)
    .join('\n');
  const credits = okSrc.map(([id]) => SOURCE_CREDITS[id]).filter(Boolean);
  if (credits.length) {
    if (state.attribution) map.attributionControl.removeAttribution(state.attribution);
    state.attribution = `Chargers: ${credits.join(', ')}`;
    map.attributionControl.addAttribution(state.attribution);
  }
}

async function loadChargers() {
  $('#data-status').textContent = 'Loading the saved charger snapshot…';
  const data = await api('/api/chargers');
  state.data = data;
  state.chargers = data.chargers;
  state.byId = new Map(data.chargers.map((c) => [c.id, c]));
  state.markers.clear();
  renderDataStatus();
  renderNetworkFilters();
  renderLegend();
  renderChargers();
}

$('#refresh-btn')?.addEventListener('click', (e) => {
  e.preventDefault();
  $('#data-status').textContent = 'This static guide uses a saved charger snapshot. Live re-scraping is not available.';
});

// ---------- tabs ----------

function switchTab(name) {
  document.querySelectorAll('.tab').forEach((t) => t.classList.toggle('active', t.dataset.tab === name));
  document.querySelectorAll('.tab-panel').forEach((p) => p.classList.toggle('active', p.id === `tab-${name}`));
  if ((name === 'routes') !== state.showRouteOverview) setRouteOverview(name === 'routes');
}
document.querySelectorAll('.tab').forEach((t) => t.addEventListener('click', () => switchTab(t.dataset.tab)));

// ---------- settings ----------

function bindSettings() {
  $('#s-vehicle').innerHTML = Object.entries(VEHICLES)
    .map(([id, v]) => `<option value="${id}">${esc(v.label)}</option>`)
    .join('');
  const refreshPlaceholder = () => {
    const v = VEHICLES[state.settings.vehicleId] ?? VEHICLES[DEFAULT_SETTINGS.vehicleId];
    $('#s-whperkm').placeholder = `${v.whPerKm} (default)`;
  };
  for (const [elId, key, kind] of SETTING_INPUTS) {
    const el = $(`#${elId}`);
    const val = state.settings[key];
    if (kind === 'bool') el.checked = Boolean(val);
    else el.value = val ?? '';
    if (el.tagName === 'SELECT' && el.value === '' && val != null) el.value = String(DEFAULT_SETTINGS[key]);
    el.addEventListener('change', () => {
      let v;
      if (kind === 'bool') v = el.checked;
      else if (kind === 'num') v = el.value === '' ? DEFAULT_SETTINGS[key] : Number(el.value);
      else if (kind === 'numOrNull') v = el.value === '' ? null : Number(el.value);
      else v = el.value;
      state.settings[key] = v;
      save(STORE.settings, state.settings);
      refreshPlaceholder();
      if (state.route) replan();
    });
  }
  refreshPlaceholder();
}

// ---------- trip stops ----------

const pointsKey = (stops) => stops.map((s) => `${s.lng.toFixed(5)},${s.lat.toFixed(5)}`).join(';');
const stopsKey = () => pointsKey(state.stops);
const journeyRoads = new Map();
let journeyMapRevision = 0;
let journeyBounds = [];
let journeyCredit = false;
const overnightMarkers = new Map();
const driveSummary = ({ driveKm, driveMinutes }) =>
  `Driving: ${driveKm} km · ${driveMinutes ? formatDuration(driveMinutes) : '0 h'}`;

function bindRouteOverview() {
  $('#route-days').innerHTML = ITINERARY.map((entry) => {
    const place = overnightGroups.find((group) => group.days.includes(entry));
    const activities = ACTIVITIES.filter(({ dates }) => dates.includes(entry.date));
    const driveLoad = entry.driveMinutes === 0
      ? 'Rest / local'
      : entry.driveMinutes >= 360 ? 'Very long'
        : entry.driveMinutes >= 240 ? 'Long'
          : entry.driveMinutes >= 150 ? 'Moderate'
            : 'Easy';
    const loadClass = entry.driveMinutes === 0 ? 'rest' : driveLoad.toLowerCase().replaceAll(' ', '-');
    return `<li>
      <button type="button" class="route-day-card" data-night="${esc(place.id)}">
        <span class="night-circle">${esc(entry.date.slice(-2))}</span>
        <span class="route-day-content">
          <strong>${esc(formatJourneyDate(entry.date))} · ${esc(entry.overnight)}</strong>
          <small class="route-day-plan">${esc(entry.plan)}</small>
          <span class="drive-load ${loadClass}">${esc(driveLoad)} · ${esc(driveSummary(entry).replace('Driving: ', ''))}</span>
          ${entry.baseAdvice ? `<small class="base-advice"><strong>Base check:</strong> ${esc(entry.baseAdvice)}</small>` : ''}
          <small>Activities: ${esc(activities.map(({ name }) => name).join(', ') || 'No additional activities scheduled')}</small>
        </span>
      </button></li>`;
  }).join('');
  $('#featured-activities').innerHTML = ACTIVITIES.map((activity, index) =>
    activity.featured
      ? `<li><button type="button" class="link-btn" data-featured-activity="${index}">${esc(activity.name)}</button></li>`
      : '').join('');
  $('#featured-activities').addEventListener('click', (event) => {
    const button = event.target.closest('[data-featured-activity]');
    if (!button) return;
    const index = Number(button.dataset.featuredActivity);
    const activity = ACTIVITIES[index];
    if (!activity) throw new Error('Activity not found');
    state.filters.showActivities = true;
    state.filters.activityDay = 'all';
    saveFilters();
    renderMapLayers();
    renderLegend();
    mapFocusRevision++;
    map.setView([activity.lat, activity.lng], 13, { reset: true });
    state.activityMarkers.get(index).openPopup();
  });
  $('#route-days').addEventListener('click', (event) => {
    const button = event.target.closest('[data-night]');
    const marker = button && overnightMarkers.get(button.dataset.night);
    if (marker) {
      mapFocusRevision++;
      map.setView(marker.getLatLng(), Math.max(map.getZoom(), 9), { reset: true });
      marker.openPopup();
    }
  });
}

async function setRouteOverview(show) {
  map.closePopup();
  state.showRouteOverview = show;
  if (show && !state.filters.showJourney) {
    state.filters.showJourney = true;
    saveFilters();
    renderLegend();
  }
  if (show) {
    stopLayer.remove();
    routeLayer.remove();
  } else {
    stopLayer.addTo(map);
    routeLayer.addTo(map);
  }
  renderMapLayers();
  const focusRevision = mapFocusRevision;
  await refreshJourneyMap();
  if (show && state.showRouteOverview && mapFocusRevision === focusRevision) fitJourney();
}

function fitJourney() {
  if (!journeyBounds.length) return;
  map.invalidateSize();
  fitMapBounds(L.latLngBounds(journeyBounds), { padding: [40, 40], animate: false });
}

async function refreshJourneyMap() {
  const revision = ++journeyMapRevision;
  journeyLayer.clearLayers();
  overnightMarkers.clear();
  journeyBounds = [];
  $('#fit-journey').disabled = true;
  $('#retry-journey').hidden = true;
  $('#journey-map-status').classList.remove('error');
  if (state.filters.showJourney !== journeyCredit) {
    journeyCredit = state.filters.showJourney;
    map.attributionControl[journeyCredit ? 'addAttribution' : 'removeAttribution'](
      'Journey roads: <a href="https://project-osrm.org" target="_blank" rel="noopener">OSRM</a>',
    );
  }
  if (!state.filters.showJourney) {
    $('#journey-map-status').textContent = 'Journey roads hidden';
    return;
  }
  const overview = state.showRouteOverview;
  const sections = Object.entries(JOURNEY_STAGES).map(([id, stage]) => ({
    id, label: stage.label,
    stops: overview ? stage.stops : id === state.journeyStage ? state.stops : state.journeyRoutes[id] ?? stage.stops,
  }));
  if (overview) {
    for (const group of overnightGroups) {
      const width = group.days.length * 30 - 2;
      const label = `${group.name}: ${group.days.map((day) => formatJourneyDate(day.date)).join(', ')}`;
      const icon = L.divIcon({
        className: 'night-marker',
        html: group.days.map((day) => `<span class="night-circle">${esc(day.date.slice(-2))}</span>`).join(''),
        iconSize: [width, 28],
        iconAnchor: [width / 2, 14],
      });
      const marker = L.marker([group.lat, group.lng], { icon, title: label, alt: label, zIndexOffset: 2200 })
        .bindPopup(`<strong>${esc(group.name)}</strong>${group.days.map((day) =>
          `<p><strong>${esc(formatJourneyDate(day.date))}</strong> · ${esc(day.overnight)}<br>${esc(day.plan)}<br>${esc(driveSummary(day))}</p>`).join('')}
          <span class="small">Approximate overnight location; not a booking.</span>`, popupOpts({ minWidth: 200 }))
        .addTo(journeyLayer);
      overnightMarkers.set(group.id, marker);
      journeyBounds.push([group.lat, group.lng]);
    }
  }
  $('#journey-map-status').textContent = 'Loading journey roads…';
  const results = await Promise.allSettled(sections.map(async (section) => {
    if (section.stops.length < 2) throw new Error('at least two stops are required');
    const key = pointsKey(section.stops);
    if (!journeyRoads.has(key)) {
      const request = api(`/api/road-route?points=${encodeURIComponent(key)}`);
      journeyRoads.set(key, request);
      request.catch(() => {
        if (journeyRoads.get(key) === request) journeyRoads.delete(key);
      });
    }
    return journeyRoads.get(key);
  }));
  if (revision !== journeyMapRevision) return;
  const failures = [];
  const colours = { outbound: '#2563eb', south: '#7c3aed', return: '#0891b2' };
  sections.forEach((section, index) => {
    const result = results[index];
    if (result.status === 'rejected') {
      failures.push(`${section.label}: ${result.reason.message}`);
      return;
    }
    const geometry = result.value.geometry;
    journeyBounds.push(...geometry);
    L.polyline(geometry, { color: colours[section.id], weight: 4, opacity: 0.8, renderer: canvas })
      .bindTooltip(esc(section.label))
      .addTo(journeyLayer);
    if (!overview) section.stops.forEach((stop) => {
      L.circleMarker([stop.lat, stop.lng], {
        renderer: canvas, radius: 5, color: '#fff', weight: 2, fillColor: colours[section.id], fillOpacity: 1,
      }).bindTooltip(esc(stop.name))
        .bindPopup(`<strong>${esc(stop.name)}</strong><br>${esc(section.label)}${stop.visitDate ? `<br>Target visit: ${esc(formatJourneyDate(stop.visitDate))}` : ''}<br><span class="small">Approximate stop; not a booking.</span>`, popupOpts({ minWidth: 180 }))
        .addTo(journeyLayer);
    });
  });
  $('#fit-journey').disabled = journeyBounds.length === 0;
  $('#retry-journey').hidden = failures.length === 0;
  const status = $('#journey-map-status');
  status.textContent = failures.length
    ? `Some journey roads could not be loaded: ${failures.join('; ')}. Retry road routes.`
    : overview
      ? 'Dated overnights and road sections shown. Ferries and charging are not included.'
      : 'All three road sections shown. Ferries and charging are not included.';
  status.classList.toggle('error', failures.length > 0);
}

function stopsChanged() {
  save(STORE.trip, state.stops);
  if (JOURNEY_STAGES[state.journeyStage]) {
    state.journeyRoutes[state.journeyStage] = state.stops.map((s) => ({ ...s }));
    save(STORE.journeyRoutes, state.journeyRoutes);
    renderJourney();
    refreshJourneyMap();
  }
  if (state.routeKey !== stopsKey()) {
    state.route = null;
    state.plan = null;
    renderPlan();
  } else if (state.route) {
    replan();
  }
  renderStops();
}

function addStop(stop) {
  state.stops.push(stop);
  stopsChanged();
}

function renderStops() {
  const ol = $('#stops');
  const n = state.stops.length;
  ol.innerHTML = n
    ? state.stops.map((stop) => `<li><span class="stop-name">${esc(stop.name)}</span>${stop.visitDate ? `<span class="small">${esc(formatJourneyDate(stop.visitDate))}</span>` : ''}</li>`).join('')
    : '<li class="empty">This road section has no published stops.</li>';
  const planButton = $('#plan-btn');
  if (planButton) planButton.disabled = true;
  drawStopMarkers();
}

function drawStopMarkers() {
  stopLayer.clearLayers();
  state.stops.forEach((s, i) => {
    const icon = L.divIcon({ className: 'stop-marker', html: String.fromCharCode(65 + (i % 26)), iconSize: [22, 22] });
    L.marker([s.lat, s.lng], { icon, zIndexOffset: 1000, title: s.name }).addTo(stopLayer);
  });
}

function bindStops() {
  $('#stops').addEventListener('click', (e) => {
    const act = e.target.dataset.act;
    const li = e.target.closest('li[data-i]');
    if (!act || !li || act === 'charge' || act === 'visit-date') return;
    const i = Number(li.dataset.i);
    const s = state.stops;
    if (act === 'remove') s.splice(i, 1);
    else if (act === 'up' && i > 0) [s[i - 1], s[i]] = [s[i], s[i - 1]];
    else if (act === 'down' && i < s.length - 1) [s[i + 1], s[i]] = [s[i], s[i + 1]];
    else if (act === 'rename') {
      const name = prompt('Name this stop', s[i].name);
      if (!name) return;
      s[i].name = name.trim();
    }
    // The first and last stops can't have an overnight charge.
    s.forEach((x, k) => {
      if (k === 0 || k === s.length - 1) x.chargeTo = null;
    });
    stopsChanged();
  });
  $('#stops').addEventListener('change', (e) => {
    if (!['charge', 'visit-date'].includes(e.target.dataset.act)) return;
    const i = Number(e.target.closest('li[data-i]').dataset.i);
    if (e.target.dataset.act === 'charge') state.stops[i].chargeTo = e.target.value ? Number(e.target.value) : null;
    else {
      const date = readDateInput(e.target);
      if (date === null) return;
      state.stops[i].visitDate = date;
    }
    stopsChanged();
  });

  $('#geocode-form').addEventListener('submit', (e) => {
    e.preventDefault();
    $('#geocode-results').innerHTML = '<li class="small">Place search is not available in this static guide.</li>';
  });

  $('#click-add').addEventListener('click', (e) => {
    e.preventDefault();
    state.addMode = false;
    e.currentTarget.setAttribute('aria-pressed', 'false');
    map.getContainer().classList.remove('adding-stops');
  });

  $('#clear-stops').addEventListener('click', (e) => {
    e.preventDefault();
  });

  $('#example-trips').addEventListener('change', (e) => {
    e.target.value = '';
    setPlanStatus('Custom example trips need live routing, which this static guide does not include.', true);
  });

  $('#plan-btn').addEventListener('click', planCurrentTrip);
}

const JOURNEY_INPUTS = [
  ['j-departure', 'departure'],
  ['j-nights', 'taupoNights'],
  ['j-outbound', 'outboundFerry'],
  ['j-picton', 'pictonArrival'],
  ['j-return', 'returnFerry'],
  ['j-wellington', 'wellingtonArrival'],
  ['j-auckland', 'aucklandArrival'],
];

function renderJourney() {
  const { milestones, errors } = calculateJourney(state.journey);
  if (state.journeyStage === 'south') {
    errors.push(...validateVisitDates(state.stops, state.journey.pictonArrival, state.journey.returnFerry));
  }
  $('#journey-errors').innerHTML = errors.map((error) => `<div>${esc(error)}</div>`).join('');
  $('#journey-timeline').innerHTML = milestones.map((m) =>
    `<li><b>${esc(m.label)}</b> · ${esc(formatJourneyDate(m.date))}<small>${esc(m.note)}</small></li>`,
  ).join('');
  document.querySelectorAll('[data-stage]').forEach((button) => {
    button.setAttribute('aria-pressed', String(button.dataset.stage === state.journeyStage));
  });
  const stage = JOURNEY_STAGES[state.journeyStage];
  $('#journey-stage').textContent = stage
    ? `Editing: ${stage.label}. Changes to each section are saved separately.`
    : 'Choose a road section to load its stops. Existing stops are not changed until you choose one.';
}

function bindJourney() {
  for (const [id, key] of JOURNEY_INPUTS) {
    const input = $(`#${id}`);
    input.value = key === 'taupoNights' ? state.journey[key] : state.journey[key] ? formatJourneyDate(state.journey[key]) : '';
    input.addEventListener('change', () => {
      const value = key === 'taupoNights' ? (input.value !== '' ? Number(input.value) : '') : readDateInput(input);
      if (value === null) return;
      state.journey[key] = value;
      save(STORE.journey, state.journey);
      renderJourney();
      if (state.plan) renderPlan();
    });
  }
  bindDatePickers($('#tab-trip'));
  document.querySelectorAll('[data-stage]').forEach((button) => {
    button.addEventListener('click', () => {
      const stage = button.dataset.stage;
      if (stage === state.journeyStage) return;
      if (!state.journeyStage && state.stops.length && !confirm('Load this section in place of the current stops?')) return;
      state.journeyStage = stage;
      save(STORE.journeyStage, stage);
      if (stage !== 'south' && state.filters.island === 'south') {
        state.filters.island = 'all';
        $('#f-island').value = 'all';
        saveFilters();
        renderNetworkFilters();
        renderChargers();
      }
      state.stops = (state.journeyRoutes[stage] ?? JOURNEY_STAGES[stage].stops).map((s) => ({ ...s }));
      stopsChanged();
      renderJourney();
      fitMapBounds(L.latLngBounds(state.stops.map((s) => [s.lat, s.lng])), { padding: [40, 40] });
    });
  });
  renderJourney();
}

function renderTripResearch() {
  const openStays = new Set([...$('#accommodation-options').querySelectorAll('details[open]')].map((panel) => panel.dataset.stayPanel));
  $('#final-itinerary').innerHTML = ITINERARY.map((day) =>
    `<li><strong>${esc(formatJourneyDate(day.date))}: ${esc(day.plan)}</strong>
      <small>${esc(driveSummary(day))}. Overnight: ${esc(day.overnight)}.</small>
      ${day.note ? `<small>${esc(day.note)}</small>` : ''}
      ${ACTIVITIES.some(({ dates }) => dates.includes(day.date)) ? `<ul>${ACTIVITIES.map((activity, index) =>
        activity.dates.includes(day.date) ? `<li><strong>${esc(activity.name)}</strong> — ${esc(activity.description)}
          ${activity.url ? `<a href="${esc(activity.url)}" target="_blank" rel="noopener">Activity details</a> · ` : ''}
          <button type="button" class="link-btn" data-map-activity="${index}" data-activity-day="${day.date}">Show on map</button></li>` : '').join('')}</ul>` : ''}</li>`).join('');
  $('#ferry-research').innerHTML = FERRIES.map((ferry) =>
    `<p><strong>${esc(formatJourneyDate(ferry.date))}: ${esc(ferry.route)}</strong><br>${esc(ferry.note)}</p>
      <ul>${ferry.sailings.map((sailing) => `<li>
        <strong>${esc(sailing.operator)} ${esc(sailing.ship)}: ${esc(sailing.depart)} → ${esc(sailing.arrive)} (${esc(formatJourneyDate(sailing.arrivalDate))})</strong>.
        ${sailing.checkIn ? `Check in by ${esc(sailing.checkIn)}. ` : ''}${esc(sailing.status)}.
        ${Object.entries(sailing.fares).map(([name, price]) => `${esc(name)} NZ$${price.toFixed(2)}`).join(' · ')}
      </li>`).join('')}</ul>`).join('')
    + `<p>${esc(FERRY_GUIDANCE)}</p>`
    + (RETURN_UPGRADES.length ? `<ul>${RETURN_UPGRADES.map((upgrade) =>
      `<li><a href="${esc(upgrade.url)}" target="_blank" rel="noopener">${esc(upgrade.name)}</a>: ${esc(upgrade.note)}</li>`).join('')}</ul>` : '')
    + `<p>Ferry operators: ${FERRY_OPERATORS.map((operator) => `<a href="${esc(operator.url)}" target="_blank" rel="noopener">${esc(operator.name)}</a>`).join(' · ')}.
      Confirm the operator's vehicle check-in deadline, terminal and EV charging rules before deciding when to leave Taupō.</p>`
    + FERRY_OPERATORS.filter((operator) => operator.checkIn).map((operator) =>
      `<p><a href="${esc(operator.checkInUrl)}" target="_blank" rel="noopener">${esc(operator.name)} check-in rules</a>: ${esc(operator.checkIn)}</p>`).join('');
  $('#accommodation-options').innerHTML = ACCOMMODATION.map((stay) => {
    const dates = `${esc(stay.location)} · ${esc(formatJourneyDate(stay.arrival))}–${esc(formatJourneyDate(stay.departure))} · ${stay.nights} night${stay.nights === 1 ? '' : 's'}`;
    const open = openStays.has(stay.id) ? 'open' : '';
    if (stay.booking) {
      const { name, total, note, url, payAtProperty, paymentStatus, scheduledPayment } = stay.booking;
      const paymentLabel = paymentStatus === 'scheduled'
        ? `Booking total NZ$${total.toFixed(2)}; NZ$${scheduledPayment.total.toFixed(2)} scheduled for ${formatJourneyDate(scheduledPayment.date)}`
        : payAtProperty ? `NZ$${total.toFixed(2)} due at the property`
          : `NZ$${total.toFixed(2)} paid`;
      return `<details class="accommodation-stay" data-stay-panel="${stay.id}" ${open}>
        <summary>${dates} · Booked</summary>
        <p><strong>${esc(name)}</strong> — ${paymentLabel} for two adults.</p>
        <p>${esc(note)} <a href="${esc(url)}" target="_blank" rel="noopener">Property information</a></p>
      </details>`;
    }
    const selected = state.accommodation[stay.id];
    const available = availableAccommodationOptions(stay).sort((a, b) => compareAccommodation(stay, a, b));
    const preferred = available.filter((option) => accommodationBand(stay, option) === 'preferred');
    const approval = available.filter((option) => accommodationBand(stay, option) === 'approval');
    const nextEnsuite = available.find((option) => accommodationBand(stay, option) === 'over-cap' && option.bathroom === 'Private' && !option.camping);
    return `<details class="accommodation-stay" data-stay-panel="${stay.id}" ${open}>
      <summary>${dates}</summary>
      <p class="small">${preferred.length} ensuite quote${preferred.length === 1 ? '' : 's'} at or below $250/night;
        ${approval.length} in the $250–300 approval band. ${preferred.length + approval.length === 0 ? `<strong>No ensuite quote within the standard $300 limit.</strong> ${nextEnsuite ? `Next priced ensuite: ${esc(nextEnsuite.name)}, NZ$${(nextEnsuite.total / stay.nights).toFixed(2)}/night — explicit budget exception required.` : 'No priced ensuite alternative available in this shortlist.'} Camping remains conditional on park permission; this is not proof no rooms exist.` : ''}</p>
      <label>Saved preference (not a booking)
        <select data-stay="${stay.id}" aria-label="Accommodation preference for ${esc(stay.location)} on ${esc(formatJourneyDate(stay.arrival))}">
          <option value="">Not selected</option>
          ${available.map((option) => `<option value="${option.id}" ${selected === option.id ? 'selected' : ''}>${esc(option.name)} — NZ$${option.total.toFixed(2)} ${option.calculated ? 'approximate calculated ' : ''}total — ${esc(ACCOMMODATION_BANDS[accommodationBand(stay, option)])}</option>`).join('')}
        </select>
      </label>
      ${available.map((option) => `<article class="accommodation-option">
        <strong>${esc(option.name)}</strong>
        <p>${esc(ACCOMMODATION_BANDS[accommodationBand(stay, option)])}.
        ${option.routeChange ? '<strong>Alternative overnight changes the route; replan driving and charging.</strong>' : ''}
        ${accommodationNeedsApproval(stay, option) && state.accommodationApprovals[stay.id] === option.id ? 'Your budget approval saved for this preference, not a booking.' : ''}</p>
        <p>NZ$${option.total.toFixed(2)} ${option.calculated ? 'approximate calculated ' : ''}total for ${stay.nights} night${stay.nights === 1 ? '' : 's'}, two adults${stay.nights > 1 ? ` (NZ$${(option.total / stay.nights).toFixed(2)}/night)` : ''}. ${esc(option.bathroom)} bathroom.
        ${option.camping ? '<strong>Tesla car-sleeping permission unconfirmed.</strong>' : ''}</p>
        <p>Checked ${esc(formatJourneyDate(option.checked ?? RESEARCH_CHECKED))}. ${esc(option.note)}</p>
        <button type="button" class="link-btn" data-map-stay="${stay.id}" data-map-option="${option.id}">Show on map</button> ·
        <a href="${esc(option.url)}" target="_blank" rel="noopener">${accommodationBand(stay, option) === 'over-cap' ? 'Check availability — budget exception required' : 'Check availability / request booking'}</a>
      </article>`).join('')}
    </details>`;
  }).join('');
  $('#accommodation-leads').innerHTML = `<summary>Additional enquiry leads — historical checks, new dates unverified</summary><p>These older checks are not current offers or proof sold out for the shifted dates. Some links retain historical dates; re-enter the current stay dates and two adults before checking.</p><ul>${ACCOMMODATION_LEADS.map((lead) =>
    `<li><a href="${esc(lead.url)}" target="_blank" rel="noopener">${esc(lead.name)}</a>: ${esc(lead.note)}</li>`).join('')}</ul>`;
  renderAccommodationTotal();
  const hasOpenStays = ACCOMMODATION.some((stay) => !stay.booking);
  $('#select-ensuites').hidden = !hasOpenStays;
  $('#ensuite-budget').textContent = 'Overnight towns are on the Stays page. This static guide does not list accommodation.';
  $('#select-ensuites').hidden = true;
  $('#research-checked').textContent = 'Charger sites and roads are a saved snapshot, not live availability.';
}

function renderAccommodationTotal() {
  if (!ACCOMMODATION.length) {
    $('#accommodation-total').textContent = '';
    return;
  }
  let paid = 0;
  let dueAtProperty = 0;
  let scheduled = 0;
  let paymentUnconfirmed = 0;
  let total = 0;
  let unbookedCount = 0;
  let selectedCount = 0;
  const warnings = [];
  for (const stay of ACCOMMODATION) {
    if (stay.booking) {
      if (stay.booking.payAtProperty) dueAtProperty += stay.booking.total;
      else if (stay.booking.paymentStatus === 'scheduled') {
        scheduled += stay.booking.scheduledPayment.total;
        paymentUnconfirmed += stay.booking.total - stay.booking.scheduledPayment.total;
      } else paid += stay.booking.total;
      continue;
    }
    unbookedCount++;
    const selected = state.accommodation[stay.id];
    if (!selected) continue;
    const option = availableAccommodationOptions(stay).find((option) => option.id === selected);
    if (!option) {
      warnings.push(`${stay.location}: saved option has no bookable quote for these dates and is excluded from the total; choose another option`);
      continue;
    }
    total += option.total;
    selectedCount++;
    const band = accommodationBand(stay, option);
    if (band === 'over-cap') warnings.push(`${stay.location}: exceeds the standard $300/night limit${state.accommodationApprovals[stay.id] === option.id ? ' (your exception approval saved)' : ''}`);
    if (accommodationNeedsApproval(stay, option) && state.accommodationApprovals[stay.id] !== option.id) warnings.push(`${stay.location}: budget approval still required`);
    if (option.camping) warnings.push(`${stay.location}: Tesla sleeping / shower access unconfirmed`);
    if (option.bedCheckRequired) warnings.push(`${stay.location}: private-bedroom/no-bunk layout still needs confirmation`);
    if (option.calculated) warnings.push(`${stay.location}: approximate calculated price; confirm final total`);
    if (option.routeChange) warnings.push(`${stay.location}: alternative changes route; reassess driving and charging`);
    if (option.bathroom === 'Unconfirmed') warnings.push(`${stay.location}: bathroom privacy unconfirmed`);
  }
  const bookedTotal = paid + dueAtProperty + scheduled + paymentUnconfirmed;
  const paymentBreakdown = [
    paid && `NZ$${paid.toFixed(2)} paid`,
    dueAtProperty && `NZ$${dueAtProperty.toFixed(2)} due at the property`,
    scheduled && `NZ$${scheduled.toFixed(2)} scheduled`,
    paymentUnconfirmed && `NZ$${paymentUnconfirmed.toFixed(2)} payment status unconfirmed`,
  ].filter(Boolean).join('; ');
  const quoteSummary = unbookedCount
    ? ` ${selectedCount}/${unbookedCount} unbooked stays selected: NZ$${total.toFixed(2)}${selectedCount < unbookedCount ? ' partial' : ''} quote subtotal.`
    : '';
  $('#accommodation-total').textContent = `NZ$${bookedTotal.toFixed(2)} booked accommodation (${paymentBreakdown}).${quoteSummary} Excludes ferries and other trip costs. ${warnings.join('; ')}${warnings.length ? '.' : ''}`;
}

function bindTripResearch() {
  $('#final-itinerary').addEventListener('click', (e) => {
    const button = e.target.closest('[data-map-activity]');
    if (!button) return;
    const index = Number(button.dataset.mapActivity);
    const activity = ACTIVITIES[index];
    if (!activity) throw new Error('Activity not found');
    state.filters.showActivities = true;
    state.filters.activityDay = button.dataset.activityDay;
    saveFilters();
    renderMapLayers();
    map.setView([activity.lat, activity.lng], 13);
    state.activityMarkers.get(index).openPopup();
  });
  $('#accommodation-options').addEventListener('click', (e) => {
    const button = e.target.closest('[data-map-option]');
    if (!button) return;
    const stay = ACCOMMODATION.find((stay) => stay.id === button.dataset.mapStay);
    if (!stay) throw new Error('Accommodation stay not found');
    const property = accommodationMapProperties([stay]).find((property) =>
      property.quotes.some(({ option }) => option.id === button.dataset.mapOption));
    if (!property) throw new Error('Accommodation map property not found');
    state.filters.showAccommodation = true;
    state.filters.accommodationStay = stay.id;
    saveFilters();
    renderMapLayers();
    map.setView([property.lat, property.lng], 13);
    state.accommodationMarkers.get(property.id).openPopup();
  });
  $('#select-ensuites').addEventListener('click', () => {
    if (!confirm('Replace saved preferences for unbooked stays with the cheapest verified ensuite at or below $250/night? Leave stays without one unselected. No camping is selected, rooms booked or route changed.')) return;
    const selections = preferredEnsuites(ACCOMMODATION);
    Object.assign(state.accommodation, selections);
    for (const id of Object.keys(selections)) delete state.accommodationApprovals[id];
    save(STORE.accommodation, state.accommodation);
    save(STORE.accommodationApprovals, state.accommodationApprovals);
    renderTripResearch();
  });
  $('#accommodation-options').addEventListener('change', (e) => {
    const stay = ACCOMMODATION.find((stay) => stay.id === e.target.dataset.stay);
    if (!stay) return;
    const option = availableAccommodationOptions(stay).find((option) => option.id === e.target.value);
    if (e.target.value && !option) {
      alert('This option is not available for the stay at the recorded rate. Choose another option; your saved preference has not changed.');
      e.target.value = state.accommodation[stay.id] ?? '';
      return;
    }
    if (option && !accommodationSelectionPrompts(stay, option).every((prompt) => confirm(prompt))) {
      e.target.value = state.accommodation[stay.id] ?? '';
      return;
    }
    if (option && accommodationNeedsApproval(stay, option)) state.accommodationApprovals[stay.id] = option.id;
    else delete state.accommodationApprovals[stay.id];
    state.accommodation[stay.id] = e.target.value;
    save(STORE.accommodation, state.accommodation);
    save(STORE.accommodationApprovals, state.accommodationApprovals);
    renderTripResearch();
  });
  $('#load-final-itinerary').addEventListener('click', () => {
    if (!confirm('Replace all three saved road sections and journey dates with the published 18–30 December itinerary? Vehicle settings will be kept.')) return;
    state.journey = { ...DEFAULT_JOURNEY };
    state.journeyRoutes = Object.fromEntries(Object.entries(JOURNEY_STAGES).map(([key, stage]) => [key, stage.stops.map((s) => ({ ...s }))]));
    state.journeyStage = 'south';
    state.stops = state.journeyRoutes.south.map((s) => ({ ...s }));
    save(STORE.journey, state.journey);
    save(STORE.journeyRoutes, state.journeyRoutes);
    save(STORE.journeyStage, state.journeyStage);
    for (const [id, key] of JOURNEY_INPUTS) {
      const input = $(`#${id}`);
      input.value = key === 'taupoNights' ? state.journey[key] : formatJourneyDate(state.journey[key]);
      input.setCustomValidity('');
    }
    stopsChanged();
    fitMapBounds(L.latLngBounds(state.stops.map((s) => [s.lat, s.lng])), { padding: [40, 40] });
    setPlanStatus('Default itinerary loaded and saved. Select a road section and plan charging.');
  });
  renderTripResearch();
}

// ---------- planning ----------

function bindDatePickers(root) {
  for (const input of root.querySelectorAll('.nz-date')) {
    if (input.parentElement.classList.contains('date-entry')) continue;
    const wrapper = document.createElement('span');
    wrapper.className = 'date-entry';
    input.before(wrapper);
    wrapper.append(input);
    const picker = document.createElement('input');
    picker.type = 'date';
    picker.className = 'date-picker-native';
    picker.tabIndex = -1;
    picker.setAttribute('aria-label', input.getAttribute('aria-label') ?? 'Choose date');
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'date-picker-button';
    button.textContent = '📅';
    button.setAttribute('aria-label', 'Open calendar');
    button.title = 'Choose a date';
    button.addEventListener('click', () => {
      picker.value = parseNZDate(input.value) ?? '';
      if (typeof picker.showPicker === 'function') picker.showPicker();
      else {
        picker.classList.remove('date-picker-native');
        picker.focus();
      }
    });
    picker.addEventListener('change', () => {
      input.value = picker.value ? formatJourneyDate(picker.value) : '';
      input.dispatchEvent(new Event('change', { bubbles: true }));
    });
    wrapper.append(button, picker);
  }
}

function readDateInput(input) {
  const date = parseNZDate(input.value);
  input.setCustomValidity(date === null ? 'Enter a valid date as DD/MM/YYYY, for example 20/12/2026.' : '');
  if (date === null) input.reportValidity();
  return date;
}

function plannerChargers() {
  return state.chargers.filter((c) => !state.filters.hiddenNetworks.includes(c.network));
}

function setPlanStatus(msg, isError = false) {
  const el = $('#plan-status');
  el.textContent = msg;
  el.classList.toggle('error', isError);
}

function planCurrentTrip() {
  setPlanStatus('Live battery planning is not available. Optional CCS chargers for each published day are on the daily guide.', true);
}

function replan() {
  if (!state.route) return;
  const t0 = performance.now();
  state.plan = planTrip(state.route, state.stops, plannerChargers(), state.settings);
  setPlanStatus(`Planned in ${Math.round(performance.now() - t0)} ms using ${state.plan.candidates.length} chargers within ${state.settings.maxDetourKm} km of the route.`);
  renderPlan();
}

function fitRoute() {
  if (state.route?.geometry?.length) fitMapBounds(L.latLngBounds(state.route.geometry), { padding: [30, 30] });
}

function sampleAtKm(km) {
  const s = state.route.samples;
  let lo = 0;
  let hi = s.length - 1;
  if (km <= s[0].km) return s[0];
  if (km >= s[hi].km) return s[hi];
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (s[mid].km <= km) lo = mid;
    else hi = mid;
  }
  const a = s[lo];
  const b = s[hi];
  const t = (km - a.km) / (b.km - a.km || 1);
  return { lat: a.lat + (b.lat - a.lat) * t, lng: a.lng + (b.lng - a.lng) * t, km, ele: a.ele != null && b.ele != null ? a.ele + (b.ele - a.ele) * t : null };
}

function socAtKm(km) {
  const pts = state.plan?.socProfile;
  if (!pts?.length) return null;
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i];
    const b = pts[i + 1];
    if (km >= a.km && km <= b.km) {
      if (b.km === a.km) return a.soc;
      return a.soc + ((b.soc - a.soc) * (km - a.km)) / (b.km - a.km);
    }
  }
  return null;
}

const socColour = (soc) => `hsl(${Math.round(Math.max(0, Math.min(100, soc)) * 1.2)}, 80%, 40%)`;

function drawRoute() {
  routeLayer.clearLayers();
  const route = state.route;
  const plan = state.plan;
  if (Boolean(route) !== state.routeCredit) {
    state.routeCredit = Boolean(route);
    map.attributionControl[route ? 'addAttribution' : 'removeAttribution'](ROUTE_CREDIT);
  }
  if (!route) return;
  L.polyline(route.geometry, { color: '#fff', weight: 9, opacity: 0.9, interactive: false, renderer: canvas }).addTo(routeLayer);
  if (plan?.feasible) {
    // Colour the route by state of charge, grouped into 5% bands.
    const pts = plan.socProfile;
    let run = [];
    let band = null;
    const flush = () => {
      if (run.length > 1) L.polyline(run, { color: socColour(band), weight: 5, opacity: 0.95, interactive: false, renderer: canvas }).addTo(routeLayer);
    };
    for (const p of pts) {
      const ll = sampleAtKm(p.km);
      const b = Math.round(p.soc / 5) * 5;
      if (band === null) band = b;
      run.push([ll.lat, ll.lng]);
      if (b !== band) {
        flush();
        run = [[ll.lat, ll.lng]];
        band = b;
      }
    }
    flush();
  } else {
    L.polyline(route.geometry, { color: '#64748b', weight: 5, opacity: 0.8, interactive: false, renderer: canvas }).addTo(routeLayer);
    if (plan?.failure) {
      const { fromNode, nextNode } = plan.failure;
      const seg = state.route.samples.filter((s) => s.km >= fromNode.km && s.km <= nextNode.km).map((s) => [s.lat, s.lng]);
      if (seg.length > 1) L.polyline(seg, { color: '#dc2626', weight: 7, opacity: 0.9, interactive: false, renderer: canvas }).addTo(routeLayer);
      const at = sampleAtKm(fromNode.km);
      L.marker([at.lat, at.lng], { icon: L.divIcon({ className: 'fail-marker', html: '⚠️', iconSize: [24, 24] }), zIndexOffset: 2000 })
        .bindTooltip(`Stuck here: ${esc(fromNode.name)}`)
        .addTo(routeLayer);
    }
  }
  if (plan?.feasible) {
    let n = 0;
    for (const s of plan.stops) {
      if (s.type !== 'charger') continue;
      n++;
      const c = s.charger;
      L.marker([c.lat, c.lng], { icon: L.divIcon({ className: 'charge-marker', html: String(n), iconSize: [22, 22] }), zIndexOffset: 1500 })
        .bindTooltip(`⚡${n} ${esc(c.name)}: ${s.arriveSoc}% → ${s.departSoc}% (${formatDuration(s.chargeMin)})`)
        .on('click', () => openCharger(c))
        .addTo(routeLayer);
    }
  }
}

function planWarnings(plan) {
  const out = [];
  if (!plan.route.elevation) out.push('Elevation data was unavailable, so hills are not accounted for – keep a bigger buffer.');
  if (state.stops.some((s) => northIsland(s.lat, s.lng)) && state.stops.some((s) => !northIsland(s.lat, s.lng))) {
    out.push('This route crosses Cook Strait – the ferry is counted as driving. For accurate numbers start the plan in Picton.');
  }
  if (!plan.feasible) return out;
  for (const s of plan.stops) {
    if (s.type !== 'charger') continue;
    const c = s.charger;
    if (!c.maxKw) out.push(`${c.name}: power not published – assumed ${state.settings.unknownKw} kW.`);
    if (c.status === 'partial') out.push(`${c.name}: some units reported faulty.`);
    if (c.status === 'unknown') out.push(`${c.name}: live status unknown – check the operator app before relying on it.`);
    if (c.status === 'down') out.push(`${c.name}: currently reported faulty (you allowed faulty chargers).`);
    if (c.status === 'planned') out.push(`${c.name}: planned / not yet open (you allowed planned chargers).`);
    if (c.ccsCount === 1) out.push(`${c.name}: only one CCS connection reported – you may have to wait.`);
    if (c.ccsCount == null) out.push(`${c.name}: CCS connection count unknown – check the operator before relying on this site.`);
    if (new Set((c.countReports ?? []).filter((r) => r.kind.startsWith('ccs-')).map((r) => r.count)).size > 1) {
      out.push(`${c.name}: sources report different CCS counts; check the operator before relying on this site.`);
    }
    if (c.maxKw && c.maxKw < 50) out.push(`${c.name}: slow charger (${c.maxKw} kW).`);
  }
  if (plan.totals.arriveSoc < 20) out.push(`You arrive with only ${plan.totals.arriveSoc}% – plan to charge at the destination.`);
  return [...new Set(out)];
}

function gapTable(plan) {
  if (!plan.gaps?.length) return '';
  return `<h3 class="section">Longest stretches between charging opportunities</h3>
    <table class="gaps"><thead><tr><th>From → to</th><th class="num">km</th><th class="num">Needs</th><th class="num">Have</th></tr></thead><tbody>
    ${plan.gaps
      .map(
        (g) => `<tr class="${g.tooFar ? 'too-far' : ''}" title="${g.tooFar ? 'Too far even with a full charge at the start of this stretch' : ''}">
          <td>${esc(g.from)} → ${esc(g.to)}</td><td class="num">${g.km.toFixed(0)}</td><td class="num">${g.pct.toFixed(0)}%</td><td class="num">${g.budget.toFixed(0)}%</td></tr>`,
      )
      .join('')}
    </tbody></table>
    <p class="small">“Needs” is the battery used on that stretch (hills, speed and conditions included). “Have” is what you can use if you charge fully at the start of it, keeping your reserve.</p>`;
}

function itineraryHtml(plan) {
  const overhead = plan.settings.stopOverheadMin;
  const multiDay = plan.stops.some((s) => s.overnight);
  // Split the trip into days at overnight-charging stops.
  const days = [];
  let day = { stops: [], km: 0, drive: 0, charge: 0 };
  plan.stops.forEach((s, idx) => {
    if (idx > 0) {
      day.km += s.legKm;
      day.drive += s.legMin;
    }
    day.stops.push({ s, first: idx === 0 });
    if (s.chargeMin > 0) day.charge += s.chargeMin + overhead;
    if (s.overnight && idx < plan.stops.length - 1) {
      days.push(day);
      day = { stops: [{ s, first: true }], km: 0, drive: 0, charge: 0 };
    }
  });
  days.push(day);

  let n = 0;
  const items = [];
  days.forEach((d, di) => {
    if (multiDay) {
      items.push(
        `<li class="day"><b>Day ${di + 1}</b> · ${d.km.toFixed(0)} km · ${formatDuration(d.drive)} driving${d.charge ? ` + ${formatDuration(d.charge)} charging` : ''}</li>`,
      );
    }
    let elapsed = 0;
    for (const { s, first } of d.stops) {
      if (!first) elapsed += s.legMin;
      const isCharger = s.type === 'charger';
      if (isCharger) n++;
      const c = s.charger;
      const leg = first ? '' : `<div class="leg">↓ ${s.legKm.toFixed(0)} km · ${formatDuration(s.legMin)} · ${s.legKwh.toFixed(1)} kWh</div>`;
      let soc;
      if (first) soc = `Leave with ${s.departSoc}%`;
      else if (s.chargeMin > 0) soc = `Arrive ${s.arriveSoc}% → charge to ${s.departSoc}% · <b>${formatDuration(s.chargeMin)}</b>${s.kw ? ` @ ${s.kw} kW` : ''}`;
      else if (s.overnight) soc = `Arrive ${s.arriveSoc}% → 🌙 overnight charge to ${s.departSoc}%`;
      else if (s.type === 'end') soc = `Arrive with ${s.arriveSoc}%`;
      else soc = `Arrive ${s.arriveSoc}%`;
      const at = first ? '' : ` <span class="small" title="Driving + charging time since setting off${multiDay ? ' that day' : ''}">(+${formatDuration(elapsed)})</span>`;
      if (!first && s.chargeMin > 0) elapsed += s.chargeMin + overhead;
      const detail = isCharger
        ? `<div class="small">${esc(c.network)}${c.host ? ` · ⛽ ${esc(c.host)}` : ''} · ${esc(c.address ?? '')}${s.offsetKm > 0.3 ? ` · ${s.offsetKm.toFixed(1)} km off route` : ''}</div>`
        : '';
      const visitDate = !isCharger && state.journeyStage === 'south'
        ? (s.type === 'start' ? state.journey.pictonArrival : s.type === 'end' ? state.journey.returnFerry : state.stops[s.wpIndex]?.visitDate)
        : '';
      items.push(`<li data-km="${s.km}" ${isCharger ? `data-charger="${esc(c.id)}"` : ''}>
        <span class="icon ${isCharger ? 'charge' : ''}">${isCharger ? '⚡' : String.fromCharCode(65 + (s.wpIndex % 26))}</span>
        ${leg}
        <div><b>${isCharger ? `${n}. ` : ''}${esc(s.name)}</b>${at}</div>
        ${detail}
        ${visitDate ? `<div class="small">Planned date: ${esc(formatJourneyDate(visitDate))} (not a timed schedule)</div>` : ''}
        <div class="soc">${soc}</div>
      </li>`);
    }
  });
  return `<ul class="itinerary">${items.join('')}</ul>`;
}

function renderPlan() {
  drawStopMarkers();
  drawRoute();
  const out = $('#plan-result');
  const plan = state.plan;
  if (!plan) {
    out.innerHTML = '';
    $('#profile').hidden = true;
    if (!state.route) setPlanStatus(state.stops.length > 1 ? 'Press “Plan charging stops” to calculate charging for this section.' : '');
    return;
  }
  const warnings = planWarnings(plan);
  const warnHtml = warnings.length ? `<h3 class="section">Things to check</h3><ul class="small">${warnings.map((w) => `<li>${esc(w)}</li>`).join('')}</ul>` : '';
  const cfg = resolveSettings(state.settings);
  const vehicleLine = `<p class="small">${esc(cfg.vehicle.label)} · ${cfg.baseWhPerKm} Wh/km at 100 km/h × ${cfg.conditionsFactor} conditions · +${cfg.payloadKg} kg</p>`;

  if (!plan.feasible) {
    out.innerHTML = `
      <div class="alert bad"><b>❌ This trip doesn't work with these settings.</b><br>${esc(plan.failure.reason)}
        <ul>${suggestFixes(plan)
          .map((t) => `<li>${esc(t)}</li>`)
          .join('')}</ul></div>
      ${vehicleLine}${gapTable(plan)}${warnHtml}`;
  } else {
    const t = plan.totals;
    const stopsTxt = t.chargeStops ? `${t.chargeStops} charging stop${t.chargeStops > 1 ? 's' : ''}` : 'no charging stops';
    out.innerHTML = `
      <div class="alert good"><b>✅ This trip works</b> with ${stopsTxt}.</div>
      <div class="summary">
        <div><b>${t.km.toFixed(0)} km</b><span>distance</span></div>
        <div><b>${formatDuration(t.driveMin)}</b><span>driving</span></div>
        <div><b>${formatDuration(t.chargeMin + t.overheadMin)}</b><span>charging + stops</span></div>
        <div><b>${formatDuration(t.totalMin)}</b><span>total time</span></div>
        <div><b>${t.energyKwh.toFixed(0)} kWh</b><span>energy used</span></div>
        <div><b>${((t.energyKwh * 1000) / t.km).toFixed(0)} Wh/km</b><span>average</span></div>
      </div>
      ${vehicleLine}
      ${itineraryHtml(plan)}
      ${warnHtml}
      ${gapTable(plan)}`;
  }
  out.querySelectorAll('.itinerary li[data-km]').forEach((li) =>
    li.addEventListener('click', () => {
      const c = li.dataset.charger && state.byId.get(li.dataset.charger);
      if (c) return openCharger(c);
      const p = sampleAtKm(Number(li.dataset.km));
      map.setView([p.lat, p.lng], Math.max(map.getZoom(), 11));
    }),
  );
  drawProfile();
}

// ---------- elevation / SoC profile ----------

function drawProfile() {
  const box = $('#profile');
  const svg = $('#profile-svg');
  if (!state.route || !state.plan) {
    box.hidden = true;
    return;
  }
  box.hidden = false;
  const { width, height } = svg.getBoundingClientRect();
  if (!width || !height) return;
  svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
  const padL = 36;
  const padR = 34;
  const padT = 6;
  const padB = 16;
  const W = width - padL - padR;
  const H = height - padT - padB;
  const samples = state.route.samples;
  const totalKm = state.route.distanceKm;
  const eles = samples.map((s) => s.ele ?? 0);
  const maxEle = Math.max(200, ...eles);
  const x = (km) => padL + (km / totalKm) * W;
  const yE = (e) => padT + H - (e / maxEle) * H;
  const yS = (soc) => padT + H - (soc / 100) * H;

  const step = Math.max(1, Math.floor(samples.length / W));
  let elePath = `M${x(0)},${yE(0)}`;
  for (let i = 0; i < samples.length; i += step) elePath += `L${x(samples[i].km).toFixed(1)},${yE(eles[i]).toFixed(1)}`;
  elePath += `L${x(totalKm)},${yE(eles.at(-1))}L${x(totalKm)},${yE(0)}Z`;

  const parts = [`<path d="${elePath}" fill="#cbd5e1" stroke="#94a3b8" stroke-width="1"/>`];
  const cfg = state.plan.settings;
  parts.push(`<line x1="${padL}" x2="${padL + W}" y1="${yS(cfg.reserveSoc)}" y2="${yS(cfg.reserveSoc)}" stroke="#dc2626" stroke-dasharray="4 3" stroke-width="1"/>`);
  for (const v of [0, 50, 100]) parts.push(`<text x="${padL + W + 4}" y="${yS(v) + 3}">${v}%</text>`);
  parts.push(`<text x="2" y="${yE(maxEle) + 9}">${Math.round(maxEle)} m</text><text x="2" y="${yE(0)}">0 m</text>`);
  const kmStep = totalKm > 1200 ? 200 : totalKm > 500 ? 100 : totalKm > 150 ? 50 : 10;
  for (let k = 0; k <= totalKm; k += kmStep) parts.push(`<text x="${x(k) - 8}" y="${height - 3}">${k} km</text>`);

  if (state.plan.feasible) {
    // Decimate to ~1 point per pixel (keeping charging jumps) and draw one polyline per 5% colour band.
    const pts = state.plan.socProfile;
    const kept = [];
    for (const p of pts) {
      const last = kept.at(-1);
      if (!last || x(p.km) - x(last.km) >= 1 || Math.abs(p.soc - last.soc) >= 3 || p === pts.at(-1)) kept.push(p);
    }
    let run = [];
    let band = null;
    const flush = () => {
      if (run.length > 1) parts.push(`<polyline points="${run.join(' ')}" fill="none" stroke="${socColour(band)}" stroke-width="2.5" stroke-linejoin="round"/>`);
    };
    for (const p of kept) {
      const b = Math.round(p.soc / 5) * 5;
      const xy = `${x(p.km).toFixed(1)},${yS(p.soc).toFixed(1)}`;
      if (band === null) band = b;
      run.push(xy);
      if (b !== band) {
        flush();
        run = [xy];
        band = b;
      }
    }
    flush();
    for (const s of state.plan.stops) {
      if (s.type === 'charger') parts.push(`<line x1="${x(s.km)}" x2="${x(s.km)}" y1="${padT}" y2="${padT + H}" stroke="#facc15" stroke-width="1.5"/>`);
      else if (s.type === 'waypoint') parts.push(`<line x1="${x(s.km)}" x2="${x(s.km)}" y1="${padT}" y2="${padT + H}" stroke="#1e293b" stroke-opacity="0.3" stroke-width="1"/>`);
    }
  } else if (state.plan.failure) {
    const f = state.plan.failure;
    parts.push(`<rect x="${x(f.fromNode.km)}" y="${padT}" width="${Math.max(2, x(f.nextNode.km) - x(f.fromNode.km))}" height="${H}" fill="#dc2626" fill-opacity="0.15"/>`);
  }
  parts.push(`<line id="profile-cursor" x1="0" x2="0" y1="${padT}" y2="${padT + H}" stroke="#111" stroke-width="1" visibility="hidden"/>`);
  svg.innerHTML = parts.join('');

  svg.onmousemove = (e) => {
    const r = svg.getBoundingClientRect();
    const km = Math.max(0, Math.min(totalKm, ((e.clientX - r.left - padL) / W) * totalKm));
    const p = sampleAtKm(km);
    const soc = socAtKm(km);
    const cursor = svg.querySelector('#profile-cursor');
    cursor.setAttribute('x1', x(km));
    cursor.setAttribute('x2', x(km));
    cursor.setAttribute('visibility', 'visible');
    $('#profile-readout').textContent = `km ${km.toFixed(0)}${p.ele != null ? ` · ${Math.round(p.ele)} m` : ''}${soc != null ? ` · battery ~${Math.round(soc)}%` : ''}`;
    hoverMarker.setLatLng([p.lat, p.lng]);
    if (!map.hasLayer(hoverMarker)) hoverMarker.addTo(map);
  };
  svg.onmouseleave = () => {
    svg.querySelector('#profile-cursor')?.setAttribute('visibility', 'hidden');
    $('#profile-readout').textContent = '';
    hoverMarker.remove();
  };
}

$('#profile-close').addEventListener('click', () => {
  $('#profile').hidden = true;
});
let resizeTimer;
window.addEventListener('resize', () => {
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(() => {
    map.invalidateSize();
    if (!$('#profile').hidden) drawProfile();
  }, 150);
});

// ---------- boot ----------

if (state.journeyRoutes.south) {
  const updated = updateSavedSouthStops(state.journeyRoutes.south);
  if (updated !== state.journeyRoutes.south) {
    state.journeyRoutes.south = updated;
    save(STORE.journeyRoutes, state.journeyRoutes);
  }
}
if (state.journeyStage === 'south') {
  const updated = updateSavedSouthStops(state.stops);
  if (updated !== state.stops) {
    state.stops = updated;
    save(STORE.trip, state.stops);
  }
}

bindMapFilters();
bindFilters();
bindSettings();
bindJourney();
bindRouteOverview();
bindTripResearch();
bindStops();
renderStops();
renderPlan();
renderLegend();
switchTab('routes');
mobileMapUi.refresh();
requestAnimationFrame(() => {
  mobileMapUi.refresh();
  if (state.showRouteOverview) fitJourney();
});
loadChargers().catch((err) => {
  $('#data-status').textContent = `Couldn't load chargers: ${err.message}`;
});
window.addEventListener('storage', (e) => {
  if (e.key !== STORE.accommodation && e.key !== STORE.accommodationApprovals) return;
  state.accommodation = load(STORE.accommodation, {});
  state.accommodationApprovals = load(STORE.accommodationApprovals, {});
  renderTripResearch();
});

// Exposed for debugging in the browser console.
window.tripApp = { state, map };
