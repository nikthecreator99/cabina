// Браузерные проверки CABINA 2.49 (решение Никиты 29.11.2026): первый запуск «Свой машинист» и «Быстрый старт».
// «Сейчас» — 20.10.2026 12:00 МСК (helpers.js). Снимки экранов — если задать CABINA_SHOTS=папка.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { startEnv, openApp, waitNoLayers, text } from './helpers.js';

let env;
before(async () => { env = await startEnv(); });
after(async () => { await env?.stop(); });

const FILE = fileURLToPath(new URL('../fixtures/blocknot-sample.sqlite', import.meta.url));
const SHOTS = process.env.CABINA_SHOTS;
const top = (page) => page.locator('#layers .layer:not(.closing)').last();
const fits = (page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth && [...document.querySelectorAll('#layers .layer:not(.closing) *')].every((el) => el.parentElement?.closest('[data-row]') || el.getBoundingClientRect().right <= window.innerWidth + 1)); // ряды плиток редактора листаются вбок — сам ряд в экране
const shot = async (page, name) => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png` }); };
const profile = (page) => page.evaluate(async () => { const s = await import('./js/store.js'); return { p: s.S.profile, tz: s.S.settings.tz, onb: s.S.onboarded }; });

test('гость: «Кто вы» → персонаж → аккаунт с плюсами → «Начать без аккаунта» → «Быстрый старт» → карточка на главной', async () => {
  const { context, page, errors } = await openApp(env, { onboard: false, guest: true });
  await page.waitForSelector('#wl[data-step=me]');
  assert.match(await text(page, '#wl'), /Часы, ночные, отдых и заработок[\s\S]*Как вас зовут[\s\S]*Введите имя или никнейм, чтобы ваши коллеги смогли вас найти[\s\S]*Должность[\s\S]*Депо \(необязательно\)[\s\S]*Часовой пояс/);
  assert.doesNotMatch(await text(page, '#wl'), /по желанию/);
  // 2.53.3: без имени дальше нельзя — поле красное, подсказка жёлтая, курсор в поле; пробелы не считаются
  await page.fill('#wl-name', '   ');
  await page.locator('[data-wl=next]').click();
  await page.waitForTimeout(200);
  assert.equal(await page.locator('#wl').getAttribute('data-step'), 'me');
  assert.equal(await page.locator('#wl-name').getAttribute('aria-invalid'), 'true');
  assert.ok(await page.locator('#wl-name.err').count());
  assert.ok(await page.locator('#wl-name-why.warn').count());
  assert.equal(await page.evaluate(() => document.activeElement?.id), 'wl-name');
  await shot(page, '1-kto-vy-pusto');
  await page.fill('#wl-name', 'И');
  assert.equal(await page.locator('#wl-name.err').count(), 0);
  assert.doesNotMatch(await text(page, '#wl'), /Шестидневка|Пятидневка/);
  await shot(page, '1-kto-vy');
  await page.fill('#wl-name', 'Иван');
  await page.locator('[data-wl-role=driver]').click();
  await page.fill('#wl-depot', 'тчэ12');
  await page.selectOption('#wl-tz', 'Europe/Samara');
  await page.locator('[data-wl=next]').click();

  await page.waitForSelector('#wl[data-step=avatar]');
  // тот же редактор, что «Мой персонаж» в Профиле: пять вкладок, плитки, «Случайный» и «Назад»
  assert.equal(await page.locator('#wl-av #av-groups [data-act=av-group]').count(), 5);
  assert.equal(await page.locator('#wl .page-head').count(), 0); // без своей шапки — «Готово» внизу
  const stage = () => page.locator('#wl-av #av-stage .av-big').innerHTML();
  const before = await stage();
  await page.locator('#wl-av [data-act=av-set][data-k=sex][data-v=f]').click();
  await page.waitForFunction((b) => document.querySelector('#wl-av .av-big').innerHTML !== b, before);
  await page.locator('#wl-av [data-act=av-group][data-g=wear]').click();
  await page.waitForSelector('#wl-av [data-act=av-group][data-g=wear][aria-selected=true]');
  await page.locator('#wl-av [data-act=av-set][data-k=outfit]').nth(2).click();
  await page.locator('#wl-av [data-act=av-undo]').click();
  await page.locator('#wl-av [data-act=av-rand]').click();
  // Премиум примерить можно, «Готово» — спросит и снимет (как в Профиле)
  await page.locator('#wl-av [data-act=av-group][data-g=face]').click();
  await page.locator('#wl-av [data-act=av-chars]').click();
  await page.locator('#wl-av [data-act=av-set][data-k=sex][data-v=robot]').click();
  await page.waitForSelector('#wl-av .av-try');
  await page.locator('[data-wl=next]').click();
  await page.getByRole('button', { name: 'Ещё примерю' }).click();
  await page.waitForTimeout(300);
  assert.equal(await page.locator('#wl').getAttribute('data-step'), 'avatar');
  await page.locator('#wl-av [data-act=av-set][data-k=sex][data-v=m]').click();
  await page.waitForFunction(() => !document.querySelector('#wl-av .av-try'));
  await shot(page, '2-personazh');
  await page.locator('#wl-av [data-act=av-group][data-g=wear]').click();
  await page.locator('#wl-main').evaluate((m) => { m.scrollTop = 500; });
  await shot(page, '2-personazh-odezhda');
  // «Назад» — на шаг назад, введённое на месте
  await page.locator('[data-wl=back]').click();
  assert.equal(await page.inputValue('#wl-name'), 'Иван');
  await page.locator('[data-wl=next]').click();
  await page.waitForSelector('#wl[data-step=avatar]');
  await page.locator('[data-wl=next]').click();
  await page.waitForSelector('#wl[data-step=account]');

  await page.waitForSelector('#wl[data-step=account]');
  const acc = await text(page, '#wl');
  assert.match(acc, /Сохраните персонажа — создайте аккаунт[\s\S]*Бесплатно[\s\S]*«Свой человек»/i);
  // порядок — просьба Никиты: коллеги первыми, потом то, что будет по подписке
  assert.match(acc, /Коллеги и группы[\s\S]*Заметки коллег о локомотивах[\s\S]*Персонаж и награды[\s\S]*Скоро — по подписке[\s\S]*Обучение ПТЭ[\s\S]*Расширенная статистика[\s\S]*Проверка расчётного листка[\s\S]*CABINA AI/);
  assert.match(acc, /остаются в телефоне/);
  assert.doesNotMatch(acc, /по коду приглашения/); // 2.54.5: регистрация открыта для всех (SIGNUP_OPEN = true)
  assert.ok(await page.locator('.wl-award-img').evaluate((i) => i.complete && i.naturalWidth > 0));
  await shot(page, '3-akkaunt');
  await page.locator('#wl-main').evaluate((m) => { m.scrollTop = m.scrollHeight; });
  await shot(page, '3-akkaunt-niz');

  const saved = await profile(page);
  assert.equal(saved.p.name, 'Иван');
  assert.equal(saved.p.role, 'driver');
  assert.equal(saved.p.depot, 'ТЧЭ-12');
  assert.equal(saved.tz, 'Europe/Samara');
  assert.ok(saved.p.avatar && saved.p.avatar.sex);

  await page.getByRole('button', { name: 'Начать без аккаунта' }).click();
  await page.waitForSelector('#wl-qs[data-step=depot]');
  assert.match(await text(page, '#wl-qs'), /Настройки депо[\s\S]*1 из 3[\s\S]*Возьмите настройки депо у коллеги[\s\S]*Участки, нормы и дома отдыха заполнятся сами[\s\S]*«Поделиться настройками депо»[\s\S]*«Сканировать QR-код»/);
  await shot(page, '4-qr-depo');
  await page.locator('[data-qs=skip]').click();
  await page.waitForSelector('#wl-qs[data-step=trips]');
  const tr = await text(page, '#wl-qs');
  assert.match(tr, /Уже записывали поездки\?[\s\S]*Резервная копия CABINA[\s\S]*Таблица Excel[\s\S]*CSV[\s\S]*«Блокнот машиниста»[\s\S]*Файл читается только в телефоне/);
  // вся строка — выбор файла: нажал — сразу окно выбора
  for (const id of ['qs-bk', 'qs-tbl', 'qs-bn']) {
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.locator(`label:has(#${id})`).click()]);
    assert.equal(await chooser.element().evaluate((x) => x.id), id);
  }
  assert.equal(await page.locator('#wl-qs details').count(), 0);
  await shot(page, '5-poezdki');
  await page.locator('[data-qs=skip]').click();
  await page.waitForSelector('#wl-qs[data-step=rate]');
  await shot(page, '6-stavka');
  await page.locator('[data-qs=skip]').click();
  await waitNoLayers(page);
  await page.waitForTimeout(400);

  assert.match(await text(page, '#wl-card'), /Быстрый старт[\s\S]*Настройки депо по QR коллеги[\s\S]*Перенести поездки[\s\S]*Тарифная ставка/);
  await shot(page, '7-glavnaya');
  // перезапуск: первого запуска больше нет, карточка на месте; «Скрыть» убирает её
  await page.reload();
  await page.waitForSelector('#wl-card');
  assert.equal(await page.locator('#layers .layer').count(), 0);
  assert.equal((await profile(page)).onb, true);
  // строка карточки открывает нужный шаг
  await page.locator('#wl-card [data-step=rate]').click();
  await page.waitForSelector('#wl-qs[data-step=rate]');
  await page.locator('[data-qs=rate-open]').click();
  await page.waitForSelector('.screen[data-page=tariffs]');
  await page.locator('.tab[data-tab=home]').click();
  await page.locator('#wl-card [data-act=qs-off]').click();
  await page.waitForFunction(() => !document.querySelector('#wl-card'));
  assert.deepEqual(errors, []);
  await context.close();
});

