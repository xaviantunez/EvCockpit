/* EV Cockpit V27 · MITECO + DGT DATEX2 + respaldo OSM/Overpass.
 * Los datos del catálogo son estáticos: no confirman disponibilidad en tiempo real.
 */
(() => {
  'use strict';
  // Réplicas globales gratuitas. Se prueban en secuencia para tolerar caídas/saturación.
  const ENDPOINTS = [
    'https://overpass.private.coffee/api/interpreter',
    'https://z.overpass-api.de/api/interpreter',
    'https://lz4.overpass-api.de/api/interpreter',
    'https://maps.mail.ru/osm/tools/overpass/api/interpreter'
  ];
  const RADIUS = 20000;
  const MITECO_CSV = 'https://energia.serviciosmin.gob.es/Ripree/ExportarInstalaciones/Export';
  // Descarga directa del recurso DATEX2 publicado por el Punto de Acceso Nacional.
  // Evita depender de una llamada adicional a la API CKAN de metadatos.
  const DGT_DATEX_URL = 'https://nap.dgt.es/datex2/v3/miterd/EnergyInfrastructureTablePublication/electrolineras.xml';
  const state = { point: null, heading: null, pending: false };
  const catalogCache = { records: null, fetchedAt: 0, pending: null };
  const CATALOG_TTL = 24 * 60 * 60 * 1000;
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
  function normalizeKey(value) {
    return String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
  }
  function parseCsv(text) {
    const firstLine = (text.split(/\r?\n/, 1)[0] || '');
    const delimiters = [';', ',', '\t'];
    const delimiter = delimiters.sort((a,b) => firstLine.split(a).length - firstLine.split(b).length).pop();
    const rows=[]; let row=[], cell='', quoted=false;
    for(let i=0;i<text.length;i++) {
      const ch=text[i];
      if(ch==='"' && quoted && text[i+1]==='"'){cell+='"';i++;continue;}
      if(ch==='"'){quoted=!quoted;continue;}
      if(ch===delimiter && !quoted){row.push(cell);cell='';continue;}
      if((ch==='\n'||ch==='\r')&&!quoted){if(ch==='\r'&&text[i+1]==='\n')i++;row.push(cell);if(row.some(v=>v.trim()))rows.push(row);row=[];cell='';continue;}
      cell+=ch;
    }
    row.push(cell);if(row.some(v=>v.trim()))rows.push(row);
    if(rows.length<2) throw new Error('El CSV oficial no contiene filas reconocibles');
    const headers=rows.shift().map(v=>v.replace(/^\uFEFF/, '').trim());
    return rows.map(values=>Object.fromEntries(headers.map((h,i)=>[normalizeKey(h),String(values[i]??'').trim()])));
  }
  function firstField(row, names) {
    for(const name of names){const value=row[normalizeKey(name)];if(value!==undefined&&value!=='')return value;}
    return '';
  }
  function parseCoordinatePair(value) {
    const m=String(value||'').match(/(-?\d{1,3}(?:[.,]\d+)?)\s*[,; ]\s*(-?\d{1,3}(?:[.,]\d+)?)/);
    if(!m)return null;
    const a=Number(m[1].replace(',','.')),b=Number(m[2].replace(',','.'));
    if(!Number.isFinite(a)||!Number.isFinite(b))return null;
    // Para el ámbito español distinguimos el orden por el rango geográfico.
    // España: longitud aprox. -18..5 y latitud 27..44.
    if(a>=-18.5&&a<=5.5&&b>=27&&b<=44.5) return {lat:b,lon:a}; // lon,lat (WKT)
    if(a>=27&&a<=44.5&&b>=-18.5&&b<=5.5) return {lat:a,lon:b}; // lat,lon
    if(Math.abs(a)>90&&Math.abs(b)<=90) return {lat:b,lon:a};
    if(Math.abs(b)>90&&Math.abs(a)<=90) return {lat:a,lon:b};
    return null; // orden ambiguo: mejor no colocar un cargador en coordenadas dudosas
  }
  function officialRecords(csvText) {
    const rows=parseCsv(csvText), records=[];
    for(const row of rows){
      const latRaw=firstField(row,['latitud','latitude','lat','coordenada y','y']);
      const lonRaw=firstField(row,['longitud','longitude','lon','lng','coordenada x','x']);
      let position=null;
      if(latRaw&&lonRaw){const lat=Number(latRaw.replace(',','.')),lon=Number(lonRaw.replace(',','.'));if(Number.isFinite(lat)&&Number.isFinite(lon)&&Math.abs(lat)<=90&&Math.abs(lon)<=180)position={lat,lon};}
      if(!position){
        const geometry=firstField(row,['coordenadas','coordenada','geometry','geom','wkt','ubicacion','location','posicion']);
        position=parseCoordinatePair(geometry);
      }
      if(!position) continue;
      const tags={
        name:firstField(row,['nombre','denominacion','estacion','instalacion','nombre instalacion','nombre del punto de recarga']),
        operator:firstField(row,['titular','operador','empresa','razon social']),
        connector:firstField(row,['tipo conector','conector','conectores','tipo de conector']),
        power:firstField(row,['potencia','potencia kw','potencia maxima','potencia maxima kw']),
        address:firstField(row,['direccion','direccion completa','via']),
        town:firstField(row,['municipio','localidad','poblacion']),
        province:firstField(row,['provincia']),
        status:firstField(row,['estado','situacion','estado operativo'])
      };
      records.push({position,tags,source:'MITECO'});
    }
    if(!records.length) throw new Error('No se han podido reconocer coordenadas en el CSV del MITECO');
    return records;
  }
  function decodeCsvBuffer(buffer) {
    const bytes = new Uint8Array(buffer);
    // RIPREE publica el CSV en UTF-16LE (normalmente con BOM); admitir también UTF-8.
    if ((bytes.length >= 2 && bytes[0] === 0xFF && bytes[1] === 0xFE) ||
        (bytes.length >= 4 && bytes[1] === 0x00 && bytes[3] === 0x00)) {
      return new TextDecoder('utf-16le').decode(buffer).replace(/^\uFEFF/, '');
    }
    if (bytes.length >= 2 && bytes[0] === 0xFE && bytes[1] === 0xFF) {
      return new TextDecoder('utf-16be').decode(buffer).replace(/^\uFEFF/, '');
    }
    return new TextDecoder('utf-8').decode(buffer).replace(/^\uFEFF/, '');
  }
  async function fetchMiteco() {
    const controller=new AbortController();const timeout=setTimeout(()=>controller.abort(),30000);
    try {
      const response=await fetch(MITECO_CSV,{method:'GET',headers:{'Accept':'text/csv,application/octet-stream;q=0.9,*/*;q=0.8'},signal:controller.signal,cache:'no-store',credentials:'omit',mode:'cors'});
      if(!response.ok) throw new Error(`HTTP ${response.status}`);
      const text=decodeCsvBuffer(await response.arrayBuffer());
      if(!text || /<html|<!doctype/i.test(text.slice(0,500))) throw new Error('La descarga oficial no ha devuelto un CSV');
      return officialRecords(text);
    } catch(error) {
      if(error.name==='AbortError') throw new Error('tiempo de espera agotado al consultar MITECO');
      throw error;
    } finally {clearTimeout(timeout);}
  }
  function xmlName(node) { return String(node.localName || node.nodeName || '').split(':').pop().toLowerCase(); }
  function xmlDesc(node, names) {
    const wanted = new Set(names.map(x => x.toLowerCase()));
    return Array.from(node.getElementsByTagName('*')).filter(x => wanted.has(xmlName(x)));
  }
  function xmlText(node, names) {
    const found = xmlDesc(node, names).find(x => String(x.textContent || '').trim());
    return found ? String(found.textContent).trim() : '';
  }
  function nodeValue(node) {
    if (!node) return '';
    // DATEX2 puede envolver el texto en descriptor/value o values/value.
    const values = Array.from(node.getElementsByTagName('*'))
      .filter(x => ['value','descriptor','text'].includes(xmlName(x)))
      .map(x => String(x.textContent || '').trim()).filter(Boolean);
    if (values.length) return values[0];
    return String(node.textContent || '').trim();
  }
  function directOrDescendant(node, names) {
    const wanted = new Set(names.map(x => x.toLowerCase()));
    const all = [node, ...Array.from(node.getElementsByTagName('*'))];
    return all.find(x => wanted.has(xmlName(x))) || null;
  }
  function parseDatex2(xmlTextValue) {
    const doc = new DOMParser().parseFromString(xmlTextValue, 'application/xml');
    if (doc.querySelector('parsererror')) throw new Error('XML DATEX2 no válido');
    const sites = Array.from(doc.getElementsByTagName('*')).filter(node => xmlName(node) === 'energyinfrastructuresite');
    const records=[];
    // DATEX II EnergyInfrastructureTablePublication: Table > Site > Station > RefillPoint.
    // La coordenada normalmente se encuentra en Site.siteLocation.pointByCoordinates.pointCoordinates.
    for (const site of sites) {
      const coordinateNodes = Array.from(site.getElementsByTagName('*')).filter(node => xmlName(node) === 'pointcoordinates');
      let position = null;
      for (const coord of coordinateNodes) {
        const latNode = directOrDescendant(coord, ['latitude']);
        const lonNode = directOrDescendant(coord, ['longitude']);
        const lat = Number(nodeValue(latNode).replace(',', '.'));
        const lon = Number(nodeValue(lonNode).replace(',', '.'));
        if (Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat)<=90 && Math.abs(lon)<=180) { position={lat,lon}; break; }
      }
      // Algunas publicaciones colocan pointCoordinates directamente dentro del sitio.
      if (!position) continue;
      const siteName = directOrDescendant(site, ['name']);
      const operatorNode = directOrDescendant(site, ['operator']);
      const addressNode = directOrDescendant(site, ['detailedaddressinformation','addressline']);
      const cityNode = directOrDescendant(site, ['city','municipality']);
      const provinceNode = directOrDescendant(site, ['province']);
      const powerNodes = Array.from(site.getElementsByTagName('*')).filter(x => ['maxpoweratsocket','maximumcapacity','ratedpower','maxpower'].includes(xmlName(x)));
      let maxPower = null;
      for (const n of powerNodes) {
        const value = Number(nodeValue(n).replace(',', '.'));
        if (Number.isFinite(value) && value > 0) { maxPower = value > 1000 ? value/1000 : value; break; }
      }
      const tags = {
        name: nodeValue(siteName), operator: nodeValue(operatorNode),
        address: nodeValue(addressNode), town: nodeValue(cityNode),
        province: nodeValue(provinceNode), power: maxPower ? String(maxPower) : ''
      };
      records.push({position,tags,source:'DGT DATEX2'});
    }
    // Fallback tolerante para ficheros DATEX2 que no incluyan el wrapper Site esperado.
    if (!records.length) {
      const coords = Array.from(doc.getElementsByTagName('*')).filter(node => xmlName(node)==='pointcoordinates');
      for (const coord of coords) {
        const lat=Number(nodeValue(directOrDescendant(coord,['latitude'])).replace(',','.'));
        const lon=Number(nodeValue(directOrDescendant(coord,['longitude'])).replace(',','.'));
        if (!Number.isFinite(lat)||!Number.isFinite(lon)||Math.abs(lat)>90||Math.abs(lon)>180) continue;
        let parent=coord;
        for(let i=0;i<8&&parent.parentElement;i++) { parent=parent.parentElement; if(xmlName(parent)==='energyinfrastructuresite') break; }
        records.push({position:{lat,lon},tags:{name:nodeValue(directOrDescendant(parent,['name']))},source:'DGT DATEX2'});
      }
    }
    if(!records.length) throw new Error('DATEX2 descargado, pero no se han reconocido emplazamientos con coordenadas');
    return records;
  }
  async function fetchTimeout(url, options={}, ms=22000) {
    const controller=new AbortController(), timer=setTimeout(()=>controller.abort(),ms);
    try { return await fetch(url,{...options,signal:controller.signal,cache:'no-store',credentials:'omit'}); }
    catch(e) { if(e.name==='AbortError') throw new Error('tiempo de espera agotado'); throw e; }
    finally { clearTimeout(timer); }
  }
  async function fetchDgt() {
    const response=await fetchTimeout(DGT_DATEX_URL,{headers:{'Accept':'application/xml,text/xml,*/*;q=0.8'}},45000);
    if(!response.ok) throw new Error(`DATEX2 DGT HTTP ${response.status}`);
    const xml=await response.text();
    if(!xml || /<html|<!doctype/i.test(xml.slice(0,500))) throw new Error('DGT no ha devuelto el XML DATEX2');
    return parseDatex2(xml);
  }
  function mergeOfficialRecords(records) {
    const merged=[];
    for(const record of records) {
      const found=merged.find(x=>distanceMeters(x.position,record.position)<=75);
      if(!found) { merged.push({...record,tags:{...record.tags},sources:[record.source]}); continue; }
      for(const [k,v] of Object.entries(record.tags||{})) if(!found.tags[k]&&v) found.tags[k]=v;
      if(!found.sources.includes(record.source)) found.sources.push(record.source);
      found.source=found.sources.join(' + ');
    }
    return merged;
  }
  async function loadOfficialCatalogs() {
    if (catalogCache.records && Date.now() - catalogCache.fetchedAt < CATALOG_TTL) return catalogCache.records;
    if (catalogCache.pending) return catalogCache.pending;
    catalogCache.pending = (async () => {
      const settled = await Promise.allSettled([fetchMiteco(), fetchDgt()]);
      const records = [], sourceStatus = [];
      if (settled[0].status === 'fulfilled') { records.push(...settled[0].value); sourceStatus.push(`MITECO ${settled[0].value.length}`); }
      else { sourceStatus.push('MITECO no disponible'); console.warn('MITECO:', settled[0].reason); }
      if (settled[1].status === 'fulfilled') { records.push(...settled[1].value); sourceStatus.push(`DGT ${settled[1].value.length}`); }
      else { sourceStatus.push('DGT no disponible'); console.warn('DGT:', settled[1].reason); }
      if (!records.length) { catalogCache.lastError = sourceStatus.join(' · '); throw new Error(catalogCache.lastError); }
      catalogCache.records = mergeOfficialRecords(records);
      catalogCache.fetchedAt = Date.now();
      catalogCache.sourceStatus = sourceStatus;
      catalogCache.lastError = '';
      return catalogCache.records;
    })();
    try { return await catalogCache.pending; }
    finally { catalogCache.pending = null; }
  }
  function bearingDegrees(from,to) {
    const rad=Math.PI/180, y=Math.sin((to.lon-from.lon)*rad)*Math.cos(to.lat*rad);
    const x=Math.cos(from.lat*rad)*Math.sin(to.lat*rad)-Math.sin(from.lat*rad)*Math.cos(to.lat*rad)*Math.cos((to.lon-from.lon)*rad);
    return (Math.atan2(y,x)*180/Math.PI+360)%360;
  }
  function isAhead(point, position) {
    if(!Number.isFinite(state.heading)) return true;
    const diff=Math.abs(((bearingDegrees(point,position)-state.heading+540)%360)-180);
    return diff<=65;
  }
  function candidatesFrom(records, point) {
    return records.map(record=>{
      const distance=distanceMeters(point,record.position);
      if(distance>RADIUS || distance<20 || !isAhead(point,record.position)) return null;
      const tags=record.tags||{};
      if(isUnavailable(tags)) return null;
      return {tags,position:record.position,distance,source:record.source};
    }).filter(Boolean).sort((a,b)=>a.distance-b.distance);
  }
  async function fetchEndpoint(endpoint, query) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 16000);
    try {
      const response = await fetch(endpoint, { method:'POST', headers:{'Content-Type':'application/x-www-form-urlencoded;charset=UTF-8','Accept':'application/json'}, body:`data=${encodeURIComponent(query)}`, signal:controller.signal, cache:'no-store', credentials:'omit', referrerPolicy:'strict-origin-when-cross-origin' });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const data = await response.json();
      if (!Array.isArray(data.elements) || data.remark) throw new Error(data.remark || 'respuesta Overpass no válida');
      return data;
    } catch (error) {
      if (error.name === 'AbortError') throw new Error('tiempo de espera agotado');
      throw error;
    } finally { clearTimeout(timeout); }
  }
  async function search(point) {
    const query = `[out:json][timeout:20];(node["amenity"="charging_station"](around:${RADIUS},${point.lat.toFixed(5)},${point.lon.toFixed(5)});way["amenity"="charging_station"](around:${RADIUS},${point.lat.toFixed(5)},${point.lon.toFixed(5)});relation["amenity"="charging_station"](around:${RADIUS},${point.lat.toFixed(5)},${point.lon.toFixed(5)}););out center tags;`;
    const failures=[];
    for (let i=0; i<ENDPOINTS.length; i++) {
      const endpoint=ENDPOINTS[i];
      setStatus(`Buscando cargadores… servidor ${i+1}/${ENDPOINTS.length}`);
      try { const data = await fetchEndpoint(endpoint, query); return data.elements; }
      catch (error) { failures.push(`${new URL(endpoint).hostname}: ${error.message}`); }
    }
    console.warn('Todos los servidores Overpass han fallado:', failures);
    throw new Error(`No se han podido consultar las fuentes de cargadores. Catálogos oficiales: ${catalogCache.lastError || 'sin datos utilizables'}. OpenStreetMap: los cuatro servidores han fallado (${failures.map(x=>x.split(':')[1]?.trim()||x).join(' / ')}).`);
  }
  function setStatus(message) { const node=el('chargerSearchStatus'); if(node) node.textContent=message; }
  function showResult(candidate) {
    const tags=candidate.tags, pos=candidate.position;
    const name=tags.name || tags.operator || tags.network || 'Punto de recarga';
    const distance=candidate.distance >= 1000 ? `${(candidate.distance/1000).toFixed(1)} km` : `${Math.round(candidate.distance)} m`;
    const connectors=connectorList(tags), power=powerOf(tags) || Number(String(tags.power||'').replace(',','.')) || null, capacity=Number(tags.capacity);
    const address=[tags.address || [tags['addr:street'],tags['addr:housenumber'],tags['addr:city']].filter(Boolean).join(' '),tags.town,tags.province].filter(Boolean).join(', ');
    const connectorText=connectors.length ? connectors.join(' / ') : (tags.connector || null);
    const details=[`${distance} en línea recta`, connectorText, power ? `hasta ${Math.round(power)} kW` : null, Number.isFinite(capacity)&&capacity>0 ? `${capacity} plazas` : null, address || null, `fuente: ${candidate.source||'OpenStreetMap'}`, 'disponibilidad no confirmada'].filter(Boolean).join(' · ');
    el('chargerResultName').textContent=name;
    el('chargerResultDetail').textContent=details;
    const coords=`${pos.lat},${pos.lon}`;
    el('chargerGoogleMaps').href=`https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(coords)}&travelmode=driving`;
    el('chargerWaze').href=`https://waze.com/ul?ll=${encodeURIComponent(coords)}&navigate=yes`;
    const reve=el('chargerReve'); if(reve) reve.href='https://www.mapareve.es/';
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
      let records=[]; let sourceStatus=[]; let candidates=[]; let sourceLabel='';
      try {
        setStatus('Consultando catálogos oficiales MITECO y DGT…');
        records=await loadOfficialCatalogs();
        sourceStatus=catalogCache.sourceStatus || [];
        candidates=candidatesFrom(records,point);
        sourceLabel=sourceStatus.filter(x=>!x.includes('no disponible')).join(' + ');
        setStatus(`Catálogos oficiales: ${sourceStatus.join(' · ')}. ${records.length} ubicaciones consolidadas; buscando el más próximo…`);
      } catch(catalogError) {
        sourceStatus=[catalogError.message];
        console.warn('Catálogos oficiales no disponibles:',catalogError);
      }
      if(!candidates.length){
        setStatus(`Catálogo oficial: ${records.length ? records.length+' registros recibidos, sin cargadores que cumplan distancia y dirección' : sourceStatus.join(' · ')}. Consultando OpenStreetMap…`);
        const elements=await search(point);
        const osm=elements.map(item=>({position:positionOf(item),tags:item.tags||{},source:'OpenStreetMap'})).filter(item=>item.position);
        candidates=candidatesFrom(osm,point); sourceLabel='OpenStreetMap';
      }
      if(!candidates.length){setStatus(`No se han encontrado cargadores por delante en un radio de 20 km. Fuentes: ${sourceStatus.join(' · ')} + OSM.`);return;}
      showResult(candidates[0]);
      setStatus(`Punto más cercano encontrado en ${candidates[0].source||sourceLabel}. Datos estáticos: no confirman disponibilidad. Para comprobarla, abre REVE; la API requiere una clave autorizada.`);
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
  window.EVCharger={updatePosition(point,heading){state.point=point?{lat:point.lat,lon:point.lon}:null;state.heading=Number.isFinite(heading)?heading:null;},openSettings:settingsOpen,updateVoiceButton};
  if(document.readyState==='loading') document.addEventListener('DOMContentLoaded',init,{once:true}); else init();
})();
