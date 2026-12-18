#!/usr/bin/env node
// Сборка версии для площадок-каталогов (Яндекс Игры и подобные).
// Берёт index.html, накладывает платформенные правки и кладёт результат в dist-yandex/:
//   dist-yandex/index.html            — сама игра (index.html в корне архива)
//   dist-yandex/minifront-yandex.zip  — готовый архив для Консоли разработчика
//
// Что делает сборка:
//   1. вырезает внешние ресурсы и запросы (шрифты Google, ntfy.sh, GitHub API, счётчики, Telegram)
//      — правила площадок требуют, чтобы игра работала из архива и не тянула стороннее;
//   2. ставит заглушки-экраны на донат и сетевой режим (платежи и мультиплеер — только через площадку);
//   3. разрешает играть без аккаунта (требование «запуск без регистрации»);
//   4. подключает SDK Яндекс Игр: /sdk.js, YaGames.init(), LoadingAPI.ready(), GameplayAPI.start/stop,
//      пауза/возврат по game_api_pause/resume — и корректно работает, если SDK нет вообще;
//   5. переводит реальные названия сторон и дронов в нейтральные (вымышленный конфликт).
//
// Запуск: node tools/build-yandex.mjs [--no-zip]
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC = path.join(ROOT, 'index.html');
const OUT = path.join(ROOT, 'dist-yandex');
const NOZIP = process.argv.includes('--no-zip');

let s = fs.readFileSync(SRC, 'utf8');
const srcLen = s.length;
const log = [];

function cut(a, b, what) {
  const n = s.split(a).length - 1;
  if (n !== 1) throw new Error(`${what}: ожидалось 1 совпадение, найдено ${n}: ${a.slice(0, 90)}`);
  s = s.replace(a, b);
  log.push(what);
}

// ---------------------------------------------------------------- 1. внешние ресурсы
cut('<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>\n', '', 'шрифты Google (preconnect)');
cut('<link href="https://fonts.googleapis.com/css2?family=Russo+One&family=PT+Mono&display=swap" rel="stylesheet">\n', '', 'шрифты Google (css)');
cut('<link rel="manifest" href="manifest.webmanifest">\n', '', 'манифест PWA (в архиве его нет)');

// ---------------------------------------------------------------- 2. донат и сеть
function replaceFn(name, bodyText, what) {
  const start = s.indexOf(`function ${name}(`);
  if (start < 0) throw new Error(`не найдена функция ${name}`);
  let i = s.indexOf('{', start), d = 0, end = -1;
  for (let k = i; k < s.length; k++) {
    const c = s[k];
    if (c === '{') d++;
    else if (c === '}') { d--; if (!d) { end = k + 1; break; } }
  }
  if (end < 0) throw new Error(`не закрыта функция ${name}`);
  s = s.slice(0, start) + bodyText + s.slice(end);
  log.push(what);
}

replaceFn('donHtml',
  "function donHtml(){return'<div class=\"don\"><div class=\"dhead\"><b>Магазин площадки</b>" +
  "<span>В этой версии покупки идут только через магазин площадки. Внешних ссылок и оплат нет.</span></div></div>'}",
  'донат: внешние покупки и Telegram убраны');

cut("const DON_URL='https://t.me/minifrontBot';", "const DON_URL='';", 'ссылка на Telegram (донат) удалена');

replaceFn('donGo',
  "function donGo(){try{shopMsg('Покупки — только через магазин площадки')}catch(e){}}",
  'покупки: внешний переход убран');

cut('By @qweeky (Telegram)', 'By @qweeky', 'подпись автора без ссылки на Telegram');

replaceFn('netConnect',
  "function netConnect(){try{msg('Сетевой режим на этой площадке недоступен',2.6)}catch(e){}}",
  'сетевой режим: подключения отключены');

// ---------------------------------------------------------------- 3. игра без аккаунта
cut("if(started||!T)return;if(!ACC.on){accNeed(()=>start());return}aInit();",
  "if(started||!T)return;if(!ACC.on){if(!(window.MFY&&MFY.guest)){accNeed(()=>start());return}}try{aInit()}catch(e){}",
  'запуск боя без аккаунта (гость)');

