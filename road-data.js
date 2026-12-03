const ROAD_RADIUS = 3000;
const RADAR_RANGE = 1400;
const SIGN_RANGE = 1100;
const DRIVEABLE = '^(motorway|trunk|primary|secondary|tertiary|unclassified|residential|living_street|service|road|track|busway|bus_guideway)(_link)?$';

function mapProviders({ lat, lon }) {
  const providers = [];
  if (lat >= 34 && lat <= 72 && lon >= -25 && lon <= 45) {
    providers.push({ endpoint: 'https://ovp.dresel.systems/api/interpreter', regional: true });
  }
  providers.push({ endpoint: 'https://overpass-api.de/api/interpreter' },
    { endpoint: 'https://overpass.private.coffee/api/interpreter' });
  return providers;
}

function overpassUrl({ lat, lon }, endpoint) {
  const wrapLongitude = value => ((value + 540) % 360) - 180;
  const latitudePadding = ROAD_RADIUS / 111000;
  const south = Math.max(-90, lat - latitudePadding);
  const north = Math.min(90, lat + latitudePadding);
  const longitudePadding = latitudePadding / Math.cos(Math.max(Math.abs(south), Math.abs(north)) * Math.PI / 180);
  const west = longitudePadding < 180 ? wrapLongitude(lon - longitudePadding) : -180;
  const east = longitudePadding < 180 ? wrapLongitude(lon + longitudePadding) : 180;
  const bounds = [south, west, north, east].map(value => value.toFixed(6)).join(',');
  const query = `[out:json][timeout:18][bbox:${bounds}];(
    way["highway"~"${DRIVEABLE}"]["area"!="yes"];
    node["highway"~"^(speed_camera|stop|give_way|crossing|traffic_signals)$"];
    node["traffic_sign"];
    node["traffic_sign:forward"];
    node["traffic_sign:backward"];
    node["traffic_sign:lanes"];
    node["hazard"];
    node["railway"="level_crossing"];
    node["crossing"];
  );out body geom(${bounds}) qt;`;
  return `${endpoint}?data=${encodeURIComponent(query)}`;
}

function angleDifference(first, second) {
  return Math.abs((first - second + 540) % 360 - 180);
}

function allowedDirections(tags) {
  if (tags.oneway === '-1') return [-1];
  if (['yes', '1', 'true'].includes(tags.oneway)) return [1];
  if (!tags.oneway && (tags.junction === 'roundabout' || tags.highway === 'motorway')) return [1];
  return [1, -1];
}

function prepareRoads(elements) {
  const segments = [];
  const byNode = new Map();
  for (const way of elements) {
    if (way.type !== 'way' || !way.tags || !way.geometry || !way.nodes) continue;
    for (let index = 1; index < way.geometry.length; index++) {
      const start = way.geometry[index - 1];
      const end = way.geometry[index];
      if (!start || !end) continue;
      const length = haversine(start.lat, start.lon, end.lat, end.lon);
      if (!Number.isFinite(length) || length < 0.5) continue;
      const segment = {
        way, start, end, length, from: way.nodes[index - 1], to: way.nodes[index],
        bearing: bearingTo(start.lat, start.lon, end.lat, end.lon), directions: allowedDirections(way.tags)
      };
      segments.push(segment);
      for (const id of [segment.from, segment.to]) {
        if (!byNode.has(id)) byNode.set(id, []);
        byNode.get(id).push(segment);
      }
    }
  }
  return { segments, byNode, nodes: elements.filter(element => element.type === 'node' && element.tags && Number.isFinite(element.lat) && Number.isFinite(element.lon)) };
}

