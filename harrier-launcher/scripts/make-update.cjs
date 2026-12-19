#!/usr/bin/env node
/* Собирает web/update.json — манифест обновлений «по воздуху».
 * Лаунчер на магнитоле скачивает его с GitHub, сравнивает id и докачивает изменившиеся файлы
 * (каждый проверяется по SHA-256). Запускать после любых правок в web/ и перед сборкой APK:
 *   node scripts/make-update.cjs        (или npm run update-manifest) */
'use strict';
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const root = path.resolve(__dirname, '..');
const web = path.join(root, 'web');
const SKIP = new Set(['update.json', 'preview.html']);

function walk(dir, out) {
  for (const n of fs.readdirSync(dir).sort()) {
    const f = path.join(dir, n), rel = path.relative(web, f).split(path.sep).join('/');
    if (fs.statSync(f).isDirectory()) walk(f, out);
    else if (!SKIP.has(rel)) out[rel] = crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
  }
  return out;
}

function build() {
  const files = walk(web, {});
  const id = crypto.createHash('sha256').update(Object.keys(files).map(k => k + ':' + files[k]).join('\n')).digest('hex').slice(0, 12);
  const gradle = fs.readFileSync(path.join(root, 'android/app/build.gradle'), 'utf8');
  const versionCode = +(/versionCode\s+(\d+)/.exec(gradle) || [])[1];
  const versionName = (/versionName\s+'([^']+)'/.exec(gradle) || [])[1];
  return { id, apk: { versionCode, versionName, file: 'dist/HarrierLauncher-' + versionName + '.apk' }, files };
}

module.exports = { build };
if (require.main === module) {
  const m = build();
  fs.writeFileSync(path.join(web, 'update.json'), JSON.stringify(m, null, 1) + '\n');
  console.log('update.json: id ' + m.id + ', файлов ' + Object.keys(m.files).length + ', APK ' + m.apk.versionName + ' (' + m.apk.versionCode + ')');
}
