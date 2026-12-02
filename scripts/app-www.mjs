// Сборка файлов для приложения Android (Capacitor): копирует файлы сайта в папку www/,
// которую `npx cap sync android` кладёт внутрь приложения. Тот же список, что выкладывается на сайт
// (FILES в server/site/cabina-site.sh) — новый файл в корне добавить и туда, и сюда (это проверяет тест).
// Папка www/ — в .gitignore: это копия, а не исходники.
import { cpSync, rmSync, mkdirSync, existsSync, readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

export const APP_FILES = ['index.html', 'manifest.webmanifest', 'sw.js', 'css', 'js', 'fonts', 'icons', 'data'];
// Страницы магазина в приложение не кладём: оплаты в приложении из RuStore нет (покупают на сайте), входа в магазин тоже
export const APP_SKIP = ['data/shop.html', 'data/shop-privacy.html', 'js/shop-page.js', 'js/shop-privacy.js'];

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, 'www');

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  rmSync(out, { recursive: true, force: true });
  mkdirSync(out);
  for (const f of APP_FILES) {
    if (!existsSync(join(root, f))) throw new Error(`нет файла ${f}`);
    cpSync(join(root, f), join(out, f), { recursive: true, verbatimSymlinks: true });
  }
  for (const f of APP_SKIP) rmSync(join(out, f), { force: true });
  const ver = /cabina-v([\d.]+)/.exec(readFileSync(join(out, 'sw.js'), 'utf8'))?.[1];
  console.log(`www/ готова: CABINA ${ver || '?'}`);
}
