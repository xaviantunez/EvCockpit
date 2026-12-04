/* EV Cockpit V22 · buscador direccional gratuito con OpenStreetMap + Overpass.
 * OSM aporta ubicaciones y características, NO ocupación en tiempo real.
 * Nunca anuncia una estación como libre si la fuente no publica ese dato.
 */
(() => {
  'use strict';

  const STORE = { mode: 'ev_charger_mode', threshold: 'ev_charger_threshold' };
  const DEFAULTS = { mode: 'off', threshold: 20 };
  const OVERPASS_ENDPOINTS = [
    'https://overpass.private.coffee/api/interpreter',
    'https://overpass-api.de/api/interpreter'
  ];
  const SEARCH_RADIUS_METERS = 20000;
  const MIN_SEARCH_INTERVAL_MS = 90000;
  const MIN_MOVEMENT_METERS = 750;
  const state = {
    ...DEFAULTS,
    point: null,
    heading: null,
    speed: 0,
    lastSearchAt: 0,
    lastSearchPoint: null,
    lastSearchHeading: null,
    pending: false,
    requestId: 0,
    selected: null
  };

  const el = id => document.getElementById(id);
  const loadSettings = () => {
    const mode = localStorage.getItem(STORE.mode);
    state.mode = ['always', 'low', 'off'].includes(mode) ? mode : DEFAULTS.mode;
    const threshold = Number(localStorage.getItem(STORE.threshold));
    state.threshold = Number.isFinite(threshold) && threshold >= 10 && threshold <= 60
      ? threshold : DEFAULTS.threshold;
  };

  function distanceMeters(a, b) {
    const rad = Math.PI / 180;
    const dLat = (b.lat - a.lat) * rad;
    const dLon = (b.lon - a.lon) * rad;
    const x = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLon / 2) ** 2;
    return 6371000 * 2 * Math.atan2(Math.sqrt(x), Math.sqrt(1 - x));
  }

  function bearingTo(a, b) {
    const rad = Math.PI / 180;
    const y = Math.sin((b.lon - a.lon) * rad) * Math.cos(b.lat * rad);
    const x = Math.cos(a.lat * rad) * Math.sin(b.lat * rad) -
      Math.sin(a.lat * rad) * Math.cos(b.lat * rad) * Math.cos((b.lon - a.lon) * rad);
    return (Math.atan2(y, x) * 180 / Math.PI + 360) % 360;
  }

  function angleDifference(a, b) { return Math.abs((a - b + 540) % 360 - 180); }

  function getBatterySoc() {
    const text = el('obdSoc')?.textContent || '';
    const match = text.match(/(?:^|\s)(\d{1,3}(?:[.,]\d+)?)\s*%/);
    if (!match) return null;
    const value = Number(match[1].replace(',', '.'));
    return Number.isFinite(value) && value >= 0 && value <= 100 ? value : null;
  }

  function modeIsActive() {
    if (state.mode === 'always') return true;
    if (state.mode === 'low') {
      const soc = getBatterySoc();
      return soc !== null && soc <= state.threshold;
    }
    return false;
  }

  function showBanner(title, detail, station = null) {
    const strip = el('chargerStrip');
    if (!strip) return;
    strip.classList.add('visible');
    el('chargerTitle').textContent = title;
    el('chargerDetail').textContent = detail;
    const open = el('chargerOpen');
    if (station?.position) {
      open.hidden = false;
      open.onclick = () => window.open(`https://www.google.com/maps/search/?api=1&query=${station.position.lat},${station.position.lon}`, '_blank', 'noopener');
    } else {
      open.hidden = true;
      open.onclick = null;
    }
  }

  function hideBanner() {
    el('chargerStrip')?.classList.remove('visible');
    state.selected = null;
  }

  function settingsOpen() {
    const overlay = el('settingsOverlay');
    if (!overlay) return;
    overlay.classList.add('visible');
    overlay.querySelectorAll('input[name="chargerMode"]').forEach(input => { input.checked = input.value === state.mode; });
    el('chargerThreshold').value = String(state.threshold);
    el('chargerThreshold').disabled = state.mode !== 'low';
    el('chargerThresholdValue').textContent = `${state.threshold}%`;
  }

  function settingsClose() { el('settingsOverlay')?.classList.remove('visible'); }

  function saveSettings() {
    const selected = el('settingsOverlay')?.querySelector('input[name="chargerMode"]:checked');
    state.mode = selected?.value || 'off';
    state.threshold = Number(el('chargerThreshold')?.value || DEFAULTS.threshold);
    localStorage.setItem(STORE.mode, state.mode);
    localStorage.setItem(STORE.threshold, String(state.threshold));
    settingsClose();
    state.lastSearchAt = 0;
    state.lastSearchPoint = null;
    if (state.mode === 'off') hideBanner();
    else evaluateSearch(true);
  }

  async function fetchOverpass(endpoint, query) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 22000);
    try {
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8' },
        body: `data=${encodeURIComponent(query)}`,
        signal: controller.signal,
        cache: 'no-store'
      });
      if (!response.ok) throw new Error(`Overpass HTTP ${response.status}`);
      return await response.json();
    } finally { clearTimeout(timeout); }
  }

  async function searchStations(point) {
    const lat = point.lat.toFixed(5);
    const lon = point.lon.toFixed(5);
    const radius = SEARCH_RADIUS_METERS;
    const query = `[out:json][timeout:20];(node["amenity"="charging_station"](around:${radius},${lat},${lon});way["amenity"="charging_station"](around:${radius},${lat},${lon});relation["amenity"="charging_station"](around:${radius},${lat},${lon}););out center tags;`;
    let lastError;
    for (const endpoint of OVERPASS_ENDPOINTS) {
      try {
        const data = await fetchOverpass(endpoint, query);
        return Array.isArray(data.elements) ? data.elements : [];
      } catch (error) { lastError = error; }
    }
    throw lastError || new Error('No hay servidores Overpass disponibles');
  }

  function elementPosition(element) {
    if (Number.isFinite(element.lat) && Number.isFinite(element.lon)) return { lat: element.lat, lon: element.lon };
    if (element.center && Number.isFinite(element.center.lat) && Number.isFinite(element.center.lon)) {
      return { lat: element.center.lat, lon: element.center.lon };
    }
    return null;
  }

  function isExplicitlyOutOfService(tags) {
    const status = String(tags.operational_status || tags.status || '').toLowerCase();
    return /broken|closed|out.of.service|disused|planned|construction/.test(status) || tags.disused === 'yes' || tags.abandoned === 'yes';
  }

  function parsePower(tags) {
    const values = [];
    for (const [key, value] of Object.entries(tags)) {
      if (!/(output|max_power|charging_station:output)$/i.test(key)) continue;
      const match = String(value).match(/(\d+(?:[.,]\d+)?)\s*(?:kw)?/i);
      if (match) {
        const n = Number(match[1].replace(',', '.'));
        if (Number.isFinite(n) && n > 0 && n <= 1000) values.push(n);
      }
    }
    return values.length ? Math.max(...values) : null;
  }

  function parseConnectors(tags) {
    const labels = [];
    const connectorNames = {
      ccs: 'CCS', ccs2: 'CCS2', type2: 'Tipo 2', type2_combo: 'CCS', chademo: 'CHAdeMO',
      tesla_supercharger: 'Tesla Supercharger', tesla_destination: 'Tesla', type1: 'Tipo 1',
      schuko: 'Schuko', pantograph: 'Pantógrafo'
    };
    for (const [key, value] of Object.entries(tags)) {
      const match = key.match(/^socket:([^:]+)$/);
      if (!match || !value || /^(no|0|false)$/i.test(String(value))) continue;
      const name = connectorNames[match[1].toLowerCase()] || match[1].replace(/_/g, ' ');
      if (!labels.includes(name)) labels.push(name);
    }
    return labels;
  }

  function forwardCandidates(elements, point, heading) {
    return elements.map(element => {
      const tags = element.tags || {};
      const position = elementPosition(element);
      if (!position || isExplicitlyOutOfService(tags)) return null;
      const distance = distanceMeters(point, position);
      if (distance < 120 || distance > SEARCH_RADIUS_METERS) return null;
      const bearing = bearingTo(point, position);
      const difference = angleDifference(heading, bearing);
      if (difference > 65) return null;
      const projection = distance * Math.cos(difference * Math.PI / 180);
      if (projection <= 0) return null;
      return { element, tags, position, distance, bearing, projection };
    }).filter(Boolean).sort((a, b) => a.projection - b.projection);
  }

  function describeStation(candidate) {
    const { tags, position, distance } = candidate;
    const name = tags.name || tags.operator || tags.network || 'Punto de recarga';
    const connectors = parseConnectors(tags);
    const power = parsePower(tags);
    const capacity = Number(tags.capacity);
    const address = [tags['addr:street'], tags['addr:housenumber'], tags['addr:city']].filter(Boolean).join(' ');
    const distanceText = distance >= 1000 ? `${(distance / 1000).toFixed(1)} km` : `${Math.round(distance)} m`;
    const parts = [name, `${distanceText} en línea recta`];
    if (connectors.length) parts.push(connectors.slice(0, 3).join('/'));
    if (power) parts.push(`hasta ${Math.round(power)} kW`);
    if (Number.isFinite(capacity) && capacity > 0) parts.push(`${capacity} plaza(s)`);
    if (tags.access === 'private') parts.push('acceso privado');
    else if (tags.access === 'customers') parts.push('solo clientes');
    if (address) parts.push(address);
    parts.push('ocupación no publicada');
    return { name, detail: parts.join(' · '), position, tags };
  }

  async function performSearch() {
    if (state.pending || !state.point || state.heading === null || navigator.onLine === false) return;
    state.pending = true;
    const requestId = ++state.requestId;
    const point = { lat: state.point.lat, lon: state.point.lon };
    const heading = state.heading;
    try {
      const elements = await searchStations(point);
      if (requestId !== state.requestId || !modeIsActive()) return;
      const candidates = forwardCandidates(elements, point, heading);
      if (!candidates.length) {
        showBanner('⚡ SIN PUNTOS POR DELANTE', 'No se han encontrado estaciones de recarga en los próximos 20 km y dentro del sentido de marcha.');
        return;
      }
      const station = describeStation(candidates[0]);
      state.selected = { ...candidates[0], ...station };
      showBanner('⚡ PUNTO DE RECARGA POR DELANTE', station.detail, station);
    } catch (error) {
      console.warn('Buscador gratuito de cargadores:', error);
      showBanner('⚡ BUSCADOR DE CARGADORES', error?.name === 'AbortError'
        ? 'La consulta gratuita de OpenStreetMap ha agotado el tiempo de espera.'
        : 'No se ha podido consultar Overpass. Se volverá a intentar más adelante.');
    } finally {
      state.pending = false;
      state.lastSearchAt = Date.now();
      state.lastSearchPoint = point;
      state.lastSearchHeading = heading;
    }
  }

  function evaluateSearch(force = false) {
    if (state.mode === 'off') { hideBanner(); return; }
    if (state.mode === 'low' && getBatterySoc() === null) {
      showBanner('⚡ BÚSQUEDA CON BATERÍA BAJA', 'Esperando un porcentaje SOC válido del OBD; la escala de lectura actual aún no está validada.');
      return;
    }
    if (!modeIsActive()) { hideBanner(); return; }
    if (!state.point || state.heading === null) {
      showBanner('⚡ BUSCADOR DIRECCIONAL', 'Esperando GPS y un sentido de marcha fiable…');
      return;
    }
    const moved = state.lastSearchPoint ? distanceMeters(state.lastSearchPoint, state.point) : Infinity;
    const turned = state.lastSearchHeading === null ? Infinity : angleDifference(state.lastSearchHeading, state.heading);
    if (!force && Date.now() - state.lastSearchAt < MIN_SEARCH_INTERVAL_MS && moved < MIN_MOVEMENT_METERS && turned < 35) return;
    performSearch();
  }

  function updatePosition(point, heading, speed) {
    state.point = point ? { lat: point.lat, lon: point.lon } : null;
    state.heading = Number.isFinite(heading) ? heading : null;
    state.speed = Number.isFinite(speed) ? speed : 0;
    evaluateSearch(false);
  }

  function init() {
    loadSettings();
    el('settingsBtn')?.addEventListener('click', settingsOpen);
    el('settingsClose')?.addEventListener('click', settingsClose);
    el('settingsSave')?.addEventListener('click', saveSettings);
    el('settingsOverlay')?.addEventListener('click', event => { if (event.target === el('settingsOverlay')) settingsClose(); });
    el('chargerThreshold')?.addEventListener('input', event => { el('chargerThresholdValue').textContent = `${event.target.value}%`; });
    el('settingsOverlay')?.querySelectorAll('input[name="chargerMode"]').forEach(input => {
      input.addEventListener('change', () => { el('chargerThreshold').disabled = input.value !== 'low'; });
    });
    el('chargerThreshold').disabled = state.mode !== 'low';
    el('settingsOverlay')?.querySelectorAll('input[name="chargerMode"]').forEach(input => { input.checked = input.value === state.mode; });
    el('chargerThreshold').value = String(state.threshold);
    el('chargerThresholdValue').textContent = `${state.threshold}%`;
    el('settingsBtn')?.setAttribute('title', 'Configuración del cockpit');
    // Reevaluar SOC periódicamente, ya que el OBD actualiza el dato de batería de forma asíncrona.
    setInterval(() => evaluateSearch(false), 5000);
  }

  window.EVCharger = { updatePosition, openSettings: settingsOpen };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, { once: true });
  else init();
})();