function projectOnSegment(point, segment) {
  const { start, end } = segment;
  const longitudeScale = Math.cos(((start.lat + end.lat) / 2) * Math.PI / 180);
  const east = (end.lon - start.lon) * longitudeScale;
  const north = end.lat - start.lat;
  const offsetEast = (point.lon - start.lon) * longitudeScale;
  const offsetNorth = point.lat - start.lat;
  const denominator = east ** 2 + north ** 2;
  if (!denominator) return { fraction: 0, distance: Infinity, along: -1 };
  const along = (offsetEast * east + offsetNorth * north) / denominator;
  const fraction = Math.max(0, Math.min(1, along));
  const distance = haversine(point.lat, point.lon,
    start.lat + fraction * (end.lat - start.lat), start.lon + fraction * (end.lon - start.lon));
  return { fraction, distance, along };
}

function travelBearing(segment, direction) {
  return direction === 1 ? segment.bearing : (segment.bearing + 180) % 360;
}

// Matching with GPS confidence, heading and road continuity. If direction is unknown,
// it deliberately returns direction=null instead of guessing the wrong carriageway.
function matchRoad(point, heading, segments, previousWay, previousDirection) {
  if (!point || !Array.isArray(segments) || !segments.length) return null;
  const accuracy = Number.isFinite(point.accuracy) ? point.accuracy : 25;
  const maxDistance = Math.max(10, Math.min(25, accuracy * 0.65));
  const candidates = [];
  for (const segment of segments) {
    const projection = projectOnSegment(point, segment);
    if (projection.distance > maxDistance || projection.along < -0.18 || projection.along > 1.18) continue;
    const directions = heading === null || !Number.isFinite(heading)
      ? (segment.directions.length === 1 ? segment.directions :
        (segment.way.id === previousWay && segment.directions.includes(previousDirection) ? [previousDirection] : [null]))
      : segment.directions;
    for (const direction of directions) {
      const angle = direction === null ? 0 : angleDifference(heading, travelBearing(segment, direction));
      if (direction !== null && angle > 42) continue;
      const sameWay = segment.way.id === previousWay;
      const sameDirection = direction !== null && direction === previousDirection;
      const score = projection.distance * 1.35 + (direction === null ? 7 : angle * 0.34)
        - (sameWay ? 7 : 0) - (sameDirection ? 3 : 0);
      candidates.push({ segment, direction, ...projection, angle, score });
    }
  }
  candidates.sort((a, b) => a.score - b.score);
  const best = candidates[0];
  const alternative = candidates.find(candidate => candidate.segment.way.id !== best?.segment.way.id || candidate.direction !== best?.direction);
  if (!best) return null;
  if (alternative && alternative.score - best.score < 4.5) {
    const first = best.segment.way.tags;
    const second = alternative.segment.way.tags;
    const roadsDiffer = (first.name || first.ref || first.highway) !== (second.name || second.ref || second.highway);
    const limitsDiffer = roadLimit(best) !== roadLimit(alternative);
    if (roadsDiffer || limitsDiffer) return null;
  }
  return best;
}

function parseLimit(value) {
  if (value === null || value === undefined) return null;
  const text = String(value).trim();
  if (!text) return null;
  if (text === 'ES:zone30') return 30;
  if (text === 'ES:rural') return 90;
  if (text === 'ES:motorway') return 120;
  if (text === 'ES:living_street') return 20;
  const match = text.match(/^(\d+(?:\.\d+)?)\s*(km\/h|kph|mph)?$/i);
  if (!match) return null;
  const limit = Math.round(Number(match[1]) * (match[2]?.toLowerCase() === 'mph' ? 1.609344 : 1));
  return limit > 0 && limit <= 200 ? limit : null;
}

function parseUniformLimit(value) {
  if (value === null || value === undefined) return null;
  const values = String(value).split('|').map(item => parseLimit(item.trim()));
  if (!values.length || values.some(value => value === null)) return null;
  return values.every(value => value === values[0]) ? values[0] : null;
}

