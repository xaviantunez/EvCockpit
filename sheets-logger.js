/* EV Cockpit V29 · registro OBD BLE en Google Sheets.
 * Solo recibe muestras validadas desde obd.js; nunca usa GPS como sustituto.
 */
(() => {
  'use strict';
  const KEY = 'evcockpit_sheets_logger_v1';
  const QUEUE_KEY = 'evcockpit_sheets_queue_v1';
  const SESSION_KEY = 'evcockpit_obd_trip_v1';
  const DEFAULTS = { enabled: false, endpoint: '', token: '', intervalSec: 5 };
  const state = { connected: false, session: null, lastSampleAt: 0, flushTimer: null, sending: false, count: 0 };
  const $ = id => document.getElementById(id);
  const readConfig = () => { try { return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) || '{}') }; } catch (_) { return { ...DEFAULTS }; } };
  const saveConfig = c => localStorage.setItem(KEY, JSON.stringify(c));
  const readQueue = () => { try { const q = JSON.parse(localStorage.getItem(QUEUE_KEY) || '[]'); return Array.isArray(q) ? q : []; } catch (_) { return []; } };
  const writeQueue = q => { try { localStorage.setItem(QUEUE_KEY, JSON.stringify(q.slice(-10000))); } catch (e) { status('Cola llena: no se pudo guardar la muestra.'); } };
  const status = message => { const n = $('sheetsLogStatus'); if (n) n.textContent = message; };
  const configFromUI = () => ({ enabled: !!$('sheetsLogEnabled')?.checked, endpoint: ($('sheetsEndpoint')?.value || '').trim(), token: ($('sheetsToken')?.value || '').trim(), intervalSec: Number($('sheetsInterval')?.value || 5) });
  function updateUI() {
    const c = readConfig();
    if ($('sheetsLogEnabled')) $('sheetsLogEnabled').checked = c.enabled;
    if ($('sheetsEndpoint')) $('sheetsEndpoint').value = c.endpoint;
    if ($('sheetsToken')) $('sheetsToken').value = c.token;
    if ($('sheetsInterval')) $('sheetsInterval').value = String(c.intervalSec);
    const q = readQueue();
    status(`${q.length} muestra(s) pendientes · ${state.connected ? 'OBD conectado' : 'OBD desconectado'}`);
  }
  function saveFromUI() {
    const c = configFromUI();
    c.intervalSec = [1,5,10,30,60].includes(c.intervalSec) ? c.intervalSec : 5;
    saveConfig(c); updateUI(); status(c.enabled ? 'Registro activado. Solo se capturan respuestas OBD válidas.' : 'Registro desactivado.');
  }
  function beginSession(meta) {
    state.connected = true;
    state.session = { id: (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(16).slice(2)}`), startedAt: new Date().toISOString(), vehicle: meta.vehicle || 'unknown', adapter: meta.adapter || 'unknown' };
    state.lastSampleAt = 0;
    try { localStorage.setItem(SESSION_KEY, JSON.stringify(state.session)); } catch (_) {}
    status('OBD conectado. Esperando respuestas válidas del vehículo…');
  }
  function endSession(reason='OBD desconectado') {
    state.connected = false;
    if (state.session) state.session.endedAt = new Date().toISOString();
    state.session = null;
    try { localStorage.removeItem(SESSION_KEY); } catch (_) {}
    status(`${reason}. Captura detenida; no se generan muestras durante la desconexión.`);
    flush();
  }
  function onSample(sample) {
    const c = readConfig();
    if (!c.enabled || !state.connected || !state.session || !sample || !sample.valid) return;
    const now = Date.now(), interval = Math.max(1, Number(c.intervalSec) || 5) * 1000;
    if (state.lastSampleAt && now - state.lastSampleAt < interval) return;
    state.lastSampleAt = now;
    const record = {
      event_id: (crypto.randomUUID ? crypto.randomUUID() : `${now}-${Math.random().toString(16).slice(2)}`),
      timestamp: new Date(sample.timestamp || now).toISOString(), trip_id: state.session.id,
      trip_started_at: state.session.startedAt, vehicle: state.session.vehicle, adapter: state.session.adapter,
      soc_raw: sample.socRaw || '', soc_alt_raw: sample.socAltRaw || '', voltage_raw: sample.voltageRaw || '', current_raw: sample.currentRaw || '',
      soc_pct: sample.socPct ?? '', soc_source: sample.socSource || '', voltage_v: sample.voltageV ?? '', current_a: sample.currentA ?? '',
      power_kw: sample.powerKw ?? '', instant_kwh_100km: sample.instantKwh100 ?? '', average_kwh_100km: sample.averageKwh100 ?? '',
      speed_kmh: sample.speedKmh ?? '', trip_energy_kwh: sample.tripEnergyKWh ?? '', trip_distance_km: sample.tripDistanceKm ?? '',
      valid_dids: (sample.validDids || []).join(','), raw_json: JSON.stringify(sample.raw || {})
    };
    const q = readQueue(); q.push(record); writeQueue(q);
    state.count++; status(`Muestra OBD guardada · ${q.length} pendiente(s) de envío.`);
    if (navigator.onLine) flush();
  }
  async function flush() {
    if (state.sending || !navigator.onLine) return;
    const c = readConfig(); if (!c.enabled || !c.endpoint || !c.token) return;
    const q = readQueue(); if (!q.length) return;
    state.sending = true;
    try {
      // text/plain + no-cors evita el preflight CORS de Apps Script. La respuesta será opaca;
      // el servidor deduplica por event_id para que un reintento nunca duplique una fila.
      const batch = q.slice(0, 40);
      await fetch(c.endpoint, { method: 'POST', mode: 'no-cors', redirect: 'follow', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ token: c.token, records: batch }) });
      const sent = new Set(batch.map(x => x.event_id));
      writeQueue(readQueue().filter(x => !sent.has(x.event_id)));
      status(`Lote enviado (${batch.length}) · ${readQueue().length} pendiente(s).`);
    } catch (e) {
      status(`Sin envío: ${e.message || e}. Las muestras siguen guardadas para reintentar.`);
    } finally { state.sending = false; }
  }
  function init() {
    updateUI();
    ['sheetsLogEnabled','sheetsEndpoint','sheetsToken','sheetsInterval'].forEach(id => $(id)?.addEventListener('change', saveFromUI));
    $('sheetsSaveBtn')?.addEventListener('click', saveFromUI);
    $('sheetsFlushBtn')?.addEventListener('click', flush);
    window.addEventListener('online', flush);
    state.flushTimer = setInterval(flush, 30000);
    window.EVCockpitSheets = { beginSession, endSession, onSample, flush, getStatus: () => ({ connected: state.connected, queued: readQueue().length }) };
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, { once: true }); else init();
})();
