// Страница пересланной новости (2.55): data/news.html?n=<id>. Открывается у того, кому новость переслали,
// чаще всего — без CABINA. Только читает новость с сервера (без входа, роль anon) и рассказывает, что такое CABINA:
// «Открыть CABINA» (на iPhone — «Добавить на экран „Домой“»: CABINA при первом открытии сама покажет, как) и RuStore,
// когда приложение там появится. Ничего не сохраняет и не отправляет, кроме запроса самой новости.
import { API, ANON_KEY } from './auth.js';
import { esc } from './ui.js';
import { cleanNews, newsId, bodyHtml, linkLabel, newsDate, REACTIONS, countText, RUSTORE_URL, photoSrc, photoHtml, byText, headOf } from './news-core.js';

const box = document.getElementById('nwp-item');
const id = newsId(new URLSearchParams(location.search).get('n'));

const isIos = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && /Macintosh/.test(navigator.userAgent));
const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
if (isIos && !standalone) {
  document.getElementById('nwp-open').textContent = 'Добавить на экран «Домой»';
  document.getElementById('nwp-ios').hidden = false;
}
if (RUSTORE_URL && !isIos) {
  const a = document.getElementById('nwp-rustore');
  a.href = RUSTORE_URL;
  a.hidden = false;
}

function show(html) { box.innerHTML = html; }
const missing = () => show('<h1 class="news-title">Новость не найдена</h1><p class="news-body">Возможно, её удалили. Свежие новости — в приложении CABINA.</p>');

const ask = (name) => fetch(`${API}/rest/v1/rpc/${name}`, {
  method: 'POST', headers: { apikey: ANON_KEY, 'Content-Type': 'application/json' }, body: JSON.stringify({ p_id: id }),
  cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer',
});

// Фото — отдельным запросом, после текста: новость видна сразу
async function loadPhoto(title) {
  const ph = document.getElementById('nwp-photo');
  try {
    const res = await ask('news_photo');
    const src = res.ok ? photoSrc(await res.json()) : '';
    if (src) { ph.innerHTML = photoHtml(src, title); ph.classList.remove('wait'); } else ph.remove();
  } catch { ph.remove(); }
}

async function load() {
  if (!id) { missing(); return; }
  let r = null;
  try {
    const res = await ask('news_one');
    r = res.ok ? await res.json() : null;
    if (!res.ok && res.status !== 404) { show('<p class="hint">Не удалось загрузить новость. Попробуйте позже.</p>'); return; }
  } catch { show('<p class="hint">Нет связи с интернетом. Проверьте подключение и обновите страницу.</p>'); return; }
  const n = cleanNews(r);
  if (!n) { missing(); return; }
  document.title = `${headOf(n)} — Новости CABINA`;
  const reacts = REACTIONS.filter((x) => n.counts[x.k]).map((x) => `<span class="news-r" aria-label="${esc(x.name)}: ${n.counts[x.k]}"><span class="news-e" aria-hidden="true">${x.e}</span><span class="news-c">${esc(countText(n.counts[x.k]))}</span></span>`).join('');
  show(`<header class="news-by"><img class="news-logo" src="../icons/icon-192.png" alt="" width="36" height="36">
      <div class="grow"><div class="t1">CABINA</div><div class="t2">${esc(newsDate(n.at))}${n.edited ? ' · изменено' : ''}</div>${n.by ? `<div class="news-sugg">${esc(byText(n.by))}</div>` : ''}</div></header>
    ${n.title ? `<h1 class="news-title">${esc(n.title)}</h1>` : ''}
    ${n.photo ? '<div class="news-photo-box wait" id="nwp-photo"></div>' : ''}
    <div class="news-body">${bodyHtml(n.body)}</div>
    ${n.link ? `<a class="news-src" href="${esc(n.link)}" target="_blank" rel="noopener noreferrer">↗ Источник: ${esc(linkLabel(n.link))}</a>` : ''}
    ${reacts ? `<div class="news-foot"><div class="news-reacts">${reacts}</div></div>` : ''}`);
  if (n.photo) loadPhoto(headOf(n));
}
load();
