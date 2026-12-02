// CABINA как приложение для телефона (Capacitor; сначала Android — RuStore). На сайте всё здесь выключено:
// isNative() — false, и ни одна функция ниже ничего не меняет.
//
// Как это устроено. Приложение — те же файлы сайта внутри телефона, открытые встроенным браузером Android (WebView)
// по адресу https://localhost (этот адрес нельзя менять никогда: записи в IndexedDB привязаны к нему, смена адреса
// «потеряет» все поездки). Capacitor сам подкладывает в страницу window.Capacitor до наших скриптов — отдельные
// библиотеки не нужны, правила безопасности страницы (CSP) не меняются.
//
// Что отличается от сайта (всё — в app.js и др. через isNative()):
// - нет service worker: файлы уже в телефоне, обновление приходит через магазин приложений;
// - нет «Установки на экран», «Магазина» и кнопки «Оформить» (оплаты в приложении нет — только на сайте);
// - «Поделиться» и «Сохранить» — через Android (WebView сам этого не умеет): navigator.share подменяется ниже;
// - ссылки для других людей (напарнику, депо, группа, семья) ведут на https://cabina-app.ru/, а не на localhost;
// - системная кнопка «Назад» закрывает окно или экран, а не выходит из приложения.
//
// Свой маленький модуль Android CabinaFiles (android/app/src/main/java/ru/cabinaapp/CabinaFilesPlugin.java):
// временная папка для файлов «Поделиться» (кэш приложения, стирается при каждом запуске), «Сохранить как…»
// системным окном Android (без разрешений на память телефона) и «Открыть в другом приложении».

export const SITE = 'https://cabina-app.ru/';

const cap = () => globalThis.Capacitor;
export function isNative() {
  try { return !!cap()?.isNativePlatform?.(); } catch { return false; }
}
// 'android' | 'ios' | 'web' — то же слово уходит на сервер аккаунтов как платформа (auth.js)
export function nativeOS() {
  if (!isNative()) return 'web';
  const p = cap().getPlatform?.();
  return p === 'android' || p === 'ios' ? p : 'web';
}

// Вызов модуля Android: Promise с ответом или ошибкой
export const nativeCall = (plugin, method, opts = {}) => cap().nativePromise(plugin, method, opts);
export const nativeOn = (plugin, event, cb) => cap().addListener(plugin, event, cb);

// Начало ссылки, которой делятся с другими людьми (напарник, депо, группа). На сайте — как раньше: адрес этой страницы.
export const linkBase = () => (isNative() ? SITE : `${location.origin}${location.pathname}`);

// ---- Файлы ----
// Имя — только простое, без папок (то же проверяет и Android)
export const safeName = (name) => {
  const s = String(name || '').replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').trim().slice(0, 120);
  return s && s !== '.' && s !== '..' ? s : 'cabina-file';
};
const b64 = (blob) => new Promise((res, rej) => {
  const r = new FileReader();
  r.onload = () => res(String(r.result).split(',')[1] || '');
  r.onerror = () => rej(r.error);
  r.readAsDataURL(blob);
});
const CHUNK = 768 * 1024;
// Положить файл во временную папку приложения. Ответ — адрес файла для «Поделиться».
async function putTemp(blob, name) {
  let uri = '';
  for (let at = 0; at === 0 || at < blob.size; at += CHUNK) {
    const data = await b64(blob.slice(at, at + CHUNK));
    ({ uri } = await nativeCall('CabinaFiles', 'write', { name, data, append: at > 0 }));
  }
  return uri;
}
const mimeOf = (blob, type) => type || blob.type || 'application/octet-stream';

// «Сохранить»: системное окно Android «Сохранить как…». Ответ — как у saveToDevice: 'saved' | 'declined' | 'failed'.
export async function nativeSave(blob, filename, type) {
  const name = safeName(filename);
  try {
    await putTemp(blob, name);
    const r = await nativeCall('CabinaFiles', 'save', { name, mime: mimeOf(blob, type) });
    return r?.saved ? 'saved' : 'declined';
  } catch { return 'failed'; }
}

// «Открыть»: файл в подходящем приложении телефона (PDF — в просмотрщике, .ics — в календаре). true — открылось.
export async function nativeOpen(blob, filename, type) {
  const name = safeName(filename);
  try {
    await putTemp(blob, name);
    await nativeCall('CabinaFiles', 'open', { name, mime: mimeOf(blob, type) });
    return true;
  } catch { return false; }
}

// navigator.share для приложения: WebView его не умеет, поэтому — через окно «Поделиться» Android.
// Отмена — как в браузере: ошибка AbortError (все места в CABINA её уже молча пропускают).
async function share(data = {}) {
  const files = Array.from(data.files || []);
  let text = String(data.text || '');
  if (data.url && !text.includes(data.url)) text = text ? `${text}\n${data.url}` : String(data.url);
  const opts = { dialogTitle: 'Поделиться' };
  if (data.title) opts.title = String(data.title);
  if (text) opts.text = text;
  if (files.length) opts.files = await Promise.all(files.map((f) => putTemp(f, safeName(f.name))));
  if (!text && !files.length) throw new TypeError('Нечем поделиться');
  try { await nativeCall('Share', 'share', opts); }
  catch (e) {
    if (/cancel/i.test(String(e?.message || e?.code || ''))) throw new DOMException('Share canceled', 'AbortError');
    throw e;
  }
}

// Размер текста по системному «Размеру шрифта» Android. Сам WebView увеличивал бы только буквы (рамки и кнопки — нет),
// поэтому в MainActivity это выключено, а здесь системный размер превращается в свой размер CABINA (раздел 7 CLAUDE.md):
// до 1,1 — обычный, до 1,25 — крупный, дальше — очень крупный. Ответ — 'm' | 'l' | 'xl' или null (не узнали).
export const textFromScale = (scale) => {
  const n = Number(scale);
  if (!Number.isFinite(n) || n <= 0) return null;
  return n >= 1.25 ? 'xl' : n >= 1.1 ? 'l' : 'm';
};
export async function nativeTextSize() {
  if (!isNative()) return null;
  try { return textFromScale((await nativeCall('CabinaFiles', 'fontScale'))?.scale); } catch { return null; }
}

// Строка состояния (время, батарея) — светлые значки на тёмной теме и тёмные на светлой
export function nativeTheme(theme) {
  if (!isNative()) return;
  nativeCall('SystemBars', 'setStyle', { style: theme === 'light' ? 'LIGHT' : 'DARK' }).catch(() => {});
}

// Один раз при запуске: «Поделиться» и чистка временной папки
export function initNative() {
  if (!isNative()) return;
  try {
    Object.defineProperty(navigator, 'share', { value: share, configurable: true });
    Object.defineProperty(navigator, 'canShare', { value: (d) => !!d && (!!d.files?.length || !!d.text || !!d.url || !!d.title), configurable: true });
  } catch { /* останется без «Поделиться» — сработает «Сохранить» */ }
  nativeCall('CabinaFiles', 'clear').catch(() => {});
  document.documentElement.classList.add('native');
}
initNative();
