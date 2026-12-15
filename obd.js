/* EV Cockpit V18 · transporte BLE común + perfiles de vehículo.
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
  const DID = { soc: '22F22F', voltage: '22F228', current: '22F229' };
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
    raw: { soc: null, voltage: null, current: null },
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
    const btn = el('obdConnectBtn');
    if (btn) {
      btn.textContent = state.connecting ? 'Conectando…' : (connected ? 'OBD CONECTADO · DESCONECTAR' : 'OBD DESCONECTADO');
      btn.disabled = state.connecting;
      btn.classList.toggle('connected', !!connected && !state.connecting);
      btn.classList.toggle('connecting', !!state.connecting);
      btn.setAttribute('aria-label', state.connecting ? 'Conectando al adaptador OBD' : (connected ? 'OBD conectado. Pulsar para desconectar' : 'OBD desconectado. Pulsar para seleccionar vehículo'));
      btn.setAttribute('aria-expanded', String(!connected && !state.connecting && !el('obdVehiclePicker')?.hidden));
    }
  }

  function showVehiclePicker(show) {
    const picker = el('obdVehiclePicker');
    const select = el('obdVehicleProfile');
    if (!picker || !select) return;
    picker.hidden = !show;
    if (show) { select.value = ''; select.focus(); }
    const btn = el('obdConnectBtn');
    if (btn) btn.setAttribute('aria-expanded', String(show));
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
    const labels = { soc: 'PID F22F · raw', voltage: 'F228 · tensión raw', current: 'F229 · corriente raw' };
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
    for (const command of ['ATSP0', 'ATCAF1', 'ATSH7A1']) await writeCommand(command);
    addLog('Perfil Deepal: cabecera 7A1 preparada; DIDs F22F/F228/F229 pendientes de validar en unidades/escalas.');
  }

  function clearDiagnosticLog(announce = true) {
    state.log = [];
    state.raw = { soc: null, voltage: null, current: null };
    state.responseStats = { positive: 0, negative: 0, noResponse: 0 };
    state.adapter.canStatus = 'No comprobado';
    setText('obdLog', '');
    setText('obdRawSoc', 'PID F22F · sin lectura');
    setText('obdRawVoltage', 'F228 · tensión raw: —');
    setText('obdRawCurrent', 'F229 · corriente raw: —');
    setText('obdUpdated', 'Diagnóstico nuevo · esperando resultados');
    updateTestPanel();
    if (announce) addLog('V32: registro anterior borrado; comienza un diagnóstico nuevo.');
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

  async function pollDeepal() {
    if (!state.connected || state.busy || isTesla()) return;
    state.busy = true;
    try {
      const soc = await writeCommand(DID.soc);
      showRaw('soc', extractDid(soc, 'F22F'));
      const voltage = await writeCommand(DID.voltage);
      showRaw('voltage', extractDid(voltage, 'F228'));
      const current = await writeCommand(DID.current);
      showRaw('current', extractDid(current, 'F229'));
      state.lastRead = Date.now();
      const validDids = ['soc','voltage','current'].filter(key => Array.isArray(state.raw[key]) && state.raw[key].length > 0);
      const received = validDids.length;
      if (window.EVCockpitSheets && received > 0) window.EVCockpitSheets.onSample({ valid: true, timestamp: state.lastRead, validDids, socRaw: state.raw.soc?.join(' ') || '', voltageRaw: state.raw.voltage?.join(' ') || '', currentRaw: state.raw.current?.join(' ') || '', raw: state.raw });
      setText('obdUpdated', `${received}/3 DIDs recibidos · escalas pendientes`);
      // No convertir los bytes a unidades hasta disponer de una captura validada del S05.
      setText('obdSoc', 'Pendiente escala');
      setText('obdInstant', 'Pendiente escala');
      setText('obdAverage', 'Pendiente escala');
      summarizeCanResponses();
    } catch (error) {
      addLog(`ERROR lectura Deepal: ${error.message || error}`);
      setText('obdUpdated', 'Lectura interrumpida · revisar registro');
    } finally {
      state.busy = false;
    }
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
    setText('obdRawSoc', 'PID F22F · sin lectura'); setText('obdRawVoltage', 'F228 · tensión raw: —'); setText('obdRawCurrent', 'F229 · corriente raw: —');
    state.raw = { soc: null, voltage: null, current: null };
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
    setText('obdUpdated', isTesla() ? 'Perfil Tesla seleccionado · CAN por validar' : 'Perfil Deepal seleccionado');
    renderStatus(`Perfil: ${profile().label} · conecta el Vgate`, false);
    addLog(`Perfil de vehículo seleccionado: ${profile().label}.`);
  }

  async function copyLog() {
    const content = [
      'EV Cockpit V32 · BLE OBD diagnóstico', `Vehicle: ${profile().label}`,
      `Adapter profile: ${adapterProfile().label}`, `Phone platform: ${detectPhonePlatform()}`, `BLE advertised name: ${state.device?.name || 'no informado'}`, `Connected: ${state.connected}`,
      `ELM: ${state.adapter.elm}`, `Protocol: ${state.adapter.protocol} (${state.adapter.protocolNumber})`,
      `CAN status: ${state.adapter.canStatus}`,
      `CAN response counts: positive=${state.responseStats.positive}; negative=${state.responseStats.negative}; no-response=${state.responseStats.noResponse}`, 
      `Raw SOC F22F: ${state.raw.soc?.join(' ') || 'none'}`,
      `Raw Voltage F228: ${state.raw.voltage?.join(' ') || 'none'}`,
      `Raw Current F229: ${state.raw.current?.join(' ') || 'none'}`,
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

  async function attemptRememberedDeviceReconnect() {
    if (!navigator.bluetooth || typeof navigator.bluetooth.getDevices !== 'function') {
      addLog('V32: este Chrome no ofrece recuperación de dispositivos BLE autorizados; se mantiene conexión manual.');
      return;
    }
    try {
      const devices = await navigator.bluetooth.getDevices();
      const savedId = localStorage.getItem(STORED_DEVICE_KEY);
      let device = savedId ? devices.find(item => item.id === savedId) : null;
      if (!device && devices.length === 1) device = devices[0];
      if (!device) {
        addLog(`V32: ${devices.length} dispositivo(s) BLE autorizado(s); selecciona el Vgate con el botón OBD.`);
        return;
      }
      addLog(`V32: intentando recuperar el dispositivo autorizado ${device.name || 'BLE sin nombre'} sin abrir el selector.`);
      await connect(device);
    } catch (error) {
      addLog(`V32: reconexión automática no disponible (${error.message || error}); utiliza el botón OBD para seleccionar el Vgate.`);
    }
  }

  function init() {
    if (!applyPlatformOBDCompatibility()) return;
    const selector = el('obdVehicleProfile');
    if (selector) selector.addEventListener('change', async () => {
      const nextId = selector.value;
      if (!VEHICLES[nextId] || state.connected || state.connecting) return;
      await changeVehicle(nextId);
      showVehiclePicker(false);
      connect();
    });
    const connectBtn = el('obdConnectBtn');
    if (connectBtn) connectBtn.addEventListener('click', () => {
      if (state.connected) { showVehiclePicker(false); cleanup(true); }
      else if (!state.connecting) showVehiclePicker(!!el('obdVehiclePicker')?.hidden);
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
    if (!navigator.bluetooth) renderStatus('BLE no disponible aquí', false); else renderStatus('OBD sin conectar', false);
    setText('obdUpdated', isTesla() ? 'Perfil Tesla seleccionado · CAN por validar' : 'Perfil Deepal seleccionado');
    addLog(`V32: plataforma detectada ${detectPhonePlatform()}; perfil ${adapterProfile().label}; perfiles Deepal S05 Pro y Tesla Model 3 2026 SR/LR.`);
    addLog('El nombre mostrado en los ajustes Bluetooth del teléfono puede diferir del nombre anunciado por BLE. Se conserva el dispositivo realmente seleccionado en el selector del navegador; no se fuerza IOS-Vlink ni Android-Vlink.');
    addLog('Tesla CAN: no se lanzan PIDs ni tramas sin confirmar primero compatibilidad y mapa de señales.');
    attemptRememberedDeviceReconnect();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, { once: true }); else init();
  window.addEventListener('pagehide', () => cleanup(true));
})();
