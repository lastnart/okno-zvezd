import { DEFAULT_CLOUD } from './windows.js';

export const STORAGE_KEY = 'okno-zvezd:v1';
export const NOTE_LIMIT = 280;

export function cleanNote(value) {
  const note = value.trim();
  if (note.length > NOTE_LIMIT) throw new Error(`Не больше ${NOTE_LIMIT} символов.`);
  return note;
}

function validEntry(entry) {
  if (!entry || typeof entry.id !== 'string' || typeof entry.city !== 'string'
    || typeof entry.timezone !== 'string' || !Number.isSafeInteger(entry.start)
    || !Number.isSafeInteger(entry.end) || entry.end <= entry.start
    || !(new Date(entry.start * 1000).getTime() <= new Date(entry.end * 1000).getTime())
    || typeof entry.note !== 'string' || entry.note.length > NOTE_LIMIT
    || typeof entry.done !== 'boolean' || typeof entry.demo !== 'boolean') return false;
  try {
    new Intl.DateTimeFormat('ru', { timeZone: entry.timezone });
    return true;
  } catch {
    return false;
  }
}

export function readState(storage) {
  const defaults = { maxCloud: DEFAULT_CLOUD, entries: [] };
  try {
    const data = JSON.parse(storage.getItem(STORAGE_KEY));
    if (!data || typeof data !== 'object') return defaults;
    const { maxCloud, entries } = data;
    return {
      maxCloud: Number.isInteger(maxCloud) && maxCloud >= 0 && maxCloud <= 100
        ? maxCloud : DEFAULT_CLOUD,
      entries: Array.isArray(entries) ? entries.filter(validEntry) : []
    };
  } catch {
    return defaults;
  }
}

export function writeState(storage, state) {
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify(state));
    return true;
  } catch {
    return false;
  }
}
