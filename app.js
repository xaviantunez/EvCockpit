let distMeters = parseFloat(localStorage.getItem('pwa_dist') || '0');
let tripSeconds = parseInt(localStorage.getItem('pwa_sec') || '0', 10);
let lastPos = null;
let currentHeading = null;
let currentSpeedKmh = 0;
let currentLimit = null;
let voiceEnabled = localStorage.getItem('ev_voice_enabled') !== 'false';

// Preferencias de presentación del cockpit.
const UPCOMING_SIGNS_KEY = 'ev_upcoming_signs_count';
const ORIENTATION_MODE_KEY = 'ev_orientation_mode';
let upcomingSignsCount = (() => {
  const saved = Number.parseInt(localStorage.getItem(UPCOMING_SIGNS_KEY) ?? '2', 10);
  return Number.isInteger(saved) ? Math.max(0, Math.min(2, saved)) : 2;
})();
let orientationMode = localStorage.getItem(ORIENTATION_MODE_KEY) === 'free' ? 'free' : 'landscape';

function applyUpcomingSignsPreference() {
  const title = document.querySelector('.upcoming-title');
  const box = document.getElementById('upcomingBox');
  if (title) title.hidden = upcomingSignsCount === 0;
  if (box) {
    box.hidden = upcomingSignsCount === 0;
    if (upcomingSignsCount === 0) box.replaceChildren();
  }
}

async function applyOrientationPreference({ fromGesture = false } = {}) {
  const status = document.getElementById('orientationStatus');
  const orientation = screen.orientation;
  if (orientationMode === 'free') {
    try {
      if (orientation && typeof orientation.unlock === 'function') orientation.unlock();
      if (status) status.textContent = 'Orientación libre: EV Cockpit seguirá la posición elegida por el dispositivo.';
    } catch (_) {
      if (status) status.textContent = 'El navegador no permite liberar el bloqueo de orientación; gira el dispositivo manualmente.';
    }
    return;
  }
  if (!orientation || typeof orientation.lock !== 'function') {
    if (status) status.textContent = 'Este navegador no permite bloquear la orientación desde la página. Gira el dispositivo a apaisado; la preferencia queda guardada.';
    return;
  }
  try {
    await orientation.lock('landscape');
    if (status) status.textContent = 'Orientación apaisada activada.';
  } catch (_) {
    if (status) status.textContent = fromGesture
      ? 'El sistema no ha permitido bloquear la orientación. En iPhone, desactiva el bloqueo de rotación y gira el dispositivo a apaisado.'
      : 'Se aplicará apaisado cuando el navegador lo permita; algunos navegadores exigen una interacción o una PWA instalada.';
  }
}

function initDisplayPreferences() {
  const countSelect = document.getElementById('upcomingSignsCount');
  const orientationSelect = document.getElementById('orientationMode');
  if (countSelect) {
    countSelect.value = String(upcomingSignsCount);
    countSelect.addEventListener('change', () => {
      const value = Number.parseInt(countSelect.value, 10);
      upcomingSignsCount = Number.isInteger(value) ? Math.max(0, Math.min(2, value)) : 2;
      localStorage.setItem(UPCOMING_SIGNS_KEY, String(upcomingSignsCount));
      applyUpcomingSignsPreference();
      evaluateRoad(latestFix);
    });
  }
  if (orientationSelect) {
    orientationSelect.value = orientationMode;
    orientationSelect.addEventListener('change', async () => {
      orientationMode = orientationSelect.value === 'free' ? 'free' : 'landscape';
      localStorage.setItem(ORIENTATION_MODE_KEY, orientationMode);
      await applyOrientationPreference({ fromGesture: true });
    });
  }
  applyUpcomingSignsPreference();
  applyOrientationPreference();
}

// Bloqueo apaisado por defecto; algunos navegadores requieren reintento tras gesto.
initDisplayPreferences();
document.addEventListener('pointerdown', () => {
  if (orientationMode === 'landscape') applyOrientationPreference({ fromGesture: true });
}, { once: true });
document.addEventListener('fullscreenchange', () => {
  if (orientationMode === 'landscape' && document.fullscreenElement) applyOrientationPreference({ fromGesture: true });
});
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && orientationMode === 'landscape') applyOrientationPreference();
});


let latestFix = null;
let headingFix = null;
let mapCenter = null;
let roadData = null;
let mapLoading = false;
let retryMapAt = 0;
let mapFailures = 0;
let retryMapTimer = null;
let previousWay = null;
let previousDirection = null;
let gpsExpiry = null;
let mapRequestPoint = null;

