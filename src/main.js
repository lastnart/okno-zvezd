import { createForecastLoader, searchCities } from './api.js';
import { demoForecast, DEMO_CITY } from './demo.js';
import { showObservationSite } from './observation-site.js?v=skyglow-levels-3';
import { cleanNote, NOTE_LIMIT, readState, writeState } from './storage.js';
import { dateLabel, HOUR, hourlySlots, localDateKey, observationWindows, timeLabel } from './windows.js';

const byId = id => document.getElementById(id);

function element(tag, text, className) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (className) node.className = className;
  return node;
}

function action(text, onClick, className = 'secondary') {
  const node = element('button', text, className);
  node.type = 'button';
  node.addEventListener('click', onClick);
  return node;
}

let storage;
try { storage = window.localStorage; } catch { storage = undefined; }
const state = readState(storage);
const loadForecast = createForecastLoader();
const cityInput = byId('city-query');
const cloudInput = byId('max-cloud');
const statusText = {
  clear: 'Подходит', cloudy: 'Ночь, но мешает погода', day: 'Светло', missing: 'Нет данных'
};

let searchRequest;
let forecastRequest;
let current;
let noticeTimer;

const cityDetails = city => [...new Set([city.admin1, city.country].filter(Boolean))].join(', ');
const countHours = value => `${value} ч`;
const nowSeconds = () => Date.now() / 1000;

function notify(message) {
  const notice = byId('notice');
  clearTimeout(noticeTimer);
  notice.textContent = message;
  notice.hidden = false;
  noticeTimer = setTimeout(() => { notice.hidden = true; }, 5500);
}

function persist(message) {
  const saved = writeState(storage, state);
  if (!saved) notify('Хранилище недоступно. Изменения действуют до перезагрузки.');
  else if (message) notify(message);
  byId('entry-count').textContent = state.entries.length;
}

function formatRange(start, end, zone) {
  const startLabel = `${dateLabel(start, zone)}, ${timeLabel(start, zone)}`;
  const endDate = localDateKey(start, zone) === localDateKey(end, zone) ? '' : `${dateLabel(end, zone)}, `;
  return `${startLabel} – ${endDate}${timeLabel(end, zone)}`;
}

function setSearchStatus(message) {
  byId('search-feedback').hidden = false;
  byId('search-status').textContent = message;
  byId('search-results').replaceChildren();
}

async function runSearch(query) {
  searchRequest?.abort();
  const controller = new AbortController();
  searchRequest = controller;
  cityInput.removeAttribute('aria-invalid');
  if ([...query].length < 2) {
    cityInput.setAttribute('aria-invalid', 'true');
    setSearchStatus('Введите минимум два символа.');
    cityInput.focus();
    return;
  }
  setSearchStatus('Ищем города…');
  try {
    const cities = await searchCities(query, controller);
    if (controller.signal.aborted) return;
    setSearchStatus(cities.length ? 'Выберите город из списка.' : 'Совпадений нет. Проверьте название или попробуйте другой город.');
    for (const city of cities) {
      const button = action(city.name, () => selectCity(city), 'city-choice');
      button.append(element('span', cityDetails(city), 'muted'));
      byId('search-results').append(button);
    }
  } catch {
    if (controller.signal.aborted) return;
    setSearchStatus('Поиск сейчас недоступен.');
    byId('search-results').append(action('Повторить поиск', () => runSearch(query)));
  }
}

function setForecastStatus(message, retry) {
  const status = byId('forecast-status');
  status.hidden = !message;
  status.replaceChildren();
  if (message) status.append(element('span', message));
  if (retry) status.append(action('Повторить прогноз', retry));
}

function forecastHeading(city, demo) {
  byId('forecast-label').textContent = demo ? 'ДЕМОРЕЖИМ · УЧЕБНЫЕ ДАННЫЕ' : 'ПРОГНОЗ · 72 ЧАСА';
  byId('forecast-title').textContent = city.name;
  byId('forecast-meta').textContent = cityDetails(city);
  byId('forecast-panel').dataset.demo = String(demo);
}