function roadLimit({ segment, direction }) {
  if (!segment?.way?.tags) return null;
  const { tags } = segment.way;
  const actualDirection = direction ?? (segment.directions.length === 1 ? segment.directions[0] : null);
  if (tags['maxspeed:conditional'] || tags['maxspeed:variable'] === 'yes') return null;

  const suffix = actualDirection === 1 ? ':forward' : actualDirection === -1 ? ':backward' : null;
  if (suffix && tags[`maxspeed${suffix}:conditional`]) return null;
  if (!suffix && (tags['maxspeed:forward:conditional'] || tags['maxspeed:backward:conditional'])) return null;

  // Direction-specific limits always take precedence over a general maxspeed.
  let directional = suffix ? tags[`maxspeed${suffix}`] : null;
  if (!suffix && tags['maxspeed:forward'] && tags['maxspeed:backward']) {
    const f = parseLimit(tags['maxspeed:forward']);
    const b = parseLimit(tags['maxspeed:backward']);
    if (f !== null && f === b) directional = tags['maxspeed:forward'];
    else if (f !== b) return null;
  }
  if (directional) {
    const parsedDirectional = parseLimit(directional);
    if (parsedDirectional !== null) return parsedDirectional;
  }

  // Lane-specific tags are only useful when every lane in the active direction
  // carries the same numeric limit. Mixed lane limits are deliberately unknown.
  const laneKey = suffix ? `maxspeed:lanes${suffix}` : 'maxspeed:lanes';
  const laneLimit = parseUniformLimit(tags[laneKey]);
  if (laneLimit !== null) return laneLimit;

  let baseLimit = parseLimit(tags.maxspeed);
  if (baseLimit !== null) return baseLimit;

  const zone = tags['zone:maxspeed'];
  if (zone) {
    const numericZone = zone.match(/^([A-Z]{2})(?:-[A-Z0-9]+)?:(\d+)(_mph)?$/);
    const zoneValue = numericZone && (numericZone[3] || !['GB', 'US'].includes(numericZone[1]))
      ? `${numericZone[2]}${numericZone[3] ? ' mph' : ''}` : zone;
    const parsedZone = parseLimit(zoneValue);
    if (parsedZone !== null) return parsedZone;
  }

  // maxspeed:type/source:maxspeed are classification metadata, not necessarily
  // a numeric limit. Only accept values that parse as an unambiguous Spanish code.
  const typed = parseLimit(tags['maxspeed:type']) ?? parseLimit(tags['source:maxspeed']);
  if (typed !== null) return typed;

  // A way-level R-301 is accepted only when its direction is explicit or the
  // tag is generic. Never borrow the opposite carriageway's sign.
  const signKey = suffix ? `traffic_sign${suffix}` : null;
  const signText = String((signKey && tags[signKey]) || (!suffix ? tags.traffic_sign : '') || '').trim();
  const signLimit = signText.match(/(?:^|[;,])\s*(?:ES:)?R-?301\[(\d+)\](?=$|[;,])/i);
  if (signLimit) return parseLimit(signLimit[1]);

  // Fallback orientativo solicitado: solo se usa cuando no hay un límite
  // explícito/numérico utilizable en OSM. No representa una señal confirmada.
  const roadType = String(tags.highway || '').replace(/_link$/, '');
  const genericLimits = {
    motorway: 120,
    trunk: 100,
    primary: 90,
    secondary: 90,
    residential: 30,
    living_street: 20
  };
  return Object.prototype.hasOwnProperty.call(genericLimits, roadType)
    ? genericLimits[roadType] : 50;
}

