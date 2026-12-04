/* EV Cockpit V21 · búsqueda direccional de cargadores con disponibilidad dinámica TomTom.
 * Solo muestra una estación como libre cuando el servicio de disponibilidad devuelve
 * al menos un punto disponible. Estados desconocidos/fuera de servicio no se anuncian.
 */
(() => {
  'use strict';

  const STORE = {
    mode: 'ev_charger_mode',
    threshold: 'ev_charger_threshold',
    apiKey: 'ev_charger_tomtom_key'
  };
  const DEFAULTS = { mode: 'off', threshold: 20, apiKey: '' };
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
    state.mode = ['always', 'low', 'off'].includes(localStorage.getItem(STORE.mode))
      ? localStorage.getItem(STORE.mode) : DEFAULTS.mode;
    const threshold = Number(localStorage.getItem(STORE.threshold));
    state.threshold = Number.isFinite(threshold) && threshold >= 10 && threshold <= 60 ? threshold : DEFAULTS.threshold;
    state.apiKey = localStorage.getItem(STORE.apiKey) || '';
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

  function angleDifference(a, b) {
    return Math.abs((a - b + 540) % 360 - 180);
  }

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
    el('tomtomApiKey').value = state.apiKey;
  }

  function settingsClose() { el('settingsOverlay')?.classList.remove('visible'); }

  function saveSettings() {
    const selected = el('settingsOverlay')?.querySelector('input[name="chargerMode"]:checked');
    state.mode = selected?.value || 'off';
    state.threshold = Number(el('chargerThreshold')?.value || DEFAULTS.threshold);
    state.apiKey = (el('tomtomApiKey')?.value || '').trim();
    localStorage.setItem(STORE.mode, state.mode);
    localStorage.setItem(STORE.threshold, String(state.threshold));
    if (state.apiKey) localStorage.setItem(STORE.apiKey, state.apiKey);
    else localStorage.removeItem(STORE.apiKey);
    settingsClose();
    state.lastSearchAt = 0;
    if (state.mode === 'off') hideBanner();
    else evaluateSearch(true);
  }

  async function fetchJson(url, timeoutMs = 12000) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await fetch(url, { signal: controller.signal, cache: 'no-store' });
      if (!response.ok) throw new Error(`Servicio de cargadores HTTP ${response.status}`);
      return await response.json();
    } finally { clearTimeout(timeout); }
  }

  async function searchStations(point) {
    const params = new URLSearchParams({
      key: state.apiKey,
      lat: String(point.lat),
      lon: String(point.lon),
      radius: '20000',
      categorySet: '7309',
      limit: '50',
      view: 'Unified'
    });
    const data = await fetchJson(`https://api.tomtom.com/search/2/nearbySearch/.json?${params}`);
    return Array.isArray(data.results) ? data.results : [];
  }

  function forwardCandidates(results, point, heading) {
    return results.map(result => {
      const pos = result.position;
      if (!pos || !Number.isFinite(pos.lat) || !Number.isFinite(pos.lon)) return null;
      const stationPoint = { lat: pos.lat, lon: pos.lon };
      const distance = distanceMeters(point, stationPoint);
      if (distance < 120 || distance > 20000) return null;
      const bearing = bearingTo(point, stationPoint);
      const difference = angleDifference(heading, bearing);
      if (difference > 65) return null;
      const projection = distance * Math.cos(difference * Math.PI / 180);
      if (projection <= 0) return null;
      const availabilityId = result.dataSources?.chargingAvailability?.id;
      if (!availabilityId) return null;
      return { result, position: stationPoint, distance, bearing, projection, availabilityId };
    }).filter(Boolean).sort((a, b) => a.projection - b.projection).slice(0, 12);
  }

  async function getAvailability(candidate) {
    const params = new URLSearchParams({ key: state.apiKey, chargingAvailability: candidate.availabilityId });
    const data = await fetchJson(`https://api.tomtom.com/search/2/chargingAvailability.json?${params}`, 9000);
    const connectors = Array.isArray(data.connectors) ? data.connectors : [];
    let available = 0;
    let total = 0;
    let maxPower = 0;
    for (const connector of connectors) {
      const current = connector.availability?.current || {};
      available += Number(current.available) || 0;
      total += Number(connector.total) || 0;
      for (const level of connector.availability?.perPowerLevel || []) {
        if ((Number(level.available) || 0) > 0) maxPower = Math.max(maxPower, Number(level.powerKW) || 0);
      }
    }
    return { available, total, maxPower, known: connectors.length > 0 };
  }

  async function performSearch() {
    if (state.pending || !state.point || state.heading === null || !state.apiKey || navigator.onLine === false) return;
    state.pending = true;
    const requestId = ++state.requestId;
    const point = { lat: state.point.lat, lon: state.point.lon };
    const heading = state.heading;
    try {
      const results = await searchStations(point);
      if (requestId !== state.requestId || !modeIsActive()) return;
      const candidates = forwardCandidates(results, point, heading);
      if (!candidates.length) {
        showBanner('⚡ SIN CARGADORES LIBRES CONFIRMADOS', 'No se han encontrado puntos con disponibilidad verificable por delante.');
        return;
      }
      // Consultar disponibilidad solo para los candidatos más cercanos en el cono de marcha.
      const checks = await Promise.all(candidates.slice(0, 8).map(async candidate => {
        try { return { candidate, availability: await getAvailability(candidate) }; }
        catch (_) { return { candidate, availability: null }; }
      }));
      if (requestId !== state.requestId || !modeIsActive()) return;
      const free = checks.filter(item => item.availability?.known && item.availability.available > 0)
        .sort((a, b) => a.candidate.projection - b.candidate.projection);
      if (!free.length) {
        showBanner('⚡ SIN CARGADORES LIBRES CONFIRMADOS', 'Los puntos por delante están ocupados o su disponibilidad no se puede confirmar.');
        return;
      }
      const { candidate, availability } = free[0];
      const poi = candidate.result.poi || {};
      const name = poi.name || candidate.result.address?.freeformAddress || 'Punto de recarga';
      const power = availability.maxPower > 0 ? ` · hasta ${Math.round(availability.maxPower)} kW` : '';
      const distance = candidate.distance >= 1000 ? `${(candidate.distance / 1000).toFixed(1)} km` : `${Math.round(candidate.distance)} m`;
      const address = candidate.result.address?.freeformAddress || '';
      const detail = `${name} · ${distance} · ${availability.available} libre(s)${power}${address ? ` · ${address}` : ''}`;
      state.selected = { ...candidate, name, availability };
      showBanner('⚡ CARGADOR LIBRE POR DELANTE', detail, candidate);
    } catch (error) {
      console.warn('Buscador de cargadores:', error);
      showBanner('⚡ BUSCADOR DE CARGADORES', error?.name === 'AbortError' ? 'Tiempo de espera agotado al consultar disponibilidad.' : 'No se ha podido consultar el servicio. Revisa la clave API y la conexión.');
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
    if (!state.apiKey) {
      showBanner('⚡ CONFIGURA LA CLAVE DE CARGADORES', 'Abre ⚙ Configuración e introduce una clave TomTom con acceso a disponibilidad dinámica.');
      return;
    }
    if (!state.point || state.heading === null) {
      showBanner('⚡ BUSCANDO CARGADORES', 'Esperando GPS y un sentido de marcha fiable…');
      return;
    }
    const moved = state.lastSearchPoint ? distanceMeters(state.lastSearchPoint, state.point) : Infinity;
    const turned = state.lastSearchHeading === null ? Infinity : angleDifference(state.lastSearchHeading, state.heading);
    if (!force && Date.now() - state.lastSearchAt < 60000 && moved < 500 && turned < 25) return;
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
