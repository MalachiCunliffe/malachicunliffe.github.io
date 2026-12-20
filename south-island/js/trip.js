export const RESEARCH_CHECKED = '2026-12-13';

export const TOWNS = {
  Auckland: { lat: -36.85088, lng: 174.76446, region: 'Auckland' },
  Taupō: { lat: -38.68655, lng: 176.06982, region: 'Waikato' },
  Wellington: { lat: -41.2924, lng: 174.7787, region: 'Wellington' },
  'Wellington ferry terminal': { lat: -41.2632, lng: 174.7848, region: 'Wellington' },
  Picton: { lat: -41.2907, lng: 174.001, region: 'Marlborough' },
  'Picton ferry terminal': { lat: -41.2855, lng: 174.006, region: 'Marlborough' },
  Hokitika: { lat: -42.7172, lng: 170.9662, region: 'West Coast' },
  'Franz Josef': { lat: -43.3893, lng: 170.1818, region: 'West Coast' },
  'Fox Glacier': { lat: -43.4661, lng: 170.0172, region: 'West Coast' },
  Haast: { lat: -43.8812, lng: 169.0505, region: 'West Coast' },
  Wānaka: { lat: -44.6949, lng: 169.1414, region: 'Otago' },
  Queenstown: { lat: -45.0312, lng: 168.6616, region: 'Otago' },
  Kingston: { lat: -45.3318, lng: 168.7145, region: 'Otago' },
  Ōmarama: { lat: -44.4883, lng: 169.9664, region: 'Canterbury' },
  'Lake Tekapo': { lat: -44.0047, lng: 170.4771, region: 'Canterbury' },
  Geraldine: { lat: -44.0905, lng: 171.2418, region: 'Canterbury' },
  Christchurch: { lat: -43.5309, lng: 172.6366, region: 'Canterbury' },
  Kaikōura: { lat: -42.4009, lng: 173.6814, region: 'Canterbury' },
  Blenheim: { lat: -41.5134, lng: 173.9609, region: 'Marlborough' },
};

const townStop = (name, visitDate, townName = name) => {
  const town = TOWNS[townName];
  if (!town) throw new Error(`Unknown town: ${townName}`);
  return { name, lat: town.lat, lng: town.lng, visitDate, chargeTo: null };
};

const hookerValley = {
  name: 'Hooker Valley Track',
  lat: -43.71969,
  lng: 170.09289,
  visitDate: '2026-12-26',
  chargeTo: null,
};

export const JOURNEY_STAGES = {
  outbound: {
    label: 'Auckland → Taupō → Wellington',
    stops: [
      townStop('Auckland', '2026-12-18'),
      townStop('Taupō', '2026-12-18'),
      townStop('Wellington ferry terminal', '2026-12-20'),
    ],
  },
  south: {
    label: 'Picton → West Coast → Kingston → Mount Cook → Blenheim',
    stops: [
      townStop('Picton ferry terminal', '2026-12-21'),
      { name: 'Pancake Rocks & Blowholes', lat: -42.11688, lng: 171.327, visitDate: '2026-12-21', chargeTo: null },
      { name: 'Hokitika Gorge', lat: -42.95515, lng: 171.0159, visitDate: '2026-12-21', chargeTo: null },
      townStop('Hokitika', '2026-12-21'),
      townStop('Franz Josef', '2026-12-22'),
      townStop('Fox Glacier', '2026-12-22'),
      townStop('Haast', '2026-12-22'),
      townStop('Wānaka', '2026-12-23'),
      townStop('Queenstown', '2026-12-23'),
      townStop('Kingston', '2026-12-23'),
      townStop('Ōmarama', '2026-12-26'),
      hookerValley,
      townStop('Lake Tekapo', '2026-12-26'),
      townStop('Geraldine', '2026-12-26'),
      townStop('Christchurch', '2026-12-27'),
      townStop('Kaikōura', '2026-12-28'),
      townStop('Blenheim', '2026-12-28'),
      townStop('Picton ferry terminal', '2026-12-29'),
    ],
  },
  return: {
    label: 'Wellington → Taupō → Auckland',
    stops: [
      townStop('Wellington ferry terminal', '2026-12-29'),
      townStop('Taupō', '2026-12-29'),
      townStop('Auckland', '2026-12-30'),
    ],
  },
};

export function updateSavedSouthStops(stops) {
  return stops;
}

const charge = (town, text) => text ?? `Public CCS chargers around ${town} are listed with the day’s route. This guide does not assume charging at the overnight stop.`;

