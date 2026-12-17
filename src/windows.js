export const HOUR = 3600;
export const DEFAULT_CLOUD = 30;
export const MAX_RAIN = 20;

const percentage = value => Number.isFinite(value) && value >= 0 && value <= 100;

export function hourlySlots(hours, now, maxCloud) {
  return hours.slice(0, -1).flatMap((hour, index) => {
    const end = hours[index + 1];
    if (hour.time < now || end.time > now + 72 * HOUR || end.time - hour.time !== HOUR) return [];
    const known = percentage(hour.cloud) && percentage(end.rain)
      && [0, 1].includes(hour.day) && [0, 1].includes(end.day);
    // Open-Meteo timestamps precipitation probability at the end of its hour.
    const rain = end.rain;
    const status = !known ? 'missing'
      : hour.day || end.day ? 'day'
      : hour.cloud <= maxCloud && rain <= MAX_RAIN ? 'clear' : 'cloudy';
    return [{ ...hour, rain, end: end.time, status }];
  });
}

export function observationWindows(slots) {
  const windows = [];
  for (const slot of slots) {
    if (slot.status !== 'clear') continue;
    const last = windows.at(-1);
    if (last?.end === slot.time) {
      last.end = slot.end;
      last.cloud = Math.max(last.cloud, slot.cloud);
      last.rain = Math.max(last.rain, slot.rain);
    } else {
      windows.push({ start: slot.time, end: slot.end, cloud: slot.cloud, rain: slot.rain });
    }
  }
  return windows;
}

export function localDateKey(time, timezone) {
  const parts = new Intl.DateTimeFormat('ru-RU', {
    timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit'
  }).formatToParts(time * 1000);
  const get = type => parts.find(part => part.type === type).value;
  return `${get('year')}-${get('month')}-${get('day')}`;
}

export function dateLabel(time, timezone) {
  return new Intl.DateTimeFormat('ru-RU', {
    timeZone: timezone, day: 'numeric', month: 'long'
  }).format(time * 1000);
}

export function timeLabel(time, timezone) {
  return new Intl.DateTimeFormat('ru-RU', {
    timeZone: timezone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
  }).format(time * 1000);
}