async function selectCity(city) {
  forecastRequest?.abort();
  const controller = new AbortController();
  forecastRequest = controller;
  current = undefined;
  byId('search-feedback').hidden = true;
  cityInput.value = city.name;
  forecastHeading(city, false);
  showObservationSite(city);
  byId('forecast-title').focus();
  byId('forecast-content').hidden = true;
  byId('cloud-control').hidden = true;
  setForecastStatus('Загружаем почасовой прогноз…');
  try {
    const forecast = await loadForecast(city, controller);
    if (controller.signal.aborted) return;
    current = { ...forecast, city, demo: false };
    renderForecast();
  } catch {
    if (controller.signal.aborted) return;
    setForecastStatus('Не удалось загрузить прогноз. Проверьте подключение и повторите запрос.', () => selectCity(city));
  }
}

function startDemo() {
  searchRequest?.abort();
  forecastRequest?.abort();
  location.hash = '#forecast';
  renderRoute();
  byId('search-feedback').hidden = true;
  cityInput.removeAttribute('aria-invalid');
  cityInput.value = DEMO_CITY.name;
  forecastHeading(DEMO_CITY, true);
  showObservationSite(null);
  current = { ...demoForecast(), city: DEMO_CITY, demo: true };
  renderForecast();
  byId('forecast-title').focus({ preventScroll: true });
}

function renderTimeline(slots, zone) {
  const days = new Map();
  for (const slot of slots) {
    const date = localDateKey(slot.time, zone);
    if (!days.has(date)) days.set(date, []);
    days.get(date).push(slot);
  }

  const rows = [];
  for (const day of days.values()) {
    const row = element('div', undefined, 'timeline-row');
    const date = dateLabel(day[0].time, zone);
    row.append(element('span', date, 'timeline-date'));
    const meter = element('div', undefined, 'hour-meter');
    meter.setAttribute('role', 'img');
    meter.setAttribute('aria-label', day.map(slot => `${timeLabel(slot.time, zone)} · ${statusText[slot.status]}`).join(', '));
    const columns = Array.from({ length: 24 }, () => element('span', undefined, 'hour-column'));
    for (const slot of day) {
      const label = timeLabel(slot.time, zone);
      const hour = element('span', undefined, `hour ${slot.status}`);
      const temperature = Number.isFinite(slot.temperature) ? ` · ${slot.temperature} °C` : '';
      hour.title = `${label} · ${statusText[slot.status]}${temperature}`;
      // A repeated clock hour during a DST change has two adjacent marks.
      columns[Number(label.slice(0, 2))].append(hour);
    }
    meter.append(...columns);
    const ticks = element('div', undefined, 'hour-ticks');
    ticks.setAttribute('aria-hidden', 'true');
    for (const [index, label] of ['00:00', '06:00', '12:00', '18:00'].entries()) {
      const tick = element('span', label);
      tick.style.gridColumn = 1 + 6 * index;
      ticks.append(tick);
    }
    const track = element('div', undefined, 'hour-track');
    track.append(meter, ticks);
    row.append(track);
    rows.push(row);
  }
  byId('timeline').replaceChildren(...rows);
}

function entryId(window) {
  return `${current.demo ? 'demo' : 'live'}:${current.city.id}:${window.start}:${window.end}`;
}

function renderWindows(windows, zone) {
  const list = byId('windows');
  list.replaceChildren();
  if (!windows.length) {
    list.append(element('p', 'Под текущие условия ничего не подходит. Можно увеличить порог облачности.', 'empty-state'));
    return;
  }
  for (const window of windows) {
    const card = element('article', undefined, 'window-card');
    const duration = countHours((window.end - window.start) / HOUR);
    card.append(element('p', duration, 'window-duration'));
    card.append(element('h4', formatRange(window.start, window.end, zone)));
    card.append(element('p', `Облачность до ${window.cloud}% · осадки до ${window.rain}%`, 'muted window-weather'));
    const id = entryId(window);
    const button = action('Сохранить', () => {
      if (state.entries.some(entry => entry.id === id)) return;
      state.entries.unshift({
        id, city: current.city.name, timezone: zone, start: window.start,
        end: window.end, demo: current.demo, note: '', done: false
      });
      persist('Интервал сохранён в журнале.');
      button.textContent = 'Сохранено';
      button.setAttribute('aria-disabled', 'true');
    }, 'secondary save-window');
    if (state.entries.some(entry => entry.id === id)) {
      button.textContent = 'Сохранено';
      button.setAttribute('aria-disabled', 'true');
    }
    card.append(button);
    list.append(card);
  }
}

