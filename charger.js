/* EV Cockpit V24 · búsqueda manual del cargador más cercano.
 * Datos de ubicación OSM/Overpass; no incluye disponibilidad en tiempo real.
 */
(() => {
  'use strict';
  const ENDPOINTS = [
    'https://overpass.private.coffee/api/interpreter',
    'https://overpass-api.de/api/interpreter'
  ];
  const RADIUS = 20000;
  const state = { point: null, pending: false };
  const el = id => document.getElementById(id);

  function distanceMeters(a, b) {
    const rad = Math.PI / 180;
    const dLat = (b.lat - a.lat) * rad, dLon = (b.lon - a.lon) * rad;
    const x = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLon / 2) ** 2;
    return 6371000 * 2 * Math.atan2(Math.sqrt(x), Math.sqrt(1 - x));
  }
  function positionOf(item) {
    if (Number.isFinite(item.lat) && Number.isFinite(item.lon)) return { lat: item.lat, lon: item.lon };
    if (item.center && Number.isFinite(item.center.lat) && Number.isFinite(item.center.lon)) return { lat: item.center.lat, lon: item.center.lon };
    return null;
  }
  function isUnavailable(tags) {
    const status = String(tags.operational_status || tags.status || '').toLowerCase();
    return /broken|closed|out.of.service|disused|planned|construction/.test(status) || tags.disused === 'yes' || tags.abandoned === 'yes';
  }
  function connectorList(tags) {
    const names = { ccs:'CCS', ccs2:'CCS2', type2:'Tipo 2', type2_combo:'CCS', chademo:'CHAdeMO', tesla_supercharger:'Tesla Supercharger', tesla_destination:'Tesla', type1:'Tipo 1' };
    return Object.entries(tags).filter(([k,v]) => /^socket:/.test(k) && v && !/^(no|0|false)$/i.test(String(v)))
      .map(([k]) => names[k.slice(7)] || k.slice(7).replace(/_/g,' ')).filter((v,i,a) => a.indexOf(v) === i);
  }
  function powerOf(tags) {
    const vals=[];
    for (const [k,v] of Object.entries(tags)) if (/(output|max_power|charging_station:output)$/i.test(k)) {
      const m=String(v).match(/(\d+(?:[.,]\d+)?)/); if(m){const n=Number(m[1].replace(',','.'));if(n>0&&n<=1000)vals.push(n);}
    }
    return vals.length ? Math.max(...vals) : null;
  }
  async function fetchEndpoint(endpoint, query) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 22000);
    try {
      const response = await fetch(endpoint, { method:'POST', headers:{'Content-Type':'application/x-www-form-urlencoded;charset=UTF-8'}, body:`data=${encodeURIComponent(query)}`, signal:controller.signal, cache:'no-store' });
      if (!response.ok) throw new Error(`Overpass HTTP ${response.status}`);
      return await response.json();
    } finally { clearTimeout(timeout); }
  }
  async function search(point) {
    const query = `[out:json][timeout:20];(node["amenity"="charging_station"](around:${RADIUS},${point.lat.toFixed(5)},${point.lon.toFixed(5)});way["amenity"="charging_station"](around:${RADIUS},${point.lat.toFixed(5)},${point.lon.toFixed(5)});relation["amenity"="charging_station"](around:${RADIUS},${point.lat.toFixed(5)},${point.lon.toFixed(5)}););out center tags;`;
    let lastError;
    for (const endpoint of ENDPOINTS) {
      try { const data = await fetchEndpoint(endpoint, query); return Array.isArray(data.elements) ? data.elements : []; }
      catch (error) { lastError = error; }
    }
    throw lastError || new Error('No hay servidores Overpass disponibles');
  }
  function setStatus(message) { const node=el('chargerSearchStatus'); if(node) node.textContent=message; }
  function showResult(candidate) {
    const tags=candidate.tags, pos=candidate.position;
    const name=tags.name || tags.operator || tags.network || 'Punto de recarga';
    const distance=candidate.distance >= 1000 ? `${(candidate.distance/1000).toFixed(1)} km` : `${Math.round(candidate.distance)} m`;
    const connectors=connectorList(tags), power=powerOf(tags), capacity=Number(tags.capacity);
    const address=[tags['addr:street'],tags['addr:housenumber'],tags['addr:city']].filter(Boolean).join(' ');
    const details=[`${distance} en línea recta`, connectors.length ? connectors.join(' / ') : null, power ? `hasta ${Math.round(power)} kW` : null, Number.isFinite(capacity)&&capacity>0 ? `${capacity} plazas` : null, address || null, 'ocupación no publicada'].filter(Boolean).join(' · ');
    el('chargerResultName').textContent=name;
    el('chargerResultDetail').textContent=details;
    const coords=`${pos.lat},${pos.lon}`;
    el('chargerGoogleMaps').href=`https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(coords)}&travelmode=driving`;
    el('chargerWaze').href=`https://waze.com/ul?ll=${encodeURIComponent(coords)}&navigate=yes`;
    el('chargerSearchResult').hidden=false;
  }
  function getCurrentPosition() {
    return new Promise((resolve,reject) => {
      if (!navigator.geolocation) return reject(new Error('Este navegador no ofrece geolocalización.'));
      navigator.geolocation.getCurrentPosition(p => resolve({lat:p.coords.latitude,lon:p.coords.longitude}), reject, {enableHighAccuracy:true,timeout:15000,maximumAge:10000});
    });
  }
  async function searchNearest() {
    if (state.pending) return;
    state.pending=true;
    const button=el('chargerSearchBtn');
    button.disabled=true; button.textContent='Buscando…';
    el('chargerSearchResult').hidden=true;
    try {
      setStatus('Obteniendo tu posición GPS…');
      let point=state.point;
      try { point=await getCurrentPosition(); state.point=point; }
      catch (geoError) { if (!point) throw new Error(geoError.code===1 ? 'Permite el acceso a la ubicación para buscar cargadores.' : 'No se ha podido obtener una posición GPS válida.'); }
      setStatus('Consultando puntos de recarga cercanos…');
      const elements=await search(point);
      const candidates=elements.map(item=>{
        const tags=item.tags||{}, position=positionOf(item);
        if(!position || isUnavailable(tags)) return null;
        return {tags,position,distance:distanceMeters(point,position)};
      }).filter(c=>c && c.distance<=RADIUS).sort((a,b)=>a.distance-b.distance);
      if(!candidates.length) { setStatus('No se han encontrado puntos de recarga registrados en un radio de 20 km.'); return; }
      showResult(candidates[0]);
      setStatus('Cargador más cercano encontrado. Elige Google Maps o Waze para iniciar la ruta.');
    } catch(error) {
      console.warn('Búsqueda de cargadores:',error);
      setStatus(error.name==='AbortError' ? 'La consulta ha tardado demasiado. Inténtalo de nuevo.' : (error.message || 'No se ha podido completar la búsqueda. Comprueba GPS y conexión a internet.'));
    } finally { state.pending=false; button.disabled=false; button.textContent='⚡ Buscar cargador más cercano'; }
  }
  function settingsOpen() {
    el('settingsOverlay')?.classList.add('visible');
    updateVoiceButton();
  }
  function settingsClose() { el('settingsOverlay')?.classList.remove('visible'); }
  function updateVoiceButton() {
    const enabled=localStorage.getItem('ev_voice_enabled')!=='false';
    const button=el('settingsVoiceBtn'); if(!button) return;
    button.textContent=enabled?'🔊 Alertas de voz activadas':'🔇 Alertas de voz desactivadas';
    button.classList.toggle('muted',!enabled);
    button.setAttribute('aria-pressed',String(enabled));
  }
  function init() {
    el('settingsBtn')?.addEventListener('click',settingsOpen);
    el('settingsClose')?.addEventListener('click',settingsClose);
    el('settingsOverlay')?.addEventListener('click',event=>{if(event.target===el('settingsOverlay'))settingsClose();});
    el('settingsResetTrip')?.addEventListener('click',()=>{ if(window.confirm('¿Quieres poner a cero los contadores del viaje?')) { window.resetTrip(); setStatus(''); }});
    el('settingsVoiceBtn')?.addEventListener('click',()=>window.toggleVoice());
    el('chargerSearchBtn')?.addEventListener('click',searchNearest);
    updateVoiceButton();
    el('settingsBtn')?.setAttribute('title','Configuración y funciones extra');
  }
  window.EVCharger={updatePosition(point){state.point=point?{lat:point.lat,lon:point.lon}:null;},openSettings:settingsOpen,updateVoiceButton};
  if(document.readyState==='loading') document.addEventListener('DOMContentLoaded',init,{once:true}); else init();
})();
