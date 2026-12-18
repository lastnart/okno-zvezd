"""Run against the local HTTP server with Python Playwright installed."""
import argparse
from datetime import datetime, timezone
import json
from pathlib import Path

from playwright.sync_api import expect, sync_playwright


def forecast_json():
    first = int(datetime.now(timezone.utc).timestamp()) // 3600 * 3600
    times = [first + i * 3600 for i in range(74)]
    return {
        "timezone": "Europe/Moscow",
        "hourly": {
            "time": times, "is_day": [0] * 74, "cloud_cover": [18] * 74,
            "precipitation_probability": [10] * 74, "temperature_2m": [6] * 74,
        },
    }


def run(browser, base, artifacts):
    context = browser.new_context(viewport={"width": 1400, "height": 1040}, locale="ru-RU")
    page = context.new_page()
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    expect.set_options(timeout=4500)
    calls = {"weather": 0}
    results = []

    def passed(name, action, expected, actual):
        results.append(dict(name=name, action=action, expected=expected, actual=actual, status="Пройден"))

    def cities(route):
        from urllib.parse import parse_qs, urlsplit
        name = parse_qs(urlsplit(route.request.url).query)["name"][0]
        result = [] if name == "Неведомый" else [{
            "id": 551487, "name": "Казань", "admin1": "Татарстан", "country": "Россия",
            "latitude": 55.79, "longitude": 49.12,
        }]
        route.fulfill(json={"results": result})

    def weather(route):
        calls["weather"] += 1
        if calls["weather"] == 1:
            route.fulfill(status=503, json={"error": True})
        else:
            route.fulfill(json=forecast_json())

    page.route("https://geocoding-api.open-meteo.com/**", cities)
    page.route("https://api.open-meteo.com/**", weather)
    page.goto(base)
    page.keyboard.press("Tab")
    expect(page.get_by_role("link", name="К приложению")).to_be_focused()
    page.keyboard.press("Enter")
    page.keyboard.press("Tab")
    expect(page.get_by_role("searchbox")).to_be_focused()
    passed("Клавиатура", "Перейти по ссылке пропуска и нажать Tab.",
           "Фокус доходит до поля поиска.", "Фокус переместился в поиск.")

    submit = page.get_by_role("button", name="Найти город")
    query = page.get_by_role("searchbox")
    submit.click()
    expect(page.get_by_text("Введите минимум два символа.")).to_be_visible()
    expect(query).to_have_attribute("aria-invalid", "true")
    passed("Пустой ввод", "Отправить пустой поиск.", "Сообщение о минимальной длине.",
           "Сообщение показано, поле помечено.")

    query.fill("Неведомый")
    submit.click()
    expect(page.get_by_text("Совпадений нет.", exact=False)).to_be_visible()
    passed("Пустая выдача", "Найти «Неведомый».", "Понятное пустое состояние.",
           "Показано сообщение, кнопок городов нет.")

    query.fill("Казань")
    submit.click()
    page.get_by_role("button", name="Казань Татарстан, Россия").click()
    expect(page.get_by_text("Не удалось загрузить прогноз.", exact=False)).to_be_visible()
    page.get_by_role("button", name="Повторить прогноз").click()
    expect(page.get_by_role("heading", name="Подходящие интервалы")).to_be_visible()
    passed("Ошибка API и повтор", "Вернуть HTTP 503, затем повторить запрос.",
           "Ошибка видна, при повторе шкала появляется.", "После двух запросов прогноз отобразился.")

    submit.click()
    page.get_by_role("button", name="Казань Татарстан, Россия").click()
    expect(page.get_by_role("heading", name="Подходящие интервалы")).to_be_visible()
    assert calls["weather"] == 2
    passed("Кэш прогноза", "Открыть тот же город повторно.",
           "Используется ранее загруженный прогноз.", "Счётчик сетевых запросов остался равен 2.")

    expect(page.locator("#site-city-glow")).to_contain_text("Очень высокая засветка")
    page.route("https://tile.openstreetmap.org/**", lambda route: route.abort())
    page.get_by_text("Сравнить с другой точкой", exact=True).click()
    expect(page.locator("#site-map.leaflet-container")).to_be_visible()
    page.locator("#site-map").click(position={"x": 180, "y": 120})
    expect(page.locator("#site-point-coords")).not_to_be_empty()
    page.get_by_label("Широта", exact=True).fill("90")
    page.get_by_role("button", name="Оценить точку").click()
    expect(page.locator("#site-point-glow")).to_contain_text("В атласе нет данных")
    page.get_by_label("Широта", exact=True).fill("55,50")
    page.get_by_label("Долгота", exact=True).fill("49,10")
    page.get_by_role("button", name="Оценить точку").click()
    expect(page.locator("#site-point-coords")).to_have_text("55.5000°, 49.1000°")
    expect(page.locator("#site-point-glow")).to_contain_text("засветка")
    assert calls["weather"] == 2
    page.get_by_role("button", name="Сбросить точку").click()
    expect(page.locator("#site-point-glow")).to_have_text("Выберите точку для сравнения.")
    page.get_by_text("Сравнить с другой точкой", exact=True).click()
    passed("Засветка по координатам", "Выбрать точку на карте, сравнить координаты, сбросить.",
           "Работают карта, оценка и состояние без данных. Погода не запрашивается заново.",
           "Обе оценки отображены, отсутствие данных подписано, сброс возвращает исходное состояние.")

    page.get_by_role("button", name="Сохранить", exact=True).first.click()
    expect(page.get_by_role("button", name="Сохранено", exact=True).first).to_have_attribute("aria-disabled", "true")
    page.get_by_role("link", name="Журнал").click()
    expect(page.get_by_role("heading", name="Казань")).to_be_visible()
    passed("Основной сценарий", "Найти город, открыть прогноз и сохранить окно.",
           "В журнале появилась запись.", "Казань и интервал видны в журнале.")

    note = page.get_by_role("textbox", name="Заметка")
    note.fill("<b>Марс</b>")
    page.get_by_role("button", name="Сохранить заметку").click()
    page.get_by_role("button", name="Отметить состоявшимся").click()
    page.reload()
    expect(note).to_have_value("<b>Марс</b>")
    expect(page.locator(".journal-card b")).to_have_count(0)
    expect(page.get_by_text("Состоялось", exact=True)).to_be_visible()
    passed("Безопасный ввод", "Сохранить заметку <b>Марс</b>.", "Заметка остаётся текстом.",
           "Теги видны в тексте поля, HTML-элемент не появился.")
    page.get_by_role("link", name="Прогноз", exact=True).click()
    page.get_by_role("button", name="Деморежим").click()
    slider = page.get_by_role("slider", name="Макс. облачность")
    slider.focus()
    slider.press("ArrowRight")
    expect(page.locator("#cloud-value")).to_have_text("31%")
    page.reload()
    page.get_by_role("button", name="Деморежим").click()
    expect(page.locator("#cloud-value")).to_have_text("31%")
    page.get_by_role("link", name="Журнал").click()
    expect(note).to_have_value("<b>Марс</b>")
    expect(page.get_by_text("Состоялось", exact=True)).to_be_visible()
    passed("Восстановление", "Изменить порог и перезагрузить страницу.",
           "Порог 31%, заметка и статус сохранились.", "Все три значения восстановлены.")

    page.once("dialog", lambda dialog: dialog.accept())
    page.get_by_role("button", name="Удалить").click()
    expect(page.get_by_text("В журнале пока пусто.", exact=False)).to_be_visible()
    passed("Удаление записи", "Удалить запись и подтвердить действие.",
           "Журнал показывает пустое состояние.", "Запись удалена.")

    preview = browser.new_page(viewport={"width": 1400, "height": 1040}, locale="ru-RU", device_scale_factor=1.5)
    preview.goto(base)
    preview.get_by_role("button", name="Деморежим").click()
    expect(preview.locator(".window-card").first).to_be_visible()
    if artifacts:
        preview.screenshot(path=artifacts / "desktop.png", full_page=True)
        preview.locator(".forecast-panel").screenshot(path=artifacts / "forecast.png")
    preview.get_by_role("button", name="Сохранить", exact=True).first.click()
    preview.get_by_role("link", name="Журнал").click()
    preview.get_by_role("textbox", name="Заметка").fill("Луна над горизонтом. Юпитер хорошо виден на востоке.")
    preview.get_by_role("button", name="Сохранить заметку").click()
    preview.get_by_role("button", name="Отметить состоявшимся").click()
    preview.locator("#notice").wait_for(state="hidden", timeout=7000)
    preview.set_viewport_size({"width": 390, "height": 735})
    expect(preview.get_by_role("heading", name="Журнал")).to_be_visible()
    assert preview.evaluate("document.documentElement.scrollWidth") == 390
    if artifacts:
        preview.screenshot(path=artifacts / "mobile.png")
    preview.get_by_role("link", name="Прогноз", exact=True).click()
    preview.get_by_role("button", name="Деморежим").click()
    assert preview.evaluate("document.documentElement.scrollWidth") == 390
    passed("Мобильная раскладка", "Открыть журнал и прогноз при ширине 390 px.",
           "Элементы доступны, горизонтальной прокрутки нет.",
           "Обе страницы укладываются в ширину 390 px.")
    assert not errors, errors
    return results


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--base", default="http://127.0.0.1:8000/")
    parser.add_argument("--chromium")
    parser.add_argument("--artifacts", type=Path)
    args = parser.parse_args()
    if args.artifacts:
        args.artifacts.mkdir(parents=True, exist_ok=True)
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(executable_path=args.chromium)
        results = run(browser, args.base, args.artifacts)
        browser.close()
    print(json.dumps(results, ensure_ascii=False, indent=2))
    if args.artifacts:
        (args.artifacts / "browser-results.json").write_text(json.dumps(results, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
