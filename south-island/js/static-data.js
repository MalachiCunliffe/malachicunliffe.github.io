export function roadKey(points) {
  return points.map((point) => `${Number(point.lng).toFixed(5)},${Number(point.lat).toFixed(5)}`).join(';');
}

let chargersPromise;
export function loadChargersData() {
  chargersPromise ??= fetch(new URL('../data/chargers.json', import.meta.url)).then(async (response) => {
    if (!response.ok) throw new Error(`Could not load charger data (${response.status}).`);
    return response.json();
  });
  return chargersPromise;
}

let routeIndexPromise;
export function loadRouteIndex() {
  routeIndexPromise ??= fetch(new URL('../data/routes/index.json', import.meta.url)).then(async (response) => {
    if (!response.ok) throw new Error(`Could not load precomputed roads (${response.status}).`);
    return response.json();
  });
  return routeIndexPromise;
}

export async function loadRoadGeometry(points) {
  const index = await loadRouteIndex();
  const key = roadKey(points);
  const geometry = index.roads?.[key];
  if (!Array.isArray(geometry) || geometry.length < 2) {
    throw new Error('This road section is not included in the precomputed static guide.');
  }
  return { geometry };
}