export const ITINERARY = [
  { date: '2026-12-18', plan: 'Leave Auckland at 7 pm for Taupō', overnight: 'Taupō', region: 'Waikato', driveKm: 271, driveMinutes: 203, chargingNote: charge('Taupō', 'Public CCS chargers are in Taupō. Allow extra time after the evening drive.'), note: 'Depart at 19:00. The road-only arrival estimate is 22:23; charging, breaks and traffic make it later.' },
  { date: '2026-12-19', plan: 'A rest day in Taupō', overnight: 'Taupō', region: 'Waikato', driveKm: 0, driveMinutes: 0, chargingNote: charge('Taupō', 'No road route is planned. Public CCS chargers in Taupō can be browsed on the map.') },
  { date: '2026-12-20', plan: 'Taupō → Wellington → ferry → Picton', overnight: 'Picton', region: 'Marlborough', driveKm: 371, driveMinutes: 305, chargingNote: charge('Picton', 'Public CCS is in Picton. The evening ferry arrives late, so do not count on charging that night.'), note: 'Evening Interislander sailing at 20:30. Picton arrival is around midnight, before unloading.' },
  { date: '2026-12-21', plan: 'Picton → Punakaiki → Hokitika Gorge → Hokitika', overnight: 'Hokitika', region: 'West Coast', driveKm: 481, driveMinutes: 397, chargingNote: charge('Hokitika'), baseAdvice: 'Punakaiki and Hokitika Gorge are optional after the late ferry. Skipping both shortens the day to about 388 km and 5 h 20 min.', note: 'Allow 10–11+ hours with both walks, charging and breaks. Shorten the stops if the late ferry makes the day too long.' },
  { date: '2026-12-22', plan: 'Hokitika → Franz Josef → Fox Glacier → Haast', overnight: 'Haast', region: 'West Coast', driveKm: 278, driveMinutes: 222, chargingNote: charge('Haast', 'Haast CCS count and power are unverified in the saved map data. Check the operator before relying on a top-up.'), note: 'Allow time for glacier access roads and Lake Matheson. Do not assume charging at the overnight stop.' },
  { date: '2026-12-23', plan: 'Haast → Haast Pass → Wānaka → Queenstown → Kingston', overnight: 'Kingston', region: 'Otago', driveKm: 257, driveMinutes: 225, chargingNote: charge('Kingston', 'Kingston has little fast charging. Queenstown and Frankton are the nearby public CCS area if you drive in.'), note: 'Check SH6 over Haast Pass before leaving. Thunder Creek Falls and Blue Pools are optional; leave time for charging and the Queenstown visit.' },
  { date: '2026-12-24', plan: 'Christmas Eve in Kingston, or a Queenstown, Glenorchy or Arrowtown outing', overnight: 'Kingston', region: 'Otago', driveKm: 0, driveMinutes: 0, chargingNote: charge('Kingston', 'Choose one outing for charging options: Queenstown, Glenorchy via Queenstown, or Arrowtown via Queenstown. Fast charging is in the Queenstown area, not in Kingston.'), note: 'Choose one outing. The Queenstown return is about 93 km and 1 h 19 min. Glenorchy adds about 1 h 30 min return driving beyond Queenstown, before stops and traffic.' },
  { date: '2026-12-25', plan: 'Christmas Day in Kingston, or a Queenstown, Glenorchy or Arrowtown outing', overnight: 'Kingston', region: 'Otago', driveKm: 0, driveMinutes: 0, chargingNote: charge('Kingston', 'Choose one outing for charging options. Bring food and check holiday hours before relying on cafés.'), note: 'The Queenstown return is about 93 km and 1 h 19 min. Glenorchy adds about 1 h 30 min return driving beyond Queenstown, before stops and traffic. Bring food rather than relying on Christmas Day opening hours.' },
  { date: '2026-12-26', plan: 'Kingston → Ōmarama → Aoraki / Mount Cook → Tekapo → Geraldine', overnight: 'Geraldine', region: 'Canterbury', driveKm: 490, driveMinutes: 380, chargingNote: charge('Geraldine', 'Public CCS may be in Geraldine or the nearest highway towns. Do not assume charging at the overnight stop.'), baseAdvice: 'If the day runs late, skipping Aoraki / Mount Cook Village shortens the drive to about 379 km and 4 h 55 min via Lake Pūkaki and Tekapo.', note: 'Allow about 6 h 20 min driving before charging, meals or walks. Leave around 07:30. The Hooker Valley Track is a 3 h return walk. Check DOC alerts and weather.' },
  { date: '2026-12-27', plan: 'Geraldine → Christchurch', overnight: 'Christchurch', region: 'Canterbury', driveKm: 140, driveMinutes: 120, chargingNote: charge('Christchurch', 'Several public CCS sites are in Christchurch.') },
  { date: '2026-12-28', plan: 'Christchurch → Kaikōura → Blenheim', overnight: 'Blenheim', region: 'Marlborough', driveKm: 309, driveMinutes: 265, chargingNote: charge('Blenheim', 'Public CCS is in Blenheim. Top up before the early ferry morning if you need the range.'), baseAdvice: 'The next morning’s ferry is an early sailing. Leave Blenheim with enough time for the drive to Picton and a buffer.', note: 'Allow extra driving for the Point Kean seal colony. The Blenheim to Picton drive is about 28 km and 25 min.' },
  { date: '2026-12-29', plan: 'Blenheim → Picton ferry → Wellington, then Wellington → Taupō', overnight: 'Taupō', region: 'Waikato', driveKm: 397, driveMinutes: 329, chargingNote: charge('Taupō', 'Public CCS is in Taupō after the return drive. The ferry crossing itself is not a charging stop.'), note: 'Morning Bluebridge sailing at 07:45. Leave Blenheim early enough for the drive to Picton and a buffer. The road distance excludes the ferry.' },
  { date: '2026-12-30', plan: 'Taupō → Auckland', overnight: 'Auckland', region: 'Auckland', driveKm: 271, driveMinutes: 203, chargingNote: charge('Auckland', 'The trip ends in Auckland. Public CCS along the route is optional.') },
];

