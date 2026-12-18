import { createSkyglowLoader } from './skyglow.js?v=skyglow-levels-3';

const byId = id => document.getElementById(id);
const readSkyglow = createSkyglowLoader();
const panel = byId('observation-site');
const details = byId('site-details');
const compareToggle = byId('site-compare-toggle');
const mapNode = byId('site-map');
const inputs = { latitude: byId('site-latitude'), longitude: byId('site-longitude') };
const locationLink = byId('site-osm-link');
const cityReading = byId('site-city-glow');
const pointReading = byId('site-point-glow');
const reset = byId('site-reset');
const errorText = byId('site-coordinate-error');
const requests = new WeakMap();

let city;
let point;
let map;
let cityDot;
let pointDot;

function formatCoordinates(place) {
  return `${place.latitude.toFixed(4)}°, ${place.longitude.toFixed(4)}°`;
}

function setReading(node, message, tone = 'unknown') {
  node.textContent = message;
  node.dataset.tone = tone;
}

async function updateReading(node, coordinates) {
  const token = {};
  requests.set(node, token);
  setReading(node, 'Загружаем оценку…');

  try {
    const estimate = await readSkyglow(coordinates);
    if (requests.get(node) !== token) return;
    if (estimate) setReading(node, `${estimate.title} · ${estimate.range}`, estimate.tone);
    else setReading(node, 'В атласе нет данных для этой точки.');
  } catch {
    if (requests.get(node) !== token) return;
    setReading(node, 'Не удалось загрузить оценку.');
    const retry = document.createElement('button');
    retry.type = 'button';
    retry.className = 'site-retry';
    retry.textContent = 'Повторить';
    retry.addEventListener('click', () => updateReading(node, coordinates));
    node.append(' ', retry);
  }
}

function updateInputs(place) {
  inputs.latitude.value = place.latitude.toFixed(4);
  inputs.longitude.value = place.longitude.toFixed(4);
  errorText.textContent = '';
}

function setComparisonOpen(open) {
  details.hidden = !open;
  compareToggle.setAttribute('aria-expanded', String(open));
}

function updateMap() {
  if (!city || details.hidden || panel.hidden || !panel.getClientRects().length) return;
  const L = globalThis.L;
  if (!L) {
    mapNode.hidden = true;
    byId('site-map-error').hidden = false;
    return;
  }
  if (!map) {
    map = L.map(mapNode, { scrollWheelZoom: false });
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
    }).addTo(map);
    cityDot = L.circleMarker([0, 0], {
      radius: 8, color: '#20243b', weight: 2, fillColor: '#c4b8ff', fillOpacity: 1, interactive: false
    }).addTo(map);
    pointDot = L.circleMarker([0, 0], {
      radius: 8, color: '#20243b', weight: 2, fillColor: '#d5f582', fillOpacity: 1, interactive: false
    });
    map.on('click', ({ latlng }) => {
      const wrapped = latlng.wrap();
      selectPoint({ latitude: wrapped.lat, longitude: wrapped.lng });
    });
    map.setView([city.latitude, city.longitude], 10);
  }
  map.invalidateSize();
  cityDot.setLatLng([city.latitude, city.longitude]);
  if (point) pointDot.setLatLng([point.latitude, point.longitude]).addTo(map);
  else pointDot.remove();
}

function selectPoint(coordinates) {
  point = {
    latitude: Number(coordinates.latitude.toFixed(4)),
    longitude: Number(coordinates.longitude.toFixed(4))
  };
  updateInputs(point);
  byId('site-point-coords').textContent = formatCoordinates(point);
  reset.hidden = false;
  locationLink.href = `https://www.openstreetmap.org/?mlat=${point.latitude}&mlon=${point.longitude}#map=14/${point.latitude}/${point.longitude}`;
  locationLink.hidden = false;
  updateMap();
  updateReading(pointReading, point);
}

function clearPoint() {
  point = undefined;
  requests.delete(pointReading);
  reset.hidden = true;
  locationLink.hidden = true;
  if (city) updateInputs(city);
  byId('site-point-coords').textContent = '';
  setReading(pointReading, 'Выберите точку для сравнения.');
  updateMap();
}

export function showObservationSite(nextCity) {
  const same = nextCity && city?.id === nextCity.id && city.latitude === nextCity.latitude
    && city.longitude === nextCity.longitude;
  if (same) return;

  city = nextCity;
  panel.hidden = !city;
  requests.delete(cityReading);
  setComparisonOpen(false);
  clearPoint();
  if (!city) return;

  byId('site-city-name').textContent = city.name;
  byId('site-city-coords').textContent = formatCoordinates(city);
  map?.setView([city.latitude, city.longitude], 10);
  updateReading(cityReading, city);
}

function numberFrom(input, limit) {
  const value = input.value.trim().replace(',', '.');
  if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(value)) return null;
  const number = Number(value);
  return Math.abs(number) <= limit ? number : null;
}

byId('site-coordinates').addEventListener('submit', event => {
  event.preventDefault();
  const latitude = numberFrom(inputs.latitude, 90);
  const longitude = numberFrom(inputs.longitude, 180);
  if (latitude === null || longitude === null) {
    errorText.textContent = 'Широта должна быть от −90 до 90, долгота — от −180 до 180.';
    (latitude === null ? inputs.latitude : inputs.longitude).focus();
    return;
  }
  selectPoint({ latitude, longitude });
  map?.setView([latitude, longitude], map.getZoom());
});

reset.addEventListener('click', () => {
  clearPoint();
  map?.setView([city.latitude, city.longitude], 10);
  inputs.latitude.focus();
});

compareToggle.addEventListener('click', () => {
  setComparisonOpen(details.hidden);
  updateMap();
});
window.addEventListener('hashchange', updateMap);