function hasMappedSpeedLimit({ segment, direction }) {
  const tags = segment?.way?.tags;
  if (!tags || tags['maxspeed:conditional'] || tags['maxspeed:variable'] === 'yes') return false;
  const suffix = direction === 1 ? ':forward' : direction === -1 ? ':backward' : null;
  if (suffix && tags[`maxspeed${suffix}:conditional`]) return false;
  if (!suffix && (tags['maxspeed:forward:conditional'] || tags['maxspeed:backward:conditional'])) return false;
  if (suffix && parseLimit(tags[`maxspeed${suffix}`]) !== null) return true;
  if (!suffix && tags['maxspeed:forward'] && tags['maxspeed:backward']) {
    const f = parseLimit(tags['maxspeed:forward']), b = parseLimit(tags['maxspeed:backward']);
    if (f !== null && f === b) return true;
  }
  const laneKey = suffix ? `maxspeed:lanes${suffix}` : 'maxspeed:lanes';
  if (parseUniformLimit(tags[laneKey]) !== null || parseLimit(tags.maxspeed) !== null) return true;
  if (tags['zone:maxspeed']) {
    const zone = tags['zone:maxspeed'].match(/^([A-Z]{2})(?:-[A-Z0-9]+)?:(\d+)(_mph)?$/);
    const zoneValue = zone && (zone[3] || !['GB', 'US'].includes(zone[1])) ? `${zone[2]}${zone[3] ? ' mph' : ''}` : tags['zone:maxspeed'];
    if (parseLimit(zoneValue) !== null) return true;
  }
  if (parseLimit(tags['maxspeed:type']) !== null || parseLimit(tags['source:maxspeed']) !== null) return true;
  const signKey = suffix ? `traffic_sign${suffix}` : null;
  const signText = String((signKey && tags[signKey]) || (!suffix ? tags.traffic_sign : '') || '').trim();
  return /(?:^|[;,])\s*(?:ES:)?R-?301\[(\d+)\](?=$|[;,])/i.test(signText);
}

function followRoad(match, byNode, maxDistance = RADAR_RANGE) {
  if (!match?.direction) return [];
  let { segment, direction } = match;
  let startDistance = -(direction === 1 ? match.fraction : 1 - match.fraction) * segment.length;
  const path = [];
  const visited = new Set();
  let incomingBearing = travelBearing(segment, direction);
  while (startDistance <= maxDistance && !visited.has(segment)) {
    visited.add(segment);
    path.push({ segment, direction, startDistance });
    startDistance += segment.length;
    const endpoint = direction === 1 ? segment.to : segment.from;
    const candidates = (byNode.get(endpoint) || [])
      .filter(next => !visited.has(next))
      .flatMap(next => next.directions
        .filter(nextDirection => (nextDirection === 1 ? next.from : next.to) === endpoint)
        .map(nextDirection => ({ segment: next, direction: nextDirection })))
      .map(next => ({ ...next, turn: angleDifference(incomingBearing, travelBearing(next.segment, next.direction)) }))
      .filter(next => next.turn <= 52);
    const sameWay = candidates.filter(next => next.segment.way.id === segment.way.id);
    let continuation = sameWay.length === 1 ? sameWay[0] : null;
    if (!continuation && candidates.length) {
      candidates.sort((a, b) => a.turn - b.turn);
      if (candidates.length === 1 || candidates[1].turn - candidates[0].turn >= 14) continuation = candidates[0];
    }
    if (!continuation) break; // At an ambiguous junction we prefer no false next-sign prediction.
    ({ segment, direction } = continuation);
    incomingBearing = travelBearing(segment, direction);
  }
  return path;
}

const compass = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];

function signApplies(tags, entry, attached, label, connected = []) {
  const { segment, direction } = entry;
  if (!direction || !attached) return false;
  const suffix = direction === 1 ? 'forward' : 'backward';
  const opposite = direction === 1 ? 'backward' : 'forward';

  if (tags[`traffic_sign:${suffix}`]) return true;
  if (tags[`traffic_sign:${opposite}`] && !tags.traffic_sign) return false;

  const tagged = tags['traffic_sign:direction'] || tags.direction;
  if (tagged === 'forward' || tagged === 'backward') return tagged === suffix;
  if (tagged === 'both') return true;
  if (tagged) {
    const facings = String(tagged).toUpperCase().split(';').map(value => value.trim()).map(value => {
      const index = compass.indexOf(value);
      return index >= 0 ? index * 45 : /^\d+(?:\.\d+)?$/.test(value) ? Number(value) : NaN;
    });
    return facings.some(facing => facing >= 0 && facing <= 360 &&
      angleDifference((facing + 180) % 360, travelBearing(segment, direction)) <= 35);
  }

  // At a multi-road junction, a generic STOP/yield/speed sign may belong to
  // the intersecting approach. Hide it unless OSM explicitly assigns a facing.
  const ambiguousApproach = connected.some(other => other.way.id !== segment.way.id);
  if (ambiguousApproach) return false;

  const needsDirection = ['Radar', 'STOP', 'Ceda el paso'].includes(label) || label.startsWith('Límite') || label.toLowerCase().includes('adelantar') || label.toLowerCase().includes('prohibido');
  return !needsDirection || segment.directions.length === 1 || tags.stop === 'all' || !!tags.traffic_sign;
}