export const STAYS = [
  { town: 'Taupō', region: 'Waikato', arrival: '2026-12-18', departure: '2026-12-20', charging: 'Two nights. Public CCS chargers are in town. This guide does not assume charging where you sleep.' },
  { town: 'Picton', region: 'Marlborough', arrival: '2026-12-20', departure: '2026-12-21', charging: 'One night after the evening ferry. Public CCS is in Picton. Do not count on charging after the late arrival.' },
  { town: 'Hokitika', region: 'West Coast', arrival: '2026-12-21', departure: '2026-12-22', charging: 'One night. Public CCS is in Hokitika. Confirm the operator before relying on a particular site.' },
  { town: 'Haast', region: 'West Coast', arrival: '2026-12-22', departure: '2026-12-23', charging: 'One night. Saved map data does not confirm how many CCS plugs are in Haast or their power. Check the operator before a top-up.' },
  { town: 'Kingston', region: 'Otago', arrival: '2026-12-23', departure: '2026-12-26', charging: 'Three nights, including Christmas Eve and Christmas Day. Kingston has little fast charging. Queenstown and Frankton are the nearby public CCS area.' },
  { town: 'Geraldine', region: 'Canterbury', arrival: '2026-12-26', departure: '2026-12-27', charging: 'One night after the Mount Cook day. Public CCS may be in Geraldine or the nearest highway towns. Do not assume on-site charging.' },
  { town: 'Christchurch', region: 'Canterbury', arrival: '2026-12-27', departure: '2026-12-28', charging: 'One night. Several public CCS sites are in the city.' },
  { town: 'Blenheim', region: 'Marlborough', arrival: '2026-12-28', departure: '2026-12-29', charging: 'One night before the early ferry. Public CCS is in Blenheim. Charge before the morning sailing if you need the range.' },
  { town: 'Taupō', region: 'Waikato', arrival: '2026-12-29', departure: '2026-12-30', charging: 'One night on the way back to Auckland. Public CCS chargers are in town.' },
  { town: 'Auckland', region: 'Auckland', arrival: '2026-12-30', departure: '2026-12-30', charging: 'The trip ends in Auckland on 30 December.' },
];

