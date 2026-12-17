import assert from 'node:assert/strict';
import test from 'node:test';
import { createForecastLoader, parseForecast } from '../src/api.js';
import { cleanNote, readState, STORAGE_KEY, writeState } from '../src/storage.js';
import { HOUR, hourlySlots, localDateKey, observationWindows } from '../src/windows.js';

const start = Date.UTC(2026, 9, 17, 20) / 1000;
const rows = values => values.map((value, index) => ({
  time: start + index * HOUR, cloud: 30, day: 0, rain: 20, ...value
}));
const fixture = {
  timezone: 'Europe/Moscow',
  hourly: {
    time: [start, start + HOUR], cloud_cover: [15, 40], precipitation_probability: [90, 12],
    temperature_2m: [1, 3], is_day: [0, 0]
  }
};

test('inclusive thresholds and preceding-hour precipitation', () => {
  const hours = rows([{ rain: 99 }, {}, { rain: 21 }, { cloud: 31 }, {}]);
  assert.deepEqual(hourlySlots(hours, start, 30).map(slot => slot.status),
    ['clear', 'cloudy', 'clear', 'cloudy']);
});

test('declines partial hours and requires darkness at both ends', () => {
  const slots = hourlySlots(rows([{}, {}, { day: 1 }, {}]), start + 1, 30);
  assert.deepEqual(slots.map(slot => slot.status), ['day', 'day']);
});

test('null values and gaps never create a recommended hour', () => {
  const slots = hourlySlots(rows([{}, { cloud: null }, { time: start + 3 * HOUR }, { time: start + 4 * HOUR }]), start, 30);
  assert.deepEqual(slots.map(slot => slot.status), ['clear', 'clear']);
  assert.equal(observationWindows(slots).length, 2);
  const missing = hourlySlots(rows([{ cloud: null }, {}]), start, 100);
  assert.equal(missing[0].status, 'missing');
});

test('adjacent hours form one window across local midnight', () => {
  const windows = observationWindows(hourlySlots(rows([{}, { cloud: 18 }, {}, {}]), start, 30));
  assert.deepEqual(windows, [{ start, end: start + 3 * HOUR, cloud: 30, rain: 20 }]);
  assert.notEqual(localDateKey(start, 'Europe/Moscow'), localDateKey(windows[0].end, 'Europe/Moscow'));
});

test('limits the forecast to the next 72 hours', () => {
  const slots = hourlySlots(rows(Array(80).fill({})), start, 30);
  assert.equal(slots.length, 72);
  assert.equal(slots.at(-1).end, start + 72 * HOUR);
});

test('validates API response and retains aligned time series', () => {
  assert.equal(parseForecast(fixture).hours[0].cloud, 15);
  assert.throws(() => parseForecast({ ...fixture, hourly: { ...fixture.hourly, is_day: [0] } }));
  assert.throws(() => parseForecast({ ...fixture, timezone: 'No/Such-Timezone' }));
});

test('caches successful requests and retries after HTTP errors', async t => {
  const fetch = t.mock.method(globalThis, 'fetch', async () => new Response(JSON.stringify(fixture)));
  const loader = createForecastLoader();
  const city = { latitude: 55.8, longitude: 49.1 };
  const request = () => loader(city, new AbortController());
  assert.equal(await request(), await request());
  assert.equal(fetch.mock.callCount(), 1);
  const failed = { ...city, latitude: 56 };
  fetch.mock.mockImplementationOnce(async () => new Response(null, { status: 503 }));
  await assert.rejects(loader(failed, new AbortController()), /503/);
  assert.equal((await loader(failed, new AbortController())).timezone, 'Europe/Moscow');
});

test('round trips valid data and tolerates malformed or inaccessible storage', () => {
  const items = new Map();
  const storage = { getItem: key => items.get(key), setItem: (key, value) => items.set(key, value) };
  const state = { maxCloud: 54, entries: [{
    id: 'demo:1', city: 'Казань', timezone: 'Europe/Moscow',
    start, end: start + HOUR, done: false, demo: true, note: '<b>Марс</b>'
  }] };
  assert.equal(writeState(storage, state), true);
  assert.deepEqual(readState(storage), state);
  items.set(STORAGE_KEY, 'broken');
  assert.deepEqual(readState(storage), { maxCloud: 30, entries: [] });
  assert.equal(writeState(undefined, state), false);
  assert.equal(cleanNote(' <b>Марс</b> '), '<b>Марс</b>');
  assert.throws(() => cleanNote('а'.repeat(281)));
});