// ---------------------------------------------------------------- 4. нейтральные названия
const NEUTRAL = [
  // стороны
  ['Жёлтые · Украина', 'Жёлтые'],
  ['Синие · Россия', 'Синие'],
  ['Жёлтые — украинцы', 'Жёлтые — штурмовой корпус'],
  ['Синие — русские', 'Синие — гарнизон'],
  ['Украина · жёлтая изолента · флаг Украины на груди · модель «Ukrainian Soldier» (Doctortex)',
   'жёлтая изолента на плече · шеврон «Молния» · модель «Soldier Yellow»'],
  ['Россия · синяя изолента · флаг России на груди · модель «Russian Soldier» (Bzovius) — «цифра», противогаз',
   'синяя изолента на плече · шеврон «Гроза» · противогаз · модель «Soldier Blue»'],
  ['стороны — жёлтые (Украина)', 'стороны — жёлтые'],
  ['синие (Россия)', 'синие'],
  ['Украина', 'Юг'], ['украины', 'юга'], ['Украина ·', 'Юг ·'],
  ['украинц', 'южан'], ['украинск', 'южанск'], ['Украин', 'Южный'], ['украин', 'южн'],
  ['Россия', 'Север'], ['России', 'Севера'], ['российск', 'северн'], ['Российск', 'Северн'],
  ['русск', 'северн'], ['Русск', 'Северн'],
  // дроны и техника
  ['Шахед-136', '«Стриж-136»'], ['ШАХЕД', 'СТРИЖ'], ['Шахед', 'Стриж'], ['шахед', 'стриж'], ['шахеда', 'стрижа'],
  ['Герань-5', 'Стриж-5'], ['Герань', 'Стриж'], ['герань', 'стриж'],
  ['Байрактар', 'Скаут'], ['Калибр', 'Копьё'], ['Ланцет', 'Овод'], ['Орлан', 'Сокол'],
  ['Т-72', 'ОБТ'], ['ПКП «Печенег»', 'ПКМ'], ['Печенег', 'ПКМ'], ['ПКП', 'ПКМ'],
  ['Сайга-12К', 'Дробовик-12'], ['Сайга', 'Дробовик'], ['АК-74М', 'АКМ-74'], ['АК-12', 'АКМ-12'],
  ['ВСС', 'ВСК'], ['АС-32', 'АСК-32'], ['СКС', 'КС-7'], ['СВД', 'СВ-7'], ['РПГ-7', 'РПГ'],
  ['ТБ2', 'Скаут-2'], ['БМП-2', 'БМП'], ['«Микрорайон»', '«Кварталы»'],
];
const neutralReport = [];
for (const [a, b] of NEUTRAL) {
  const n = s.split(a).length - 1;
  if (n) { s = s.split(a).join(b); neutralReport.push(`${a} → ${b} (${n})`); }
}

