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
  const maxDistance = Math.max(12, Math.min(35, accuracy * 0.82));
  const candidates = [];
  for (const segment of segments) {
    const projection = projectOnSegment(point, segment);
    if (projection.distance > maxDistance || projection.along < -0.18 || projection.along > 1.18) continue;
    const directions = heading === null || !Number.isFinite(heading)
      ? (segment.directions.length === 1 ? segment.directions : [null])
      : segment.directions;
    for (const direction of directions) {
      const angle = direction === null ? 0 : angleDifference(heading, travelBearing(segment, direction));
      if (direction !== null && angle > 48) continue;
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
  if (!value) return null;
  const text = String(value).trim();
  if (text === 'ES:zone30') return 30;
  // Spanish national default limits that are unambiguous in OSM; urban defaults are
  // intentionally not guessed because they depend on lane configuration.
  if (text === 'ES:rural') return 90;
  if (text === 'ES:motorway') return 120;
  if (text === 'ES:living_street') return 20;
  const match = text.match(/^(\d+(?:\.\d+)?)\s*(km\/h|kph|mph)?$/i);
  if (!match) return null;
  const limit = Math.round(Number(match[1]) * (match[2]?.toLowerCase() === 'mph' ? 1.609344 : 1));
  return limit > 0 && limit <= 200 ? limit : null;
}

function roadLimit({ segment, direction }) {
  if (!segment?.way?.tags) return null;
  const { tags } = segment.way;
  const actualDirection = direction ?? (segment.directions.length === 1 ? segment.directions[0] : null);
  if (tags['maxspeed:conditional'] || tags['maxspeed:variable'] === 'yes') return null;
  const zone = tags['zone:maxspeed'];
  const numericZone = zone?.match(/^([A-Z]{2})(?:-[A-Z0-9]+)?:(\d+)(_mph)?$/);
  const zoneLimit = numericZone && (numericZone[3] || !['GB', 'US'].includes(numericZone[1]))
    ? `${numericZone[2]}${numericZone[3] ? ' mph' : ''}` : zone;
  let baseLimit = tags.maxspeed ?? zoneLimit ?? tags['maxspeed:type'] ?? tags['source:maxspeed'];
  if (!baseLimit) {
    const signText = String(tags['traffic_sign:forward'] || tags['traffic_sign:backward'] || tags.traffic_sign || '');
    const signLimit = signText.match(/(?:^|[;,])\s*(?:ES:)?R-?301\[(\d+)\](?=$|[;,])/i);
    if (signLimit) baseLimit = signLimit[1];
  }
  // Spain: 30 km/h is the generic urban limit on roads with one lane per direction.
  // Use it only on clearly residential urban street classes when OSM has no explicit limit.
  if (!baseLimit || !parseLimit(baseLimit)) {
    const lanes = Number.parseInt(tags.lanes, 10);
    const forwardLanes = Number.parseInt(tags['lanes:forward'], 10);
    const backwardLanes = Number.parseInt(tags['lanes:backward'], 10);
    const oneLaneEachWay = Number.isFinite(lanes) ? lanes <= 2 :
      ((!Number.isFinite(forwardLanes) || forwardLanes <= 1) && (!Number.isFinite(backwardLanes) || backwardLanes <= 1));
    if (tags.highway === 'residential' && oneLaneEachWay) baseLimit = '30';
    else if (tags.highway === 'living_street') baseLimit = '20';
  }
  if (actualDirection === null) {
    if (tags['maxspeed:forward:conditional'] || tags['maxspeed:backward:conditional']) return null;
    const forward = parseLimit(tags['maxspeed:forward'] ?? baseLimit);
    const backward = parseLimit(tags['maxspeed:backward'] ?? baseLimit);
    return forward === backward ? forward : null;
  }
  const suffix = actualDirection === 1 ? ':forward' : ':backward';
  if (tags[`maxspeed${suffix}:conditional`]) return null;
  return parseLimit(tags[`maxspeed${suffix}`] ?? baseLimit);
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

function signApplies(tags, entry, attached, label) {
  const { segment, direction } = entry;
  if (!direction) return false;
  const suffix = direction === 1 ? 'forward' : 'backward';
  const tagged = tags['traffic_sign:direction'] || tags.direction;
  if (tagged === 'forward' || tagged === 'backward') return attached && tagged === suffix;
  if (tagged === 'both') return true;
  if (!tagged) {
    const directionalTag = tags[`traffic_sign:${suffix}`];
    const oppositeTag = tags[`traffic_sign:${suffix === 'forward' ? 'backward' : 'forward'}`];
    if (directionalTag) return true;
    if (oppositeTag && !tags.traffic_sign) return false;
    const needsDirection = ['Radar', 'STOP', 'Ceda el paso'].includes(label) || label.startsWith('Límite');
    return attached && (!needsDirection || segment.directions.length === 1 || tags.stop === 'all' || !!tags.traffic_sign);
  }
  const facings = tagged.toUpperCase().split(';').map(value => value.trim()).map(value => {
    const index = compass.indexOf(value);
    return index >= 0 ? index * 45 : /^\d+(?:\.\d+)?$/.test(value) ? Number(value) : NaN;
  });
  return facings.some(facing => facing >= 0 && facing <= 360 &&
    angleDifference((facing + 180) % 360, travelBearing(segment, direction)) <= 40);
}

const SPANISH_SIGN_NAMES = {
  'R-1': 'Ceda el paso', 'R-2': 'STOP', 'R-101': 'Prohibido el paso',
  'R-301': 'Límite de velocidad', 'R-302': 'Prohibido girar a la derecha',
  'R-303': 'Prohibido girar a la izquierda', 'R-304': 'Cambio de sentido prohibido',
  'R-305': 'Adelantamiento prohibido', 'R-306': 'Adelantamiento prohibido a camiones',
  'R-400': 'Dirección obligatoria', 'R-500': 'Fin de prohibiciones', 'R-501': 'Fin de limitación de velocidad',
  'P-1': 'Intersección con prioridad', 'P-2': 'Prioridad a la derecha',
  'P-4': 'Intersección con circulación giratoria', 'R-402': 'Sentido obligatorio giratorio',
  'P-20': 'Paso de peatones', 'P-21': 'Zona escolar', 'P-22': 'Paso de ciclistas',
  'P-24': 'Paso de animales', 'P-25': 'Circulación en ambos sentidos'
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
    const normalized = code.replace(/\[.*\]$/, '').replace(/^R(?=\d)/, 'R-').replace(/^P(?=\d)/, 'P-');
    if (SPANISH_SIGN_NAMES[normalized]) return { label: SPANISH_SIGN_NAMES[normalized], signCode: normalized };
  }
  return null;
}

function upcomingRoadEvents(path, { segments, byNode, nodes }) {
  const events = [];
  const seen = new Set();
  for (const node of nodes) {
    const connected = byNode.get(node.id) || [];
    for (const entry of path) {
      const { segment, direction, startDistance } = entry;
      const attached = segment.from === node.id || segment.to === node.id;
      if (connected.length && !attached) continue;
      if (attached && node.id !== (direction === 1 ? segment.to : segment.from)) continue;
      const projection = attached
        ? { fraction: segment.from === node.id ? 0 : 1, distance: 0, along: segment.from === node.id ? 0 : 1 }
        : projectOnSegment(node, segment);
      if (!attached && (projection.distance > 10 || projection.along < 0 || projection.along > 1)) continue;
      const distance = startDistance + (direction === 1 ? projection.fraction : 1 - projection.fraction) * segment.length;
      if (distance < 5 || distance > RADAR_RANGE) continue;
      const event = describeSign(node.tags, direction);
      if (!event || (!event.radar && distance > SIGN_RANGE) || !signApplies(node.tags, entry, attached, event.label)) continue;
      if (attached && ['STOP', 'Ceda el paso'].includes(event.label) && node.tags.stop !== 'all' &&
          connected.some(other => other.way.id !== segment.way.id &&
            angleDifference(segment.bearing, other.bearing) % 180 > 35 &&
            angleDifference(segment.bearing, other.bearing) % 180 < 145)) continue;
      if (!attached && segments.some(other => other.way.id !== segment.way.id &&
          projectOnSegment(node, other).distance <= projection.distance + 4)) continue;
      const id = `node:${node.id}`;
      if (!seen.has(id)) events.push({ ...event, id, distance });
      seen.add(id);
      break;
    }
  }
  path.forEach((entry, index) => {
    if (index && entry.segment.way.tags?.junction === 'roundabout' &&
        path[index - 1].segment.way.id !== entry.segment.way.id && entry.startDistance >= 5 && entry.startDistance <= SIGN_RANGE) {
      const id = `roundabout:${entry.segment.way.id}:${entry.direction}`;
      if (!seen.has(id)) events.push({ id, label: 'Glorieta próxima', signCode: 'R-402', distance: entry.startDistance });
      seen.add(id);
    }
    if (!index || entry.startDistance < 5 || entry.startDistance > SIGN_RANGE) return;
    const limit = roadLimit(entry);
    const previousLimit = roadLimit(path[index - 1]);
    if (limit && previousLimit && limit !== previousLimit && !events.some(event =>
      !event.radar && event.limit === limit && Math.abs(event.distance - entry.startDistance) < 40)) {
      events.push({ id: `limit:${entry.segment.way.id}:${entry.direction}:${Math.round(entry.startDistance)}`,
        label: `Límite ${limit}`, limit, signCode: 'R-301', distance: entry.startDistance });
    }
  });
  return events.sort((first, second) => first.distance - second.distance);
}
