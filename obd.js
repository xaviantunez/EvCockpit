/* EV Cockpit V33 · telemetría de batería Deepal S05 por BLE/ELM327.
 * Adaptador previsto: Vgate iCar Pro 2S BLE (ELM327 BLE).
 * Deepal: consultas Mode 22 conocidas; respuestas conservadas en RAW hasta validar escalas.
 * Tesla Model 3 2026: diagnóstico de capacidades del adaptador, sin inventar PIDs/CAN IDs.
 * No se envían comandos de escritura a ECU, borrado DTC ni actuadores.
 */
(() => {
  'use strict';

  const UUIDS = {
    service: [
      '000018f0-0000-1000-8000-00805f9b34fb', '0000fff0-0000-1000-8000-00805f9b34fb',
      '0000ffe0-0000-1000-8000-00805f9b34fb', 'e7810a71-73ae-499d-8c15-faa9aef0c3f2',
      '6e400001-b5a3-f393-e0a9-e50e24dcca9e'
    ],
    notify: [
      '00002af0-0000-1000-8000-00805f9b34fb', '0000fff1-0000-1000-8000-00805f9b34fb',
      '0000ffe1-0000-1000-8000-00805f9b34fb', 'bef8d6c9-9c21-4c9e-b632-bd58c1009f9f',
      '6e400003-b5a3-f393-e0a9-e50e24dcca9e'
    ],
    write: [
      '00002af1-0000-1000-8000-00805f9b34fb', '0000fff2-0000-1000-8000-00805f9b34fb',
      '0000ffe1-0000-1000-8000-00805f9b34fb', 'bef8d6c9-9c21-4c9e-b632-bd58c1009f9f',
      '6e400002-b5a3-f393-e0a9-e50e24dcca9e'
    ]
  };
  const OPTIONAL_SERVICES = [...UUIDS.service, '0000180f-0000-1000-8000-00805f9b34fb'];
  // Registro de adaptadores: para añadir otro OBD BLE se incorpora aquí su transporte,
  // UUIDs y comandos de inicialización; los perfiles de vehículo permanecen separados.
  const ADAPTER_PROFILES = {
    'vgate-icar-pro-2s': {
      label: 'Vgate iCar Pro 2S BLE', protocol: 'elm327', uuids: UUIDS,
      optionalServices: OPTIONAL_SERVICES,
      initCommands: ['ATZ', 'ATE0', 'ATL0', 'ATS0', 'ATH1']
    }
  };
  const VEHICLES = {
    'deepal-s05-pro': { label: 'Deepal S05 Pro', family: 'deepal' },
    'tesla-model3-2026-sr': { label: 'Tesla Model 3 2026 · Standard Range', family: 'tesla' },
    'tesla-model3-2026-lr': { label: 'Tesla Model 3 2026 · Long Range', family: 'tesla' }
  };
  const DID = { soc: '22F22F', socFallback: '22F231', voltage: '22F228', current: '22F229' };
  const TRIP_CONSUMPTION_SCHEMA = '2';
  const tripConsumptionSchemaValid = localStorage.getItem('evcockpit_obd_trip_schema') === TRIP_CONSUMPTION_SCHEMA;
  if (!tripConsumptionSchemaValid) {
    localStorage.setItem('evcockpit_obd_trip_energy_kwh', '0');
    localStorage.setItem('evcockpit_obd_trip_distance_km', '0');
    localStorage.setItem('evcockpit_obd_trip_schema', TRIP_CONSUMPTION_SCHEMA);
  }
  const encoder = new TextEncoder();
  const decoder = new TextDecoder();
  const storedProfile = localStorage.getItem('evcockpit_vehicle_profile');
  const STORED_DEVICE_KEY = 'evcockpit_obd_ble_device_id';
  const state = {
    device: null, server: null, service: null, tx: null, rx: null,
    connected: false, connecting: false, busy: false, timer: null, pending: null,
    rxText: '', log: [], lastRead: null, profileId: VEHICLES[storedProfile] ? storedProfile : 'deepal-s05-pro',
    adapterProfileId: 'vgate-icar-pro-2s',
    adapter: { elm: '—', protocol: '—', protocolNumber: '—', canStatus: 'No comprobado' },
    raw: { soc: null, socAlt: null, voltage: null, current: null },
    telemetry: { socPct: null, socSource: '', voltageV: null, currentA: null, powerKw: null, instantKwh100: null, averageKwh100: null, speedKmh: 0, energyKWh: tripConsumptionSchemaValid ? (Number(localStorage.getItem('evcockpit_obd_trip_energy_kwh') || 0) || 0) : 0, distanceKm: tripConsumptionSchemaValid ? (Number(localStorage.getItem('evcockpit_obd_trip_distance_km') || 0) || 0) : 0 },
    lastPowerSampleAt: null, lastPowerKw: null, lastSpeedKmh: null, lastGpsTripDistanceKm: null,
    responseStats: { positive: 0, negative: 0, noResponse: 0 }
  };

  const el = id => document.getElementById(id);
  const profile = () => VEHICLES[state.profileId];
  const adapterProfile = () => ADAPTER_PROFILES[state.adapterProfileId];
  const isTesla = () => profile().family === 'tesla';
  const setText = (id, value) => { const node = el(id); if (node) node.textContent = value; };
  const addLog = message => {
    const line = `${new Date().toLocaleTimeString('es-ES')} ${message}`;
    state.log.push(line);
    if (state.log.length > 160) state.log.shift();
    const logEl = el('obdLog');
    if (logEl) logEl.textContent = state.log.slice(-24).join('\n');
  };

  function updateTestPanel() {
    setText('obdTestVehicle', profile().label);
    setText('obdTestAdapterProfile', adapterProfile().label);
    setText('obdTestDevice', state.device?.name || '—');
    setText('obdTestConnection', state.connected ? 'Conectado' : (state.connecting ? 'Conectando' : 'Desconectado'));
    setText('obdTestService', state.service?.uuid || '—');
    setText('obdTestChars', state.rx && state.tx ? `${state.rx.uuid} / ${state.tx.uuid}` : '—');
    setText('obdTestCanStatus', state.adapter.canStatus);
    setText('obdElmVersion', state.adapter.elm);
    setText('obdElmProtocol', state.adapter.protocol);
    setText('obdTestSoc', state.telemetry.socPct === null ? '—' : state.telemetry.socPct.toFixed(1) + ' % (' + state.telemetry.socSource + ')');
    setText('obdTestVoltage', state.telemetry.voltageV === null ? '—' : state.telemetry.voltageV.toFixed(1) + ' V');
    setText('obdTestCurrent', state.telemetry.currentA === null ? '—' : state.telemetry.currentA.toFixed(1) + ' A');
    setText('obdTestPower', state.telemetry.powerKw === null ? '—' : state.telemetry.powerKw.toFixed(2) + ' kW');
  }

  function toggleTestPanel(force) {
    const panel = el('obdTestPanel');
    if (!panel) return;
    const show = typeof force === 'boolean' ? force : !panel.classList.contains('visible');
    panel.classList.toggle('visible', show);
    panel.setAttribute('aria-hidden', String(!show));
    if (show) updateTestPanel();
  }

  function renderStatus(message, connected = state.connected) {
    updateTestPanel();
  }

  function showVehiclePicker(show) {
    const picker = el('obdVehiclePicker');
    const select = el('obdVehicleProfile');
    if (!picker || !select) return;
    picker.hidden = !show;
    if (show) { select.value = ''; select.focus(); }
  }

  function onNotification(event) {
    const chunk = decoder.decode(event.target.value);
    state.rxText += chunk;
    if (state.rxText.length > 8000) state.rxText = state.rxText.slice(-4000);
    if (state.pending && state.rxText.includes('>')) {
      const response = state.rxText;
      state.rxText = '';
      const pending = state.pending;
      state.pending = null;
      clearTimeout(pending.timeout);
      pending.resolve(response.replace(/\u0000/g, '').trim());
    }
  }

  async function writeCommand(command, timeoutMs = 1600) {
    if (!state.tx || !state.connected) throw new Error('Adaptador BLE desconectado');
    if (state.pending) throw new Error('Hay una consulta OBD en curso');
    const responsePromise = new Promise(resolve => {
      state.pending = {
        resolve,
        timeout: setTimeout(() => {
          if (!state.pending) return;
          const pending = state.pending;
          state.pending = null;
          const partial = state.rxText;
          state.rxText = '';
          pending.resolve(partial.trim() || '(sin respuesta / timeout)');
        }, timeoutMs)
      };
    });
    state.rxText = '';
    const payload = encoder.encode(`${command}\r`);
    if (state.tx.properties.writeWithoutResponse && state.tx.writeValueWithoutResponse) await state.tx.writeValueWithoutResponse(payload);
    else await state.tx.writeValue(payload);
    const response = await responsePromise;
    addLog(`> ${command}  |  ${response.replace(/\s+/g, ' ').slice(0, 220)}`);
    const normalized = response.toUpperCase();
    const compactHex = normalized.replace(/[^0-9A-F]/g, '');
    if (/\bNO DATA\b|\bSTOPPED\b|SEARCHING|SIN RESPUESTA|TIMEOUT|CONEXIÓN INTERRUMPIDA/.test(normalized)) state.responseStats.noResponse++;
    else if (/7F[0-9A-F]{4}/.test(compactHex)) state.responseStats.negative++;
    else if (/62[0-9A-F]{4}/.test(compactHex)) state.responseStats.positive++;
    return response;
  }

  async function bindCharacteristics(server) {
    const services = [];
    const uuids = adapterProfile().uuids;
    for (const uuid of uuids.service) {
      try { services.push(await server.getPrimaryService(uuid)); } catch (_) { /* servicio no expuesto */ }
    }
    if (!services.length) {
      try { services.push(...await server.getPrimaryServices()); } catch (_) { /* enumeración no permitida */ }
    }
    for (const service of services) {
      let chars = [];
      try { chars = await service.getCharacteristics(); } catch (_) { continue; }
      const rx = uuids.notify.map(uuid => chars.find(c => c.uuid === uuid)).find(Boolean) || chars.find(c => c.properties.notify || c.properties.indicate);
      const tx = uuids.write.map(uuid => chars.find(c => c.uuid === uuid)).find(Boolean) || chars.find(c => c.properties.write || c.properties.writeWithoutResponse);
      if (rx && tx) return { service, rx, tx };
    }
    throw new Error('No se encontró un servicio BLE con canales RX/TX compatibles');
  }

  function extractDid(response, did) {
    const compact = response.toUpperCase().replace(/[^0-9A-F]/g, '');
    const index = compact.indexOf(`62${did}`);
    if (index < 0) return null;
    const tail = compact.slice(index + 6);
    return tail.length >= 2 ? (tail.match(/.{2}/g)?.slice(0, 8) || null) : null;
  }

  function showRaw(name, bytes) {
    state.raw[name] = bytes;
    const value = bytes?.join(' ') || 'sin respuesta';
    const labels = { soc: 'F22F · SOC raw', socAlt: 'F231 · SOC alternativo raw', voltage: 'F228 · tensión raw', current: 'F229 · corriente raw' };
    setText(`obdRaw${name[0].toUpperCase()}${name.slice(1)}`, `${labels[name]} : ${value}`);
  }

  async function initializeAdapter() {
    if (adapterProfile().protocol !== 'elm327') throw new Error(`Protocolo BLE no implementado: ${adapterProfile().protocol}`);
    for (const command of adapterProfile().initCommands) {
      await writeCommand(command, command === 'ATZ' ? 3000 : 1600);
      if (command === 'ATZ') await new Promise(resolve => setTimeout(resolve, 700));
    }
    // Consultas estándar al propio adaptador. No son solicitudes de datos del vehículo.
    const elm = await writeCommand('ATI');
    const protocol = await writeCommand('ATDP');
    const protocolNumber = await writeCommand('ATDPN');
    state.adapter.elm = cleanAdapterReply(elm);
    state.adapter.protocol = cleanAdapterReply(protocol);
    state.adapter.protocolNumber = cleanAdapterReply(protocolNumber);
    addLog(`Adaptador identificado: ${state.adapter.elm}; protocolo: ${state.adapter.protocol} (${state.adapter.protocolNumber})`);
    updateTestPanel();
  }

  function cleanAdapterReply(value) {
    return String(value || '—').replace(/\s+/g, ' ').replace(/>/g, '').trim().slice(0, 90) || 'Sin respuesta';
  }

  async function initializeDeepal() {
    for (const command of ['ATSP6', 'ATCAF1', 'ATSH7A1']) await writeCommand(command);
    addLog('Perfil Deepal: CAN ISO 15765-4 (protocolo 6), formato CAN automático y cabecera BMS 7A1.');
  }

  function clearDiagnosticLog(announce = true) {
    state.log = [];
    state.raw = { soc: null, socAlt: null, voltage: null, current: null };
    state.responseStats = { positive: 0, negative: 0, noResponse: 0 };
    state.adapter.canStatus = 'No comprobado';
    setText('obdLog', '');
    setText('obdRawSoc', 'F22F · sin lectura');
    setText('obdRawSocAlt', 'F231 · no consultado');
    setText('obdRawVoltage', 'F228 · tensión raw: —');
    setText('obdRawCurrent', 'F229 · corriente raw: —');
    setText('obdUpdated', 'Diagnóstico nuevo · esperando resultados');
    updateTestPanel();
    if (announce) addLog('V33: registro anterior borrado; comienza un diagnóstico nuevo.');
  }

  function summarizeCanResponses() {
    const s = state.responseStats;
    if (s.positive > 0) state.adapter.canStatus = `Respuesta ECU positiva (${s.positive})`;
    else if (s.negative > 0) state.adapter.canStatus = `ECU respondió con rechazo UDS (${s.negative})`;
    else if (s.noResponse > 0) state.adapter.canStatus = `Sin respuesta ECU (${s.noResponse} consultas)`;
    else state.adapter.canStatus = 'Sin solicitudes CAN registradas';
    updateTestPanel();
    addLog(`Resumen CAN: respuestas positivas=${s.positive}; negativas=${s.negative}; sin respuesta/timeout=${s.noResponse}.`);
  }

  async function runAdapterDiagnostics() {
    if (!state.connected || state.busy) return;
    state.busy = true;
    try {
      const elm = await writeCommand('ATI');
      const protocol = await writeCommand('ATDP');
      const protocolNumber = await writeCommand('ATDPN');
      state.adapter.elm = cleanAdapterReply(elm);
      state.adapter.protocol = cleanAdapterReply(protocol);
      state.adapter.protocolNumber = cleanAdapterReply(protocolNumber);
      if (isTesla()) {
        state.adapter.canStatus = 'No validado: falta prueba de bus CAN Tesla';
        setText('obdUpdated', 'Adaptador identificado · CAN Tesla aún sin validar');
        setText('obdSoc', 'CAN pendiente');
        setText('obdInstant', 'CAN pendiente');
        setText('obdAverage', 'CAN pendiente');
        addLog('Tesla: diagnóstico limitado a la identificación ELM/protocolo. No se han enviado PIDs Deepal ni tramas CAN arbitrarias.');
      } else {
        state.adapter.canStatus = 'Perfil Deepal seleccionado';
        setText('obdUpdated', 'Adaptador identificado · ejecuta lectura Deepal');
        addLog('Diagnóstico del adaptador completado para el perfil Deepal.');
      }
    } catch (error) {
      state.adapter.canStatus = 'Diagnóstico incompleto';
      addLog(`ERROR diagnóstico adaptador: ${error.message || error}`);
      setText('obdUpdated', 'Diagnóstico incompleto · revisar registro');
    } finally {
      state.busy = false;
      updateTestPanel();
    }
  }

  function decodeSocPrimary(bytes) {
    if (!Array.isArray(bytes) || !bytes.length) return null;
    const value = Number.parseInt(bytes[0], 16);
    return Number.isFinite(value) && value >= 0 && value <= 100 ? value : null;
  }
  function decodeSocFallback(bytes) {
    if (!Array.isArray(bytes) || bytes.length < 2) return null;
    const value = (Number.parseInt(bytes[0], 16) * 256 + Number.parseInt(bytes[1], 16)) / 10;
    return Number.isFinite(value) && value >= 0 && value <= 100 ? value : null;
  }
  function decodeUint16(bytes) {
    if (!Array.isArray(bytes) || bytes.length < 2) return null;
    const value = Number.parseInt(bytes[0], 16) * 256 + Number.parseInt(bytes[1], 16);
    return Number.isFinite(value) ? value : null;
  }
  function currentSpeedKmh() {
    const value = Number.parseFloat(el('speedNum')?.textContent || '0');
    return Number.isFinite(value) && value >= 0 ? value : 0;
  }
  function currentGpsTripDistanceKm() {
    const meters = Number(localStorage.getItem('pwa_dist') || 0);
    return Number.isFinite(meters) && meters >= 0 ? meters / 1000 : 0;
  }
  function persistTripEnergy() {
    try {
      localStorage.setItem('evcockpit_obd_trip_energy_kwh', String(state.telemetry.energyKWh));
      localStorage.setItem('evcockpit_obd_trip_distance_km', String(state.telemetry.distanceKm));
      localStorage.setItem('evcockpit_obd_trip_schema', TRIP_CONSUMPTION_SCHEMA);
    } catch (_) {}
  }
  function integrateTripConsumption(powerKw, timestamp) {
    const gpsDistanceKm = currentGpsTripDistanceKm();
    const previousAt = state.lastPowerSampleAt;
    const previousGpsDistanceKm = state.lastGpsTripDistanceKm;
    if (previousAt !== null && state.lastPowerKw !== null && previousGpsDistanceKm !== null) {
      const elapsed = (timestamp - previousAt) / 1000;
      const distanceDeltaKm = gpsDistanceKm - previousGpsDistanceKm;
      if (distanceDeltaKm < -0.001) {
        state.telemetry.energyKWh = 0;
        state.telemetry.distanceKm = 0;
        persistTripEnergy();
      } else if (elapsed > 0 && elapsed <= 8 && distanceDeltaKm >= 0 && distanceDeltaKm <= 0.20) {
        // Positive pack power = energy drawn from the battery; negative = regeneration.
        // Count energy even while stationary, but only add distance when the GPS odometer advances.
        const meanPower = (powerKw + state.lastPowerKw) / 2;
        state.telemetry.energyKWh += meanPower * elapsed / 3600;
        state.telemetry.distanceKm += distanceDeltaKm;
        persistTripEnergy();
      }
    }
    state.lastPowerSampleAt = timestamp;
    state.lastPowerKw = powerKw;
    state.lastGpsTripDistanceKm = gpsDistanceKm;
    state.telemetry.speedKmh = currentSpeedKmh();
    state.telemetry.averageKwh100 = state.telemetry.distanceKm >= 0.05
      ? state.telemetry.energyKWh / state.telemetry.distanceKm * 100 : null;
  }
  function renderBatteryTelemetry() {
    const t = state.telemetry;
    setText('obdSoc', t.socPct === null ? '—' : t.socPct.toFixed(0) + '%');
    if (t.powerKw === null) setText('obdInstant', '—');
    else if (t.speedKmh >= 3) { t.instantKwh100 = t.powerKw * 100 / t.speedKmh; setText('obdInstant', t.instantKwh100.toFixed(1) + ' kWh/100 km'); }
    else { t.instantKwh100 = null; setText('obdInstant', t.powerKw < -0.1 ? 'Carga ' + Math.abs(t.powerKw).toFixed(1) + ' kW' : t.powerKw.toFixed(1) + ' kW'); }
    setText('obdAverage', t.averageKwh100 === null ? '—' : t.averageKwh100.toFixed(1) + ' kWh/100 km');
    setText('obdTestSoc', t.socPct === null ? '—' : t.socPct.toFixed(1) + ' % (' + t.socSource + ')');
    setText('obdTestVoltage', t.voltageV === null ? '—' : t.voltageV.toFixed(1) + ' V');
    setText('obdTestCurrent', t.currentA === null ? '—' : t.currentA.toFixed(1) + ' A');
    setText('obdTestPower', t.powerKw === null ? '—' : t.powerKw.toFixed(2) + ' kW');
  }
  function resetTripConsumption() {
    state.telemetry.energyKWh = 0; state.telemetry.distanceKm = 0; state.telemetry.averageKwh100 = null; state.telemetry.instantKwh100 = null;
    state.lastPowerSampleAt = null; state.lastPowerKw = null; state.lastSpeedKmh = null; state.lastGpsTripDistanceKm = currentGpsTripDistanceKm();
    persistTripEnergy(); renderBatteryTelemetry(); addLog('Consumo medio OBD reiniciado junto con los contadores del viaje.');
  }
  async function pollDeepal() {
    if (!state.connected || state.busy || isTesla()) return;
    state.busy = true;
    try {
      const socResponse = await writeCommand(DID.soc);
      state.raw.soc = extractDid(socResponse, 'F22F'); state.raw.socAlt = null;
      let socPct = decodeSocPrimary(state.raw.soc); let socSource = 'F22F';
      if (socPct === null) {
        const fallbackResponse = await writeCommand(DID.socFallback);
        state.raw.socAlt = extractDid(fallbackResponse, 'F231'); socPct = decodeSocFallback(state.raw.socAlt);
        socSource = socPct === null ? '' : 'F231';
      }
      showRaw('soc', state.raw.soc); showRaw('socAlt', state.raw.socAlt);
      const voltageResponse = await writeCommand(DID.voltage); state.raw.voltage = extractDid(voltageResponse, 'F228'); showRaw('voltage', state.raw.voltage);
      const currentResponse = await writeCommand(DID.current); state.raw.current = extractDid(currentResponse, 'F229'); showRaw('current', state.raw.current);
      const voltageRaw = decodeUint16(state.raw.voltage); const currentRaw = decodeUint16(state.raw.current);
      const voltageV = voltageRaw === null ? null : voltageRaw / 10;
      const currentA = currentRaw === null ? null : (currentRaw - 6015) / 10;
      const plausible = voltageV !== null && voltageV >= 100 && voltageV <= 500 && currentA !== null && currentA >= -650 && currentA <= 650;
      const powerKw = plausible ? (voltageV * currentA) / 1000 : null;
      state.telemetry.socPct = socPct; state.telemetry.socSource = socSource;
      state.telemetry.voltageV = voltageV; state.telemetry.currentA = currentA; state.telemetry.powerKw = powerKw;
      state.lastRead = Date.now();
      if (powerKw !== null) integrateTripConsumption(powerKw, state.lastRead);
      else { state.lastPowerSampleAt = null; state.lastPowerKw = null; state.lastSpeedKmh = null; state.lastGpsTripDistanceKm = null; }
      renderBatteryTelemetry();
      const validDids = [];
      if (socPct !== null) validDids.push(socSource === 'F231' ? 'soc_f231' : 'soc_f22f');
      if (voltageV !== null) validDids.push('voltage'); if (currentA !== null) validDids.push('current');
      if (window.EVCockpitSheets && validDids.length > 0) window.EVCockpitSheets.onSample({
        valid: true, timestamp: state.lastRead, validDids, socRaw: state.raw.soc?.join(' ') || '', socAltRaw: state.raw.socAlt?.join(' ') || '',
        voltageRaw: state.raw.voltage?.join(' ') || '', currentRaw: state.raw.current?.join(' ') || '', socPct, socSource, voltageV, currentA, powerKw,
        instantKwh100: state.telemetry.instantKwh100, averageKwh100: state.telemetry.averageKwh100, speedKmh: state.telemetry.speedKmh,
        tripEnergyKWh: state.telemetry.energyKWh, tripDistanceKm: state.telemetry.distanceKm, raw: state.raw
      });
      setText('obdUpdated', validDids.length + '/3 señales válidas · CAN 7A1 · ' + (socSource || 'SOC sin lectura'));
      if (socSource === 'F231') addLog('SOC leído mediante DID alternativo F231 (A*256+B)/10; revisar F22F en la siguiente prueba.');
      if (powerKw === null) addLog('No se calcula potencia: tensión/corriente ausentes o fuera de rango.');
      summarizeCanResponses();
    } catch (error) { addLog('ERROR lectura Deepal: ' + (error.message || error)); setText('obdUpdated', 'Lectura interrumpida · revisar registro'); }
    finally { state.busy = false; }
  }

  async function connect(knownDevice = null) {
    if (!navigator.bluetooth) {
      renderStatus('Web Bluetooth no disponible en este navegador', false);
      addLog('Android: Chrome compatible; iPhone: navegador con Web Bluetooth como Bluefy.');
      return;
    }
    if (state.connecting || state.connected) return;
    state.connecting = true;
    renderStatus('Buscando Vgate iCar Pro 2S…', false);
    try {
      const device = knownDevice || await navigator.bluetooth.requestDevice({ acceptAllDevices: true, optionalServices: adapterProfile().optionalServices });
      state.device = device;
      try { localStorage.setItem(STORED_DEVICE_KEY, device.id); } catch (_) {}
      device.addEventListener('gattserverdisconnected', disconnectHandler);
      renderStatus(`Conectando a ${device.name || 'adaptador BLE'}…`, false);
      state.server = await device.gatt.connect();
      const bound = await bindCharacteristics(state.server);
      state.service = bound.service; state.rx = bound.rx; state.tx = bound.tx;
      await state.rx.startNotifications();
      state.rx.addEventListener('characteristicvaluechanged', onNotification);
      state.connected = true;
      state.connecting = false;
      setSetupStatus(`Vgate autorizado y conectado: ${device.name || 'adaptador BLE'}. Se intentará reconectar automáticamente en las próximas aperturas.`);
      if (window.EVCockpitSheets) window.EVCockpitSheets.beginSession({ vehicle: profile().label, adapter: adapterProfile().label });
      renderStatus(`Conectado: ${device.name || 'Vgate BLE'}`, true);
      addLog(`BLE conectado · nombre anunciado: ${device.name || 'no informado'} · plataforma: ${detectPhonePlatform()} · servicio ${state.service.uuid} · RX ${state.rx.uuid} · TX ${state.tx.uuid}`);
      await initializeAdapter();
      if (isTesla()) {
        state.adapter.canStatus = 'No validado: Vgate/CAN Tesla';
        setText('obdSoc', 'CAN pendiente'); setText('obdInstant', 'CAN pendiente'); setText('obdAverage', 'CAN pendiente');
        setText('obdUpdated', 'Vgate conectado · falta validar acceso CAN Tesla');
        renderStatus('Vgate conectado · CAN Tesla sin validar', true);
        addLog(`Perfil ${profile().label}: no se consultan DIDs Deepal. Se requiere verificar que el Vgate permita recepción CAN pasiva en el conector Tesla.`);
      } else {
        await initializeDeepal();
        await pollDeepal();
        state.timer = setInterval(pollDeepal, 2500);
        renderStatus(`Vgate conectado · ${profile().label}`, true);
      }
      updateTestPanel();
    } catch (error) {
      setSetupStatus(`No se pudo conectar: ${error.message || error}. Comprueba que el Vgate esté encendido y vuelve a intentarlo desde Configuración.`);
      addLog(`CONEXIÓN FALLIDA: ${error.message || error}`);
      renderStatus(error.name === 'NotFoundError' ? 'No se seleccionó adaptador' : 'No se pudo conectar', false);
      await cleanup(true);
    }
  }

  function disconnectHandler() {
    addLog('Adaptador BLE desconectado');
    cleanup(false);
  }

  async function cleanup(disconnectGatt = true) {
    clearInterval(state.timer); state.timer = null;
    const wasConnected = state.connected;
    state.connected = false; state.connecting = false; state.busy = false;
    if (wasConnected && window.EVCockpitSheets) window.EVCockpitSheets.endSession('OBD desconectado');
    if (state.pending) { clearTimeout(state.pending.timeout); state.pending.resolve('(conexión interrumpida)'); state.pending = null; }
    if (state.rx) { try { state.rx.removeEventListener('characteristicvaluechanged', onNotification); } catch (_) {} }
    const device = state.device;
    state.server = state.service = state.tx = state.rx = null;
    if (disconnectGatt && device?.gatt?.connected) { try { device.gatt.disconnect(); } catch (_) {} }
    renderStatus('OBD desconectado', false);
    setText('obdUpdated', 'Sin datos en directo');
    setText('obdSoc', '—'); setText('obdInstant', '—'); setText('obdAverage', '—');
    setText('obdRawSoc', 'F22F · sin lectura'); setText('obdRawSocAlt', 'F231 · no consultado'); setText('obdRawVoltage', 'F228 · tensión raw: —'); setText('obdRawCurrent', 'F229 · corriente raw: —');
    state.raw = { soc: null, socAlt: null, voltage: null, current: null };
    state.lastPowerSampleAt = null; state.lastPowerKw = null; state.lastSpeedKmh = null; state.lastGpsTripDistanceKm = null;
  }

  async function changeVehicle(nextId) {
    if (!VEHICLES[nextId] || nextId === state.profileId) return;
    if (state.connected || state.connecting) await cleanup(true);
    state.profileId = nextId;
    localStorage.setItem('evcockpit_vehicle_profile', nextId);
    state.adapter.canStatus = 'No comprobado';
    state.adapter.elm = state.adapter.protocol = state.adapter.protocolNumber = '—';
    const selector = el('obdVehicleProfile');
    if (selector) selector.value = nextId;
    setText('obdSoc', '—'); setText('obdInstant', '—'); setText('obdAverage', '—');
    state.telemetry.socPct = null; state.telemetry.voltageV = null; state.telemetry.currentA = null; state.telemetry.powerKw = null; state.lastPowerSampleAt = null; state.lastGpsTripDistanceKm = null;
    renderBatteryTelemetry();
    setText('obdUpdated', isTesla() ? 'Perfil Tesla seleccionado · CAN por validar' : 'Perfil Deepal seleccionado');
    renderStatus(`Perfil: ${profile().label} · conecta el Vgate`, false);
    addLog(`Perfil de vehículo seleccionado: ${profile().label}.`);
  }

  async function copyLog() {
    const content = [
      'EV Cockpit V37 · BLE OBD diagnóstico', `Vehicle: ${profile().label}`,
      `Adapter profile: ${adapterProfile().label}`, `Phone platform: ${detectPhonePlatform()}`, `BLE advertised name: ${state.device?.name || 'no informado'}`, `Connected: ${state.connected}`,
      `ELM: ${state.adapter.elm}`, `Protocol: ${state.adapter.protocol} (${state.adapter.protocolNumber})`,
      `CAN status: ${state.adapter.canStatus}`,
      `CAN response counts: positive=${state.responseStats.positive}; negative=${state.responseStats.negative}; no-response=${state.responseStats.noResponse}`, 
      `Raw SOC F22F: ${state.raw.soc?.join(' ') || 'none'}`,
      `Raw SOC alternate F231: ${state.raw.socAlt?.join(' ') || 'not queried'}`,
      `Raw Voltage F228: ${state.raw.voltage?.join(' ') || 'none'}`,
      `Raw Current F229: ${state.raw.current?.join(' ') || 'none'}`,
      `SOC: ${state.telemetry.socPct ?? '—'} % (${state.telemetry.socSource || 'none'})`,
      `Pack voltage: ${state.telemetry.voltageV ?? '—'} V`, `Pack current: ${state.telemetry.currentA ?? '—'} A`,
      `Pack power: ${state.telemetry.powerKw ?? '—'} kW`, `Instant consumption: ${state.telemetry.instantKwh100 ?? '—'} kWh/100km`,
      `Average consumption: ${state.telemetry.averageKwh100 ?? '—'} kWh/100km`,
      `Trip energy: ${state.telemetry.energyKWh.toFixed(4)} kWh`, `Trip distance (GPS odometer delta): ${state.telemetry.distanceKm.toFixed(4)} km`, `GPS trip odometer now: ${currentGpsTripDistanceKm().toFixed(4)} km`, `Average method: OBD pack power (positive discharge, negative regen), trapezoidal integration / GPS trip odometer delta; stationary energy included; gaps >8s excluded`,
      ...state.log
    ].join('\n');
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(content);
      } else {
        const area = document.createElement('textarea');
        area.value = content;
        area.setAttribute('readonly', '');
        area.style.position = 'fixed';
        area.style.opacity = '0';
        document.body.appendChild(area);
        area.select();
        const copied = document.execCommand('copy');
        area.remove();
        if (!copied) throw new Error('El navegador no permitió copiar al portapapeles');
      }
      setText('obdUpdated', 'Diagnóstico copiado · pega el texto en el chat');
      addLog('Diagnóstico copiado al portapapeles.');
    } catch (error) {
      addLog(`No se pudo copiar el diagnóstico: ${error.message || error}`);
      setText('obdUpdated', 'No se pudo copiar · mantén pulsado el registro para copiarlo');
    }
  }

  function detectPhonePlatform() {
    const ua = navigator.userAgent || '';
    if (/Android/i.test(ua)) return 'Android';
    if (/iPhone|iPad|iPod/i.test(ua) || (/MacIntel/.test(navigator.platform || '') && navigator.maxTouchPoints > 1)) return 'iOS/iPadOS';
    if (/Windows/i.test(ua)) return 'Windows';
    if (/Macintosh|Mac OS/i.test(ua)) return 'macOS';
    if (/Linux/i.test(ua)) return 'Linux';
    return 'No identificada';
  }

  function detectIOSBrowser() {
    const ua = navigator.userAgent || '';
    const platform = navigator.platform || '';
    const isIOS = /iPhone|iPad|iPod/i.test(ua) || (platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    if (!isIOS) return { isIOS: false, browser: '' };

    let browser = 'navegador no identificado';
    if (/Bluefy/i.test(ua)) browser = 'Bluefy';
    else if (/WebBLE/i.test(ua)) browser = 'WebBLE';
    else if (/CriOS/i.test(ua)) browser = 'Chrome';
    else if (/FxiOS/i.test(ua)) browser = 'Firefox';
    else if (/EdgiOS/i.test(ua)) browser = 'Edge';
    else if (/OPiOS/i.test(ua)) browser = 'Opera';
    else if (/DuckDuckGo/i.test(ua)) browser = 'DuckDuckGo';
    else if (/YaBrowser/i.test(ua)) browser = 'Yandex';
    else if (/Safari/i.test(ua)) browser = 'Safari';
    return { isIOS: true, browser };
  }

  function applyPlatformOBDCompatibility() {
    const platform = detectIOSBrowser();
    const bluetoothAvailable = !!navigator.bluetooth && typeof navigator.bluetooth.requestDevice === 'function';
    const strip = document.querySelector('.obd-strip');
    const notice = el('obdUnavailableNotice');
    if (!platform.isIOS || bluetoothAvailable) return true;

    // En iOS no compatible ocultamos toda la telemetría y los controles OBD,
    // evitando reservar espacio inútil en el cockpit.
    if (strip) strip.hidden = true;
    if (notice) {
      notice.textContent = `iOS · ${platform.browser}: Web Bluetooth no está disponible en este navegador. La conexión OBD2 no estará disponible; se ha ocultado el panel OBD.`;
      notice.hidden = false;
      notice.classList.add('visible');
    }
    return false;
  }

  function setSetupStatus(message) {
    setText('obdSetupStatus', message);
  }

  async function attemptRememberedDeviceReconnect() {
    if (!navigator.bluetooth || typeof navigator.bluetooth.getDevices !== 'function') {
      const message = 'Este navegador no permite recuperar permisos BLE guardados. Si aún no lo has hecho, autoriza el Vgate desde este apartado; puede ser necesario repetirlo al abrir la app.';
      addLog('V37: getDevices() no está disponible; no se puede garantizar reconexión automática.');
      setSetupStatus(message);
      return;
    }
    try {
      const devices = await navigator.bluetooth.getDevices();
      const savedId = localStorage.getItem(STORED_DEVICE_KEY);
      let device = savedId ? devices.find(item => item.id === savedId) : null;
      if (!device) {
        const message = savedId
          ? 'No se encuentra el Vgate autorizado. Comprueba que esté encendido y vuelve a autorizarlo desde aquí.'
          : 'OBD pendiente de configuración. Pulsa «Autorizar y conectar Vgate» una sola vez.';
        addLog(`V35: no se encontró el adaptador guardado entre ${devices.length} dispositivo(s) autorizado(s).`);
        setSetupStatus(message);
        return;
      }
      setSetupStatus(`Vgate ${device.name || 'autorizado'} recordado. Reconectando automáticamente…`);
      addLog(`V35: reconexión automática al dispositivo autorizado ${device.name || 'BLE sin nombre'}.`);
      await connect(device);
    } catch (error) {
      setSetupStatus(`No se pudo reconectar automáticamente: ${error.message || error}. Abre este apartado para volver a autorizarlo.`);
      addLog(`V35: reconexión automática no disponible: ${error.message || error}`);
    }
  }

  function init() {
    if (!applyPlatformOBDCompatibility()) return;
    const selector = el('obdVehicleProfile');
    if (selector) {
      selector.value = state.profileId;
      selector.addEventListener('change', async () => {
        const nextId = selector.value;
        if (!VEHICLES[nextId] || state.connected || state.connecting) return;
        await changeVehicle(nextId);
        setSetupStatus(`Perfil guardado: ${profile().label}. Pulsa «Autorizar y conectar Vgate» para vincular el adaptador.`);
      });
    }
    const setupBtn = el('obdSetupBtn');
    if (setupBtn) setupBtn.addEventListener('click', async () => {
      if (state.connected) {
        setSetupStatus('El Vgate ya está conectado.');
        return;
      }
      setSetupStatus('Selecciona el Vgate en la ventana Bluetooth del navegador…');
      await connect();
    });
    const copyBtn = el('obdCopyBtn'); if (copyBtn) copyBtn.addEventListener('click', copyLog);
    const clearBtn = el('obdClearBtn'); if (clearBtn) clearBtn.addEventListener('click', () => clearDiagnosticLog(true));
    const pollBtn = el('obdTestPoll');
    if (pollBtn) pollBtn.addEventListener('click', () => {
      clearDiagnosticLog(true);
      if (!state.connected) addLog('TEST: conecta primero el Vgate BLE.');
      else if (isTesla()) runAdapterDiagnostics();
      else pollDeepal();
    });
    const closeTest = el('obdTestClose'); if (closeTest) closeTest.addEventListener('click', () => toggleTestPanel(false));
    const settingsDiagnosticBtn = el('settingsDiagnosticBtn');
    if (settingsDiagnosticBtn) settingsDiagnosticBtn.addEventListener('click', () => {
      el('settingsOverlay')?.classList.remove('visible');
      toggleTestPanel(true);
      requestAnimationFrame(() => el('obdTestPanel')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }));
    });
    const version = el('appVersion');
    let taps = 0, tapTimer = null;
    if (version) { const tap = () => { taps++; clearTimeout(tapTimer); tapTimer = setTimeout(() => { taps = 0; }, 1800); if (taps >= 5) { taps = 0; toggleTestPanel(); } }; version.addEventListener('click', tap); version.addEventListener('keydown', event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); tap(); } }); }
    if (!navigator.bluetooth) { renderStatus('BLE no disponible aquí', false); setSetupStatus('Web Bluetooth no está disponible en este navegador.'); } else renderStatus('OBD sin conectar', false);
    setText('obdUpdated', isTesla() ? 'Perfil Tesla seleccionado · CAN por validar' : 'Perfil Deepal seleccionado');
    addLog(`V35: plataforma detectada ${detectPhonePlatform()}; perfil ${adapterProfile().label}; perfiles Deepal S05 Pro y Tesla Model 3 2026 SR/LR.`);
    addLog('El nombre mostrado en los ajustes Bluetooth del teléfono puede diferir del nombre anunciado por BLE. Se conserva el dispositivo realmente seleccionado en el selector del navegador; no se fuerza IOS-Vlink ni Android-Vlink.');
    addLog('Tesla CAN: no se lanzan PIDs ni tramas sin confirmar primero compatibilidad y mapa de señales.');
    attemptRememberedDeviceReconnect();
  }

  window.EVOBD = { resetTripConsumption, getTelemetry: () => ({ ...state.telemetry }) };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, { once: true }); else init();
  window.addEventListener('pagehide', () => cleanup(true));
})();
