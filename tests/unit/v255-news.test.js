// «Новости CABINA» (2.55): всё с сервера — непроверенное; на экран — только через esc(); в пересылке — ни имени, ни данных человека.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cleanNews, cleanFeed, cleanBody, cleanLink, bodyHtml, shareText, shareUrl, newsDate, countText, REACTIONS, newsId, headOf } from '../../js/news-core.js';

const ID = '0f8fad5b-d9cb-469f-a165-70867728950e';
const raw = (x = {}) => ({ id: ID, title: 'Индексация с 1 января', body: 'Первый абзац.\n\nВторой', link: 'https://example.test/a', at: '2026-12-10T11:05:00Z', counts: { like: 3, fire: 1 }, mine: 'like', ...x });

test('новость с сервера: только известные поля и значения', () => {
  const n = cleanNews(raw());
  assert.equal(n.id, ID);
  assert.deepEqual(n.counts, { like: 3, heart: 0, fire: 1, wow: 0, sad: 0 });
  assert.equal(n.mine, 'like');
  assert.equal(cleanNews(raw({ mine: 'angry' })).mine, null);
  assert.deepEqual(cleanNews(raw({ counts: { like: -1, heart: 1.5, fire: '7', wow: 1e9, sad: 2 } })).counts, { like: 0, heart: 0, fire: 0, wow: 0, sad: 2 });
  assert.equal(cleanNews(raw({ id: '../x' })), null);
  assert.equal(cleanNews(raw({ title: '  ' })).title, '', 'заголовок необязателен (2.55.1)');
  assert.equal(cleanNews(raw({ title: null })).title, '');
  assert.equal(cleanNews(raw({ body: '  ' })), null, 'без текста — нет новости');
  assert.equal(headOf(cleanNews(raw({ title: '' }))), 'Первый абзац. Второй');
  assert.equal(headOf(cleanNews(raw({ title: '', body: 'а'.repeat(100) }))), `${'а'.repeat(80)}…`);
  assert.equal(headOf(cleanNews(raw())), 'Индексация с 1 января');
  assert.equal(cleanNews(raw({ at: 'вчера' })), null);
  assert.equal(cleanNews(raw({ link: 'javascript:alert(1)' })).link, '');
  assert.equal(cleanNews(raw({ link: 'https://example.test/"><img src=x>' })).link, '');
  assert.equal(cleanNews(null), null);
  assert.equal(cleanFeed([raw(), raw(), 'мусор', null]).length, 1, 'повторы и мусор отброшены');
  assert.equal(cleanFeed('не список').length, 0);
});

test('текст: абзацы сохраняются, разметка не проходит', () => {
  assert.equal(cleanBody('  а  \r\n\r\n\r\n\r\nб\u0007в  \n г '), 'а\n\nб в\nг');
  const html = bodyHtml('<b>жирно</b>\n\nстрока 1\nстрока 2');
  assert.ok(!html.includes('<b>'), 'теги — текстом');
  assert.equal(html, '<p>&lt;b&gt;жирно&lt;/b&gt;</p><p>строка 1<br>строка 2</p>');
  assert.equal(cleanLink(' https://rzd.example/doc?id=1 '), 'https://rzd.example/doc?id=1');
  assert.equal(cleanLink('http://example.test'), '');
  assert.equal(cleanLink(`https://example.test/${'a'.repeat(300)}`), '');
});

test('пересылка: ссылка на страницу новости и короткий текст без данных человека', () => {
  const n = cleanNews(raw({ body: 'А'.repeat(400) }));
  assert.equal(shareUrl(n.id), `https://cabina-app.ru/data/news.html?n=${ID}`);
  const t = shareText(n);
  assert.match(t, /^Индексация с 1 января\n\n/);
  assert.match(t, /…\n\nCABINA — учёт рабочих часов машиниста и помощника$/);
  assert.ok(t.length < 400);
});

test('дата по Москве, числа реакций, значки', () => {
  assert.equal(newsDate(Date.parse('2026-12-10T11:05:00Z'), Date.parse('2026-12-10T12:00:00Z')), '10 декабря, 14:05');
  assert.equal(newsDate(Date.parse('2024-12-31T22:30:00Z'), Date.parse('2026-12-10T12:00:00Z')), '1 января 2025, 01:30');
  assert.equal(countText(999), '999');
  assert.equal(countText(1250), '1,3 тыс.');
  assert.equal(countText(12500), '13 тыс.');
  assert.deepEqual(REACTIONS.map((r) => r.k), ['like', 'heart', 'fire', 'wow', 'sad'], 'те же, что на сервере (0020)');
  assert.equal(newsId(ID.toUpperCase()), ID);
  assert.equal(newsId('1; drop'), '');
});
