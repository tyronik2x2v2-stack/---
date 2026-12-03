#!/usr/bin/env node
/* Собирает тестовую версию игры с меню читов.
   node tools/build-cheat.js [выходной файл] [--src=index.html]

   Важно: игра целиком завёрнута в блок `{ 'use strict'; ... }`, поэтому внешний
   скрипт не видит P, ECO, W, EN и т.п. Читы вставляются ВНУТРЬ игрового скрипта,
   перед закрывающей скобкой блока — так они работают в той же области видимости.
*/
const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const argSrc = (process.argv.find(a => a.startsWith('--src=')) || '').split('=')[1];
const src = path.join(root, argSrc || 'index.html');
const outArg = process.argv.slice(2).find(a => !a.startsWith('--') && a !== argSrc);

const html = fs.readFileSync(src, 'utf8');
const verM = html.match(/class="ver">([0-9.]+)/);
const ver = verM ? verM[1] : '0.0.0';
const cheat = fs.readFileSync(path.join(__dirname, 'cheat-inject.js'), 'utf8');

if (html.includes('CHEAT INJECT START')) {
  console.error('Файл уже собран с читами — возьми чистый index.html.');
  process.exit(1);
}

/* границы игрового скрипта: ищем по маркеру внутри кода */
const anchor = html.indexOf('let started=0');
if (anchor < 0) { console.error('Не нашёл игровой скрипт (let started=0)'); process.exit(1); }
const sStart = html.lastIndexOf('<script>', anchor) + '<script>'.length;
const sEnd = html.indexOf('</script>', anchor);
if (sStart <= 7 || sEnd < 0) { console.error('Не нашёл границы <script>'); process.exit(1); }

let game = html.slice(sStart, sEnd);
const close = game.lastIndexOf('}');
if (close < 0 || game.slice(close + 1).trim() !== '') {
  console.error('Не понял, где закрывается блок игры. Хвост: ' + JSON.stringify(game.slice(-80)));
  process.exit(1);
}

const patch = '\n/* ===== CHEAT INJECT START ===== */\n' + cheat +
  '\n/* ===== CHEAT INJECT END ===== */\n';
game = game.slice(0, close) + patch + game.slice(close);

const out = html.slice(0, sStart) + game + html.slice(sEnd);

/* заголовок, чтобы файл в списке легко отличался от оригинала */
const titled = out.replace(/<title>([^<]*)<\/title>/i, '<title>ЧИТЫ · $1</title>');

const outFile = path.join(root, outArg || ('cheat-' + ver + '.html'));
fs.writeFileSync(outFile, titled);
console.log('OK: ' + path.relative(root, outFile) + '  (' + (titled.length / 1048576).toFixed(1) + ' МБ, версия ' + ver + ')');
