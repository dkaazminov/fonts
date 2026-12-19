#!/usr/bin/env node
/* Копирует web/ в android/app/src/main/assets/web (то же делает Gradle-задача copyWeb). */
'use strict';
const fs = require('fs'), path = require('path');
const src = path.resolve(__dirname, '..', 'web');
const dst = path.resolve(__dirname, '..', 'android', 'app', 'src', 'main', 'assets', 'web');
fs.rmSync(dst, { recursive: true, force: true });
fs.cpSync(src, dst, { recursive: true, filter: s => !s.endsWith('preview.html') });
console.log('Скопировано: ' + src + ' → ' + dst);
