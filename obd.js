/* EV Cockpit v10 - BLE OBD2 bridge for Vgate iCar Pro 2S.
 * Read-only: only ELM initialization and Mode 22 read requests are sent.
 * No ECU coding, DTC clearing, reset, or actuator commands.
 */
(() => {
  'use strict';

  const UUIDS = {
    service: [
      '000018f0-0000-1000-8000-00805f9b34fb',
      '0000fff0-0000-1000-8000-00805f9b34fb',
      '0000ffe0-0000-1000-8000-00805f9b34fb',
      'e7810a71-73ae-499d-8c15-faa9aef0c3f2',
      '6e400001-b5a3-f393-e0a9-e50e24dcca9e'
    ],
    notify: [
      '00002af0-0000-1000-8000-00805f9b34fb',
      '0000fff1-0000-1000-8000-00805f9b34fb',
      '0000ffe1-0000-1000-8000-00805f9b34fb',
      'bef8d6c9-9c21-4c9e-b632-bd58c1009f9f',
      '6e400003-b5a3-f393-e0a9-e50e24dcca9e'
    ],
    write: [
      '00002af1-0000-1000-8000-00805f9b34fb',
      '0000fff2-0000-1000-8000-00805f9b34fb',
      '0000ffe1-0000-1000-8000-00805f9b34fb',
      'bef8d6c9-9c21-4c9e-b632-bd58c1009f9f',
      '6e400002-b5a3-f393-e0a9-e50e24dcca9e'
    ]
  };
  const OPTIONAL_SERVICES = [...UUIDS.service, '0000180f-0000-1000-8000-00805f9b34fb'];
  const DID = { soc: '22F22F', voltage: '22F228', current: '22F229' };
  const encoder = new TextEncoder();
  const decoder = new TextDecoder();
  const state = {
    device: null, server: null, service: null, tx: null, rx: null,
    connected: false, connecting: false, busy: false, timer: null, pending: null,
    rxText: '', log: [], lastRead: null, raw: { soc: null, voltage: null, current: null }
  };

  const el = id => document.getElementById(id);
  const addLog = (message) => {
    const line = `${new Date().toLocaleTimeString('es-ES')} ${message}`;
    state.log.push(line);
    if (state.log.length > 120) state.log.shift();
    const logEl = el('obdLog');
    if (logEl) logEl.textContent = state.log.slice(-18).join('\n');
  };
  const setText = (id, value) => { const node = el(id); if (node) node.textContent = value; };

  function updateTestPanel() {
    setText('obdTestDevice', state.device?.name || '—');
    setText('obdTestConnection', state.connected ? 'Conectado' : (state.connecting ? 'Conectando' : 'Desconectado'));
    setText('obdTestService', state.service?.uuid || '—');
    setText('obdTestChars', state.rx && state.tx ? `${state.rx.uuid} / ${state.tx.uuid}` : '—');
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
    setText('obdStatus', message);
    const dot = el('obdDot');
    if (dot) dot.classList.toggle('connected', connected);
    updateTestPanel();
    const btn = el('obdConnectBtn');
    if (btn) {
      btn.textContent = state.connecting ? 'Conectando…' : (connected ? 'Desconectar OBD' : 'Conectar OBD');
      btn.disabled = state.connecting;
      btn.setAttribute('aria-label', state.connecting ? 'Conectando al adaptador OBD' : (connected ? 'Desconectar adaptador OBD' : 'Conectar adaptador OBD'));
    }
  }


  function onNotification(event) {
    const chunk = decoder.decode(event.target.value);
    state.rxText += chunk;
    if (state.rxText.length > 4000) state.rxText = state.rxText.slice(-2000);
    if (state.pending && state.rxText.includes('>')) {
      const response = state.rxText;
      state.rxText = '';
      const pending = state.pending;
      state.pending = null;
      clearTimeout(pending.timeout);
      pending.resolve(response.replace(/\u0000/g, '').trim());
    }
  }

  async function writeCommand(command) {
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
          pending.resolve(partial.trim() || '(sin respuesta)');
        }, command === 'ATZ' ? 2500 : 1400)
      };
    });
    state.rxText = '';
    const payload = encoder.encode(`${command}\r`);
    if (state.tx.properties.writeWithoutResponse && state.tx.writeValueWithoutResponse) {
      await state.tx.writeValueWithoutResponse(payload);
    } else {
      await state.tx.writeValue(payload);
    }
    const response = await responsePromise;
    addLog(`> ${command}  |  ${response.replace(/\s+/g, ' ').slice(0, 180)}`);
    return response;
  }

  async function bindCharacteristics(server) {
    const services = [];
    for (const uuid of UUIDS.service) {
      try { services.push(await server.getPrimaryService(uuid)); } catch (_) { /* perfil no disponible */ }
    }
    if (!services.length) {
      try {
        const discovered = await server.getPrimaryServices();
        services.push(...discovered);
      } catch (_) { /* Web Bluetooth puede limitar la enumeración */ }
    }

    for (const service of services) {
      let chars = [];
      try { chars = await service.getCharacteristics(); } catch (_) { continue; }
      let rx = UUIDS.notify.map(uuid => chars.find(c => c.uuid === uuid)).find(Boolean);
      let tx = UUIDS.write.map(uuid => chars.find(c => c.uuid === uuid)).find(Boolean);
      if (!rx) rx = chars.find(c => c.properties.notify || c.properties.indicate);
      if (!tx) tx = chars.find(c => c.properties.write || c.properties.writeWithoutResponse);
      if (rx && tx) return { service, rx, tx };
    }
    throw new Error('No se encontró un servicio BLE con canal de lectura y escritura compatible');
  }

  function extractDid(response, did) {
    const compact = response.toUpperCase().replace(/[^0-9A-F]/g, '');
    const index = compact.indexOf(`62${did}`);
    if (index < 0) return null;
    const tail = compact.slice(index + 6);
    if (tail.length < 2) return null;
    // Se conservan los bytes sin escalar: las fórmulas de los DIDs del S05
    // deben confirmarse con una captura del vehículo antes de mostrarlos como unidades.
    return tail.match(/.{2}/g)?.slice(0, 8) || null;
  }

  function showRaw(name, bytes) {
    state.raw[name] = bytes;
    const value = bytes?.join(' ') || 'sin respuesta';
    const labels = { soc: 'PID F22F · raw', voltage: 'F228 · tensión raw', current: 'F229 · corriente raw' };
    setText(`obdRaw${name[0].toUpperCase()}${name.slice(1)}`, `${labels[name] || name} : ${value}`);
  }

  async function pollOnce() {
    if (!state.connected || state.busy) return;
    state.busy = true;
    try {
      const soc = await writeCommand(DID.soc);
      showRaw('soc', extractDid(soc, 'F22F'));
      const voltage = await writeCommand(DID.voltage);
      showRaw('voltage', extractDid(voltage, 'F228'));
      const current = await writeCommand(DID.current);
      showRaw('current', extractDid(current, 'F229'));
      state.lastRead = Date.now();
      const received = [state.raw.soc, state.raw.voltage, state.raw.current].filter(Boolean).length;
      setText('obdUpdated', received === 3 ? '3/3 PID recibidos · escalas pendientes' : `${received}/3 PID recibidos · revisar registro`);
      // Escalas/offsets aún no verificados: no convertir bytes arbitrariamente a %, V o A.
      setText('obdSoc', 'Pendiente de escala');
      setText('obdInstant', 'Pendiente de escala');
      setText('obdAverage', 'Pendiente de escala');
    } catch (error) {
      addLog(`ERROR lectura: ${error.message || error}`);
      setText('obdUpdated', 'Lectura interrumpida · revisar registro');
    } finally {
      state.busy = false;
    }
  }

  async function initializeElm() {
    for (const command of ['ATZ', 'ATE0', 'ATL0', 'ATS0', 'ATH1', 'ATSP0', 'ATCAF1', 'ATSH7A1']) {
      await writeCommand(command);
      if (command === 'ATZ') await new Promise(resolve => setTimeout(resolve, 900));
    }
  }

  async function connect() {
    if (!navigator.bluetooth) {
      renderStatus('Web Bluetooth no disponible en este navegador', false);
      addLog('Este navegador no expone Web Bluetooth. Android: Chrome; iPhone: Bluefy.');
      return;
    }
    if (state.connecting || state.connected) return;
    state.connecting = true;
    renderStatus('Buscando Vgate…', false);
    try {
      const device = await navigator.bluetooth.requestDevice({
        acceptAllDevices: true,
        optionalServices: OPTIONAL_SERVICES
      });
      state.device = device;
      device.addEventListener('gattserverdisconnected', disconnectHandler);
      renderStatus(`Conectando a ${device.name || 'adaptador BLE'}…`, false);
      state.server = await device.gatt.connect();
      const bound = await bindCharacteristics(state.server);
      state.service = bound.service;
      state.rx = bound.rx;
      state.tx = bound.tx;
      await state.rx.startNotifications();
      state.rx.addEventListener('characteristicvaluechanged', onNotification);
      state.connected = true;
      state.connecting = false;
      renderStatus(`Conectado: ${device.name || 'Vgate BLE'}`, true);
      addLog(`BLE conectado · servicio ${state.service.uuid} · RX ${state.rx.uuid} · TX ${state.tx.uuid}`);
      updateTestPanel();
      await initializeElm();
      addLog('ELM327 inicializado · cabecera de solicitud 7A1 / sin filtro de respuesta');
      await pollOnce();
      state.timer = setInterval(pollOnce, 2500);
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
    clearInterval(state.timer);
    state.timer = null;
    state.connected = false;
    state.connecting = false;
    state.busy = false;
    if (state.pending) {
      clearTimeout(state.pending.timeout);
      state.pending.resolve('(conexión interrumpida)');
      state.pending = null;
    }
    if (state.rx) {
      try { state.rx.removeEventListener('characteristicvaluechanged', onNotification); } catch (_) {}
    }
    const device = state.device;
    state.server = state.service = state.tx = state.rx = null;
    if (disconnectGatt && device?.gatt?.connected) {
      try { device.gatt.disconnect(); } catch (_) {}
    }
    renderStatus('OBD desconectado', false);
    updateTestPanel();
    setText('obdUpdated', 'Sin datos en directo');
    setText('obdSoc', '—');
    setText('obdInstant', '—');
    setText('obdAverage', '—');
    setText('obdRawSoc', 'PID F22F · sin lectura');
    setText('obdRawVoltage', 'F228 · tensión raw: —');
    setText('obdRawCurrent', 'F229 · corriente raw: —');
  }

  function copyLog() {
    const content = [
      'EV Cockpit BLE OBD log',
      `Device: ${state.device?.name || 'unknown'}`,
      `Connected: ${state.connected}`,
      `Raw SOC F22F: ${state.raw.soc?.join(' ') || 'none'}`,
      `Raw Voltage F228: ${state.raw.voltage?.join(' ') || 'none'}`,
      `Raw Current F229: ${state.raw.current?.join(' ') || 'none'}`,
      ...state.log
    ].join('\n');
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(content).then(() => setText('obdUpdated', 'Registro copiado')).catch(() => addLog('No se pudo copiar el registro'));
    } else {
      addLog('Portapapeles no disponible en este navegador');
    }
  }

  function init() {
    const connectBtn = el('obdConnectBtn');
    if (connectBtn) connectBtn.addEventListener('click', () => {
      if (state.connected) cleanup(true);
      else if (!state.connecting) connect();
    });
    const copyBtn = el('obdCopyBtn');
    if (copyBtn) copyBtn.addEventListener('click', copyLog);
    const pollBtn = el('obdTestPoll');
    if (pollBtn) pollBtn.addEventListener('click', () => { if (state.connected) pollOnce(); else addLog('TEST: conecta primero el adaptador BLE.'); });
    const closeTest = el('obdTestClose');
    if (closeTest) closeTest.addEventListener('click', () => toggleTestPanel(false));
    // Acceso discreto: cinco pulsaciones sobre la versión del footer abren el panel oculto.
    const version = el('appVersion');
    let taps = 0, tapTimer = null;
    if (version) version.addEventListener('click', () => { taps++; clearTimeout(tapTimer); tapTimer = setTimeout(() => { taps = 0; }, 1800); if (taps >= 5) { taps = 0; toggleTestPanel(); } });
    if (!navigator.bluetooth) renderStatus('BLE no disponible aquí', false);
    else renderStatus('OBD sin conectar', false);
    addLog('Módulo BLE listo. Lecturas Mode 22 configuradas: F22F, F228, F229.');
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, { once: true });
  else init();
  window.addEventListener('pagehide', () => cleanup(true));
})();