test('«Создать аккаунт» → форма регистрации; вернулся на главную — «Быстрый старт» один раз', async () => {
  const { context, page, errors } = await openApp(env, { onboard: false, guest: true });
  await page.waitForSelector('#wl[data-step=me]');
  await page.fill('#wl-name', 'Ваня');
  await page.locator('[data-wl=next]').click();
  await page.waitForSelector('#wl[data-step=avatar]');
  await page.locator('[data-wl=next]').click();
  await page.waitForSelector('#wl[data-step=account]');
  await page.locator('[data-wl=signup]').click();
  await page.waitForSelector('.screen[data-page=account] #acc-email');
  assert.equal(await page.locator('#acc-invite').count(), 1);
  // передумал — назад на главную: «Быстрый старт» открывается сам, один раз
  await page.locator('.tab[data-tab=home]').click();
  await page.waitForSelector('#wl-qs[data-step=depot]');
  await page.locator('#wl-qs [data-close]').click();
  await waitNoLayers(page);
  await page.reload();
  await page.waitForSelector('#wl-card');
  await page.waitForTimeout(900);
  assert.equal(await page.locator('#layers .layer').count(), 0);
  assert.deepEqual(errors, []);
  await context.close();
});

test('ссылка-приглашение при первом запуске: сначала «Свой машинист», код уже подставлен', async () => {
  const { context, page, errors } = await openApp(env, { onboard: false, guest: true });
  await page.goto('about:blank');
  await page.goto(env.url + '#invite=7F3A9C21B4');
  await page.waitForSelector('#wl[data-step=me]');
  assert.equal(new URL(page.url()).hash, '');
  await page.fill('#wl-name', 'Ваня');
  await page.locator('[data-wl=next]').click();
  await page.waitForSelector('#wl[data-step=avatar]');
  await page.locator('[data-wl=next]').click();
  await page.waitForSelector('#wl[data-step=account]');
  assert.match(await text(page, '#wl'), /Код приглашения от коллеги уже подставлен/);
  await page.locator('[data-wl=signup]').click();
  await page.waitForSelector('#acc-invite');
  assert.equal(await page.inputValue('#acc-invite'), '7F3A9C21B4');
  assert.deepEqual(errors, []);
  await context.close();
});