// Geocodificación inversa: identifica el nombre de la calle incluso estando parado.
// Es independiente del matching OSM, que sigue siendo la única fuente para límites y señales.
let reverseGeocodeName = null;
let reverseGeocodeAddress = null;
let reverseGeocodeAddressParts = null;
let reverseGeocodePoint = null;
let reverseGeocodeLastRequestAt = 0;
let reverseGeocodePending = false;
let reverseGeocodeController = null;
let reverseGeocodeRetryTimer = null;

// Control anti-repetición de voz
let lastSpeedAlertTime = null;
const announcedEvents = new Set();

// Mantener la pantalla encendida mientras EV Cockpit esté visible.
// Screen Wake Lock funciona en navegadores compatibles (iOS/iPadOS 16.4+
// y Android moderno). El sistema puede liberarlo al ocultar la PWA o ahorrar batería.
let screenWakeLock = null;
let wakeLockRequestPending = false;
let wakeLockUnsupported = !('wakeLock' in navigator);
let speechWasUnlocked = false;

function updateWakeLockStatus(message) {
  const el = document.getElementById('wakeStatus');
  if (el) el.textContent = message;
}

async function keepScreenAwake() {
  if (document.visibilityState !== 'visible') return;
  if (wakeLockUnsupported) {
    updateWakeLockStatus('Pantalla siempre activa no compatible');
    return;
  }
  if (screenWakeLock && !screenWakeLock.released) {
    updateWakeLockStatus('Pantalla activa');
    return;
  }
  if (wakeLockRequestPending) return;

  wakeLockRequestPending = true;
  try {
    screenWakeLock = await navigator.wakeLock.request('screen');
    screenWakeLock.addEventListener('release', () => {
      screenWakeLock = null;
      updateWakeLockStatus(document.visibilityState === 'visible'
        ? 'Reactivando pantalla…' : 'Pantalla en reposo');
    }, { once: true });
    updateWakeLockStatus('Pantalla activa');
  } catch (error) {
    screenWakeLock = null;
    const denied = error && (error.name === 'NotAllowedError' || error.name === 'SecurityError');
    updateWakeLockStatus(denied ? 'Permiso de pantalla no disponible' : 'No se pudo mantener activa');
  } finally {
    wakeLockRequestPending = false;
  }
}

// Reintentar al volver a la PWA: iOS y Android liberan el bloqueo al pasar
// a segundo plano y exigen solicitarlo de nuevo al recuperar visibilidad.
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') keepScreenAwake();
  else updateWakeLockStatus('Pantalla en reposo');
});
window.addEventListener('pageshow', keepScreenAwake);
window.addEventListener('focus', keepScreenAwake);

// Primer intento al cargar y nuevos intentos ante interacción del usuario.
document.addEventListener('DOMContentLoaded', keepScreenAwake, { once: true });
document.addEventListener('pointerdown', keepScreenAwake);

// Desbloquear la síntesis de voz en iOS tras la primera interacción.
function unlockIosFeatures() {
  keepScreenAwake();
  if (speechWasUnlocked) return;
  speechWasUnlocked = true;
  if (voiceEnabled && 'speechSynthesis' in window) {
    const u = new SpeechSynthesisUtterance('');
    window.speechSynthesis.speak(u);
  }
}
document.addEventListener('touchstart', unlockIosFeatures, { once: true, passive: true });
document.addEventListener('click', unlockIosFeatures, { once: true });

function speak(text) {
  if (!voiceEnabled || !('speechSynthesis' in window)) return;
  window.speechSynthesis.cancel();
  const msg = new SpeechSynthesisUtterance(text);
  msg.lang = 'es-ES';
  msg.rate = 1.05;
  window.speechSynthesis.speak(msg);
}

function toggleVoice() {
  voiceEnabled = !voiceEnabled;
  localStorage.setItem('ev_voice_enabled', String(voiceEnabled));
  if (window.EVCharger && typeof window.EVCharger.updateVoiceButton === 'function') window.EVCharger.updateVoiceButton();
  if (voiceEnabled) speak('Avisos por voz activados');
  else if ('speechSynthesis' in window) window.speechSynthesis.cancel();
}

function syncVoicePreference() {
  if (window.EVCharger && typeof window.EVCharger.updateVoiceButton === 'function') window.EVCharger.updateVoiceButton();
}

