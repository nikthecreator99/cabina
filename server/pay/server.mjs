// CABINA: сервис оплаты «CABINA Плюс» через ЮKassa (контейнер «pay» в server/stack/docker-compose.yml). Без сторонних библиотек.
//
//   GET  /status          → {mode}: off — оплата выключена, test — тестовый магазин (только администратор), live — настоящие деньги
//   POST /create {days}   с ключом входа человека → заказ в нашей базе (от его имени) → платёж в ЮKassa → {url} страницы оплаты
//   POST /check {order}   с ключом входа человека → спросить ЮKassa о платеже своего заказа (если уведомление задержалось)
//   POST /notify          уведомление ЮKassa: только с её адресов; платёж всё равно перепроверяем запросом к ЮKassa
//
// В ЮKassa уходят только сумма, название срока («CABINA Плюс на 6 месяцев») и номер заказа. Ни почты, ни имени, ни id человека.
// Ключи: магазин ЮKassa (YK_SHOP_ID, YK_SECRET_KEY) и ключ роли cabina_pay в нашей базе (PAY_DB_TOKEN) — только в /opt/cabina/.env.
// В журнал — только код ошибки, без номеров заказов, сумм и адресов.
import { createServer } from 'node:http';
import { ipAllowed, parseNotice, paymentRequest, paymentMatches, isOrderId, isPaymentId } from './core.mjs';

const env = process.env;
const PORT = Number(env.PAY_PORT || 8789);
const REST = env.PAY_REST_URL || 'http://rest:3000';
const MODE = ['test', 'live'].includes(env.PAY_MODE) ? env.PAY_MODE : 'off';
const SHOP = env.YK_SHOP_ID || '';
const SECRET = env.YK_SECRET_KEY || '';
const DB_TOKEN = env.PAY_DB_TOKEN || '';
const RETURN = env.PAY_RETURN_URL || 'https://cabina-app.ru/data/plus.html';
const YK = 'https://api.yookassa.ru/v3';

async function call(method, url, body, headers, timeout = 15000) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), timeout);
  try {
    const r = await fetch(url, { method, headers: { 'Content-Type': 'application/json', ...headers },
      body: body == null ? undefined : JSON.stringify(body), signal: ctl.signal });
    const txt = await r.text();
    let data = null;
    try { data = txt ? JSON.parse(txt) : null; } catch {}
    return { ok: r.ok, status: r.status, data };
  } catch { return { ok: false, status: 0, data: null }; } finally { clearTimeout(t); }
}

const basic = () => 'Basic ' + Buffer.from(`${SHOP}:${SECRET}`).toString('base64');
const net = {
  // от имени человека (его ключ входа) или сервиса оплаты (PAY_DB_TOKEN, роль cabina_pay)
  rest: (fn, body, token) => call('POST', `${REST}/rpc/${fn}`, body, { Authorization: `Bearer ${token}` }, 10000),
  ykCreate: (body, key) => call('POST', `${YK}/payments`, body, { Authorization: basic(), 'Idempotence-Key': key }),
  ykGet: (kind, id) => call('GET', `${YK}/${kind}/${id}`, null, { Authorization: basic() }),
};

const fail = (status, code) => ({ status, body: { error: code } });
const isJwt = (t) => /^[\w-]+\.[\w-]+\.[\w-]+$/.test(t || '');
const ready = (cfg) => cfg.mode !== 'off' && cfg.shop && cfg.secret && cfg.dbToken;
const defaults = () => ({ mode: MODE, shop: SHOP, secret: SECRET, dbToken: DB_TOKEN, returnUrl: RETURN, ...net });

function dbError(r) {
  const msg = String(r.data?.message || '');
  if (r.status === 401 || /JWT/i.test(msg)) return fail(401, 'auth');
  if (/limit/.test(msg)) return fail(429, 'limit');
  if (/forbidden|not signed in/.test(msg)) return fail(403, 'forbidden');
  if (/bad term/.test(msg)) return fail(400, 'bad_term');
  return fail(502, 'db');
}

// Платёж у ЮKassa → отметка в нашей базе. Общая для уведомления и для «проверить мой заказ».
async function apply(order, cfg) {
  const p = await cfg.ykGet('payments', order.payment);
  if (!p.ok || !p.data) return fail(502, 'yookassa');
  if (!paymentMatches(p.data, order, order.test)) return fail(409, 'mismatch');
  if (p.data.status === 'succeeded' && p.data.paid === true) {
    const r = await cfg.rest('pay_paid', { p_order: order.id, p_payment: order.payment, p_amount: Number(p.data.amount.value),
      p_test: !!p.data.test }, cfg.dbToken);
    if (!r.ok) return fail(502, 'db');
    return { status: 200, body: { status: 'paid', until: r.data?.until ?? null } };
  }
  if (p.data.status === 'canceled') {
    const r = await cfg.rest('pay_canceled', { p_order: order.id, p_payment: order.payment }, cfg.dbToken);
    if (!r.ok) return fail(502, 'db');
    return { status: 200, body: { status: 'canceled' } };
  }
  return { status: 200, body: { status: 'pending' } };
}