const SPANISH_SIGN_NAMES = {
  'R-1': 'Ceda el paso', 'R-2': 'STOP', 'R-101': 'Prohibido el paso',
  'R-301': 'Límite de velocidad', 'R-302': 'Prohibido girar a la derecha',
  'R-303': 'Prohibido girar a la izquierda', 'R-304': 'Cambio de sentido prohibido',
  'R-305': 'Prohibido adelantar', 'R-306': 'Prohibido adelantar a camiones',
  'R-307': 'Prohibido parar', 'R-308': 'Prohibido estacionar',
  'R-308A': 'Estacionamiento prohibido', 'R-308B': 'Estacionamiento prohibido',
  'R-308C': 'Estacionamiento prohibido', 'R-308D': 'Estacionamiento prohibido',
  'R-308E': 'Estacionamiento prohibido', 'R-309': 'Zona de estacionamiento limitado',
  'R-400': 'Dirección obligatoria', 'R-401': 'Sentido obligatorio',
  'R-402': 'Sentido obligatorio giratorio', 'R-403': 'Dirección obligatoria',
  'R-500': 'Fin de prohibiciones', 'R-501': 'Fin de limitación de velocidad',
  'P-1': 'Intersección con prioridad', 'P-1A': 'Intersección con prioridad',
  'P-1B': 'Intersección con prioridad', 'P-1C': 'Intersección con prioridad',
  'P-1D': 'Intersección con prioridad', 'P-2': 'Prioridad a la derecha',
  'P-3': 'Semáforos', 'P-4': 'Intersección con circulación giratoria',
  'P-5': 'Puente móvil', 'P-6': 'Cruce de tranvía', 'P-7': 'Paso a nivel con barreras',
  'P-8': 'Paso a nivel sin barreras', 'P-9': 'Proximidad de paso a nivel',
  'P-10': 'Proximidad de paso a nivel', 'P-11': 'Situación de paso a nivel',
  'P-12': 'Aeropuerto', 'P-13': 'Curvas peligrosas', 'P-14': 'Curvas peligrosas',
  'P-15': 'Calzada irregular', 'P-15A': 'Resalto', 'P-15B': 'Badén',
  'P-16': 'Bajada peligrosa', 'P-17': 'Estrechamiento de calzada',
  'P-18': 'Obras', 'P-19': 'Pavimento deslizante', 'P-20': 'Paso de peatones',
  'P-21': 'Zona escolar', 'P-22': 'Paso de ciclistas', 'P-23': 'Paso de animales domésticos',
  'P-24': 'Paso de animales en libertad', 'P-25': 'Circulación en ambos sentidos',
  'P-26': 'Desprendimientos', 'P-27': 'Muelle', 'P-28': 'Proyección de gravilla',
  'P-29': 'Viento transversal', 'P-30': 'Escalón lateral', 'P-31': 'Congestión',
  'P-32': 'Obstrucción de la calzada', 'P-33': 'Visibilidad reducida',
  'P-34': 'Pavimento deslizante por hielo o nieve', 'P-35': 'Trenzado',
  'P-36': 'Túnel', 'P-37': 'Obstrucción en la calzada', 'P-38': 'Niebla',
  'P-39': 'Riesgo de accidente', 'P-40': 'Vía para vehículos agrícolas', 'P-50': 'Otros peligros'
};