setInterval(() => {
  if (currentSpeedKmh >= 3) {
    tripSeconds++;
    localStorage.setItem('pwa_sec', tripSeconds);
  }
  updateTripUI();
}, 1000);

function updateTripUI() {
  const km = distMeters / 1000;
  const hrs = tripSeconds / 3600;
  const avg = (tripSeconds >= 5 && km >= 0.01) ? Math.round(km / hrs) : 0;
  const mins = Math.floor(tripSeconds / 60).toString().padStart(2, '0');
  const secs = (tripSeconds % 60).toString().padStart(2, '0');

  const distEl = document.getElementById('distVal');
  const avgEl = document.getElementById('avgVal');
  const timeEl = document.getElementById('timeVal');
  if (distEl) distEl.textContent = `${km.toFixed(1)} km`;
  if (avgEl) avgEl.textContent = `${avg} km/h`;
  if (timeEl) timeEl.textContent = `${mins}:${secs}`;
}

function resetTrip() {
  distMeters = 0; tripSeconds = 0; lastPos = null;
  announcedEvents.clear();
  localStorage.setItem('pwa_dist', '0');
  localStorage.setItem('pwa_sec', '0');
  if (window.EVOBD && typeof window.EVOBD.resetTripConsumption === 'function') window.EVOBD.resetTripConsumption();
  updateTripUI();
  speak('Viaje reiniciado');
}

function haversine(lat1, lon1, lat2, lon2) {
  const R = 6371000;
  const dLat = (lat2 - lat1) * Math.PI / 180;
  const dLon = (lon2 - lon1) * Math.PI / 180;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) * Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function bearingTo(lat1, lon1, lat2, lon2) {
  const y = Math.sin((lon2 - lon1) * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180);
  const x = Math.cos(lat1 * Math.PI / 180) * Math.sin(lat2 * Math.PI / 180) -
            Math.sin(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) * Math.cos((lon2 - lon1) * Math.PI / 180);
  return (Math.atan2(y, x) * 180 / Math.PI + 360) % 360;
}

async function fetchOsmData(point) {
  if (!point || mapLoading || Date.now() < retryMapAt || navigator.onLine === false ||
      (mapCenter && haversine(point.lat, point.lon, mapCenter.lat, mapCenter.lon) < 1000)) return;
  clearTimeout(retryMapTimer);
  mapLoading = true;
  const center = { lat: Number(point.lat.toFixed(3)), lon: Number(point.lon.toFixed(3)) };
  mapRequestPoint = center;
  try {
    for (const { endpoint, regional } of mapProviders(center)) {
      if (navigator.onLine === false) break;
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 20000);
      try {
        const res = await fetch(overpassUrl(center, endpoint), { signal: controller.signal, referrerPolicy: 'origin' });
        if (!res.ok) continue;
        const data = await res.json();
        if (!Array.isArray(data?.elements) || data.remark) continue;
        const roads = prepareRoads(data.elements);
        if (regional && !roads.segments.length) continue;
        // Ignore a slow response if the vehicle has already moved far from its query area.
        if (latestFix && haversine(latestFix.lat, latestFix.lon, center.lat, center.lon) > ROAD_RADIUS * 0.8) continue;
        roadData = roads;
        mapCenter = center;
        mapFailures = 0;
        retryMapAt = 0;
        return;
      } catch {
        continue;
      } finally {
        clearTimeout(timeout);
      }
    }
    mapFailures++;
    const delay = Math.min(30000 * 2 ** (mapFailures - 1), 120000);
    retryMapAt = Date.now() + delay;
    retryMapTimer = setTimeout(() => fetchOsmData(latestFix), delay);
  } finally {
    mapLoading = false;
    evaluateRoad(latestFix);
  }
}

window.addEventListener('online', () => {
  retryMapAt = 0;
  fetchOsmData(latestFix);
  evaluateRoad(latestFix);
});
window.addEventListener('offline', () => evaluateRoad(latestFix));

function getStreetNameFromAddress(address) {
  if (!address || typeof address !== 'object') return null;
  const keys = ['road', 'pedestrian', 'residential', 'living_street', 'service', 'footway', 'cycleway', 'path', 'track', 'highway'];
  for (const key of keys) {
    const value = address[key];
    if (typeof value === 'string' && value.trim()) return value.trim();
  }
  return null;
}


