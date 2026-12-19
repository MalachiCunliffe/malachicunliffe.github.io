import { ITINERARY, TOWNS } from './trip.js';

const OVERNIGHTS = [
  { id: 'Taupō', days: ['2026-12-18', '2026-12-19', '2026-12-29'] },
  { id: 'Picton', days: ['2026-12-20'] },
  { id: 'Hokitika', days: ['2026-12-21'] },
  { id: 'Haast', days: ['2026-12-22'] },
  { id: 'Kingston', days: ['2026-12-23', '2026-12-24', '2026-12-25'] },
  { id: 'Geraldine', days: ['2026-12-26'] },
  { id: 'Christchurch', days: ['2026-12-27'] },
  { id: 'Blenheim', days: ['2026-12-28'] },
  { id: 'Auckland', days: ['2026-12-30'] },
];

export const overnightGroups = OVERNIGHTS.map(({ id, days }) => {
  const town = TOWNS[id];
  if (!town) throw new Error(`Unknown overnight town: ${id}`);
  return {
    id,
    name: id,
    lat: town.lat,
    lng: town.lng,
    days: ITINERARY.filter((day) => days.includes(day.date)),
  };
});
