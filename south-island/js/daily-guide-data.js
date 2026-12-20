import { ACTIVITIES, FERRIES, ITINERARY, TOWNS } from './trip.js';

const ROUTE_TITLES = {
  '2026-12-18': 'Auckland → Taupō',
  '2026-12-19': 'A rest day in Taupō',
  '2026-12-20': 'Taupō → Wellington → Picton',
  '2026-12-21': 'Picton → Punakaiki → Hokitika',
  '2026-12-22': 'Hokitika → Franz Josef → Haast',
  '2026-12-23': 'Haast → Wānaka → Queenstown → Kingston',
  '2026-12-24': 'Christmas Eve at Kingston',
  '2026-12-25': 'Christmas Day at Kingston',
  '2026-12-26': 'Kingston → Aoraki / Mount Cook → Geraldine',
  '2026-12-27': 'Geraldine → Christchurch',
  '2026-12-28': 'Christchurch → Kaikōura → Blenheim',
  '2026-12-29': 'Blenheim → Picton → Wellington → Taupō',
  '2026-12-30': 'Taupō → Auckland',
};

const town = (name) => {
  const place = TOWNS[name];
  if (!place) throw new Error(`Daily guide town not found: ${name}`);
  return { lat: place.lat, lng: place.lng };
};

const ROUTE_STOPS = {
  '2026-12-18': [
    { name: 'Leave Auckland at 7 pm', kind: 'route', ...town('Auckland') },
    { name: 'Arrive in Taupō', kind: 'route', ...town('Taupō') },
  ],
  '2026-12-19': [
    { name: 'Rest day in Taupō', kind: 'route', ...town('Taupō') },
  ],
  '2026-12-20': [
    { name: 'Taupō', kind: 'route', ...town('Taupō') },
    { name: 'Wellington', kind: 'route', ...town('Wellington ferry terminal') },
    { name: 'Wellington waterfront', kind: 'activity' },
    { name: 'Interislander ferry', kind: 'ferry' },
    { name: 'Picton', kind: 'route', ...town('Picton') },
  ],
  '2026-12-21': [
    { name: 'Picton', kind: 'route', ...town('Picton ferry terminal') },
    { name: 'Pancake Rocks & Blowholes', kind: 'activity' },
    { name: 'Hokitika Gorge', kind: 'activity' },
    { name: 'Hokitika', kind: 'route', ...town('Hokitika') },
  ],
  '2026-12-22': [
    { name: 'Hokitika', kind: 'route', ...town('Hokitika') },
    { name: 'Franz Josef viewpoint', kind: 'activity' },
    { name: 'Fox Glacier', kind: 'route', ...town('Fox Glacier') },
    { name: 'Lake Matheson', kind: 'activity' },
    { name: 'Fox Glacier viewpoint — Te Kopikopiko o te Waka', kind: 'activity' },
    { name: 'Haast', kind: 'route', ...town('Haast') },
  ],
  '2026-12-23': [
    { name: 'Haast', kind: 'route', ...town('Haast') },
    { name: 'Haast Pass', kind: 'route' },
    { name: 'Thunder Creek Falls', kind: 'activity' },
    { name: 'Blue Pools', kind: 'activity' },
    { name: 'Wānaka', kind: 'route', ...town('Wānaka') },
    { name: 'Mount Iron', kind: 'activity' },
    { name: 'Wānaka crested grebes — lakefront', kind: 'activity' },
    { name: 'That Wānaka Tree', kind: 'activity' },
    { name: 'Queenstown', kind: 'route', ...town('Queenstown') },
    { name: 'Queenstown waterfront', kind: 'activity' },
    { name: 'Queenstown Gardens', kind: 'activity' },
    { name: 'Kingston', kind: 'route', ...town('Kingston') },
  ],
  '2026-12-24': [
    { name: 'Kingston', kind: 'route', ...town('Kingston') },
    { name: 'Queenstown waterfront', kind: 'activity' },
    { name: 'Queenstown Gardens', kind: 'activity' },
    { name: 'Bobs Cove', kind: 'activity' },
    { name: 'Glenorchy waterfront & lagoon', kind: 'activity' },
    { name: 'Arrowtown Chinese Settlement', kind: 'activity' },
    { name: 'Kingston lakeside', kind: 'activity' },
  ],
  '2026-12-25': [
    { name: 'Kingston', kind: 'route', ...town('Kingston') },
    { name: 'Queenstown waterfront', kind: 'activity' },
    { name: 'Queenstown Gardens', kind: 'activity' },
    { name: 'Bobs Cove', kind: 'activity' },
    { name: 'Glenorchy waterfront & lagoon', kind: 'activity' },
    { name: 'Arrowtown Chinese Settlement', kind: 'activity' },
    { name: 'Kingston lakeside', kind: 'activity' },
  ],
  '2026-12-26': [
    { name: 'Kingston', kind: 'route', ...town('Kingston') },
    { name: 'Ōmarama', kind: 'route', ...town('Ōmarama') },
    { name: 'Ōmārama Clay Cliffs', kind: 'activity' },
    { name: 'Aoraki / Mount Cook', kind: 'route', lat: -43.71969, lng: 170.09289 },
    { name: 'Hooker Valley Track', kind: 'activity' },
    { name: 'Lake Tekapo', kind: 'route', ...town('Lake Tekapo') },
    { name: 'Church of the Good Shepherd', kind: 'activity' },
    { name: 'Fairlie Bakehouse', kind: 'closed' },
    { name: 'Geraldine', kind: 'route', ...town('Geraldine') },
  ],
  '2026-12-27': [
    { name: 'Geraldine', kind: 'route', ...town('Geraldine') },
    { name: 'Christchurch', kind: 'route', ...town('Christchurch') },
    { name: 'Christchurch Botanic Gardens', kind: 'activity' },
  ],
  '2026-12-28': [
    { name: 'Christchurch', kind: 'route', ...town('Christchurch') },
    { name: 'Kaikōura', kind: 'route', ...town('Kaikōura') },
    { name: 'Kaikōura seal colony — Point Kean', kind: 'activity' },
    { name: 'Blenheim', kind: 'route', ...town('Blenheim') },
  ],
  '2026-12-29': [
    { name: 'Blenheim', kind: 'route', ...town('Blenheim') },
    { name: 'Picton ferry terminal', kind: 'route', ...town('Picton ferry terminal') },
    { name: 'Bluebridge ferry', kind: 'ferry' },
    { name: 'Wellington', kind: 'route', ...town('Wellington ferry terminal') },
    { name: 'Taupō', kind: 'route', ...town('Taupō') },
  ],
  '2026-12-30': [
    { name: 'Taupō', kind: 'route', ...town('Taupō') },
    { name: 'Arrive in Auckland', kind: 'route', ...town('Auckland') },
  ],
};

