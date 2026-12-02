import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { normalizeAvatar, premiumParts } from '../../js/avatar.js';
import { policyHtml, consentHtml } from '../../js/legal.js';

const read = path => readFileSync(new URL('../../' + path, import.meta.url), 'utf8');
const csp = html => html.match(/http-equiv="Content-Security-Policy" content="([^"]+)"/)?.[1] || '';

test('политика для страницы CABINA Плюс — тот же текст, что в приложении, страницы под CSP (2.52: магазина больше нет)', () => {
  const privacy = read('data/shop-privacy.html');
  assert.ok(privacy.includes('src="../js/shop-privacy.js"'));
  assert.ok(read('js/shop-privacy.js').includes("import { policyHtml } from './legal.js'"));
  for (const page of [privacy, read('data/plus.html')]) {
    assert.match(csp(page), /script-src 'self';/);
    assert.match(csp(page), /object-src 'none'/);
  }
  // оплата пока не подключена: формы никуда не уходят
  assert.match(csp(read('data/plus.html')), /form-action 'none'/);
  assert.match(csp(privacy), /form-action 'none'/);
});

test('подписка: в политике названы основание и ЮKassa, согласие на аккаунт не изменено', () => {
  const policy = policyHtml();
  assert.match(policy, /<b>6\. Передача\.<\/b>[^<]*ООО НКО «ЮМани» \(ЮKassa\) при оплате подписки/);
  assert.match(policy, /исполнение договора[^<]*п\. 5 ч\. 1 ст\. 6 152-ФЗ/);
  // согласие (с privacy-6) — про покупки в нём ничего нет, ссылки «описанной выше» тоже
  assert.doesNotMatch(consentHtml(), /покупк/i);
  assert.match(consentHtml(), /Передача третьим лицам не производится, кроме случаев, прямо предусмотренных законом\./);
});

test('покупка мазута и фуражки даёт независимые права', () => {
  const source = {hat:'peaked', mazut:true};
  for (const owned of [[], ['peaked'], ['mazut'], ['peaked','mazut']]) {
    const avatar = normalizeAvatar(source, {owned});
    assert.equal(avatar.mazut, owned.includes('mazut'));
    assert.equal(avatar.hat === 'peaked', owned.includes('peaked'));
    assert.equal(premiumParts(source, owned).length, 2 - owned.length);
  }
});

test('оферта Плюса (2.52.1) совпадает со страницей подписки: сроки и цены, ЮKassa, без автопродления, продавец, возврат', () => {
  const plus = read('data/plus.html');
  const oferta = read('data/oferta.html');
  const text = oferta.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
  assert.match(plus, /<a href="oferta\.html"[^>]*>Публичная оферта<\/a>/);
  assert.match(csp(oferta), /script-src 'self';/);
  assert.match(csp(oferta), /form-action 'none'/);
  // каждый срок со страницы — в таблице оферты с той же ценой
  const plans = [...plus.matchAll(/data-price="(\d+)" data-term="([^"]+)"/g)];
  assert.equal(plans.length, 4);
  for (const [, price, term] of plans) {
    const p = Number(price).toLocaleString('ru-RU').replace(/\s/g, ' ');
    assert.ok(new RegExp(`${term} \\d+ ${p} ₽`).test(text), `${term} — ${p} ₽`);
  }
  for (const s of ['ЮKassa', 'ООО НКО «ЮМани»', 'не продлевается сама', 'Григорьев Никита Сергеевич', 'ИНН 291802561037',
    'cabina.help@mail.ru', 'оставшиеся полные дни', 'первый модуль каждого курса доступен бесплатно', 'Премиум-персонажи'.toLowerCase()]) {
    assert.ok(text.includes(s), s);
  }
  assert.doesNotMatch(text, /Робокасс|магазин/i);
  assert.match(oferta, /href="shop-privacy\.html"/);
});