function renderRoadName(match = null) {
  const el = document.getElementById('roadName');
  if (!el) return;
  const osmName = match?.segment?.way?.tags?.name || match?.segment?.way?.tags?.ref;
  const name = osmName || reverseGeocodeName;
  let label = name || 'Buscando nombre de vía…';
  if (!name && !latestFix) label = 'Sin posición fiable';
  el.textContent = label;
  const source = osmName ? 'Nombre de vía del segmento OSM asociado' :
    reverseGeocodeName ? 'Nombre obtenido por geocodificación inversa de OpenStreetMap; segmento/sentido no necesariamente confirmados' :
    'Esperando resultado de geocodificación inversa';
  el.title = `${source}${reverseGeocodeAddress ? ` · ${reverseGeocodeAddress}` : ''}`;
}

async function resolveStreetName(point) {
  if (!point || navigator.onLine === false) return;
  if (reverseGeocodePending) return;
  if (reverseGeocodePoint && haversine(point.lat, point.lon, reverseGeocodePoint.lat, reverseGeocodePoint.lon) < 35) return;
  if (reverseGeocodePoint) {
    // No reutilizar la clasificación urbana de una ubicación anterior.
    reverseGeocodeName = null;
    reverseGeocodeAddress = null;
    reverseGeocodeAddressParts = null;
    evaluateRoad(latestFix);
  }
  // Nominatim solicita un uso moderado (máximo aproximado de 1 petición/segundo).
  // La PWA limita mucho más la frecuencia para evitar consultas innecesarias.
  const wait = Math.max(0, 15000 - (Date.now() - reverseGeocodeLastRequestAt));
  if (wait > 0) {
    if (!reverseGeocodeRetryTimer) {
      reverseGeocodeRetryTimer = setTimeout(() => {
        reverseGeocodeRetryTimer = null;
        resolveStreetName(latestFix);
      }, wait);
    }
    return;
  }

  reverseGeocodePending = true;
  reverseGeocodeLastRequestAt = Date.now();
  const requestedPoint = { lat: point.lat, lon: point.lon };
  reverseGeocodeController?.abort();
  reverseGeocodeController = new AbortController();
  try {
    const params = new URLSearchParams({
      format: 'jsonv2', lat: String(point.lat), lon: String(point.lon),
      zoom: '18', addressdetails: '1', 'accept-language': 'es'
    });
    const response = await fetch(`https://nominatim.openstreetmap.org/reverse?${params}`, {
      signal: reverseGeocodeController.signal,
      headers: { 'Accept': 'application/json' },
      referrerPolicy: 'strict-origin-when-cross-origin'
    });
    if (!response.ok) throw new Error(`Geocoder HTTP ${response.status}`);
    const data = await response.json();
    // Descarta respuestas tardías si el vehículo ya se ha desplazado a otra calle.
    if (!latestFix || haversine(latestFix.lat, latestFix.lon, requestedPoint.lat, requestedPoint.lon) > 80) return;
    const street = getStreetNameFromAddress(data.address);
    reverseGeocodeName = street || null;
    reverseGeocodeAddress = data.display_name || null;
    reverseGeocodeAddressParts = data.address || null;
    reverseGeocodePoint = requestedPoint;
    evaluateRoad(latestFix);
  } catch (error) {
    if (error?.name !== 'AbortError') console.warn('Geocodificación inversa no disponible:', error);
  } finally {
    reverseGeocodePending = false;
  }
}