// ---------------------------------------------------------------- 5. запрет внешней сети
const GUARD = `<script id="mfNetworkGuard">
/* Платформенная сборка: никаких сторонних запросов. Всё, что не площадка, — заглушка. */
(function(w){
 var BLOCK=[/ntfy\\.sh/i,/api\\.github\\.com/i,/raw\\.githubusercontent\\.com/i,/github\\.io/i,
  /counterapi\\.dev/i,/fonts\\.googleapis/i,/fonts\\.gstatic/i,/unpkg\\.com/i,/jsdelivr/i,/t\\.me/i,/telegram/i];
 function bad(u){u=String(u==null?'':u);for(var i=0;i<BLOCK.length;i++){if(BLOCK[i].test(u))return 1}return 0}
 var f=w.fetch;
 if(f)w.fetch=function(u){
  try{var url=typeof u==='string'?u:(u&&u.url)||'';if(bad(url))return Promise.resolve(new Response('{}',{status:200,statusText:'OK',headers:{'Content-Type':'application/json'}}))}catch(e){}
  return f.apply(this,arguments)};
 try{var op=w.XMLHttpRequest.prototype.open,se=w.XMLHttpRequest.prototype.send;
  w.XMLHttpRequest.prototype.open=function(m,u){try{this.__mfB=bad(u)}catch(e){}return op.apply(this,arguments)};
  w.XMLHttpRequest.prototype.send=function(){if(this.__mfB){try{this.abort();return}catch(e){}}return se.apply(this,arguments)}}catch(e){}
 var WS=w.WebSocket;
 if(WS){var W2=function(u,p){if(bad(u)){var o={readyState:3,url:String(u),send:function(){},close:function(){},addEventListener:function(){},removeEventListener:function(){},dispatchEvent:function(){}};
   setTimeout(function(){try{o.onerror&&o.onerror({})}catch(e){}try{o.onclose&&o.onclose({})}catch(e){}},0);return o}
   return new WS(u,p)};W2.prototype=WS.prototype;W2.CONNECTING=0;W2.OPEN=1;W2.CLOSING=2;W2.CLOSED=3;w.WebSocket=W2}
 try{var sb=navigator.sendBeacon;if(sb)navigator.sendBeacon=function(u){if(bad(u))return true;return sb.apply(navigator,arguments)}}catch(e){}
 w.MFY={on:1,platform:'yandex',guest:1,sdk:null,game:0};
})(window);
</script>
`;
cut('<script id="crashGuard">', GUARD + '<script id="crashGuard">', 'заглушка внешней сети');

// ---------------------------------------------------------------- 6. SDK Яндекс Игр
const BRIDGE = `
<script src="/sdk.js" onerror="window.__MF_NO_SDK=1"></script>
<script id="mfYandexBridge">
/* Мост к SDK площадки. Если SDK нет (локальный запуск, itch.io, свой хост) — игра идёт как обычно. */
(function(w){
 var M=w.MFY||(w.MFY={on:1,platform:'yandex',guest:1,sdk:null,game:0});M.guest=1;
 function api(){try{return M.sdk&&M.sdk.features||null}catch(e){return null}}
 function ready(){if(M.__ready)return;M.__ready=1;try{var a=api();if(a&&a.LoadingAPI)a.LoadingAPI.ready()}catch(e){}}
 function gp(on){try{var a=api();if(!a||!a.GameplayAPI)return;
  if(on){if(!M.game){M.game=1;a.GameplayAPI.start()}}
  else if(M.game){M.game=0;a.GameplayAPI.stop()}}catch(e){}}
 M.ready=ready;M.gp=gp;
 function wrap(n,pre,post){var o=w[n];if(typeof o!=='function'||o.__mf)return;
  var g=function(){var r;try{pre&&pre.apply(this,arguments)}catch(e){}r=o.apply(this,arguments);try{post&&post.apply(this,arguments)}catch(e){}return r};
  g.__mf=1;w[n]=g}
 function hooked(){
  wrap('start',function(){gp(1)});
  wrap('end',function(){gp(0)});
  wrap('pause',function(on){gp(!on)});
  wrap('init',null,null);
 }
 function go(){
  try{hooked()}catch(e){}
  if(w.__BOOT_DONE)ready();else w.addEventListener('mf-boot-done',ready,{once:true});
  setTimeout(ready,20000);              // подстраховка: индикатор загрузки в Консоли не висит вечно
  w.addEventListener('visibilitychange',function(){try{gp(!document.hidden&&w.__MFY_PLAYING?1:0)}catch(e){}});
 }
 if(!w.YaGames){go()}
 else{M.__sdkLoading=1;
  try{YaGames.init().then(function(sdk){M.sdk=sdk;
    try{M.lang=(sdk.environment&&sdk.environment.i18n&&sdk.environment.i18n.lang)||'ru'}catch(e){}
    try{sdk.on('game_api_pause',function(){try{w.pause(1)}catch(e){}});
        sdk.on('game_api_resume',function(){try{w.pause(0)}catch(e){}})}catch(e){}
    go()}).catch(function(){go()})}
  catch(e){go()}}
})(window);
</script>
`;
cut('</body>', BRIDGE + '</body>', 'мост SDK Яндекс Игр');
// признак «идёт бой» для GameplayAPI
cut("function pause(on){if(!started||over||body.classList.contains('edit'))return;",
    "function pause(on){try{window.__MFY_PLAYING=!on&&started&&!over}catch(e){}if(!started||over||body.classList.contains('edit'))return;",
    'флаг «идёт бой» для GameplayAPI');

