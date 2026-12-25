const MOBILE_QUERY = '(max-width: 800px)';
const SHEET_STATES = ['collapsed', 'half', 'expanded'];

const mobileQuery = window.matchMedia(MOBILE_QUERY);

export function isMobileMapLayout() {
  return mobileQuery.matches;
}

export function popupLayoutOptions(defaults = {}) {
  if (!isMobileMapLayout()) return defaults;
  const width = Math.max(200, Math.min(320, window.innerWidth - 36));
  return {
    autoPan: false,
    keepInView: false,
    ...defaults,
    maxWidth: width,
    minWidth: Math.min(defaults.minWidth ?? 180, width),
  };
}

export function mobileFitOptions(extra = {}) {
  if (!isMobileMapLayout()) {
    return { padding: extra.padding ?? [40, 40], ...extra };
  }
  const sheet = document.querySelector('#sidebar');
  const sheetHeight = sheet ? Math.round(sheet.getBoundingClientRect().height) : 120;
  const { padding, ...rest } = extra;
  const base = Array.isArray(padding) ? padding[0] : 28;
  return {
    paddingTopLeft: [base, 64],
    paddingBottomRight: [base, sheetHeight + 28],
    ...rest,
  };
}

function sheetHeights() {
  const workspace = document.querySelector('.map-workspace');
  const available = workspace?.getBoundingClientRect().height || window.innerHeight;
  const collapsed = Math.min(124, Math.max(108, Math.round(available * 0.16)));
  const half = Math.round(Math.min(available * 0.52, available - 140));
  const expanded = Math.round(available - 12);
  return { collapsed, half, expanded };
}

function nearestSheetState(height) {
  const sizes = sheetHeights();
  return SHEET_STATES.reduce((best, state) =>
    Math.abs(sizes[state] - height) < Math.abs(sizes[best] - height) ? state : best,
  );
}

