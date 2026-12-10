// CABINA, оплата «CABINA Плюс» через ЮKassa: правила без сети (их проверяют автотесты tests/unit/v254-pay.test.js).
// Сеть, ключи и HTTP-сервер — в server.mjs.

// Адреса, с которых ЮKassa присылает уведомления (https://yookassa.ru/developers/using-api/webhooks, 07.12.2026).
// Поменяются у ЮKassa — поправить здесь. Уведомлению всё равно не верим на слово: платёж перепроверяем запросом к ЮKassa.
export const YK_NETS = ['185.71.76.0/27', '185.71.77.0/27', '77.75.153.0/25', '77.75.156.11/32', '77.75.156.35/32',
  '77.75.154.128/25', '2a02:5180::/32'];

function v4(ip) {
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(ip);
  if (!m) return null;
  const p = m.slice(1).map(Number);
  return p.some((x) => x > 255) ? null : BigInt(((p[0] << 24) >>> 0) + (p[1] << 16) + (p[2] << 8) + p[3]);
}
function v6(ip) {
  if (!/^[0-9a-f:]+$/i.test(ip) || ip.split('::').length > 2) return null;
  const [a, b = null] = ip.split('::');
  const left = a ? a.split(':') : [], right = b ? b.split(':') : [];
  const fill = b === null ? 0 : 8 - left.length - right.length;
  if (fill < 0 || (b === null && left.length !== 8)) return null;
  const parts = [...left, ...Array(fill).fill('0'), ...right];
  if (parts.some((x) => !/^[0-9a-f]{1,4}$/i.test(x))) return null;
  return parts.reduce((n, x) => (n << 16n) + BigInt(parseInt(x, 16)), 0n);
}
// IPv4 внутри IPv6 (::ffff:1.2.3.4) — как IPv4
export function ipAllowed(raw, nets = YK_NETS) {
  const ip = String(raw || '').trim().replace(/^::ffff:/i, '');
  for (const net of nets) {
    const [base, bits] = net.split('/');
    const six = base.includes(':');
    const a = six ? v6(ip) : v4(ip), b = six ? v6(base) : v4(base);
    if (a === null || b === null) continue;
    const width = six ? 128n : 32n, shift = width - BigInt(bits);
    if (a >> shift === b >> shift) return true;
  }
  return false;
}

const ID = /^[0-9a-f-]{20,40}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
export const isOrderId = (s) => typeof s === 'string' && UUID.test(s);
export const isPaymentId = (s) => typeof s === 'string' && ID.test(s);

// Уведомление ЮKassa: что случилось и с каким объектом. Остальному в нём не верим.
export function parseNotice(body) {
  const ev = body?.event, id = body?.object?.id;
  if (body?.type !== 'notification' || typeof ev !== 'string' || !isPaymentId(id)) return null;
  if (!['payment.succeeded', 'payment.canceled', 'refund.succeeded'].includes(ev)) return { event: ev, id, skip: true };
  return { event: ev, id };
}

const rub = (n) => Number(n).toFixed(2);
export const orderNo = (id) => String(id || '').slice(0, 8).toUpperCase();

// Запрос на создание платежа. Только название и срок, сумма и номер заказа: ни почты, ни имени, ни id человека.
// Чека в запросе нет: с 29.12.2025 ЮKassa не регистрирует чеки самозанятых — чек Никита выбивает в «Мой налог».
// app — оплату начали в CABINA с экрана «Домой»: после ЮKassa страница попросит вернуться в приложение (в браузере данных нет)
export function paymentRequest(order, returnBase, app = false) {
  return {
    amount: { value: rub(order.amount), currency: 'RUB' },
    capture: true,
    confirmation: { type: 'redirect', return_url: `${returnBase}?order=${order.id}${app ? '&app=1' : ''}` },
    // номер заказа — тот же, что видят покупатель («Мой Плюс») и администратор («Оплаты»): по нему ищут платёж для возврата
    description: `${String(order.title || 'CABINA Плюс').slice(0, 100)}, заказ № ${orderNo(order.id)}`,
    metadata: { order: order.id },
  };
}

// Платёж, который вернула ЮKassa по нашему запросу, — тот ли это заказ и тот ли магазин (тестовый или настоящий).
export function paymentMatches(p, order, testShop) {
  return !!p && p.id === order.payment && p.metadata?.order === order.id && p.amount?.currency === 'RUB'
    && Number(p.amount?.value) === Number(order.amount) && !!p.test === !!testShop;
}