export async function create(token, raw, cfg = defaults()) {
  if (!ready(cfg)) return fail(503, 'pay_off');
  if (!isJwt(token)) return fail(401, 'auth');
  const days = Number(raw?.days);
  if (![30, 90, 180, 365].includes(days)) return fail(400, 'bad_term');
  const o = await cfg.rest('plus_order_new', { p_days: days, p_test: cfg.mode === 'test' }, token);
  if (!o.ok) return dbError(o);
  const order = o.data;
  if (!isOrderId(order?.id)) return fail(502, 'db');
  // ключ идемпотентности — номер заказа: повтор запроса не создаст второй платёж
  const p = await cfg.ykCreate(paymentRequest(order, cfg.returnUrl, raw?.app === true), order.id);
  const url = p.data?.confirmation?.confirmation_url;
  if (!p.ok || !isPaymentId(p.data?.id) || typeof url !== 'string' || !/^https:\/\/([a-z0-9-]+\.)*yoomoney\.ru\//.test(url)) {
    return fail(502, 'yookassa');
  }
  if (!!p.data.test !== (cfg.mode === 'test')) return fail(502, 'yookassa');
  const a = await cfg.rest('pay_attach', { p_order: order.id, p_payment: p.data.id }, cfg.dbToken);
  if (!a.ok) return fail(502, 'db');
  return { status: 200, body: { order: order.id, url } };
}

export async function check(token, raw, cfg = defaults()) {
  if (!ready(cfg)) return fail(503, 'pay_off');
  if (!isJwt(token)) return fail(401, 'auth');
  if (!isOrderId(raw?.order)) return fail(400, 'bad_order');
  const m = await cfg.rest('plus_order_mine', { p_order: raw.order }, token);
  if (!m.ok) return dbError(m);
  if (!m.data?.id) return fail(404, 'not_found');
  if (m.data.status === 'paid' || m.data.status === 'refunded' || m.data.status === 'canceled') return { status: 200, body: { status: m.data.status } };
  if (!isPaymentId(m.data.payment)) return { status: 200, body: { status: 'new' } };
  const o = await cfg.rest('pay_order', { p_order: raw.order }, cfg.dbToken);
  if (!o.ok || !o.data?.id) return fail(502, 'db');
  return apply(o.data, cfg);
}

// Ответ ЮKassa: 200 — принято; иначе она повторяет уведомление 24 часа. Чужое и непонятное — 200 без действий
// (повторять бессмысленно), временные сбои — 500, чтобы ЮKassa прислала ещё раз.
export async function notify(ip, raw, cfg = defaults()) {
  if (!ipAllowed(ip)) return fail(403, 'ip');
  if (!ready(cfg)) return fail(503, 'pay_off');
  const n = parseNotice(raw);
  if (!n || n.skip) return { status: 200, body: { ok: true } };
  if (n.event === 'refund.succeeded') {
    const r = await cfg.ykGet('refunds', n.id);
    if (!r.ok || !r.data) return fail(502, 'yookassa');
    if (r.data.status !== 'succeeded' || !isPaymentId(r.data.payment_id)) return { status: 200, body: { ok: true } };
    const d = await cfg.rest('pay_refunded', { p_payment: r.data.payment_id }, cfg.dbToken);
    return d.ok ? { status: 200, body: { ok: true } } : fail(502, 'db');
  }
  // платёж: номер заказа берём из самого платежа у ЮKassa, а не из уведомления
  const p = await cfg.ykGet('payments', n.id);
  if (!p.ok || !p.data) return fail(502, 'yookassa');
  const id = p.data.metadata?.order;
  if (!isOrderId(id)) return { status: 200, body: { ok: true } };
  const o = await cfg.rest('pay_order', { p_order: id }, cfg.dbToken);
  if (!o.ok) return fail(502, 'db');
  if (!o.data?.id || o.data.payment !== n.id) return { status: 200, body: { ok: true } };
  const r = await apply(o.data, cfg);
  return r.status === 409 ? { status: 200, body: { ok: true } } : r;
}

function send(res, status, body) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(body));
}

export function start(port = PORT) {
  const srv = createServer((req, res) => {
    const path = (req.url || '').split('?')[0];
    if (req.method === 'GET' && path === '/health') return send(res, 200, { ok: true });
    if (req.method === 'GET' && path === '/status') return send(res, 200, { mode: ready(defaults()) ? MODE : 'off' });
    if (req.method !== 'POST' || !['/create', '/check', '/notify'].includes(path)) return send(res, 404, { error: 'not_found' });
    let size = 0;
    const parts = [];
    req.on('data', (d) => { size += d.length; if (size > 16384) req.destroy(); else parts.push(d); });
    req.on('end', async () => {
      let body = null;
      try { body = JSON.parse(Buffer.concat(parts).toString('utf8')); } catch {}
      const token = String(req.headers.authorization || '').replace(/^Bearer\s+/i, '');
      // адрес ставит Caddy (X-Forwarded-For от самого клиента он заменяет своим значением)
      const ip = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
      try {
        const r = path === '/create' ? await create(token, body) : path === '/check' ? await check(token, body) : await notify(ip, body);
        if (r.status >= 500) console.error(`pay: ${r.body.error}`);
        send(res, r.status, r.body);
      } catch { console.error('pay: crash'); send(res, 500, { error: 'crash' }); }
    });
  });
  srv.headersTimeout = 10_000;
  srv.requestTimeout = 20_000;
  srv.keepAliveTimeout = 5_000;
  srv.setTimeout(30_000, (sock) => sock.destroy());
  srv.maxHeadersCount = 50;
  srv.listen(port);
  return srv;
}

if (import.meta.url === `file://${process.argv[1]}`) start();
