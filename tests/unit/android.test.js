// Приложение для Android (Capacitor): сборка файлов и правила js/native.js без браузера
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { APP_FILES, APP_SKIP } from '../../scripts/app-www.mjs';
import { isNative, nativeOS, safeName, SITE } from '../../js/native.js';

test('в приложение уходят те же файлы, что и на сайт (FILES в cabina-site.sh), кроме страниц магазина', () => {
  const sh = readFileSync(new URL('../../server/site/cabina-site.sh', import.meta.url), 'utf8');
  const files = /^FILES="([^"]+)"/m.exec(sh)[1].split(/\s+/);
  assert.deepEqual(APP_FILES, files);
  assert.deepEqual(APP_SKIP, ['data/shop.html', 'data/shop-privacy.html', 'js/shop-page.js', 'js/shop-privacy.js']);
});

test('адрес приложения и пакет не меняются: иначе записи людей «потеряются»', () => {
  const cfg = JSON.parse(readFileSync(new URL('../../capacitor.config.json', import.meta.url), 'utf8'));
  assert.equal(cfg.appId, 'ru.cabinaapp');
  assert.equal(cfg.server.androidScheme, 'https');
  assert.equal(cfg.server.hostname, 'localhost');
  assert.equal(cfg.server.url, undefined, 'приложение не грузит сайт из сети');
  assert.equal(cfg.android.webContentsDebuggingEnabled, false);
  const gradle = readFileSync(new URL('../../android/app/build.gradle', import.meta.url), 'utf8');
  assert.match(gradle, /applicationId "ru\.cabinaapp"/);
  assert.doesNotMatch(gradle, /google-services/);
});

test('Android: без облачной копии Google, камера только по запросу, файлы — только своя временная папка', () => {
  const man = readFileSync(new URL('../../android/app/src/main/AndroidManifest.xml', import.meta.url), 'utf8');
  assert.match(man, /android:allowBackup="false"/);
  assert.match(man, /android:dataExtractionRules="@xml\/data_extraction_rules"/);
  assert.match(man, /android\.permission\.CAMERA/);
  const perms = [...man.matchAll(/uses-permission android:name="([^"]+)"/g)].map((m) => m[1]).sort();
  assert.deepEqual(perms, ['android.permission.CAMERA', 'android.permission.INTERNET']);
  const rules = readFileSync(new URL('../../android/app/src/main/res/xml/data_extraction_rules.xml', import.meta.url), 'utf8');
  for (const d of ['root', 'file', 'database', 'sharedpref', 'external']) assert.match(rules, new RegExp(`<exclude domain="${d}" path="\\." />`));
  const paths = readFileSync(new URL('../../android/app/src/main/res/xml/file_paths.xml', import.meta.url), 'utf8');
  assert.doesNotMatch(paths, /<external-path/);
  assert.match(paths, /<cache-path name="share" path="share\/" \/>/);
});

test('native.js вне приложения ничего не включает; имя файла — без папок', () => {
  assert.equal(isNative(), false);
  assert.equal(nativeOS(), 'web');
  assert.equal(SITE, 'https://cabina-app.ru/');
  assert.equal(safeName('../a/b.json'), '.._a_b.json');
  assert.equal(safeName('..'), 'cabina-file');
  assert.equal(safeName(''), 'cabina-file');
  assert.equal(safeName('квиток: «октябрь».pdf'), 'квиток_ «октябрь».pdf');
  assert.equal(safeName('x'.repeat(300)).length, 120);
});

test('Android: системный «Размер шрифта» → размер текста CABINA', async () => {
  const { textFromScale } = await import('../../js/native.js');
  assert.deepEqual([0.85, 1, 1.09, 1.1, 1.15, 1.24, 1.25, 1.3, 1.5, 2].map(textFromScale), ['m', 'm', 'm', 'l', 'l', 'l', 'xl', 'xl', 'xl', 'xl']);
  assert.equal(textFromScale(undefined), null);
  assert.equal(textFromScale('мусор'), null);
  assert.equal(textFromScale(0), null);
});