function renderForecast() {
  const { city, timezone, hours, demo, now } = current;
  const slots = hourlySlots(hours, demo ? now : nowSeconds(), state.maxCloud);
  setForecastStatus(slots.length ? '' : 'Почасовые данные для будущих интервалов отсутствуют.');
  byId('forecast-meta').textContent = [cityDetails(city), timezone].filter(Boolean).join(' · ');
  byId('forecast-content').hidden = !slots.length;
  byId('cloud-control').hidden = !slots.length;
  byId('cloud-value').value = `${state.maxCloud}%`;
  renderTimeline(slots, timezone);
  renderWindows(observationWindows(slots), timezone);
}

function renderJournal() {
  const list = byId('journal-list');
  list.replaceChildren();
  if (!state.entries.length) {
    const empty = element('div', undefined, 'empty-state');
    const link = element('a', 'Открыть прогноз →');
    link.href = '#forecast';
    empty.append(element('p', 'В журнале пока пусто. Сохраните интервал из прогноза.'), link);
    list.append(empty);
    return;
  }

  for (const entry of state.entries) {
    const card = element('article', undefined, 'journal-card');
    const header = element('header', undefined, 'journal-card-header');
    const title = element('div');
    title.append(element('h2', entry.city), element('p', formatRange(entry.start, entry.end, entry.timezone), 'muted'));
    if (entry.demo) title.append(element('p', 'Учебные данные', 'journal-demo'));
    const stateBadge = element('span', entry.done ? 'Состоялось' : 'Запланировано', 'status-badge');
    stateBadge.dataset.done = String(entry.done);
    header.append(title, stateBadge);
    const form = element('form', undefined, 'journal-note');
    const label = element('label', 'Заметка');
    const note = element('textarea');
    note.id = `note-${entry.id}`;
    note.maxLength = NOTE_LIMIT;
    note.rows = 2;
    note.value = entry.note;
    note.placeholder = 'Например, что получилось увидеть';
    label.htmlFor = note.id;
    const feedback = element('p', undefined, 'muted');
    feedback.setAttribute('role', 'status');
    const controls = element('div', undefined, 'journal-actions');
    const submit = element('button', 'Сохранить заметку', 'primary');
    submit.type = 'submit';
    const mark = action(entry.done ? 'Вернуть в планы' : 'Отметить состоявшимся', () => {
      entry.done = !entry.done;
      stateBadge.textContent = entry.done ? 'Состоялось' : 'Запланировано';
      stateBadge.dataset.done = String(entry.done);
      mark.textContent = entry.done ? 'Вернуть в планы' : 'Отметить состоявшимся';
      persist(entry.done ? 'Наблюдение отмечено.' : 'Наблюдение снова в планах.');
    });
    const remove = action('Удалить', () => {
      if (!confirm('Удалить эту запись из журнала?')) return;
      state.entries = state.entries.filter(item => item.id !== entry.id);
      persist('Запись удалена.');
      renderJournal();
      byId('journal-title').setAttribute('tabindex', '-1');
      byId('journal-title').focus();
    }, 'danger');
    controls.append(submit, mark, remove);
    form.append(label, note, feedback, controls);
    form.addEventListener('submit', event => {
      event.preventDefault();
      try {
        entry.note = cleanNote(note.value);
        note.value = entry.note;
        feedback.textContent = '';
        persist('Заметка сохранена.');
      } catch (error) {
        feedback.textContent = error.message;
        note.focus();
      }
    });
    card.append(header, form);
    list.append(card);
  }
}

function renderRoute() {
  const journal = location.hash === '#journal';
  byId('forecast-view').hidden = journal;
  byId('journal-view').hidden = !journal;
  for (const link of document.querySelectorAll('[data-nav]')) {
    if (link.dataset.nav === (journal ? 'journal' : 'forecast')) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  }
  if (journal) renderJournal();
  else if (current) renderForecast();
}

byId('search-form').addEventListener('submit', event => {
  event.preventDefault();
  runSearch(cityInput.value.trim());
});
cityInput.addEventListener('input', () => {
  searchRequest?.abort();
  byId('search-feedback').hidden = true;
  cityInput.removeAttribute('aria-invalid');
});
byId('demo').addEventListener('click', startDemo);
cloudInput.value = state.maxCloud;
cloudInput.addEventListener('input', () => {
  state.maxCloud = cloudInput.valueAsNumber;
  renderForecast();
});
cloudInput.addEventListener('change', () => persist());
window.addEventListener('hashchange', renderRoute);
byId('entry-count').textContent = state.entries.length;
renderRoute();