export const ACTIVITIES = [
  { name: 'Wellington waterfront', dates: ['2026-12-20'], lat: -41.287, lng: 174.778, description: 'Optional waterfront stroll, 20–30 min walking if there is time before the ferry.' },
  { name: 'Pancake Rocks & Blowholes', dates: ['2026-12-21'], featured: true, lat: -42.11688, lng: 171.327, description: 'Coastal lookout loop walk, 1.1 km / 30 min walking. Paid parking; blowholes depend on tide and swell.', url: 'https://www.doc.govt.nz/parks-and-recreation/places-to-go/west-coast/places/paparoa-national-park/things-to-do/tracks/pancake-rocks-and-blowholes-walk/' },
  { name: 'Hokitika Gorge', dates: ['2026-12-21'], featured: true, lat: -42.95515, lng: 171.0159, description: 'Forest and gorge loop walk, 1.6 km / 1 h 30 min; or the first lookout, 300 m / about 8 min return. Swimming is unsafe.', url: 'https://www.doc.govt.nz/parks-and-recreation/places-to-go/west-coast/places/hokitika-gorge-scenic-reserve/things-to-do/tracks/hokitika-gorge-walk/' },
  { name: 'Franz Josef viewpoint', dates: ['2026-12-22'], lat: -43.42313, lng: 170.1692, description: 'Glacier valley viewpoint walk, 1.7 km / 30 min walking, plus the access-road drive. Check road and track closures.', url: 'https://www.doc.govt.nz/parks-and-recreation/places-to-go/west-coast/places/westland-tai-poutini-national-park/things-to-do/tracks/franz-josef-glacierka--roimata-o-hine-hukatere-walk/' },
  { name: 'Lake Matheson', dates: ['2026-12-22'], lat: -43.44891, lng: 169.9698, description: 'Lake walk: Jetty Lookout 2.4 km / 45 min, or the full loop 4.4 km / 1 h 30 min. Extra drive to the car park.', url: 'https://www.doc.govt.nz/parks-and-recreation/places-to-go/west-coast/places/westland-tai-poutini-national-park/things-to-do/tracks/lake-matheson-te-ara-kairaumati-walk/' },
  { name: 'Fox Glacier viewpoint — Te Kopikopiko o te Waka', dates: ['2026-12-22'], lat: -43.4516, lng: 169.9151, description: 'Short lookout stop, with distant views of Fox Glacier and the Southern Alps in clear weather. Continue past the Lake Matheson turn-off; the road becomes unsealed. Separate from the longer Fox Glacier South Side Walk. The pin is approximate.', url: 'https://www.glaciercountry.co.nz/gct_walks/peak-view-lookout-fox-glacier/' },
  { name: 'Thunder Creek Falls', dates: ['2026-12-23'], lat: -44.0384, lng: 169.36527, description: 'Short waterfall walk, 200 m / 5 min walking.', url: 'https://www.doc.govt.nz/parks-and-recreation/places-to-go/otago/places/mount-aspiring-national-park/things-to-do/tracks/thunder-creek-falls/' },
  { name: 'Blue Pools', dates: ['2026-12-23'], lat: -44.16004, lng: 169.27939, description: 'Forest and swing-bridge walk, 3.2 km / 1 h 30 min walking. Check conditions; never jump from bridges.', url: 'https://www.doc.govt.nz/parks-and-recreation/places-to-go/otago/places/mount-aspiring-national-park/things-to-do/tracks/blue-pools-track/' },
  { name: 'Mount Iron', dates: ['2026-12-23'], lat: -44.69324, lng: 169.16511, description: 'Hill loop walk with views, 4.5 km / 1 h 30 min walking.', url: 'https://www.doc.govt.nz/parks-and-recreation/places-to-go/otago/places/wanaka-area/things-to-do/mount-iron-track/' },
  { name: 'Wānaka crested grebes — lakefront', dates: ['2026-12-23'], lat: -44.69072, lng: 169.13281, description: 'Look for southern crested grebes / pūteketeke from the public lakefront path near Wānaka Marina. Use binoculars and keep well back from birds and nests. Sightings are not guaranteed. The pin is an approximate marina-area reference, not a nest location.', url: 'https://wanakagrebes.org.nz/grebe-project/' },
  { name: 'That Wānaka Tree', dates: ['2026-12-23'], lat: -44.69835, lng: 169.11754, description: 'Optional lakeshore photo stop on the western side of Roys Bay. Follow the lakefront path. Photograph from shore; do not climb or disturb the tree.', url: 'https://www.wanaka.co.nz/explore/that-wanaka-tree/' },
  { name: 'Queenstown Gardens', dates: ['2026-12-23', '2026-12-24', '2026-12-25'], featured: true, lat: -45.03633, lng: 168.66171, description: 'Lakeside garden loop walk, 2 km / 40 min walking.', url: 'https://www.queenstownnz.co.nz/listing/queenstown-gardens-trail/9100/' },
  { name: 'Queenstown waterfront', dates: ['2026-12-23', '2026-12-24', '2026-12-25'], lat: -45.03291, lng: 168.66007, description: 'Flexible stroll around Queenstown Bay, with lake and mountain views. Pair with Queenstown Gardens and explore on foot. The pin is near the town pier. Check holiday hours if stopping for food.', url: 'https://www.queenstownnz.co.nz/things-to-do/outdoor-activities/walking-and-hiking/' },
  { name: 'Bobs Cove', dates: ['2026-12-24', '2026-12-25'], lat: -45.06998, lng: 168.50862, description: 'Optional stop on the Queenstown–Glenorchy road, 14 km from Queenstown. Walk about 20 min one way to the cove, or 30 min one way to Picnic Point. Use the marked track and the designated car park.', url: 'https://www.doc.govt.nz/parks-and-recreation/places-to-go/otago/places/queenstown-area/things-to-do/bobs-cove-track-and-nature-walk/' },
  { name: 'Glenorchy waterfront & lagoon', dates: ['2026-12-24', '2026-12-25'], lat: -44.85162, lng: 168.38101, description: 'Scenic outing to the Glenorchy waterfront and wharf, about 45 min driving each way from Queenstown before stops. Add the lagoon boardwalk if time and conditions suit; start at the northern end of town and check DOC alerts after heavy rain. The pin is at the waterfront, not the lagoon track entrance.', url: 'https://www.doc.govt.nz/parks-and-recreation/places-to-go/otago/places/glenorchy-area/things-to-do/glenorchy-walkway/' },
  { name: 'Kingston lakeside', dates: ['2026-12-24', '2026-12-25'], lat: -45.334, lng: 168.716, description: 'Flexible lakeside stroll. The pin is a town-centre reference.' },
  { name: 'Arrowtown Chinese Settlement', dates: ['2026-12-24', '2026-12-25'], lat: -44.93819, lng: 168.82569, description: 'Alternative outing to Glenorchy: explore Arrowtown and its historic Chinese Settlement. Self-guided historic walk, 20–30 min. Allow extra driving beyond Queenstown and check holiday hours.', url: 'https://www.doc.govt.nz/parks-and-recreation/places-to-go/otago/places/arrowtown-area/things-to-do/arrowtown-chinese-settlement/' },
  { name: 'Ōmārama Clay Cliffs', dates: ['2026-12-26'], featured: true, lat: -44.4886, lng: 169.86628, description: 'Optional detour near Ōmarama. Walk and explore, about 1 h, plus extra driving. Private land and an unsealed access road: check the fee, access and suitability. The pin is approximate, not the car park.', url: 'https://www.newzealand.com/nz/feature/omarama-clay-cliffs/' },
  { name: 'Hooker Valley Track', dates: ['2026-12-26'], featured: true, lat: hookerValley.lat, lng: hookerValley.lng, description: 'White Horse Hill car park near Aoraki / Mount Cook. DOC lists 10 km / 3 h return to Hooker Lake. Check DOC alerts, weather and parking.', url: 'https://www.doc.govt.nz/hooker-valley-track' },
  { name: 'Church of the Good Shepherd', dates: ['2026-12-26'], featured: true, lat: -44.00335, lng: 170.48247, description: 'Lake Tekapo lakefront and grounds stroll, 20–30 min. Respect services and posted photography rules.', url: 'https://www.churchofthegoodshepherd.org.nz/visit' },
  { name: 'Christchurch Botanic Gardens', dates: ['2026-12-27'], lat: -43.53026, lng: 172.62056, description: 'Garden stroll, 30–60 min.', url: 'https://www.ccc.govt.nz/parks-and-gardens/christchurch-botanic-gardens/visit/botanic-gardens-opening-hours' },
  { name: 'Kaikōura seal colony — Point Kean', dates: ['2026-12-28'], lat: -42.42116, lng: 173.72374, description: 'Look for fur seals around the Point Kean car park and rocky shore. Stay at least 20 m from seals. The short viewpoint walk is about 400 m return. Allow extra driving from Kaikōura town.', url: 'https://www.doc.govt.nz/parks-and-recreation/places-to-go/marlborough/places/kaikoura-area/things-to-do/tracks/kaikoura-peninsula-walkway/' },
  { name: 'Nelson waterfront and town', dates: [], featured: true, lat: -41.2706, lng: 173.284, description: 'Optional Nelson waterfront or town walk. Not an overnight on this itinerary.' },
  { name: 'Motueka', dates: [], featured: true, lat: -41.1244, lng: 173.0102, description: 'Town near Kaiteriteri, useful for supplies. Not an overnight on this itinerary.' },
  { name: 'Abel Tasman National Park', dates: [], featured: true, lat: -40.99, lng: 173.055, description: 'Approximate park area near Anchorage, not a road entrance. Plan water-taxi pickup, tide, weather and the return. Not included in the driving route.', url: 'https://www.doc.govt.nz/parks-and-recreation/places-to-go/nelson-tasman/places/abel-tasman-national-park/' },
  { name: 'Kaiteriteri water taxis', dates: [], featured: true, lat: -41.0377, lng: 173.0194, description: 'Boat and water-taxi access to Abel Tasman beaches. Check departure, return pickup, walking time, weather and fares. Not included in this itinerary.', url: 'https://www.abeltasmanseashuttles.co.nz/' },
  { name: 'Murchison', dates: [], featured: true, lat: -41.8048, lng: 172.3281, description: 'Optional inland town stop. Not an extra night on this itinerary.' },
  { name: 'Westport', dates: [], featured: true, lat: -41.752, lng: 171.602, description: 'Optional town stop before continuing south to Punakaiki. Allow time for breaks and charging.' },
  { name: 'Kohan Japanese Restaurant', dates: [], featured: true, lat: -44.00472, lng: 170.47833, description: 'Japanese food in Lake Tekapo. Optional; check current holiday hours.', url: 'https://kohannz.com/?page_id=18' },
  { name: 'Fairlie Bakehouse', dates: [], featured: true, lat: -44.09862, lng: 170.82948, description: 'Pies in Fairlie. The bakehouse says it is closed 25 and 26 December; check current hours before planning a stop.', url: 'https://www.fairliebakehouse.co.nz/' },
  { name: 'Fergburger', dates: [], featured: true, lat: -45.03173, lng: 168.65948, description: 'Queenstown. Check holiday hours and queues.', url: 'https://www.fergburger.com/' },
];

