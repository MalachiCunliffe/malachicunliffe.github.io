import { chooseDailyGuideDate, DAILY_GUIDE_DAYS } from './daily-guide-data.js';
import { saveOfflineGuide } from './offline-guide.js';
import { CHARGING_NETWORK_LOGOS, chargerPowerLabel, chargerStatusLabel, loadDailyChargers, mixChargingStops } from './daily-chargers.js';

const dateSelect = document.querySelector('#day-select');
const previousButton = document.querySelector('#previous-day');
const nextButton = document.querySelector('#next-day');
const dayNumber = document.querySelector('#day-number');
const dayTitle = document.querySelector('#day-title');
const dayPlan = document.querySelector('#day-plan');
const driveSummary = document.querySelector('#drive-summary');
const dayFocus = document.querySelector('#day-focus');
const routeNotes = document.querySelector('#route-notes');
const timeline = document.querySelector('#stop-timeline');
const allDaysList = document.querySelector('#all-days-list');
const offlineStatus = document.querySelector('#offline-status');
const offlineBanner = document.querySelector('.offline-status');
const offlineRetry = document.querySelector('#offline-retry');
const showChargers = document.querySelector('#show-chargers');
const chargingRouteChoice = document.querySelector('#charging-route-choice');
const chargingOuting = document.querySelector('#charging-outing');
const chargingScope = document.querySelector('#charging-scope');
const chargingFeedback = document.querySelector('#charging-feedback');
const chargingStatus = document.querySelector('#charging-status');
const chargingRetry = document.querySelector('#charging-retry');
const chargingSnapshots = new Map();
let chargingRequest;
let chargingOptions = [];
let preferenceWarning = '';
const CHARGING_PREFERENCE = 'south-island-show-charging-options';

const dateFormatter = new Intl.DateTimeFormat('en-NZ', {
  timeZone: 'Pacific/Auckland',
  weekday: 'short',
  day: 'numeric',
  month: 'short',
});

const shortDateFormatter = new Intl.DateTimeFormat('en-NZ', {
  timeZone: 'Pacific/Auckland',
  day: 'numeric',
  month: 'short',
});

const recordedDateFormatter = new Intl.DateTimeFormat('en-NZ', {
  timeZone: 'Pacific/Auckland', day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit',
});

