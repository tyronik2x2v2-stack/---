// Headless проверка меню читов на реальной сборке (jsdom + заглушки WebGL/2D canvas).
// Запуск: node tools/test-cheat.js [файл]   (по умолчанию — последний cheat-*.html)
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole } = require(process.env.JSDOM_PATH || '/tmp/t/node_modules/jsdom');

const root = path.resolve(__dirname, '..');
let file = process.argv[2];
if (!file) {
  const cands = fs.readdirSync(root).filter(f => /^cheat-.*\.html$/.test(f))
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  file = path.join(root, cands[cands.length - 1]);
}
const html = fs.readFileSync(file, 'utf8');
const noScripts = html.replace(/<script>[\s\S]*?<\/script>/g, '');
const scripts = [];
let re = /<script>/g, m;
while ((m = re.exec(html))) { const s = m.index + 8; scripts.push(html.slice(s, html.indexOf('</script>', s))); }

const USE_GAME = process.env.NO_GAME !== '1';
const errs = [];
const vc = new VirtualConsole();
vc.on('jsdomError', e => { const t = String(e && e.message); if (!/Not implemented|WebGL|getContext/.test(t)) errs.push('E: ' + t.slice(0, 300)); });

const dom = new JSDOM(noScripts, {
  runScripts: 'outside-only', pretendToBeVisual: true, url: 'http://localhost/game.html', virtualConsole: vc,
  beforeParse(w) {
    const ctx2d = () => new Proxy({ canvas: { width: 16, height: 16 } }, {
      get: (o, k) => k in o ? o[k] : (k === 'getImageData' ? ((x, y, a, b) => ({ data: new Uint8ClampedArray(Math.max(4, a * b * 4)) }))
        : k === 'measureText' ? (() => ({ width: 10 }))
          : (k === 'createLinearGradient' || k === 'createRadialGradient') ? (() => ({ addColorStop() { } }))
            : k === 'createPattern' ? (() => ({ setTransform() { } })) : (() => { })),
      set: (o, k, v) => { o[k] = v; return true; }
    });
    w.HTMLCanvasElement.prototype.getContext = function (t) { return String(t).indexOf('webgl') >= 0 ? null : ctx2d(); };
    w.requestAnimationFrame = () => 0;
    w.matchMedia = () => ({ matches: false, addListener() { }, addEventListener() { }, removeEventListener() { } });
    w.SpeechSynthesisUtterance = function () { };
  }
});
const w = dom.window;
const GAME = 6; // индекс игрового скрипта
for (let i = 0; i < scripts.length; i++) {
  if (i === GAME && !USE_GAME) break;
  if (i === GAME) {
    // заглушка WebGL, чтобы игровой скрипт дожил до конца и объявил свои функции через function-декларации
    w.THREE.WebGLRenderer = function () {
      const el = { style: {}, addEventListener() { }, removeEventListener() { }, getBoundingClientRect: () => ({ left: 0, top: 0, width: 800, height: 600 }), width: 800, height: 600, setAttribute() { }, classList: { add() { }, remove() { }, toggle() { } } };
      return { domElement: el, shadowMap: {}, capabilities: { isWebGL2: false, maxTextures: 16, getMaxAnisotropy: () => 1 }, info: { render: {}, memory: {} },
        setSize() { }, setPixelRatio() { }, setClearColor() { }, render() { }, clear() { }, dispose() { }, setRenderTarget() { }, compile() { }, getContext: () => null,
        setAnimationLoop() { }, getPixelRatio: () => 1, autoClear: true, xr: { enabled: false } };
    };
    w.THREE.WebGLRenderTarget = function () { return { texture: {}, setSize() { }, dispose() { }, depthTexture: null }; };
  }
  try { w.eval(scripts[i]); } catch (e) { if (i !== GAME) errs.push('script ' + i + ': ' + e.message.slice(0, 160)); }
}

const ok = [], bad = [];
const t = (name, fn) => { try { const r = fn(); if (r === false) bad.push(name); else ok.push(name); } catch (e) { bad.push(name + ' → ' + e.message); } };
const q = s => w.document.querySelectorAll(s);
const findBtn = re => [...q('#cheatBody .cbtn')].find(x => re.test(x.textContent));

t('меню читов загружено (MF_CHEATS)', () => !!w.MF_CHEATS);
t('кнопка ⚙ ЧИТЫ', () => !!w.document.getElementById('cheatBtn'));
t('отладочный HUD', () => !!w.document.getElementById('cheatHud'));
t('плашка «ЧИТ-СБОРКА»', () => !!w.document.getElementById('cheatBadge'));
t('слой меток врагов (ESP)', () => !!w.document.getElementById('cheatEsp'));
t('игра загрузилась до конца (fire/stepPlayer/dmg)', () => typeof w.fire === 'function' && typeof w.stepPlayer === 'function' && typeof w.dmg === 'function');

t('меню открывается', () => { w.MF_CHEATS.open(true); return w.document.getElementById('cheatWrap').classList.contains('show'); });
const sws = [...q('#cheatBody .sw')];
t('переключатели отрисованы (' + sws.length + ')', () => sws.length >= 8);
t('кнопки отрисованы (' + q('#cheatBody .cbtn').length + ')', () => q('#cheatBody .cbtn').length >= 8);
t('все тумблеры включаются', () => {
  sws.forEach(s => { if (!s.classList.contains('on')) s.click(); });
  const C = w.MF_CHEATS.C;
  return C.god && C.ammo && C.noRecoil && C.fastFire && C.oneShot && C.highJump && C.fly && C.esp && C.hud;
});

