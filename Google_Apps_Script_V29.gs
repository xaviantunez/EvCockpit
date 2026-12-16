/** EV Cockpit V29 — receptor seguro e idempotente para Google Sheets.
 * Configurar SHEET_ID, SHEET_NAME y SECRET antes de desplegar.
 * No crea pestañas ni modifica encabezados. Requiere que la fila 1 tenga columnas
 * reconocibles (fecha/hora, viaje, vehículo, adaptador y/o campos RAW).
 */
const CONFIG = {
  SHEET_ID: '1A9L4lziLzSJq4Nk5PwIq1sAB7vdR2XmLj7sL9uxX9BY',
  SHEET_NAME: 'registro',
  SECRET: 'CAMBIA_ESTA_CLAVE_POR_UNA_LARGA_Y_ALEATORIA',
  TIMEZONE: 'Europe/Madrid'
};

function doPost(e) {
  const lock = LockService.getScriptLock();
  try {
    const body = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    if (!constantTimeEquals_(String(body.token || ''), CONFIG.SECRET)) return json_({ok:false,error:'unauthorized'});
    if (!Array.isArray(body.records) || !body.records.length) return json_({ok:false,error:'empty_batch'});
    lock.waitLock(20000);
    const sheet = SpreadsheetApp.openById(CONFIG.SHEET_ID).getSheetByName(CONFIG.SHEET_NAME);
    if (!sheet) throw new Error('No existe la pestaña destino: ' + CONFIG.SHEET_NAME);
    const lastCol = sheet.getLastColumn();
    if (!lastCol) throw new Error('La fila 1 debe contener encabezados; no se ha escrito nada.');
    const headers = sheet.getRange(1,1,1,lastCol).getDisplayValues()[0];
    const mapping = mapHeaders_(headers);
    if (!mapping.length) throw new Error('No se reconocen encabezados compatibles; no se ha escrito nada.');
    const props = PropertiesService.getScriptProperties();
    const seen = new Set((props.getProperty('EVCOCKPIT_EVENT_IDS') || '').split(',').filter(Boolean));
    const fresh = body.records.filter(r => r && r.event_id && !seen.has(String(r.event_id)));
    if (!fresh.length) return json_({ok:true,inserted:0,duplicates:body.records.length});
    const rows = fresh.map(record => {
      const row = Array(lastCol).fill('');
      mapping.forEach(m => { const value = record[m.field]; if (value !== undefined && value !== null) row[m.index] = value; });
      return row;
    });
    // La escritura se realiza al final de la hoja: no se sobrescriben registros previos.
    const start = Math.max(2, sheet.getLastRow() + 1);
    sheet.getRange(start,1,rows.length,lastCol).setValues(rows);
    fresh.forEach(r => seen.add(String(r.event_id)));
    // Mantiene una ventana de IDs recientes para deduplicar reintentos sin crecer sin límite.
    props.setProperty('EVCOCKPIT_EVENT_IDS', Array.from(seen).slice(-180).join(','));
    return json_({ok:true,inserted:fresh.length,duplicates:body.records.length-fresh.length});
  } catch (err) {
    console.error(err && err.stack || err);
    return json_({ok:false,error:String(err && err.message || err)});
  } finally { try { lock.releaseLock(); } catch (_) {} }
}

function mapHeaders_(headers) {
  const aliases = {
    timestamp: ['timestamp','fecha','fecha hora','fecha y hora','hora','datetime','date time'],
    trip_id: ['trip id','trip_id','id viaje','viaje id','identificador viaje'],
    trip_started_at: ['trip started at','inicio viaje','fecha inicio viaje'],
    vehicle: ['vehicle','vehiculo','modelo','coche'],
    adapter: ['adapter','adaptador','obd','dispositivo obd'],
    soc_raw: ['soc raw','soc_raw','bateria raw','bateria soc raw','f22f','pid f22f'],
    soc_alt_raw: ['soc alt raw','soc_alt_raw','f231 raw','pid f231'],
    soc_pct: ['soc pct','soc_pct','soc %','estado de carga','carga bateria','bateria %'],
    soc_source: ['soc source','soc_source','origen soc'],
    voltage_v: ['voltage v','voltage_v','tension v','tension bateria v','voltios bateria'],
    current_a: ['current a','current_a','corriente a','amperios bateria'],
    power_kw: ['power kw','power_kw','potencia kw','potencia bateria kw'],
    instant_kwh_100km: ['instant kwh 100km','instant_kwh_100km','consumo instantaneo','consumo inst kwh 100 km'],
    average_kwh_100km: ['average kwh 100km','average_kwh_100km','consumo medio','consumo medio kwh 100 km'],
    speed_kmh: ['speed kmh','speed_kmh','velocidad km h'],
    trip_energy_kwh: ['trip energy kwh','trip_energy_kwh','energia viaje kwh'],
    trip_distance_km: ['trip distance km','trip_distance_km','distancia viaje km'],
    voltage_raw: ['voltage raw','voltage_raw','tension raw','f228','pid f228'],
    current_raw: ['current raw','current_raw','corriente raw','f229','pid f229'],
    valid_dids: ['valid dids','valid_dids','dids validos','dids recibidos'],
    raw_json: ['raw json','raw_json','datos raw','respuesta raw','payload json'],
    event_id: ['event id','event_id','id registro','id evento']
  };
  const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/g,' ').trim();
  const result = [];
  headers.forEach((h,index) => {
    const key = norm(h);
    for (const field of Object.keys(aliases)) if (aliases[field].some(a => norm(a) === key)) { result.push({field,index}); break; }
  });
  return result;
}
function constantTimeEquals_(a,b) {
  if (!a || !b || a.length !== b.length) return false;
  let diff = 0; for (let i=0;i<a.length;i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i); return diff === 0;
}
function json_(obj) { return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON); }
function testConfiguration() {
  const sheet = SpreadsheetApp.openById(CONFIG.SHEET_ID).getSheetByName(CONFIG.SHEET_NAME);
  if (!sheet) throw new Error('No existe la pestaña ' + CONFIG.SHEET_NAME);
  const headers = sheet.getRange(1,1,1,sheet.getLastColumn()).getDisplayValues()[0];
  const mapped = mapHeaders_(headers);
  Logger.log({sheet:sheet.getName(),lastRow:sheet.getLastRow(),headers:headers,mappedFields:mapped.map(x=>x.field)});
}
