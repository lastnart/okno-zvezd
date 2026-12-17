import { HOUR } from './windows.js';

export const DEMO_CITY = { id: 'demo-kazan', name: 'Казань', admin1: 'Татарстан', country: 'Россия' };

export function demoForecast() {
  // Fixed scenario and local time, so the demonstration repeats the same steps.
  const now = Date.UTC(2026, 9, 17, 14) / 1000;
  const hours = Array.from({ length: 73 }, (_, i) => {
    const localHour = (17 + i) % 24;
    const cloudy = (i >= 12 && i < 29) || (i >= 37 && i < 53);
    return {
      time: now + i * HOUR,
      day: Number(localHour >= 7 && localHour < 18),
      cloud: cloudy ? 58 + i % 26 : 8 + (i * 9) % 23,
      rain: cloudy ? 10 + i % 22 : 2 + i % 11,
      temperature: 4 + (localHour % 7)
    };
  });
  return { now, timezone: 'Europe/Moscow', hours };
}