function describeSign(tags, direction) {
  const suffix = direction === 1 ? 'forward' : 'backward';
  const opposite = direction === 1 ? 'backward' : 'forward';
  const sign = String(tags[`traffic_sign:${suffix}`] || tags.traffic_sign || '').trim();
  if (!sign && tags[`traffic_sign:${opposite}`]) return null;
  if (tags.highway === 'speed_camera') return { radar: true, label: 'Radar', limit: parseLimit(tags.maxspeed) };
  const speedCode = sign.match(/(?:^|[;,])\s*(?:ES:)?R-?301(?:\[(\d+)\])?(?=$|[;,])/i);
  if (speedCode || /(?:^|[;,])\s*maxspeed\s*(?=$|[;,])/i.test(sign)) {
    const limit = parseLimit(speedCode?.[1] ?? tags[`maxspeed:${suffix}`] ?? tags.maxspeed);
    if (limit) return { label: `Límite ${limit}`, limit, signCode: 'R-301' };
  }
  if (tags.highway === 'stop' || /(?:^|[;,])(?:ES:)?R-?2(?:$|[;,])/i.test(sign)) return { label: 'STOP', signCode: 'R-2' };
  if (tags.highway === 'give_way' || /(?:^|[;,])(?:ES:)?R-?1(?:$|[;,])/i.test(sign)) return { label: 'Ceda el paso', signCode: 'R-1' };
  if (tags.highway === 'crossing' && tags.crossing !== 'no') return { label: 'Paso de peatones', signCode: 'P-20' };
  if (tags.highway === 'traffic_signals') return { label: 'Semáforo' };
  if (tags.highway === 'mini_roundabout') return { label: 'Mini glorieta', signCode: 'R-402' };
  const codes = sign.split(/[;,]/).map(value => value.trim().replace(/^ES:/i, '').toUpperCase());
  for (const code of codes) {
    const normalized = code.replace(/\[.*\]$/, '').replace(/^([RP])(?=\d)/, '$1-');
    if (SPANISH_SIGN_NAMES[normalized]) return { label: SPANISH_SIGN_NAMES[normalized], signCode: normalized };
  }
  if (tags.railway === 'level_crossing') return { label: 'Paso a nivel', signCode: 'P-7', hazard: true };
  if (tags.hazard) {
    const hazardLabels = {
      'slippery_road': 'Pavimento deslizante', 'falling_rocks': 'Desprendimientos',
      'crosswind': 'Viento transversal', 'flooding': 'Riesgo de inundación',
      'wild_animals': 'Paso de animales', 'ice': 'Hielo en la calzada',
      'potholes': 'Calzada irregular'
    };
    const hazard = String(tags.hazard).toLowerCase();
    return { label: hazardLabels[hazard] || 'Peligro en la vía', signCode: 'P-50', hazard: true };
  }
  return null;
}

function upcomingRoadEvents(path, { byNode, nodes }) {
  const events = [];
  const seen = new Set();
  for (const node of nodes) {
    const connected = byNode.get(node.id) || [];
    if (!connected.length) continue;
    for (const entry of path) {
      const { segment, direction, startDistance } = entry;
      const attached = segment.from === node.id || segment.to === node.id;
      if (!attached) continue;
      // A sign is upcoming only at the downstream end of this exact route segment.
      const downstreamNode = direction === 1 ? segment.to : segment.from;
      if (node.id !== downstreamNode) continue;
      const fraction = segment.from === node.id ? 0 : 1;
      const distance = startDistance + (direction === 1 ? fraction : 1 - fraction) * segment.length;
      if (distance < 8 || distance > SIGN_RANGE) continue;

      const event = describeSign(node.tags, direction);
      if (!event || !signApplies(node.tags, entry, true, event.label, connected)) continue;
      const id = `node:${node.id}`;
      if (!seen.has(id)) events.push({ ...event, id, distance });
      seen.add(id);
      break;
    }
  }
  return events.sort((first, second) => first.distance - second.distance);
}

