import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { normalizeAvatar, premiumParts } from '../../js/avatar.js';
import { policyHtml, consentHtml } from '../../js/legal.js';

const read = path => readFileSync(new URL('../../' + path, import.meta.url), 'utf8');

test('политика для страницы CABINA Плюс — тот же текст, что в приложении, страницы под CSP (2.52: магазина больше нет)', () => {
  const privacy = read('data/shop-privacy.html');
  assert.ok(privacy.includes('src="../js/shop-privacy.js"'));
  assert.ok(read('js/shop-privacy.js').includes("import { policyHtml } from './legal.js'"));
  const csp = html => html.match(/http-equiv="Content-Security-Policy" content="([^"]+)"/)?.[1] || '';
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