// ---------------------------------------------------------------- 8. зеркало файлов релиза
// 0.58.1: APK/IPA/zip кладём прямо на сайт — у части провайдеров release-assets.githubusercontent.com
// не открывается, а github.io уже доступен тем, кто играет в веб-версию игры.
// Качаем с последнего релиза; если релиза/файла ещё нет — молча пропускаем, чтобы deploy не упал.
try {
  const repo = 'tyronik2x2v2-stack/---';
  fs.mkdirSync(path.join(ROOT, 'site'), { recursive: true });
  for (const f of ['MiniFront.apk', 'MiniFront.zip', 'MiniFront.ipa']) {
    try {
      const r = await fetch('https://github.com/' + repo + '/releases/latest/download/' + f, { redirect: 'follow' });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const buf = Buffer.from(await r.arrayBuffer());
      if (buf.length < 100000) throw new Error('слишком мал: ' + buf.length);
      fs.writeFileSync(path.join(ROOT, 'site', f), buf);
      log.push('зеркало: ' + f + ' (' + (buf.length / 1048576).toFixed(1) + ' МБ)');
    } catch (e) { console.log('зеркало: ' + f + ' пропущен (' + e.message + ')'); }
  }
} catch (e) { console.log('зеркало недоступно: ' + e.message); }

// ---------------------------------------------------------------- 7. запись
const ver = (/APPVER='([\d.]+)'/.exec(s) || [])[1] || 'dev';
fs.mkdirSync(OUT, { recursive: true });
const outFile = path.join(OUT, 'index.html');
fs.writeFileSync(outFile, s, 'utf8');

// проверка синтаксиса всех <script> без src
let bad = -1, msg = '';
const re = /<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g;
let m, i = 0;
while ((m = re.exec(s))) {
  const body = m[1];
  if (!body.trim()) { i++; continue; }
  try { new Function(body); } catch (e) { bad = i; msg = e.message; break; }
  i++;
}
if (bad >= 0) throw new Error(`синтаксис script#${bad}: ${msg}`);

const left = [...new Set((s.match(/https:\/\/[a-z0-9./_-]+/gi) || []))]
  .filter(u => !/github\.com\/(mrdoob|peers|tyronik2x2v2-stack\/---\/(releases|pull|issues))|w3\.org|skfb\.ly|creativecommons|creativecommons/i.test(u));

let zip = '';
if (!NOZIP) {
  const zipPath = path.join(OUT, 'minifront-yandex.zip');
  try { fs.rmSync(zipPath, { force: true }); } catch {}
  execFileSync('zip', ['-q', '-9', '-X', 'minifront-yandex.zip', 'index.html'], { cwd: OUT });
  zip = `${(fs.statSync(zipPath).size / 1048576).toFixed(1)} МБ`;
}

console.log(`сборка: ${ver}`);
console.log(`index.html: ${(s.length / 1048576).toFixed(1)} МБ (исходник ${(srcLen / 1048576).toFixed(1)} МБ)`);
if (zip) console.log(`архив: dist-yandex/minifront-yandex.zip, ${zip}`);
console.log('\nправки:');
for (const l of log) console.log('  · ' + l);
console.log(`\nнейтрализовано названий: ${neutralReport.length}`);
console.log('\nвнешние адреса в тексте (для справки, запросы заблокированы):');
for (const u of left) console.log('  · ' + u);