function evaluateRoad(point) {
  const coverage = point && mapCenter ? haversine(point.lat, point.lon, mapCenter.lat, mapCenter.lon) : Infinity;
  const roadsAvailable = !!roadData?.segments?.length;
  const match = point && roadsAvailable && coverage <= ROAD_RADIUS - 120
    ? matchRoad(point, currentHeading, roadData.segments, previousWay, previousDirection) : null;

  if (match) {
    previousWay = match.segment.way.id;
    if (match.direction !== null) previousDirection = match.direction;
  }

  const tags = match?.segment?.way?.tags;
  // El nombre de calle se puede resolver por geocoder aunque no haya match OSM.
  // Los límites y señales de abajo siguen dependiendo exclusivamente de `match`.
  renderRoadName(match);

  // Si no se puede asociar con fiabilidad ningún segmento, mostrar 30 km/h
  // como referencia de respaldo. No se afirma que sea el límite legal real.
  // Los límites genéricos por tipo de vía también son estimaciones.
  const unknownRoadFallback = point && !match ? 30 : null;
  const limit = match ? roadLimit(match) : unknownRoadFallback;
  const limitConfirmed = !!match && hasMappedSpeedLimit(match);
  const estimatedLimit = limit !== null && !limitConfirmed;
  // Solo un límite numérico explícito y aplicable en OSM puede activar avisos.
  // Nunca alertar usando 30/50/90/100/120 genéricos ni el respaldo por vía desconocida.
  const isSpeeding = limitConfirmed && currentSpeedKmh > limit;
  const exceedsAlertThreshold = limitConfirmed && currentSpeedKmh > limit + 5;
  if (!exceedsAlertThreshold || limit !== currentLimit || !limitConfirmed) lastSpeedAlertTime = null;
  currentLimit = limit;
  const limitSign = document.getElementById('limitSign');
  limitSign.textContent = limit ?? '—';
  limitSign.classList.toggle('unavailable', limit === null);
  document.getElementById('limitCaption').textContent = limit === null ? 'Límite no disponible' : `${limitConfirmed ? 'OSM confirmado' : (!match ? 'Respaldo · vía no identificada' : 'Estimado · tipo de vía')}: ${limit} km/h`;
  document.getElementById('limitCaption').classList.toggle('estimated', estimatedLimit);
  document.getElementById('speedNum').classList.toggle('alert', isSpeeding);
  const speedWarning = document.getElementById('speedWarning');
  const warningText = exceedsAlertThreshold ? `EXCESO: +${currentSpeedKmh - limit} km/h` : '';
  if (speedWarning.textContent !== warningText) speedWarning.textContent = warningText;

  // Signs are projected along the connected road in the direction of travel.
  // We do not invent a direction when GPS course is unavailable or a junction is ambiguous.
  const path = match?.direction !== null && match?.direction !== undefined && roadsAvailable &&
    coverage <= ROAD_RADIUS - RADAR_RANGE - 80
      ? followRoad(match, roadData.byNode, RADAR_RANGE) : [];
  const events = path.length ? upcomingRoadEvents(path, roadData) : [];
  const radar = events.find(event => event.radar) || null;
  const radarBox = document.getElementById('radarBox');
  radarBox.style.display = radar ? 'block' : 'none';
  if (radar) radarBox.textContent = `📷 RADAR · ${Math.round(radar.distance)} m`;

  const signs = events.filter(event => !event.radar).slice(0, upcomingSignsCount);
  const upcomingBox = document.getElementById('upcomingBox');
  upcomingBox.replaceChildren();
  if (!signs.length) {
    const empty = document.createElement('div');
    empty.className = 'upcoming-empty';
    empty.textContent = !match ? 'Esperando identificación de vía y sentido' :
      match.direction === null ? 'Detectando sentido de marcha…' : 'No hay señales cartografiadas próximas';
    upcomingBox.appendChild(empty);
  } else {
    signs.forEach(event => {
      const card = document.createElement('div');
      card.className = 'sign-card';
      const graphic = document.createElement('div');
      const code = (event.signCode || '').toUpperCase();
      const label = (event.label || '').toLowerCase();
      let symbol = '↗';
      let kind = 'info';
      if (code === 'R-301' || label.includes('límite')) { symbol = String(event.limit || '').trim() || '—'; kind = 'speed'; }
      else if (code === 'R-2' || label.includes('stop')) { symbol = 'STOP'; kind = 'stop'; }
      else if (code === 'R-1' || label.includes('ceda')) { symbol = '▼'; kind = 'give-way'; }
      else if (code === 'R-402' || label.includes('glorieta') || label.includes('giratoria')) { symbol = '⟳'; kind = 'roundabout'; }
      else if (code === 'P-4') { symbol = '⟳'; kind = 'warning'; }
      else if (code.startsWith('P-') || label.includes('peatones')) { symbol = code === 'P-20' ? '🚶' : '⚠'; kind = 'warning'; }
      else if (label.includes('semáforo')) { symbol = '🚦'; kind = 'info'; }
      else if (label.includes('prohib')) { symbol = code === 'R-305' || code === 'R-306' ? '🚫' : '⛔'; kind = 'speed'; }
      else if (code.startsWith('P-') || event.hazard || label.includes('peligro') || label.includes('deslizante') || label.includes('obras') || label.includes('viento')) { symbol = '⚠'; kind = 'warning'; }
      graphic.className = `traffic-sign ${kind}`;
      const glyph = document.createElement('span');
      glyph.className = 'sign-glyph';
      glyph.textContent = symbol;
      graphic.appendChild(glyph);
      if (kind === 'give-way') graphic.setAttribute('aria-label', 'Ceda el paso');
      graphic.setAttribute('aria-label', event.label);
      const distance = document.createElement('div');
      distance.className = 'sign-distance';
      distance.textContent = `${Math.max(0, Math.round(event.distance))} m`;
      card.title = event.signCode ? `Señal ${event.signCode} · OpenStreetMap` : `${event.label} · OpenStreetMap`;
      card.append(graphic, distance);
      upcomingBox.appendChild(card);
    });
  }

  const speech = window.speechSynthesis;
  const newSpeedAlert = exceedsAlertThreshold && lastSpeedAlertTime === null;
  if (!voiceEnabled || !speech || !exceedsAlertThreshold) return;
  const now = Date.now();
  if (newSpeedAlert || now - lastSpeedAlertTime >= 20000) {
    lastSpeedAlertTime = now;
    speak(`Exceso de velocidad. Límite ${currentLimit} kilómetros por hora`);
  }
}