function newZealandDateKey(date) {
  const parts = new Intl.DateTimeFormat('en-NZ', {
    timeZone: 'Pacific/Auckland',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const part = (type) => parts.find((item) => item.type === type)?.value;
  return `${part('year')}-${part('month')}-${part('day')}`;
}

function tripDate(dateKey) {
  return new Date(`${dateKey}T00:00:00Z`);
}

function formatDuration(minutes) {
  if (minutes === 0) return 'Rest day · no planned driving';
  const hours = Math.floor(minutes / 60);
  const remaining = minutes % 60;
  return `~${hours}h ${String(remaining).padStart(2, '0')}m driving`;
}

function mapsUrl(stop) {
  if (!Number.isFinite(stop.lat) || !Number.isFinite(stop.lng)) return null;
  return `https://www.google.com/maps/search/?api=1&query=${stop.lat}%2C${stop.lng}`;
}

function addText(parent, tag, text, className) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  element.textContent = text;
  parent.append(element);
  return element;
}

function renderStop(stop, index) {
  const item = document.createElement('li');
  item.className = `timeline-stop timeline-stop--${stop.kind}`;
  item.style.setProperty('--stop-index', index);

  addText(item, 'span', stop.label, 'stop-label');
  addText(item, 'h3', stop.name, 'stop-name');
  if (stop.description) addText(item, 'p', stop.description, 'stop-description');

  if (stop.address || Number.isFinite(stop.lat)) {
    const details = document.createElement('details');
    const summary = addText(details, 'summary', 'Location details');
    summary.className = 'location-summary';
    const detailText = stop.address
      ? `Address: ${stop.address}`
      : `Coordinates: ${stop.lat.toFixed(5)}, ${stop.lng.toFixed(5)}`;
    addText(details, 'p', detailText, 'location-copy');
    const url = mapsUrl(stop);
    if (url) {
      const link = addText(details, 'a', 'Open in Maps · online', 'online-link');
      link.href = url;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
    }
    item.append(details);
  }

  if (stop.url) {
    const link = addText(item, 'a', 'Visit official information · online', 'online-link');
    link.href = stop.url;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
  }
  return item;
}

function renderOvernight(stay) {
  const item = document.createElement('li');
  item.className = 'timeline-stop timeline-stop--overnight';
  addText(item, 'span', stay.status, 'stop-label');
  addText(item, 'h3', stay.name, 'stop-name');
  if (stay.region) addText(item, 'p', stay.region, 'stop-description');
  if (stay.chargingNote) addText(item, 'p', stay.chargingNote, 'stop-description');
  return item;
}

function renderCharger(charger, index) {
  const item = document.createElement('li');
  item.className = 'timeline-stop timeline-stop--charger';
  item.style.setProperty('--stop-index', index);
  const identity = addText(item, 'div', '', 'charger-identity');
  const logoUrl = CHARGING_NETWORK_LOGOS[charger.network];
  if (logoUrl) {
    const logo = document.createElement('img');
    logo.className = 'charger-network-logo';
    if (charger.network === 'JOLT' || charger.network === 'WEL Networks Ltd') logo.classList.add('charger-network-logo--inverse');
    logo.src = logoUrl;
    logo.alt = '';
    logo.width = 80;
    logo.height = 28;
    logo.addEventListener('error', () => {
      console.warn(`Could not load the ${charger.network} charger logo: ${logoUrl}`);
      logo.remove();
    }, { once: true });
    identity.append(logo);
  }
  addText(identity, 'span', 'Optional charger', 'stop-label');
  addText(item, 'h3', charger.name, 'stop-name');
  const summary = addText(item, 'p', '', 'charger-summary');
  addText(summary, 'strong', chargerPowerLabel(charger), 'charger-power');
  addText(summary, 'span', ` · ${charger.network || 'Network unknown'} · ${chargerStatusLabel(charger)}${charger.ccsAssumed ? ' · CCS unverified' : ''}`);
  const actions = addText(item, 'div', '', 'charger-actions');
  const directions = addText(actions, 'a', 'Directions · online', 'online-link');
  directions.href = `https://www.google.com/maps/dir/?api=1&destination=${charger.lat}%2C${charger.lng}`;
  directions.target = '_blank';
  directions.rel = 'noopener noreferrer';
  const details = document.createElement('details');
  details.className = 'charger-details';
  addText(details, 'summary', 'Charger details');
  addText(details, 'p', 'Power is the reported maximum, not a guaranteed charging speed for your car.', 'stop-description');
  addText(details, 'p', charger.address || `Coordinates: ${charger.lat.toFixed(5)}, ${charger.lng.toFixed(5)}`, 'stop-description');
  addText(details, 'p', `~${charger.offsetKm.toFixed(1)} km from the road (straight-line). The driving detour may be longer.`, 'stop-description');
  if (charger.price) addText(details, 'p', `Recorded price: ${charger.price}`, 'stop-description');
  if (charger.hours) addText(details, 'p', `Recorded hours: ${charger.hours}`, 'stop-description');
  if (charger.ccsAssumed) addText(details, 'p', 'CCS provision is unverified in this record.', 'stop-description');
  if (Number.isFinite(charger.live?.available) && Number.isFinite(Date.parse(charger.live.at))) {
    addText(details, 'p', `Recorded availability: ${charger.live.available} available at ${recordedDateFormatter.format(new Date(charger.live.at))}. Not live.`, 'stop-description');
  }
  if (charger.url) {
    const link = addText(details, 'a', 'Check operator · online', 'online-link');
    link.href = charger.url;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
  }
  actions.append(details);
  return item;
}

function renderTimeline(day) {
  const stops = showChargers.checked ? mixChargingStops(day, chargingOptions) : day.stops;
  timeline.replaceChildren(...stops.map((stop, index) =>
    stop.kind === 'charger' ? renderCharger(stop, index) : renderStop(stop, index)), renderOvernight(day.overnightDetails));
}

function chargingMessage(message, error = false, retry = false) {
  chargingFeedback.hidden = !showChargers.checked && !preferenceWarning;
  chargingFeedback.dataset.state = error || preferenceWarning ? 'error' : 'ready';
  chargingStatus.textContent = [message, preferenceWarning].filter(Boolean).join(' ');
  chargingRetry.hidden = !retry;
}

async function refreshChargingOptions(force = false) {
  chargingRequest?.abort();
  chargingOptions = [];
  const day = DAILY_GUIDE_DAYS.find((item) => item.date === activeDate);
  renderTimeline(day);
  const baseDay = day.date === '2026-12-24' || day.date === '2026-12-25';
  chargingRouteChoice.hidden = !showChargers.checked || !baseDay;
  chargingScope.hidden = !showChargers.checked || day.date === '2026-12-19';
  chargingScope.textContent = `${baseDay ? 'Follows the selected outing from Kingston and back.' : 'Follows the dated main road route; extra optional detours are not included.'} CCS options within 2 km of the road (straight-line), not a battery-feasible charging plan.`;
  if (!showChargers.checked) {
    chargingMessage('');
    return;
  }
  chargingMessage('Loading the road route and charging options…');
  chargingFeedback.dataset.state = 'pending';
  const controller = new AbortController();
  chargingRequest = controller;
  const timeout = setTimeout(() => controller.abort(new Error('Loading charging options timed out. Try again.')), 20000);
  const key = `${day.date}:${chargingOuting.value}`;
  try {
    let result = !force && chargingSnapshots.get(key);
    if (!result) {
      result = await loadDailyChargers(day, chargingOuting.value, { signal: controller.signal });
      if (!result.warning) chargingSnapshots.set(key, result);
    }
    if (chargingRequest !== controller || !showChargers.checked) return;
    chargingOptions = result.options;
    timeline.classList.remove('timeline--entering');
    renderTimeline(day);
    if (result.noDriving) {
      chargingMessage('No road route is planned for this rest day. Use Map to explore local chargers.');
      return;
    }
    const count = result.options.length;
    const message = `${count ? `${count} optional charging ${count === 1 ? 'stop' : 'stops'}.` : 'No eligible CCS chargers were found within 2 km of this road route.'} Data recorded ${recordedDateFormatter.format(new Date(result.recordedAt))}; status is not live. ${!navigator.onLine ? 'Showing the saved offline snapshot.' : result.saved ? 'Saved offline for this day and route.' : ''}`;
    chargingMessage([message, result.warning].filter(Boolean).join(' '), Boolean(result.warning), Boolean(result.warning));
  } catch (error) {
    if (chargingRequest !== controller || !showChargers.checked) return;
    chargingMessage(controller.signal.aborted ? controller.signal.reason.message : error.message, true, true);
  } finally {
    clearTimeout(timeout);
  }
}

function renderDay(day, animate = false) {
  timeline.classList.remove('timeline--entering');
  const index = DAILY_GUIDE_DAYS.indexOf(day);
  dayNumber.textContent = `Day ${index + 1} of ${DAILY_GUIDE_DAYS.length}`;
  dayTitle.textContent = day.routeTitle;
  dayPlan.textContent = day.plan;
  driveSummary.replaceChildren();

  if (day.driveKm > 0) {
    addText(driveSummary, 'strong', `${day.driveKm} km · ${formatDuration(day.driveMinutes)}`, 'drive-value');
    addText(driveSummary, 'span', 'Road-only estimate · excludes ferries, charging, stops, breaks and traffic.', 'drive-caption');
  } else {
    addText(driveSummary, 'strong', formatDuration(day.driveMinutes), 'drive-value');
    addText(driveSummary, 'span', 'No road distance planned for this day.', 'drive-caption');
  }

  dayFocus.replaceChildren();
  if (day.focus) addText(dayFocus, 'p', day.focus, 'focus-copy');

  routeNotes.replaceChildren();
  if (day.baseAdvice || day.note) {
    const details = document.createElement('details');
    addText(details, 'summary', 'More travel notes');
    if (day.baseAdvice) addText(details, 'p', day.baseAdvice, 'stop-description');
    if (day.note) addText(details, 'p', day.note, 'stop-description');
    routeNotes.append(details);
  }

  refreshChargingOptions();
  dateSelect.value = day.date;
  previousButton.disabled = index === 0;
  nextButton.disabled = index === DAILY_GUIDE_DAYS.length - 1;
  const url = new URL(window.location.href);
  url.searchParams.set('day', day.date);
  window.history.replaceState(null, '', url);

  if (animate) {
    requestAnimationFrame(() => {
      timeline.classList.add('timeline--entering');
    });
  }
}

function renderAllDays() {
  const fragment = document.createDocumentFragment();
  for (const [index, day] of DAILY_GUIDE_DAYS.entries()) {
    const item = document.createElement('li');
    const link = addText(item, 'a', '', 'all-day-link');
    link.href = `?day=${encodeURIComponent(day.date)}`;
    const text = document.createElement('span');
    addText(text, 'span', `Day ${index + 1} · ${dateFormatter.format(tripDate(day.date))}`, 'all-day-date');
    addText(text, 'strong', day.routeTitle, 'all-day-route');
    const drive = day.driveKm > 0
      ? `${day.driveKm} km · ${formatDuration(day.driveMinutes)}`
      : 'Rest day';
    addText(text, 'span', `${drive} · Overnight: ${day.overnightDetails.name}`, 'all-day-meta');
    link.append(text);
    item.append(link);
    fragment.append(item);
  }
  allDaysList.replaceChildren(fragment);
}

let activeDate = chooseDailyGuideDate(
  DAILY_GUIDE_DAYS,
  newZealandDateKey(new Date()),
  new URLSearchParams(window.location.search).get('day'),
);

for (const [index, day] of DAILY_GUIDE_DAYS.entries()) {
  const option = document.createElement('option');
  option.value = day.date;
  option.textContent = `Day ${index + 1} · ${shortDateFormatter.format(tripDate(day.date))}`;
  dateSelect.append(option);
}

function changeDay(offset) {
  const index = DAILY_GUIDE_DAYS.findIndex((day) => day.date === activeDate);
  const next = DAILY_GUIDE_DAYS[index + offset];
  if (next) {
    activeDate = next.date;
    renderDay(next, true);
  }
}

dateSelect.addEventListener('change', () => {
  activeDate = dateSelect.value;
  renderDay(DAILY_GUIDE_DAYS.find((day) => day.date === activeDate), true);
});
previousButton.addEventListener('click', () => changeDay(-1));
nextButton.addEventListener('click', () => changeDay(1));

try {
  showChargers.checked = localStorage.getItem(CHARGING_PREFERENCE) === 'true';
} catch (error) {
  preferenceWarning = `Could not read the charging-toggle preference: ${error.message}`;
}
showChargers.addEventListener('change', () => {
  try {
    localStorage.setItem(CHARGING_PREFERENCE, String(showChargers.checked));
    preferenceWarning = '';
  } catch (error) {
    preferenceWarning = `Could not remember this setting: ${error.message}`;
  }
  refreshChargingOptions();
});
chargingOuting.addEventListener('change', () => refreshChargingOptions());
chargingRetry.addEventListener('click', () => refreshChargingOptions(true));

renderAllDays();
renderDay(DAILY_GUIDE_DAYS.find((day) => day.date === activeDate));

async function updateOfflineStatus() {
  if (!('serviceWorker' in navigator) || !('caches' in window)) {
    offlineStatus.textContent = 'Offline saving is not available in this browser.';
    offlineBanner.dataset.state = 'error';
    offlineRetry.hidden = true;
    return;
  }
  offlineStatus.textContent = 'Preparing the offline guide…';
  offlineBanner.dataset.state = 'pending';
  offlineRetry.hidden = true;
  let existingRegistration;
  let cachedShell;
  try {
    existingRegistration = await navigator.serviceWorker.getRegistration();
    cachedShell = await caches.match('index.html');
    if (existingRegistration?.active && cachedShell && !navigator.onLine) {
      offlineStatus.textContent = 'Offline now. This guide is saved; maps and live charger status need a connection.';
      offlineBanner.dataset.state = 'ready';
      return;
    }
    await saveOfflineGuide({ serviceWorker: navigator.serviceWorker, cacheStorage: caches });
    offlineStatus.textContent = navigator.onLine
      ? 'Saved for offline use. Maps and live charger status need a connection.'
      : 'Offline now. This guide is saved; maps and live charger status need a connection.';
    offlineBanner.dataset.state = 'ready';
  } catch (error) {
    if (!navigator.onLine && existingRegistration?.active && cachedShell) {
      offlineStatus.textContent = navigator.onLine
        ? 'Saved for offline use. Maps and live charger status need a connection.'
        : 'Offline now. This guide is saved; maps and live charger status need a connection.';
      offlineBanner.dataset.state = 'ready';
      return;
    }
    offlineStatus.textContent = `Could not save the offline guide: ${error.message}`;
    offlineBanner.dataset.state = 'error';
    offlineRetry.hidden = false;
  }
}

offlineRetry.addEventListener('click', updateOfflineStatus);
window.addEventListener('online', updateOfflineStatus);
window.addEventListener('online', () => refreshChargingOptions(true));
window.addEventListener('offline', () => refreshChargingOptions());
window.addEventListener('offline', () => {
  if (offlineBanner.dataset.state === 'ready') {
    offlineStatus.textContent = 'Offline now. This guide is saved; maps and live charger status need a connection.';
  }
});
updateOfflineStatus();