const DAY_FOCUS = {
  '2026-12-18': 'Leave at 7 pm on Friday 18 December. Taupō arrival is around 10:23 pm before charging, breaks and traffic.',
  '2026-12-20': 'Evening Interislander sailing at 20:30. Picton arrival is around midnight.',
  '2026-12-21': 'This is a long day after the overnight ferry. Skip or shorten stops if tired.',
  '2026-12-22': 'Haast charger count and power are unverified in the saved map data. Check the operator before relying on a top-up.',
  '2026-12-23': 'Check SH6 over Haast Pass before leaving, and leave time for charging.',
  '2026-12-24': 'Choose one outing, not every stop: Glenorchy via Bobs Cove, Arrowtown, or the Queenstown waterfront and gardens. The Queenstown return from Kingston is about 93 km and 1 h 19 min. Glenorchy adds about 1 h 30 min return driving beyond Queenstown, plus stops.',
  '2026-12-25': 'Keep Christmas Day flexible: Glenorchy via Bobs Cove, Arrowtown, the Queenstown waterfront and gardens, or stay local. The Queenstown return from Kingston is about 93 km and 1 h 19 min. Glenorchy adds about 1 h 30 min return driving beyond Queenstown, plus stops. Bring food and check holiday hours.',
  '2026-12-26': 'Leave around 07:30. The 6 h 20 min drive estimate excludes charging, meals and walks.',
  '2026-12-28': 'The next morning’s ferry is an early sailing. Leave Blenheim with enough time for the drive to Picton and a buffer.',
  '2026-12-29': 'Morning Bluebridge sailing at 07:45. Leave Blenheim early enough for the estimated 25-minute drive to Picton, plus a buffer.',
};

function findActivity(name) {
  const activity = ACTIVITIES.find((item) => item.name === name);
  if (!activity) throw new Error(`Daily guide activity not found: ${name}`);
  return activity;
}

function overnightDetails(day) {
  const ending = day.date === '2026-12-30';
  return {
    name: day.overnight,
    status: ending ? 'End of the trip' : 'Overnight town',
    region: day.region,
    chargingNote: day.chargingNote,
    address: null,
    contact: null,
    note: null,
    url: null,
  };
}

function makeRouteStop(stop, ferry) {
  if (stop.kind === 'activity' || stop.kind === 'closed') {
    const activity = findActivity(stop.name);
    return {
      ...activity,
      kind: stop.kind === 'closed' ? 'closed' : 'optional',
      label: stop.kind === 'closed' ? 'Closed on 26 December · check current hours' : 'Optional stop',
    };
  }
  if (stop.kind === 'ferry') {
    if (!ferry) throw new Error(`Daily guide ferry not found for ${stop.name}`);
    return {
      name: stop.name,
      kind: 'ferry',
      label: 'Ferry crossing',
      description: ferry.note,
      url: null,
    };
  }
  return { ...stop, label: 'Planned route', description: null, url: null };
}

export const DAILY_GUIDE_DAYS = ITINERARY.map((day) => {
  const routeStops = ROUTE_STOPS[day.date];
  if (!routeStops) throw new Error(`Daily guide route not found for ${day.date}`);
  const ferry = FERRIES.find((item) => item.date === day.date);
  return {
    ...day,
    routeTitle: ROUTE_TITLES[day.date] ?? day.plan,
    focus: DAY_FOCUS[day.date] ?? null,
    stops: routeStops.map((stop) => makeRouteStop(stop, ferry)),
    overnightDetails: overnightDetails(day),
  };
});

export function chooseDailyGuideDate(days, today, requestedDate) {
  if (days.some((day) => day.date === requestedDate)) return requestedDate;
  return days.find((day) => day.date >= today)?.date ?? days.at(-1)?.date ?? null;
}