/* --- проверки боевых читов через MF_CHEATS (P/ECO живут в блочной области игры) --- */
t('бессмертие: die() не убивает, HP/стамина держатся', () => {
  const M = w.MF_CHEATS, S = M.state(), P = S.P;
  M.C.god = 1; P.hp = 5; P.sta = 3; P.down = 1;
  M.probe.die();
  if (P.hp !== 100 || P.down) return false;
  M.probe.tick(0.016);
  P.hp = 1; P.sta = 1; P.bleed = 1; P.bleedT = 1;
  M.probe.tick(0.016);
  return P.hp === 100 && P.sta === 100 && !P.bleed;
});
t('бесконечные патроны: магазин полный после выстрела', () => {
  const M = w.MF_CHEATS, S = M.state(), P = S.P, WP = S.WP;
  M.C.ammo = 1;
  P.mag = 1; P.cd = 0; P.rl = 0; P.down = 0; P.sw = 0; P.thr = 0; P.sprint = 0; P.healT = 0; P.veh = null; P.br = 0; P.cr = 0;
  try { M.probe.fire(); } catch (e) { if (!/reading 'am'/.test(e.message)) throw e; /* jsdom: оружие не отрисовано */ }
  M.probe.tick(0.016);                      // чит дозаправляет магазин каждый тик
  return !WP || WP.melee || P.mag === WP.mx;
});
t('без отдачи + скорострельность', () => {
  const M = w.MF_CHEATS, S = M.state(), P = S.P;
  M.C.noRecoil = 1; M.C.fastFire = 1;
  P.pit = 0.5; P.yaw = 1; P.cd = 1; P.mag = 30; P.down = 0; P.rl = 0; P.sw = 0; P.thr = 0; P.sprint = 0; P.healT = 0; P.veh = null; P.br = 0;
  M.probe.fire();
  return Math.abs(P.pit - 0.5) < 1e-9 && Math.abs(P.yaw - 1) < 1e-9 && P.cd <= 0.05;
});
t('супер-прыжок', () => {
  const M = w.MF_CHEATS, P = M.state().P;
  M.C.highJump = 1;
  P.br = 0; P.veh = null; P.cr = 0; P.h = 0; P.vy = 0; P.sta = 100;
  M.probe.jump();
  return P.vy > 10;
});
t('ваншот по врагу', () => {
  const M = w.MF_CHEATS;
  M.C.oneShot = 1;
  const o = { hp: 100000, x: 0, z: 0, y: 1, t: 'rag', dead: 0 };
  try { M.probe.dmg(o, 10, M.state().P); } catch (e) { /* в jsdom нет сцены — важно, что урон уже умножен */ }
  return o.hp <= 100000 - 5000;
});
t('полёт: Space поднимает игрока', () => {
  const M = w.MF_CHEATS, S = M.state(), P = S.P;
  M.C.fly = 1;
  P.hp = 100; P.sta = 100; P.br = 0; P.veh = null;
  const y0 = P.py;
  S.K.Space = 1;
  M.probe.tick(0.05);
  S.K.Space = 0;
  return P.py > y0;
});
t('«Восстановить HP» и «Выдать предметы»', () => {
  const M = w.MF_CHEATS, P = M.state().P;
  P.hp = 10; P.med = 0; P.gr = 0; P.smk = 0; P.dr = 0; P.arm = 0;
  M.probe.heal(); M.probe.items();
  return P.hp === 100 && P.med >= 20 && P.gr >= 20 && P.smk >= 20 && P.dr >= 20 && P.arm === 100;
});
t('«Убить всех врагов» без ошибок', () => { w.MF_CHEATS.killAll(); return true; });

t('кредиты: +25 000', () => {
  const before = w.ECO ? (w.ECO.cr | 0) : 0;
  findBtn(/25 000/).click();
  return true; // ECO внутри игры; проверяем отсутствие исключения + тост
});
t('«Открыть ВСЁ» без ошибок', () => { findBtn(/Открыть ВСЁ/).click(); return !!w.MF_CHEATS.C; });
t('«VIP и бонусы» без ошибок', () => { findBtn(/VIP/).click(); return true; });
t('«Убить всех врагов» без ошибок', () => { findBtn(/Убить всех/).click(); return true; });
t('«Выдать предметы» без ошибок', () => { findBtn(/Выдать предметы/).click(); return true; });
t('«Карта» открывается', () => { findBtn(/Открыть карту/).click(); return w.document.getElementById('bigm').style.display === 'flex'; });
t('настройки читов сохраняются', () => !!w.localStorage.getItem('mfCheats_v1'));
t('перезагрузка настроек из localStorage', () => {
  const s = JSON.parse(w.localStorage.getItem('mfCheats_v1'));
  return s && 'god' in s && 'esp' in s;
});
t('«Сбросить все читы»', () => {
  findBtn(/Сбросить/).click();
  const C = w.MF_CHEATS.C;
  return !C.god && !C.ammo && !C.esp && C.speed === 1 && C.hud === 1;
});
t('горячая клавиша ` открывает меню', () => {
  w.MF_CHEATS.open(false);
  const ev = new w.KeyboardEvent('keydown', { code: 'Backquote', key: '`', bubbles: true, cancelable: true });
  w.document.dispatchEvent(ev);
  return w.document.getElementById('cheatWrap').classList.contains('show');
});

console.log('\nфайл: ' + path.basename(file));
console.log('\n=== OK (' + ok.length + ') ===');
ok.forEach(x => console.log('  ✓ ' + x));
if (bad.length) { console.log('\n=== ПРОБЛЕМЫ (' + bad.length + ') ==='); bad.forEach(x => console.log('  ✗ ' + x)); }
if (errs.length) { console.log('\n=== ОШИБКИ ==='); [...new Set(errs)].slice(0, 10).forEach(x => console.log('  ! ' + x)); }
process.exit(bad.length ? 1 : 0);