function clearPosition(status) {
  clearTimeout(gpsExpiry);
  latestFix = null;
  headingFix = null;
  lastPos = null;
  currentHeading = null;
  previousDirection = null;
  currentSpeedKmh = 0;
  const gpsStatus = document.getElementById('gpsStatus');
  gpsStatus.textContent = status;
  gpsStatus.style.color = '#FFAB40';
  document.getElementById('speedNum').textContent = '—';
  reverseGeocodeController?.abort();
  clearTimeout(reverseGeocodeRetryTimer);
  reverseGeocodeRetryTimer = null;
  reverseGeocodeName = null;
  reverseGeocodeAddress = null;
  reverseGeocodePoint = null;
  evaluateRoad(null);
}

if ('geolocation' in navigator) {
  navigator.geolocation.watchPosition((pos) => {
    const { latitude, longitude, speed, heading, accuracy } = pos.coords;
    if (accuracy > 45) {
      clearPosition('GPS impreciso');
      return;
    }

    document.getElementById('gpsStatus').textContent = `GPS OK (±${Math.round(accuracy)}m)`;
    document.getElementById('gpsStatus').style.color = '#00E676';
    const point = { lat: latitude, lon: longitude, accuracy, time: pos.timestamp };
    let measuredSpeed = speed;
    if (Number.isFinite(heading) && speed > 0.8) {
      currentHeading = heading;
      headingFix = point;
    } else if (Number.isFinite(speed) && speed <= 0.8) {
      // Preserve the last reliable course while stopped at a junction; it expires with GPS.
      headingFix = point;
    } else {
      if (!headingFix || point.time - headingFix.time > 12000) {
        headingFix = point;
        currentHeading = null;
      }
      const moved = haversine(headingFix.lat, headingFix.lon, point.lat, point.lon);
      const elapsed = (point.time - headingFix.time) / 1000;
      if (elapsed > 0 && moved >= Math.max(6, Math.min(accuracy, 18), Math.min(headingFix.accuracy, 18)) && moved / elapsed <= 65) {
        currentHeading = bearingTo(headingFix.lat, headingFix.lon, point.lat, point.lon);
        if (!Number.isFinite(speed)) measuredSpeed = moved / elapsed;
        headingFix = point;
      } else if (!Number.isFinite(speed) && elapsed <= 3 && currentHeading !== null) {
        measuredSpeed = currentSpeedKmh / 3.6;
      } else if (elapsed > 12) {
        currentHeading = null;
      }
    }

    currentSpeedKmh = measuredSpeed > 0.6 ? Math.round(measuredSpeed * 3.6) : 0;
    document.getElementById('speedNum').textContent = Number.isFinite(measuredSpeed) ? currentSpeedKmh : '—';

    if (lastPos && currentSpeedKmh >= 3) {
      const distance = haversine(lastPos.lat, lastPos.lon, latitude, longitude);
      if (distance >= 1.5 && distance <= 150) {
        distMeters += distance;
        localStorage.setItem('pwa_dist', distMeters);
      }
    }
    lastPos = point;
    latestFix = point;
    clearTimeout(gpsExpiry);
    gpsExpiry = setTimeout(() => clearPosition('Sin señal GPS'), 12000);

    fetchOsmData(point);
    resolveStreetName(point);
    evaluateRoad(point);
    if (window.EVCharger && typeof window.EVCharger.updatePosition === 'function') {
      window.EVCharger.updatePosition(point, currentHeading, currentSpeedKmh);
    }
  }, error => {
    clearPosition(error.code === 1 ? 'Permite la ubicación' : 'Sin señal GPS');
  }, { enableHighAccuracy: true, maximumAge: 500, timeout: 10000 });
} else {
  clearPosition('GPS no disponible');
}
