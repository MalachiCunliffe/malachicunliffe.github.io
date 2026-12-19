import { formatDuration } from './planner.js';
import { ITINERARY } from './trip.js';

const $ = (selector) => document.querySelector(selector);
const esc = (v) =>
  String(v ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);
const asDate = (iso) => new Date(`${iso}T00:00:00Z`);
const shortDate = new Intl.DateTimeFormat('en-NZ', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const weekday = new Intl.DateTimeFormat('en-NZ', { weekday: 'short', timeZone: 'UTC' });
const tripDates = new Intl.DateTimeFormat('en-NZ', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
const km = (distance) => `${distance.toLocaleString('en-NZ')} km`;

$('#trip-dates').textContent = tripDates.formatRange(asDate(ITINERARY[0].date), asDate(ITINERARY.at(-1).date));
$('#total-days').textContent = ITINERARY.length;
$('#total-km').textContent = km(ITINERARY.reduce((total, day) => total + day.driveKm, 0));
$('#total-time').textContent = formatDuration(ITINERARY.reduce((total, day) => total + day.driveMinutes, 0));

$('#trip-days').innerHTML = ITINERARY.map(({ date, plan, overnight, driveKm, driveMinutes, note, baseAdvice }) => `
  <tr id="day-${esc(date)}">
    <th scope="row"><time datetime="${esc(date)}">${esc(shortDate.format(asDate(date)))}
      <span class="muted day-weekday">${esc(weekday.format(asDate(date)))}</span></time></th>
    <td>
      <strong>${esc(plan)}</strong>
      <span class="overnight"><span class="muted">Overnight:</span> ${esc(overnight)}</span>
      ${note ? `<details><summary>Day notes</summary><p>${esc(note)}</p></details>` : ''}
      ${baseAdvice ? `<a class="base-link" href="#base-${esc(date)}">Base check ↓</a>` : ''}
    </td>
    <td class="drive">
      <strong>${esc(km(driveKm))}</strong>
      <span class="muted">${driveMinutes ? esc(formatDuration(driveMinutes)) : 'Rest / local'}</span>
    </td>
  </tr>`).join('');

$('#trip-base-checks').innerHTML = ITINERARY.filter(({ baseAdvice }) => baseAdvice).map(({ date, baseAdvice }) => `
  <li id="base-${esc(date)}">
    <h3><a href="#day-${esc(date)}">${esc(shortDate.format(asDate(date)))}</a></h3>
    <p>${esc(baseAdvice)}</p>
  </li>`).join('');