test('«Быстрый старт»: поездки из «Блокнота машиниста» — шаг засчитан, дальше ставка', async () => {
  const { context, page, errors } = await openApp(env, { onboard: false, guest: true });
  await page.waitForSelector('#wl[data-step=me]');
  await page.fill('#wl-name', 'Ваня');
  await page.locator('[data-wl=next]').click();
  await page.waitForSelector('#wl[data-step=avatar]');
  await page.locator('[data-wl=next]').click();
  await page.waitForSelector('#wl[data-step=account]');
  await page.locator('[data-wl=guest]').click();
  await page.waitForSelector('#wl-qs[data-step=depot]');
  await page.locator('[data-qs=skip]').click();
  await page.waitForSelector('#wl-qs[data-step=trips]');
  await page.locator('#qs-bn').setInputFiles(FILE);
  await page.waitForSelector('.imp-list');
  await top(page).locator('.sheet-foot .btn-primary').click();
  await page.waitForSelector('#wl-qs[data-step=rate]');
  await page.locator('[data-qs=skip]').click();
  await waitNoLayers(page);
  const card = await text(page, '#wl-card');
  assert.doesNotMatch(card, /Перенести поездки/);
  assert.match(card, /Тарифная ставка/);
  assert.deepEqual(errors, []);
  await context.close();
});