export const FERRIES = [
  {
    date: '2026-12-20',
    route: 'Wellington → Picton',
    note: 'Planned evening Interislander sailing at 20:30. Picton arrival is around midnight. Confirm the current timetable. The crossing is not included in driving time.',
    sailings: [
      { operator: 'Interislander', ship: 'Kaitaki', depart: '20:30', arrive: '00:00', arrivalDate: '2026-12-21', checkIn: '', status: 'Planned sailing for this itinerary', fares: {} },
    ],
  },
  {
    date: '2026-12-29',
    route: 'Picton → Wellington',
    note: 'Planned morning Bluebridge sailing at 07:45. Leave Blenheim early enough for the drive to Picton. Confirm the current timetable. The crossing is not included in driving time.',
    sailings: [
      { operator: 'Bluebridge', ship: 'Livia', depart: '07:45', arrive: '11:15', arrivalDate: '2026-12-29', checkIn: '', status: 'Planned sailing for this itinerary', fares: {} },
    ],
  },
];

export const FERRY_OPERATORS = [
  { name: 'Bluebridge', url: 'https://www.bluebridge.co.nz/', checkInUrl: 'https://www.bluebridge.co.nz/check-in', checkIn: '' },
  { name: 'Interislander', url: 'https://www.interislander.co.nz/', checkInUrl: 'https://www.interislander.co.nz/', checkIn: '' },
];