export function initMobileMapUi({ map }) {
  const page = document.body;
  const sidebar = document.querySelector('#sidebar');
  const handle = document.querySelector('#sheet-handle');
  const placeCard = document.querySelector('#place-card');
  const placeCardBody = document.querySelector('#place-card-body');
  const placeCardClose = document.querySelector('#place-card-close');
  const legend = document.querySelector('#legend');
  const legendToggle = document.querySelector('#legend-toggle');
  const layersBtn = document.querySelector('#map-layers-btn');
  const fitBtn = document.querySelector('#map-fit-btn');
  const keyBtn = document.querySelector('#map-key-btn');
  if (!sidebar || !handle || !placeCard) return { refresh: () => map.invalidateSize() };

  let sheetState = 'collapsed';
  let drag = null;
  let suppressHandleClick = false;

  const setSheetOffset = () => {
    const height = isMobileMapLayout() ? Math.round(sidebar.getBoundingClientRect().height) : 0;
    page.style.setProperty('--sheet-offset', `${height}px`);
  };

  const applySheetState = (next, { silent } = {}) => {
    sheetState = SHEET_STATES.includes(next) ? next : 'collapsed';
    page.dataset.sheet = isMobileMapLayout() ? sheetState : '';
    handle.setAttribute('aria-expanded', sheetState === 'collapsed' ? 'false' : 'true');
    handle.querySelector('.sheet-handle-label').textContent =
      sheetState === 'collapsed' ? 'Show trip details' : sheetState === 'half' ? 'More trip details' : 'Hide trip details';
    if (isMobileMapLayout()) {
      sidebar.style.height = `${sheetHeights()[sheetState]}px`;
    } else {
      sidebar.style.height = '';
    }
    setSheetOffset();
    if (!silent) map.invalidateSize();
  };

  const syncLayout = () => {
    const mobile = isMobileMapLayout();
    page.classList.toggle('is-mobile-map', mobile);
    if (!mobile) {
      page.dataset.sheet = '';
      sidebar.style.height = '';
      legend?.classList.remove('is-open');
      legendToggle?.setAttribute('aria-expanded', 'true');
      hidePlaceCard();
    } else if (!page.dataset.sheet) {
      applySheetState('collapsed', { silent: true });
    } else {
      applySheetState(sheetState, { silent: true });
    }
    setSheetOffset();
    requestAnimationFrame(() => map.invalidateSize());
  };

  const showPlaceCard = (html) => {
    if (!html) return;
    placeCardBody.innerHTML = html;
    placeCard.hidden = false;
    legend?.classList.remove('is-open');
    legendToggle?.setAttribute('aria-expanded', 'false');
    keyBtn?.setAttribute('aria-pressed', 'false');
    applySheetState('collapsed');
  };

  const hidePlaceCard = () => {
    placeCard.hidden = true;
    placeCardBody.innerHTML = '';
  };

  handle.addEventListener('click', (event) => {
    if (suppressHandleClick) {
      suppressHandleClick = false;
      event.preventDefault();
      return;
    }
    if (!isMobileMapLayout()) return;
    const order = { collapsed: 'half', half: 'expanded', expanded: 'collapsed' };
    applySheetState(order[sheetState]);
  });

  handle.addEventListener('pointerdown', (event) => {
    if (!isMobileMapLayout() || event.button) return;
    drag = {
      pointerId: event.pointerId,
      startY: event.clientY,
      startHeight: sidebar.getBoundingClientRect().height,
      moved: false,
    };
    handle.setPointerCapture(event.pointerId);
    sidebar.classList.add('is-dragging');
  });

  handle.addEventListener('pointermove', (event) => {
    if (!drag || event.pointerId !== drag.pointerId) return;
    const delta = drag.startY - event.clientY;
    if (Math.abs(delta) > 6) drag.moved = true;
    const sizes = sheetHeights();
    const next = Math.min(sizes.expanded, Math.max(sizes.collapsed, drag.startHeight + delta));
    sidebar.style.height = `${Math.round(next)}px`;
    setSheetOffset();
  });

  const endDrag = (event) => {
    if (!drag || event.pointerId !== drag.pointerId) return;
    sidebar.classList.remove('is-dragging');
    if (drag.moved) {
      suppressHandleClick = true;
      applySheetState(nearestSheetState(sidebar.getBoundingClientRect().height));
    }
    drag = null;
  };
  handle.addEventListener('pointerup', endDrag);
  handle.addEventListener('pointercancel', endDrag);

  document.querySelectorAll('.tab').forEach((tab) => {
    tab.addEventListener('click', () => {
      if (isMobileMapLayout() && sheetState === 'collapsed') applySheetState('half');
    });
  });

  const collapseAfterFocus = (event) => {
    if (!isMobileMapLayout()) return;
    if (event.target.closest('a, button, input, select, summary, label')) {
      if (event.target.closest('#route-days, #featured-activities, #charger-list, #stops, .itinerary')) {
        applySheetState('collapsed');
      }
    } else if (event.target.closest('#route-days, #featured-activities, #charger-list, #stops, .itinerary')) {
      applySheetState('collapsed');
    }
  };
  sidebar.addEventListener('click', collapseAfterFocus);

  layersBtn?.addEventListener('click', () => {
    applySheetState('half');
    document.querySelector('.map-filters')?.scrollIntoView({ block: 'start' });
  });
  fitBtn?.addEventListener('click', () => {
    document.querySelector('#fit-journey')?.click();
    applySheetState('collapsed');
  });
  const toggleLegend = () => {
    const open = !legend.classList.contains('is-open');
    legend.classList.toggle('is-open', open);
    legendToggle?.setAttribute('aria-expanded', String(open));
    keyBtn?.setAttribute('aria-pressed', String(open));
    if (open) {
      map.closePopup();
      hidePlaceCard();
    }
  };
  legendToggle?.addEventListener('click', toggleLegend);
  keyBtn?.addEventListener('click', toggleLegend);

  placeCardClose?.addEventListener('click', () => {
    map.closePopup();
    hidePlaceCard();
  });

  map.on('popupopen', (event) => {
    if (!isMobileMapLayout()) return;
    const html = event.popup.getElement()?.querySelector('.leaflet-popup-content')?.innerHTML;
    showPlaceCard(html);
  });
  map.on('popupclose', () => {
    if (isMobileMapLayout()) hidePlaceCard();
  });

  window.addEventListener('resize', () => {
    applySheetState(isMobileMapLayout() ? sheetState : 'collapsed', { silent: true });
    map.invalidateSize();
  });
  mobileQuery.addEventListener('change', syncLayout);

  applySheetState('collapsed', { silent: true });
  syncLayout();

  return {
    refresh: () => {
      setSheetOffset();
      map.invalidateSize();
    },
    collapse: () => applySheetState('collapsed'),
  };
}
