export const DEFAULT_JOURNEY = {
  departure: '2026-12-18',
  taupoNights: 2,
  outboundFerry: '2026-12-20',
  pictonArrival: '2026-12-21',
  returnFerry: '2026-12-29',
  wellingtonArrival: '2026-12-29',
  aucklandArrival: '2026-12-30',
};

function parseDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value ? date : null;
}

export function calculateJourney(journey) {
  const errors = [];
  const departure = parseDate(journey.departure);
  if (!departure) errors.push('Enter a valid Auckland departure date.');
  const nights = Number(journey.taupoNights);
  if (!Number.isInteger(nights) || nights < 0 || nights > 30 || journey.taupoNights === '') {
    errors.push('Enter a Taupō stay between 0 and 30 nights.');
  }
  const taupoDeparture = departure && Number.isInteger(nights) && nights >= 0 && nights <= 30
    ? new Date(departure.getTime() + nights * 86400000).toISOString().slice(0, 10)
    : '';
  const milestones = [
    { key: 'departure', label: 'Auckland → Taupō', date: journey.departure, note: journey.departure === DEFAULT_JOURNEY.departure ? 'Leave Auckland at 7 pm; allow extra time for charging and breaks before the late Taupō arrival.' : 'Departure; Taupō arrival is assumed the same day.' },
    { key: 'taupoDeparture', label: 'Taupō → Wellington', date: taupoDeparture, note: 'After the stay; same-day drive is tentative.' },
    { key: 'outboundFerry', label: 'Wellington ferry departure', date: journey.outboundFerry, note: journey.outboundFerry === DEFAULT_JOURNEY.outboundFerry ? 'Planned evening Interislander sailing at 20:30. Confirm the current timetable.' : 'This date differs from the planned Interislander sailing. Confirm the current timetable.' },
    { key: 'pictonArrival', label: 'Arrive in Picton', date: journey.pictonArrival, note: 'Planned arrival after the evening sailing.' },
    { key: 'returnFerry', label: 'Picton ferry departure', date: journey.returnFerry, note: journey.returnFerry === DEFAULT_JOURNEY.returnFerry ? 'Planned morning Bluebridge sailing at 07:45. Confirm the current timetable.' : 'This date differs from the planned Bluebridge sailing. Confirm the current timetable.' },
    { key: 'wellingtonArrival', label: 'Arrive in Wellington', date: journey.wellingtonArrival, note: 'Return ferry arrival.' },
    { key: 'aucklandArrival', label: 'Return to Auckland', date: journey.aucklandArrival, note: 'Planned driving date.' },
  ];
  let previous = null;
  for (const milestone of milestones) {
    if (!milestone.date) continue;
    const date = parseDate(milestone.date);
    if (!date) {
      if (milestone.key !== 'departure') errors.push(`Enter a valid date for ${milestone.label}.`);
      continue;
    }
    if (previous && date < previous.date) errors.push(`${milestone.label} cannot be before ${previous.label}.`);
    previous = { label: milestone.label, date };
  }
  return { milestones, errors, taupoDeparture };
}

export function formatJourneyDate(value) {
  const date = parseDate(value);
  return date ? value.split('-').reverse().join('/') : 'Not set';
}

export function parseNZDate(value) {
  const text = value.trim();
  if (!text) return '';
  const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(text);
  if (!match) return null;
  const iso = `${match[3]}-${match[2]}-${match[1]}`;
  return parseDate(iso) ? iso : null;
}

export function validateVisitDates(stops, start, end) {
  const errors = [];
  let previous = start && parseDate(start) ? { date: start, name: 'Picton arrival' } : null;
  for (const stop of stops.slice(1, -1)) {
    if (!stop.visitDate) continue;
    if (!parseDate(stop.visitDate)) {
      errors.push(`Enter a valid visit date for ${stop.name}.`);
      continue;
    }
    if (previous && stop.visitDate < previous.date) errors.push(`${stop.name} cannot be before ${previous.name}.`);
    previous = { date: stop.visitDate, name: stop.name };
  }
  if (end && parseDate(end) && previous && end < previous.date) errors.push(`Picton return ferry cannot be before ${previous.name}.`);
  return errors;
}
