const SEARCH = 'https://geocoding-api.open-meteo.com/v1/search';
const FORECAST = 'https://api.open-meteo.com/v1/forecast';
const TEN_MINUTES = 10 * 60 * 1000;

async function requestJson(endpoint, params, controller) {
  const url = new URL(endpoint);
  url.search = new URLSearchParams(params);
  const response = await fetch(url, {
    signal: AbortSignal.any([AbortSignal.timeout(9000), controller.signal])
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const value = await response.json();
  if (!value || typeof value !== 'object' || value.error) throw new Error('Некорректный ответ API');
  return value;
}

export async function searchCities(name, controller) {
  const data = await requestJson(SEARCH, { name, count: 8, language: 'ru' }, controller);
  if (data.results === undefined) return [];
  if (!Array.isArray(data.results)) throw new Error('Некорректный список городов');
  return data.results
    .filter(city => Number.isInteger(city.id) && typeof city.name === 'string'
      && Number.isFinite(city.latitude) && Number.isFinite(city.longitude))
    .slice(0, 8);
}

export function parseForecast(data) {
  const { hourly, timezone } = data;
  if (typeof timezone !== 'string') throw new Error('Нет часового пояса');
  new Intl.DateTimeFormat('ru', { timeZone: timezone });
  const times = hourly?.time;
  const columns = ['cloud_cover', 'precipitation_probability', 'temperature_2m', 'is_day'];
  if (!Array.isArray(times) || times.length < 2
    || !times.every((time, i) => Number.isSafeInteger(time) && (!i || time > times[i - 1]))
    || !columns.every(key => Array.isArray(hourly[key]) && hourly[key].length === times.length)) {
    throw new Error('Некорректный почасовой прогноз');
  }
  return {
    timezone,
    hours: times.map((time, index) => ({
      time, day: hourly.is_day[index], cloud: hourly.cloud_cover[index],
      rain: hourly.precipitation_probability[index], temperature: hourly.temperature_2m[index]
    }))
  };
}

export function createForecastLoader() {
  const cache = new Map();
  return async (city, controller) => {
    const key = `${city.latitude},${city.longitude}`;
    const cached = cache.get(key);
    if (cached && cached.until > Date.now()) return cached.value;
    const data = await requestJson(FORECAST, {
      latitude: city.latitude, longitude: city.longitude, timezone: 'auto',
      timeformat: 'unixtime', forecast_hours: 74,
      hourly: 'is_day,cloud_cover,precipitation_probability,temperature_2m'
    }, controller);
    const value = parseForecast(data);
    if (cache.size >= 16) cache.delete(cache.keys().next().value);
    cache.set(key, { until: Date.now() + TEN_MINUTES, value });
    return value;
  };
}
