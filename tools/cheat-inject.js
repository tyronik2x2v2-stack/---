/* ============================================================================
   MiniFront — МЕНЮ ЧИТОВ (тестовая сборка)
   Вставляется в конец index.html. Ничего в оригинальной игре не ломает:
   все вмешательства обёрнуты в try/catch, выключенный чит = обычная игра.
   Открыть меню: кнопка «⚙ ЧИТЫ» справа снизу или клавиша ` (ё)
   ========================================================================== */
(function () {
  'use strict';
  const LSKEY = 'mfCheats_v1';

  /* ---------------- состояние читов ---------------- */
  const C = {
    god: 0,        // бессмертие
    ammo: 0,       // бесконечные патроны
    noRecoil: 0,   // без отдачи
    fastFire: 0,   // скорострельность
    oneShot: 0,    // один выстрел = смерть врага
    highJump: 0,   // супер-прыжок
    fly: 0,        // полёт (Space — вверх, Shift — вниз)
    esp: 0,        // метки врагов на экране
    hud: 1,        // отладочный HUD
    speed: 1,      // множитель скорости ходьбы
    credits: 25000 // сколько выдать кнопкой «Дать кредиты»
  };
  try {
    const s = JSON.parse(localStorage.getItem(LSKEY) || '{}') || {};
    for (const k in C) if (s[k] !== undefined && typeof s[k] === typeof C[k]) C[k] = s[k];
  } catch (e) {}
  function save() { try { localStorage.setItem(LSKEY, JSON.stringify(C)); } catch (e) {} }

  /* ---------------- безопасные помощники ---------------- */
  const win = window;
  function has(name) { return typeof win[name] === 'function' || typeof win[name] === 'object'; }
  function toast(txt, ms) {
    try {
      const d = document.createElement('div');
      d.style.cssText = 'position:fixed;left:50%;top:12%;transform:translate(-50%,0);z-index:99999;' +
        'background:#0d1a0df2;color:#b6ffb0;border:1px solid #54d152;border-left:4px solid #54d152;' +
        'border-radius:10px;padding:10px 16px;font:600 14px/1.35 system-ui,-apple-system,sans-serif;' +
        'box-shadow:0 10px 30px #000a;pointer-events:none;max-width:86vw;text-align:center';
      d.textContent = txt;
      document.body.appendChild(d);
      setTimeout(() => { d.style.transition = 'opacity .35s'; d.style.opacity = '0'; }, (ms || 2200) - 350);
      setTimeout(() => d.remove(), ms || 2200);
    } catch (e) {}
  }
  function badge() {
    try {
      let b = document.getElementById('cheatBadge');
      if (!b) {
        b = document.createElement('div');
        b.id = 'cheatBadge';
        b.style.cssText = 'position:fixed;left:50%;top:6px;transform:translateX(-50%);z-index:9998;' +
          'background:#c01818e6;color:#fff;font:700 11px/1 system-ui,sans-serif;padding:5px 10px;' +
          'border-radius:0 0 8px 8px;letter-spacing:.08em;pointer-events:none';
        b.textContent = 'ЧИТ-СБОРКА';
        document.body.appendChild(b);
      }
      b.style.display = 'block';
    } catch (e) {}
  }

  /* ==========================================================================
     1) ХУКИ В ИГРУ (только если функции реально есть)
     ========================================================================== */
  /* тик читов: вызывается каждый кадр из stepPlayer */
  function tickCheats(dt) {
    try {
      /* бессмертие */
      if (C.god) {
        if (P.hp < 100) P.hp = 100;
        if (P.sta < 100) P.sta = 100;
        if (P.bleed) { P.bleed = 0; P.bleedT = 0; }
        if (P.down) P.down = 0;
      }
      /* бесконечные патроны */
      if (C.ammo && WP && !WP.melee) {
        try { P.mag = WP.mx; } catch (e) {}
        try { if (WP.am && AMMO[WP.am] < 999) AMMO[WP.am] = 999; } catch (e) {}
      }
      /* скорость */
      if (C.speed && C.speed !== 1) {
        const k = (C.speed - 1) * dt;
        P.x += (P.vx || 0) * k; P.z += (P.vz || 0) * k;
        try { collide(P, 0.5); } catch (e) {}
      }
      /* полёт: Space — вверх, Shift — вниз */
      if (C.fly) {
        const up = (K.Space ? 1 : 0) - ((K.ShiftLeft || K.ShiftRight) ? 1 : 0);
        P.vy = 0;
        if (up) {
          P.py += up * 9 * dt;
          try { const g = Hf(P.x, P.z); if (P.py < g) P.py = g; } catch (e) {}
          if (P.h < 0.02) P.h = 0.02;
          P.air = 1;
        }
      }
    } catch (e) {}
  }

  try {
    if (typeof stepPlayer === 'function') {
      const _step = stepPlayer;
      stepPlayer = function (dt) {
        try { _step.apply(this, arguments); } catch (e) { throw e; }
        tickCheats(dt);
      };
    }
  } catch (e) { console.warn('cheat stepPlayer', e); }

  try {
    if (typeof fire === 'function') {
      const _fire = fire;
      fire = function () {
        const p0 = P.pit, y0 = P.yaw;
        const r = _fire.apply(this, arguments);
        try {
          if (C.noRecoil) { P.pit = p0; P.yaw = y0; }
          if (C.fastFire && P.cd > 0.05) P.cd = 0.05;
          if (C.ammo && WP && !WP.melee) { P.mag = WP.mx; if (WP.am) AMMO[WP.am] = 999; }
        } catch (e) {}
        return r;
      };
    }
  } catch (e) { console.warn('cheat fire', e); }

  try {
    if (typeof jump === 'function') {
      const _jump = jump;
      jump = function () {
        try {
          if (C.highJump && !P.br && !D && !P.veh && !P.cr && (P.h || 0) <= 0.02) {
            P.vy = 13; P.staD = 0.8; P.air = 1;
            try { if (typeof SND !== 'undefined' && SND.jump) SND.jump(); } catch (e) {}
            return;
          }
        } catch (e) {}
        return _jump.apply(this, arguments);
      };
    }
  } catch (e) { console.warn('cheat jump', e); }

  try {
    if (typeof die === 'function') {
      const _die = die;
      die = function () {
        if (C.god) {
          try { P.hp = 100; P.down = 0; dmgV = 0; P.bleed = 0; } catch (e) {}
          return;
        }
        return _die.apply(this, arguments);
      };
    }
  } catch (e) { console.warn('cheat die', e); }

  try {
    if (typeof dmg === 'function') {
      const _dmg = dmg;
      dmg = function (o, h, src) {
        try {
          if (C.oneShot && o && o !== P && !o.net) {
            const mine = (src === P || src === 'gr' || src === 'art' || src === 'veh' || src === 'dr');
            if (mine && typeof h === 'number' && h > 0) h = h * 500;
          }
        } catch (e) {}
        return _dmg.call(this, o, h, src);
      };
    }
  } catch (e) { console.warn('cheat dmg', e); }

  /* ==========================================================================
     2) ДЕЙСТВИЯ МЕНЮ
     ========================================================================== */
  function setCr(n) {
    try {
      ECO.cr = Math.max(0, Math.floor(n));
      ecoSave(); crBadge();
      try { shopRender(); } catch (e) {}
      try { updMini && updMini(); } catch (e) {}
      toast('Кредиты: ' + (typeof fmtCr === 'function' ? fmtCr(ECO.cr) : ECO.cr) + ' кр.');
      hudRefresh();
    } catch (e) { toast('Не удалось: ' + e.message); }
  }
  function unlockAll() {
    try {
      for (let i = 0; i < (W ? W.length : 0); i++) ECO.own['g' + i] = 1;
      ECO.own['g8'] = 1;
      try { for (const g of GUNSHOP) ECO.own['g' + g.i] = 1; } catch (e) {}
      try { for (const p of casePool()) ECO.own[p.id] = 1; } catch (e) {}
      ecoSave(); crBadge();
      try { shopRender(); } catch (e) {}
      toast('Открыто всё: оружие, скины, ножи, форма');
    } catch (e) { toast('Не удалось: ' + e.message); }
  }
  function unlockExtras() {
    try {
      ECO.vip = Date.now() + 365 * 864e5;
      ECO.drx = 1;
      ECO.inv = 1;
      ECO.x2 = Date.now() + 30 * 864e5;
      ECO.fcase = 99;
      ecoSave(); crBadge();
      try { shopRender(); } catch (e) {}
      toast('VIP, дрон-отсек, невидимость, ×2 кредиты, 99 кейсов');
    } catch (e) { toast('Не удалось: ' + e.message); }
  }
  function giveItems() {
    try {
      P.med = Math.max(P.med | 0, 20);
      P.gr = Math.max(P.gr | 0, 20);
      P.smk = Math.max(P.smk | 0, 20);
      P.dr = Math.max(P.dr | 0, 20);
      P.arm = 100;
      try { P.med = 20; P.gr = 20; P.smk = 20; P.dr = 20; } catch (e) {}
      toast('Выдано: аптечки, гранаты, дымы, дроны, броня');
    } catch (e) { speak('Игра ещё не запущена — начни бой.'); }
  }
  function speak(t) { toast(t); }
  function killAll() {
    try {
      let n = 0;
      for (const o of EN) {
        if (!o || o.dead) continue;
        try { dmg(o, 100000, P); n++; } catch (e) {}
      }
      toast(n ? ('Уничтожено целей: ' + n) : 'Живых врагов нет');
    } catch (e) { toast('Игра ещё не запущена — начни бой.'); }
  }
  function healAll() {
    try {
      P.hp = 100; P.sta = 100; P.bleed = 0; P.bleedT = 0; P.down = 0;
      P.arm = 100; dmgV = 0;
      toast('HP/стамина/броня восстановлены');
    } catch (e) { toast('Игра ещё не запущена.'); }
  }
  function flyToggle() {
    C.fly = C.fly ? 0 : 1;
    if (C.fly) toast('Полёт: Space — вверх, Shift — вниз');
    save(); syncUI();
  }
  function showMap() { try { bigMap(1); toast('Карта открыта (клавиша M — закрыть)'); } catch (e) {} }

  /* ==========================================================================
     3) HUD + МЕТКИ ВРАГОВ
     ========================================================================== */
  let hudEl, espEl, espCtx, fpsT = 0, fpsN = 0, fpsV = 0, lastT = performance.now();
  function hudRefresh() {
    if (!hudEl || !C.hud) return;
    try {
      const en = (typeof EN !== 'undefined' && EN) ? EN.filter(o => o && !o.dead).length : 0;
      const on = [];
      if (C.god) on.push('БЕССМЕРТИЕ');
      if (C.ammo) on.push('ПАТРОНЫ∞');
      if (C.noRecoil) on.push('БЕЗ ОТДАЧИ');
      if (C.fastFire) on.push('СКОРОСТРЕЛ');
      if (C.oneShot) on.push('ВАНШОТ');
      if (C.highJump) on.push('СУПЕР-ПРЫЖОК');
      if (C.fly) on.push('ПОЛЁТ');
      if (C.speed !== 1) on.push('СКОРОСТЬ ×' + C.speed);
      hudEl.innerHTML =
        '<b>' + fpsV + ' FPS</b>' +
        '<span>HP ' + Math.round(P.hp || 0) + ' · STA ' + Math.round(P.sta || 0) + ' · БРОНЯ ' + Math.round(P.arm || 0) + '</span>' +
        '<span>Врагов: ' + en + ' · Убийств: ' + (P.kills | 0) + '</span>' +
        '<span>X ' + (P.x || 0).toFixed(1) + ' · Z ' + (P.z || 0).toFixed(1) + ' · Y ' + (P.py || 0).toFixed(1) + '</span>' +
        (on.length ? '<span style="color:#ffcf3a">' + on.join(' · ') + '</span>' : '');
    } catch (e) {}
  }
  function initOverlays() {
    if (!hudEl) {
      hudEl = document.createElement('div');
      hudEl.id = 'cheatHud';
      hudEl.style.cssText = 'position:fixed;left:8px;top:26px;z-index:9997;pointer-events:none;' +
        'background:#06120ad9;border:1px solid #2f7a3a;border-radius:8px;padding:6px 9px;' +
        'color:#cfe9cf;font:11px/1.5 ui-monospace,Menlo,Consolas,monospace;letter-spacing:.02em;' +
        'display:flex;flex-direction:column;gap:1px;text-shadow:0 1px 2px #000';
      document.body.appendChild(hudEl);
    }
    if (!espEl) {
      espEl = document.createElement('canvas');
      espEl.id = 'cheatEsp';
      espEl.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;z-index:9996;pointer-events:none';
      document.body.appendChild(espEl);
      espCtx = espEl.getContext('2d');
    }
  }
  function drawEsp() {
    try {
      if (!espEl) return;
      const w = innerWidth, h = innerHeight;
      if (espEl.width !== w || espEl.height !== h) { espEl.width = w; espEl.height = h; }
      espCtx.clearRect(0, 0, w, h);
      if (!C.esp || typeof EN === 'undefined' || !EN || typeof cam === 'undefined' || !cam || !started) return;
      const v = new T.Vector3();
      espCtx.font = 'bold 10px ui-monospace,monospace';
      for (const o of EN) {
        if (!o || o.dead) continue;
        let y;
        try { y = Hf(o.x, o.z) + (o.t === 'tank' ? 2.6 : 1.8); } catch (e) { y = 1.8; }
        v.set(o.x, y, o.z).project(cam);
        if (v.z > 1 || v.z < -1) continue;
        const x = (v.x * 0.5 + 0.5) * w, yy = (-v.y * 0.5 + 0.5) * h;
        if (x < -60 || x > w + 60 || yy < -60 || yy > h + 60) continue;
        const boss = o.t === 'tank' || o.boss;
        espCtx.strokeStyle = boss ? '#ff8a2a' : '#ff3b3b';
        espCtx.lineWidth = 2;
        espCtx.beginPath(); espCtx.arc(x, yy, boss ? 9 : 6, 0, Math.PI * 2); espCtx.stroke();
        espCtx.fillStyle = 'rgba(255,59,59,.18)';
        espCtx.beginPath(); espCtx.arc(x, yy, boss ? 9 : 6, 0, Math.PI * 2); espCtx.fill();
        espCtx.fillStyle = boss ? '#ffc38a' : '#ffb3b3';
        espCtx.fillText(boss ? 'БОСС' : 'ВРАГ', x + 10, yy + 4);
        if (typeof o.hp === 'number') {
          espCtx.fillStyle = '#000a';
          espCtx.fillRect(x - 16, yy + 11, 32, 3);
          espCtx.fillStyle = boss ? '#ff8a2a' : '#ff3b3b';
          espCtx.fillRect(x - 16, yy + 11, Math.max(0, Math.min(1, o.hp / (o.mhp || o.hp || 1))) * 32, 3);
        }
      }
    } catch (e) { /* тихо */ }
  }
  function frame() {
    const now = performance.now();
    fpsN++;
    if (now - fpsT > 500) { fpsV = Math.round(fpsN * 1000 / (now - fpsT)); fpsN = 0; fpsT = now; hudRefresh(); }
    drawEsp();
    requestAnimationFrame(frame);
  }

  /* ==========================================================================
     4) ИНТЕРФЕЙС МЕНЮ
     ========================================================================== */
  const CSS = `
  #cheatBtn{position:fixed;right:10px;bottom:76px;z-index:9990;width:64px;height:64px;border-radius:50%;
    background:radial-gradient(circle at 35% 30%,#2e5a33,#0d1a0d 70%);color:#c9ffc0;border:2px solid #54d152;
    box-shadow:0 6px 18px #000a,0 0 0 3px #0d1a0d88;font:700 11px/1.15 system-ui,sans-serif;cursor:pointer;
    display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;touch-action:none;user-select:none}
  #cheatBtn span{font-size:18px;line-height:1}
  #cheatBtn.on{border-color:#ffcf3a;color:#ffe89a;box-shadow:0 0 22px #ffcf3a88,0 6px 18px #000a}
  #cheatWrap{position:fixed;inset:0;z-index:9991;display:none;background:#000000a8;backdrop-filter:blur(3px);
    font:13px/1.45 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;color:#dfe9dd}
  #cheatWrap.show{display:flex;align-items:center;justify-content:center;padding:10px}
  #cheatPanel{width:min(560px,96vw);max-height:92vh;display:flex;flex-direction:column;overflow:hidden;
    background:linear-gradient(180deg,#132015,#0b130c);border:1px solid #3a7a42;border-radius:14px;
    box-shadow:0 24px 70px #000c,0 0 0 1px #000}
  #cheatHead{display:flex;align-items:center;gap:10px;padding:11px 14px;cursor:move;
    background:linear-gradient(180deg,#1d3320,#132015);border-bottom:1px solid #2f5a35}
  #cheatHead b{font-size:14px;letter-spacing:.04em;color:#b6ffb0}
  #cheatHead small{color:#7f9a80;font-size:11px}
  #cheatHead .x{margin-left:auto;width:30px;height:30px;border-radius:8px;border:1px solid #3a7a42;
    background:#0d1a0d;color:#b6ffb0;font-size:16px;cursor:pointer}
  #cheatBody{overflow-y:auto;padding:12px 14px 18px;display:flex;flex-direction:column;gap:14px}
  #cheatBody::-webkit-scrollbar{width:8px}
  #cheatBody::-webkit-scrollbar-thumb{background:#2f5a35;border-radius:4px}
  .csect{border:1px solid #24402a;border-radius:10px;padding:9px 11px;background:#0f1a10}
  .csect>h4{margin:0 0 7px;font-size:11px;letter-spacing:.13em;color:#7fbf88;text-transform:uppercase;font-weight:700}
  .crow{display:flex;align-items:center;gap:10px;padding:5px 0;border-top:1px solid #1b2c1e}
  .crow:first-of-type{border-top:0}
  .crow .t{flex:1;min-width:0}
  .crow .t b{display:block;font-weight:600;color:#e6f2e4;font-size:12.5px}
  .crow .t i{display:block;font-style:normal;color:#7d937f;font-size:11px;margin-top:1px}
  .sw{position:relative;width:46px;height:26px;flex:0 0 auto;border-radius:13px;background:#2a352c;
    border:1px solid #3b4c3e;cursor:pointer;transition:background .15s,border-color .15s}
  .sw::after{content:'';position:absolute;top:2px;left:2px;width:20px;height:20px;border-radius:50%;
    background:#8aa08d;transition:left .15s,background .15s}
  .sw.on{background:#1f5a2a;border-color:#54d152}
  .sw.on::after{left:22px;background:#b6ffb0}
  .btns{display:flex;flex-wrap:wrap;gap:8px}
  .cbtn{flex:1 1 46%;min-width:130px;padding:10px 12px;border-radius:9px;border:1px solid #3a7a42;
    background:linear-gradient(180deg,#1c3320,#132015);color:#d8f7d3;font:600 12.5px/1.2 inherit;cursor:pointer}
  .cbtn:active{transform:translateY(1px)}
  .cbtn.warn{border-color:#a4781f;color:#ffe4a3;background:linear-gradient(180deg,#332a12,#1d1a0d)}
  .cbtn.dang{border-color:#a12b2b;color:#ffc9c9;background:linear-gradient(180deg,#331414,#1d0d0d)}
  .srow{display:flex;align-items:center;gap:10px;padding:6px 0}
  .srow input[type=range]{flex:1;accent-color:#54d152}
  .srow .v{width:44px;text-align:right;font:700 12px ui-monospace,monospace;color:#b6ffb0}
  .srow input[type=number]{width:110px;padding:7px 8px;border-radius:8px;border:1px solid #3a7a42;
    background:#0b130c;color:#d8f7d3;font:600 12px ui-monospace,monospace}
  .note{font-size:11px;color:#7d937f;line-height:1.5}
  .kbd{display:inline-block;padding:1px 6px;border:1px solid #3a7a42;border-bottom-width:2px;border-radius:5px;
    background:#101c12;color:#b6ffb0;font:700 11px ui-monospace,monospace}
  @media (max-width:520px){#cheatBtn{width:58px;height:58px;bottom:64px;right:6px}}
  `;

  /* el(тег, css|className, html): 'a:b;c:d' → стили, иначе — класс */
  function el(tag, css, html) {
    const e = document.createElement(tag);
    if (css) { if (css.indexOf(':') >= 0 || css.indexOf(';') >= 0) e.style.cssText = css; else e.className = css; }
    if (html != null) e.innerHTML = html;
    return e;
  }

  let wrap, panel, bodyEl;
  function buildUI() {
    const st = el('style'); st.textContent = CSS; document.head.appendChild(st);

    /* кнопка */
    const btn = el('button', '', '<span>⚙</span>ЧИТЫ');
    btn.id = 'cheatBtn';
    btn.title = 'Меню читов (`)';
    document.body.appendChild(btn);
    const stop = ev => { ev.preventDefault(); ev.stopPropagation(); };
    btn.addEventListener('pointerdown', ev => { ev.stopPropagation(); });
    btn.addEventListener('click', ev => { stop(ev); open(!wrap.classList.contains('show')); });

    /* панель */
    wrap = el('div'); wrap.id = 'cheatWrap';
    panel = el('div'); panel.id = 'cheatPanel';
    const head = el('div', '', '');
    head.id = 'cheatHead';
    head.innerHTML = '<div><b>МЕНЮ ЧИТОВ</b><br><small>MiniFront · тест-сборка · v' + (typeof APPVER !== 'undefined' ? APPVER : '?') + '</small></div>';
    const x = el('button', '', '✕'); x.className = 'x';
    x.onclick = () => open(false);
    head.appendChild(x);
    bodyEl = el('div'); bodyEl.id = 'cheatBody';
    panel.appendChild(head); panel.appendChild(bodyEl); wrap.appendChild(panel);
    document.body.appendChild(wrap);
    wrap.addEventListener('pointerdown', ev => { if (ev.target === wrap) open(false); });
    panel.addEventListener('pointerdown', ev => ev.stopPropagation());

    /* перетаскивание по шапке (на телефоне — панель и так по центру) */
    let drag = null;
    head.addEventListener('pointerdown', ev => {
      if (ev.target === x) return;
      drag = { x: ev.clientX, y: ev.clientY, ox: panel.offsetLeft, oy: panel.offsetTop, t: panel.style.transform };
    });
    addEventListener('pointermove', ev => {
      if (!drag) return;
      panel.style.position = 'fixed';
      panel.style.left = (ev.clientX - drag.x) + 'px';
      panel.style.top = (ev.clientY - drag.y) + 'px';
      panel.style.transform = 'none';
      wrap.style.alignItems = 'flex-start';
      wrap.style.justifyContent = 'flex-start';
    });
    addEventListener('pointerup', () => { drag = null; });

    render();
  }

  function swRow(title, sub, key, onChange) {
    const row = el('div'); row.className = 'crow';
    row.appendChild(el('div', '', '<div class="t"><b>' + title + '</b>' + (sub ? '<i>' + sub + '</i>' : '') + '</div>'));
    const s = el('div');
    s.className = 'sw' + (C[key] ? ' on' : '');
    s.dataset.key = key;
    s.onclick = () => {
      C[key] = C[key] ? 0 : 1;
      s.classList.toggle('on', !!C[key]);
      save(); syncBtn();
      if (onChange) onChange(C[key]);
      hudRefresh();
    };
    row.appendChild(s);
    return row;
  }
  function btnRow(items) {
    const w = el('div'); w.className = 'btns';
    for (const it of items) {
      const b = el('button', '', it.t); b.className = 'cbtn' + (it.k ? ' ' + it.k : '');
      b.onclick = ev => { ev.preventDefault(); ev.stopPropagation(); try { it.f(); } catch (e) { toast('Ошибка: ' + e.message); } };
      w.appendChild(b);
    }
    return w;
  }
  function sect(title) { const s = el('div'); s.className = 'csect'; s.innerHTML = '<h4>' + title + '</h4>'; return s; }

  function render() {
    bodyEl.innerHTML = '';

    /* --- боевые читы --- */
    const s1 = sect('Бой и выживание');
    s1.appendChild(swRow('Бессмертие', 'HP, стамина и кровотечение всегда в норме', 'god', v => toast(v ? 'Бессмертие ВКЛ' : 'Бессмертие выкл')));
    s1.appendChild(swRow('Бесконечные патроны', 'Магазин не пустеет, запас 999', 'ammo'));
    s1.appendChild(swRow('Без отдачи', 'Ствол не уводит вверх после выстрела', 'noRecoil'));
    s1.appendChild(swRow('Скорострельность', 'Задержка между выстрелами 0.05 с', 'fastFire'));
    s1.appendChild(swRow('Ваншот', 'Твой урон по врагу ×500', 'oneShot'));
    s1.appendChild(btnRow([
      { t: '❤ Восстановить HP', f: healAll },
      { t: '🎒 Выдать предметы', f: giveItems },
      { t: '☠ Убить всех врагов', f: killAll, k: 'dang' }
    ]));
    bodyEl.appendChild(s1);

    /* --- движение --- */
    const s2 = sect('Движение');
    s2.appendChild(swRow('Полёт', 'Space — вверх, Shift — вниз (в бою)', 'fly'));
    s2.appendChild(swRow('Супер-прыжок', 'Прыжок в 2 раза выше обычного', 'highJump'));
    const sp = el('div'); sp.className = 'srow';
    sp.innerHTML = '<span style="width:104px">Скорость</span>';
    const rg = el('input'); rg.type = 'range'; rg.min = '1'; rg.max = '6'; rg.step = '0.5'; rg.value = C.speed;
    const vv = el('span', '', '×' + C.speed); vv.className = 'v';
    rg.oninput = () => { C.speed = parseFloat(rg.value); vv.textContent = '×' + C.speed; save(); hudRefresh(); };
    sp.appendChild(rg); sp.appendChild(vv);
    s2.appendChild(sp);
    s2.appendChild(el('div', '', '<div class="note">Зажать <span class="kbd">Space</span> в полёте — подъём, <span class="kbd">Shift</span> — спуск.</div>'));
    bodyEl.appendChild(s2);

    /* --- видимость --- */
    const s3 = sect('Видимость и отладка');
    s3.appendChild(swRow('Метки врагов (ESP)', 'Рамки, HP и подписи над всеми врагами', 'esp'));
    s3.appendChild(swRow('Отладочный HUD', 'FPS, HP, координаты, список активных читов', 'hud'));
    s3.appendChild(btnRow([{ t: '🗺 Открыть карту', f: showMap }]));
    bodyEl.appendChild(s3);

    /* --- экономика --- */
    const s4 = sect('Кредиты, скины, прокачка');
    const cr = el('div'); cr.className = 'srow';
    cr.innerHTML = '<span style="width:104px">Кредиты</span>';
    const num = el('input'); num.type = 'number'; num.min = '0'; num.step = '1000'; num.value = C.credits;
    num.onchange = () => { C.credits = Math.max(0, parseInt(num.value, 10) || 0); save(); };
    cr.appendChild(num);
    const addB = el('button', '', '+ Выдать'); addB.className = 'cbtn'; addB.style.flex = '0 0 auto'; addB.style.minWidth = '96px';
    addB.onclick = () => setCr((ECO.cr | 0) + C.credits);
    cr.appendChild(addB);
    s4.appendChild(cr);
    s4.appendChild(btnRow([
      { t: '+25 000 кр.', f: () => setCr((ECO.cr | 0) + 25000) },
      { t: '+100 000 кр.', f: () => setCr((ECO.cr | 0) + 100000) },
      { t: '💎 Открыть ВСЁ', f: unlockAll, k: 'warn' },
      { t: '⭐ VIP и бонусы', f: unlockExtras, k: 'warn' },
      { t: '0 кр. (обнулить)', f: () => setCr(0), k: 'dang' }
    ]));
    s4.appendChild(el('div', '', '<div class="note">Открытие скинов и VIP — только локально на этом устройстве, для проверки магазина и кейсов.</div>'));
    bodyEl.appendChild(s4);

    /* --- система --- */
    const s5 = sect('Система');
    s5.appendChild(btnRow([
      {
        t: '♻ Сбросить все читы', k: 'dang', f: () => {
          for (const k in C) if (typeof C[k] === 'number' || typeof C[k] === 'boolean') C[k] = (k === 'speed') ? 1 : (k === 'hud' ? 1 : (k === 'credits' ? 25000 : 0));
          save(); render(); toast('Все читы выключены');
        }
      },
      { t: '🗑 Стереть прогресс', k: 'dang', f: resetProgress },
      { t: '🔁 Перезапустить игру', f: () => location.reload() }
    ]));
    s5.appendChild(el('div', '', '<div class="note" style="margin-top:8px">Меню: кнопка <b>⚙ ЧИТЫ</b> справа снизу или клавиша <span class="kbd">`</span> (ё). Настройки читов сохраняются.</div>'));
    bodyEl.appendChild(s5);

    hudRefresh();
  }

  function resetProgress() {
    try {
      for (const k of Object.keys(localStorage)) {
        if (/^minifront4(S|P|R|Paid|Sold|St|Sn|Nm|Pown|Rt)?$/.test(k) || k === LSKEY) localStorage.removeItem(k);
      }
      toast('Прогресс и читы стёрты. Перезапуск…');
      setTimeout(() => location.reload(), 900);
    } catch (e) { toast('Ошибка: ' + e.message); }
  }

  function syncUI() {
    if (!bodyEl) return;
    bodyEl.querySelectorAll('.sw').forEach(s => s.classList.toggle('on', !!C[s.dataset.key]));
    const r = bodyEl.querySelector('input[type=range]');
    if (r) r.value = C.speed;
  }
  function syncBtn() {
    const b = document.getElementById('cheatBtn');
    if (!b) return;
    const any = ['god', 'ammo', 'noRecoil', 'fastFire', 'oneShot', 'highJump', 'fly', 'esp'].some(k => C[k]) || C.speed !== 1;
    b.classList.toggle('on', any);
    b.title = any ? 'Читы активны' : 'Меню читов (`)';
  }

  function open(v) {
    if (!wrap) buildUI();
    wrap.classList.toggle('show', !!v);
    if (v) { syncUI(); hudRefresh(); }
    try { if (typeof aInit === 'function') aInit(); } catch (e) {}
  }

  /* горячая клавиша ` */
  addEventListener('keydown', e => {
    if (e.code === 'Backquote' && !e.repeat) { e.preventDefault(); e.stopPropagation(); open(!wrap.classList.contains('show')); }
  }, true);

  /* ==========================================================================
     5) СТАРТ
     ========================================================================== */
  function boot() {
    try {
      initOverlays(); badge(); buildUI(); syncBtn();
      requestAnimationFrame(frame);
      toast('ЧИТ-СБОРКА · меню: кнопка ⚙ справа снизу или клавиша `', 4200);
    } catch (e) { console.warn('cheat boot', e); }
  }
  if (document.readyState === 'loading') addEventListener('DOMContentLoaded', boot);
  else boot();

  /* отладочный доступ (нужен автотесту и удобен для проверки руками из консоли) */
  win.MF_CHEATS = {
    C, setCr, unlockAll, unlockExtras, killAll, giveItems, healAll, open, save,
    state: () => ({ P, ECO, W, WP, EN, K, AMMO, started, paused, over }),
    probe: {
      step: dt => stepPlayer(dt),
      fire: () => fire(),
      jump: () => jump(),
      die: () => die(),
      dmg: (o, h, src) => dmg(o, h, src),
      tick: dt => tickCheats(dt),
      reload: () => reload(),
      heal: () => healAll(),
      items: () => giveItems()
    }
  };
})();
