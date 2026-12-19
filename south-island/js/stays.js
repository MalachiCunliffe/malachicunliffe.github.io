import { STAYS } from './trip.js';

const list = document.querySelector('#town-stays');
const when = new Intl.DateTimeFormat('en-NZ', { day: 'numeric', month: 'short', timeZone: 'UTC' });

function formatRange(arrival, departure) {
  const start = new Date(`${arrival}T00:00:00Z`);
  const end = new Date(`${departure}T00:00:00Z`);
  if (arrival === departure) return when.format(start);
  return `${when.format(start)} – ${when.format(end)}`;
}

list.innerHTML = STAYS.map((stay) => `
  <article class="town-stay" id="stay-${stay.town.toLowerCase().replace(/[^a-z0-9]+/gi, '-')}-${stay.arrival}">
    <header>
      <h2>${stay.town}</h2>
      <p class="town-meta">${stay.region} · ${formatRange(stay.arrival, stay.departure)}</p>
    </header>
    <p>${stay.charging}</p>
  </article>`).join('');