export const FERRY_GUIDANCE = 'Ferry times are a planning snapshot, not a live timetable. Check the operator before travel, including vehicle rules for electric cars. The crossing is not modelled as driving or charging.';

export const RETURN_UPGRADES = [];

export const ACCOMMODATION = [];
export const ACCOMMODATION_LEADS = [];
export const ACCOMMODATION_PROPERTIES = {};
export const ACCOMMODATION_PHOTOS = {};
export const ACCOMMODATION_BANDS = {};

export function googleMapsUrl(place, { directions = false } = {}) {
  const query = `${place.lat},${place.lng}`;
  return directions
    ? `https://www.google.com/maps/dir/?api=1&destination=${query}`
    : `https://www.google.com/maps/search/?api=1&query=${query}`;
}

export function isAvailableAccommodation() {
  return false;
}

export function availableAccommodationOptions() {
  return [];
}

export function accommodationMapProperties() {
  return [];
}

export function accommodationListings() {
  return [];
}

export function accommodationMapPrice() {
  return { camping: false, nightly: 0 };
}

export function accommodationBand() {
  return '';
}

export function accommodationNeedsApproval() {
  return false;
}

export function accommodationSelectionPrompts() {
  return [];
}

export function compareAccommodation() {
  return 0;
}

export function preferredEnsuites() {
  return {};
}
