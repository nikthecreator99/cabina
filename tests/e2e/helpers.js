// Общие помощники браузерных тестов: сервер, браузер, «телефон», фиксированное время.
import { chromium } from 'playwright';
import { serve } from '../serve.js';

// «Сейчас» во всех тестах: вторник, 20 октября 2026, 12:00 по Москве
export const NOW = '2026-10-20T12:00:00+03:00';

export async function startEnv() {
  const { server, url } = await serve(0);
  const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
  return { server, url, browser, async stop() { await browser.close(); server.close(); } };
}

// Новый «телефон»: пустые данные, подсказки и поздравления с наградами выключены, приветствие закрыто.
// guest: true — «гость» без аккаунта (2.26): персонаж и награды закрыты. По умолчанию тесты видят приложение как с аккаунтом
// (отметка cabina-test-member работает только на localhost), чтобы старые проверки профиля, наград и персонажа не менялись.
export async function openApp(env, { onboard = true, tours = false, awards = false, now = NOW, sw = false, userAgent, guest = false } = {}) {
  const context = await env.browser.newContext({
    viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true,
    locale: 'ru-RU', timezoneId: 'Europe/Moscow', serviceWorkers: sw ? 'allow' : 'block', acceptDownloads: true,
    ...(userAgent ? { userAgent } : {}),
  });
  if (!tours) await context.addInitScript(() => { try { localStorage.setItem('cabina-tours-off', '1'); } catch {} });
  if (!guest) await context.addInitScript(() => { try { localStorage.setItem('cabina-test-member', '1'); } catch {} });
  if (!awards) await context.addInitScript(() => { try { localStorage.setItem('cabina-awards-quiet', '1'); } catch {} });
  // 2.49: первый запуск проходим «Назад» с первого шага, «Быстрый старт» на главной скрыт (его проверяет v249-welcome.test.js)
  if (onboard) await context.addInitScript(() => { try { if (!localStorage.getItem('cabina-start')) localStorage.setItem('cabina-start', '{"off":true}'); } catch {} });
  // 2.55: «Новости CABINA» спрашивают сервер и без аккаунта — по умолчанию лента пустая (проверки новостей — v255-news.test.js)
  await context.route('https://api.cabina-app.ru/rest/v1/rpc/news_feed', (r) => r.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'apikey, authorization, content-type', 'content-type': 'application/json' }, body: '[]' }));
  const page = await context.newPage();
  await page.clock.setFixedTime(new Date(now));
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto(env.url);
  await page.waitForSelector('.screen');
  if (onboard) {
    const skipInstall = page.getByRole('button', { name: 'Продолжить в браузере' });
    // 2.50.1: кнопки установки появляются после первого круга анимации — ждём их, если показана анимация
    if (await page.locator('.igi').count()) await skipInstall.click();
    await page.waitForSelector('#wl');
    await page.evaluate(() => history.back());
    await page.waitForSelector('.layer', { state: 'detached' });
  }
  return { context, page, errors };
}

// Записать данные напрямую через модуль хранилища приложения (быстрее, чем через формы).
export async function seed(page, { trips = [], absences = [], routes = [], settings } = {}) {
  await page.evaluate(async ({ trips, absences, routes, settings }) => {
    const s = await import('./js/store.js');
    for (const r of routes) await s.saveRoute(r);
    for (const a of absences) await s.saveAbsence(a);
    for (const t of trips) await s.saveTrip({ passenger: [], restType: 'turnaround', ...t });
    if (settings) await s.saveSettings(settings);
  }, { trips, absences, routes, settings });
}

export const text = (page, sel) => page.locator(sel).first().innerText();
export const closeTop = (page) => page.locator('.layer').last().locator('button[data-close]').first().click();
export const waitNoLayers = (page) => page.waitForFunction(() => !document.querySelector('#layers .layer:not(.closing)'));

// Настройки (2.21): разделы — отдельные экраны. Открыть Настройки (из любого места) и, если нужно, раздел set-…
export async function openSettings(page, section = '') {
  if (section && await page.locator(`.screen[data-page=${section}]`).count()) return;
  if (await page.locator('.screen[data-page^=set-]').count()) await page.locator('.screen .page-head [data-act=back]').click();
  if (!(await page.locator('.screen[data-page=settings]').count())) {
    await page.locator('.tab[data-tab=profile]').click();
    await page.locator('.screen [data-page=settings]').click();
  }
  await page.waitForSelector('.screen[data-page=settings] #set-list');
  if (!section) return;
  await page.locator(`#${section}-row`).click();
  await page.waitForSelector(`.screen[data-page=${section}]`);
}
