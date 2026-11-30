// «На экран „Домой“» (2.49.1): какая раскладка браузера показывается первой. Safari 26 пишет в UA iOS 18_6 — смотрим на Version/26.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { guideModes, guideHtml } from '../../js/install-guide.js';

const IOS26 = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1';
const IOS17 = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1';
const CRIOS = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0 Mobile/15E148 Safari/604.1';
const ANDR = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36';
const SAMS = 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/25.0 Chrome/121.0 Mobile Safari/537.36';

test('раскладки: iOS 26 — «⋯», до 26 — «Поделиться», Chrome на Android — меню вверху, остальное — без стрелок', () => {
  assert.deepEqual(guideModes(IOS26), ['more', 'share']);
  assert.deepEqual(guideModes(IOS17), ['share', 'more']);
  assert.deepEqual(guideModes(CRIOS), ['safari']);
  assert.deepEqual(guideModes(ANDR), ['top', 'bottom']);
  assert.deepEqual(guideModes(SAMS), ['chrome']);
  assert.deepEqual(guideModes('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Version/26.0 Safari/605.1.15', true), ['ipad']);
});

test('шаги: по 2–3 коротких, у каждого — номер; без стрелок — только карточка', () => {
  const more = guideHtml('more', ['more', 'share']);
  assert.equal((more.match(/class="ig-step/g) || []).length, 3);
  assert.match(more, /Внизу нет «⋯»\?/);
  assert.equal((guideHtml('top', ['top', 'bottom']).match(/class="ig-step/g) || []).length, 2);
  const safari = guideHtml('safari', ['safari']);
  assert.equal((safari.match(/class="ig-step/g) || []).length, 0);
  assert.match(safari, /Safari/);
  assert.doesNotMatch(safari, /ig-alt/);
});