test('«Быстрый старт»: ставка по PDF листка — подставили, «Быстрый старт» закончился сам', async () => {
  const { context, page, errors } = await openApp(env, { onboard: false, guest: true });
  await page.waitForSelector('#wl[data-step=me]');
  await page.fill('#wl-name', 'Ваня');
  await page.locator('[data-wl=next]').click();
  await page.waitForSelector('#wl[data-step=avatar]');
  await page.locator('[data-wl=next]').click();
  await page.waitForSelector('#wl[data-step=account]');
  await page.locator('[data-wl=guest]').click();
  await page.waitForSelector('#wl-qs[data-step=depot]');
  await page.locator('[data-qs=skip]').click();
  await page.waitForSelector('#wl-qs[data-step=trips]');
  await page.locator('[data-qs=skip]').click();
  await page.waitForSelector('#wl-qs[data-step=rate]');
  assert.match(await text(page, '#wl-qs'), /Прикрепите расчётный листок[\s\S]*PDF из сервисного портала или фото листка[\s\S]*Обрабатывается в телефоне и никуда не уходит[\s\S]*Прикрепить PDF или фото[\s\S]*Вписать вручную[\s\S]*Позже/);
  // листок — выдуманный, собирается здесь же (как в v247.test.js)
  const doc = await context.newPage();
  await doc.setViewportSize({ width: 1050, height: 600 });
  await doc.setContent('<style>body{font:28px Arial;margin:32px}p{margin:10px 0}</style><p>Расчетный листок за октябрь месяц 2026 года</p><p>Оклад/Тариф 291,50</p><p>октябрь Оплата 004L 150,00/ 43725,00</p><p>октябрь ДоплНочн 023L 50,00/ 40,00 5830,00</p><p>Всего начислено 59555,00</p>');
  const pdf = await doc.pdf({ width: '1050px', height: '600px' });
  await doc.close();
  await page.locator('#qs-slip').setInputFiles({ name: 'list.pdf', mimeType: 'application/pdf', buffer: pdf });
  await page.locator('#slip-apply').waitFor({ timeout: 45000 });
  await page.locator('#slip-apply').click();
  await waitNoLayers(page);
  const rates = await page.evaluate(async () => (await import('./js/store.js')).S.settings.pay.main.rates);
  assert.equal(rates.at(-1).rate, 291.5);
  await page.waitForTimeout(400);
  assert.doesNotMatch(await text(page, '#wl-card'), /Тарифная ставка/);
  assert.deepEqual(errors, []);
  await context.close();
});

test('320 px, очень крупный текст, обе темы: все шаги без вылезания за экран', async () => {
  for (const theme of ['dark', 'light']) {
    const { context, page, errors } = await openApp(env, { onboard: false, guest: true });
    await page.setViewportSize({ width: 320, height: 640 });
    await page.evaluate(async (theme) => {
      const s = await import('./js/store.js');
      await s.saveSettings({ theme, textSize: 'xl' });
      localStorage.setItem('cabina-text', 'xl');
    }, theme);
    await page.reload();
    await page.waitForSelector('#wl[data-step=me]');
    assert.ok(await fits(page), `${theme}: «Кто вы»`);
    await shot(page, `320-${theme}-1`);
    await page.fill('#wl-name', 'Ваня');
    await page.locator('[data-wl=next]').click();
    await page.waitForSelector('#wl[data-step=avatar]');
    assert.ok(await fits(page), `${theme}: персонаж`);
    await shot(page, `320-${theme}-2`);
    await page.locator('[data-wl=next]').click();
    await page.waitForSelector('#wl[data-step=account]');
    assert.ok(await fits(page), `${theme}: аккаунт`);
    // кнопки внизу видны целиком
    for (const sel of ['[data-wl=signup]', '[data-wl=login]', '[data-wl=guest]']) {
      const b = await page.locator(sel).boundingBox();
      assert.ok(b && b.y + b.height <= 640 + 1, `${theme}: ${sel} внизу видна`);
    }
    await shot(page, `320-${theme}-3`);
    await page.locator('[data-wl=guest]').click();
    for (const step of ['depot', 'trips', 'rate']) {
      await page.waitForSelector(`#wl-qs[data-step=${step}]`);
      assert.ok(await fits(page), `${theme}: ${step}`);
      await shot(page, `320-${theme}-qs-${step}`);
      await page.locator('[data-qs=skip]').click();
    }
    await waitNoLayers(page);
    assert.ok(await fits(page), `${theme}: главная с карточкой`);
    await shot(page, `320-${theme}-home`);
    assert.deepEqual(errors, []);
    await context.close();
  }
});
