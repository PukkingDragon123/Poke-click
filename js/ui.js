/* Poke-Click — all rendering: 3DS top screen (battle) + bottom screen (touch UI) */
(function () {
  'use strict';
  window.PC = window.PC || {};
  var DEX, ST, ITEMS, TYPES, bus, Battle;

  var els = {};
  var fightCards = [];   // per party slot refs
  var enemyNodes = [];   // per enemy refs
  var allyNodes = [];    // back sprites on top screen
  var shopRefs = [];     // {el, cost:fn}
  var eggRefs = [];      // live time/bar elements for the eggs panel
  var breedRef = null;
  var activeTab = 'fight';
  var modalQueue = [];
  var modalOpen = false;
  var trainSel = null;
  var lastTapXY = null;
  var toastTimes = 0;

  /* ================= helpers ================= */

  function $(id) { return document.getElementById(id); }
  function h(tag, cls, html) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (html !== undefined) e.innerHTML = html;
    return e;
  }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function fmt(n) { return ST.fmt(n); }
  function mmss(ms) {
    var s = Math.ceil(ms / 1000);
    return Math.floor(s / 60) + ':' + ('0' + (s % 60)).slice(-2);
  }

  var placeholderCache = {};
  function placeholder(typeColor) {
    if (placeholderCache[typeColor]) return placeholderCache[typeColor];
    var c = document.createElement('canvas'); c.width = 32; c.height = 32;
    var x = c.getContext('2d');
    x.fillStyle = typeColor; x.beginPath(); x.arc(16, 16, 11, 0, 7); x.fill();
    x.fillStyle = '#fff'; x.fillRect(5, 14, 22, 4);
    x.fillStyle = '#222'; x.beginPath(); x.arc(16, 16, 4, 0, 7); x.fill();
    var url = c.toDataURL();
    placeholderCache[typeColor] = url;
    return url;
  }

  function spriteImg(speciesId, opts) {
    opts = opts || {};
    var sp = DEX.SPECIES[speciesId];
    var img = h('img', 'sprite' + (opts.cls ? ' ' + opts.cls : ''));
    img.alt = sp ? sp.name : '?';
    img.draggable = false;
    var urls = [DEX.spriteUrl(speciesId, opts), DEX.spriteFallbackUrl(speciesId, opts)];
    var t = 0, settled = false;
    var fallbackColor = sp ? TYPES.COLORS[sp.types[0]] : '#888';
    // if the CDN hangs (no error, no load), fall back after a few seconds
    var timer = setTimeout(function () {
      if (settled) return;
      settled = true;
      img.onerror = img.onload = null;
      img.src = placeholder(fallbackColor);
    }, 8000);
    img.onload = function () { settled = true; clearTimeout(timer); };
    img.onerror = function () {
      if (settled) return;
      t++;
      if (t < urls.length) { img.src = urls[t]; }
      else {
        settled = true; clearTimeout(timer);
        img.onerror = null; img.src = placeholder(fallbackColor);
      }
    };
    img.src = urls[0];
    return img;
  }

  function typeChips(types) {
    return types.map(function (t) {
      return '<span class="type-chip" style="background:' + TYPES.COLORS[t] + '">' + t.toUpperCase() + '</span>';
    }).join('');
  }

  function toast(text, kind) {
    var layer = $('toast-layer');
    if (!layer) return;
    while (layer.children.length >= 3) layer.removeChild(layer.firstChild);
    var t = h('div', 'toast ' + (kind || 'info'), text);
    layer.appendChild(t);
    setTimeout(function () { t.classList.add('out'); }, 2600);
    setTimeout(function () { if (t.parentNode) t.parentNode.removeChild(t); }, 3100);
  }

  /* ================= modals ================= */

  function openModal(builder) {
    if (modalOpen) { modalQueue.push(builder); return; }
    modalOpen = true;
    var layer = $('modal-layer');
    layer.innerHTML = '';
    var back = h('div', 'modal-back');
    var box = h('div', 'modal-box');
    back.appendChild(box);
    layer.appendChild(back);
    layer.classList.add('show');
    builder(box, closeModal);
  }
  function closeModal() {
    var layer = $('modal-layer');
    layer.classList.remove('show');
    layer.innerHTML = '';
    modalOpen = false;
    if (modalQueue.length) openModal(modalQueue.shift());
  }

  /* ================= top screen ================= */

  function renderTopScreen() {
    var B = Battle.B;
    var s = ST.s;
    var screen = $('top-screen');
    screen.className = 'bg-' + B.region.bg;
    $('stage-label').textContent = (B.boss ? '👑 ' : '') + 'STAGE ' + B.stage + ' · ' + B.region.name;
    $('stage-prev').disabled = s.stage <= 1;
    $('stage-next').disabled = s.stage >= s.bestStage;

    // enemies
    var area = $('enemy-area');
    area.innerHTML = '';
    enemyNodes = [];
    B.enemies.forEach(function (e, i) {
      var node = h('div', 'enemy' + (e.boss ? ' boss' : ''));
      var lvlTag = h('div', 'lvl-tag', (e.shiny ? '✦ ' : '') + esc(e.sp.name) + ' <b>Lv.' + e.level + '</b>');
      var bar = h('div', 'hp-bar'); var fill = h('div', 'hp-fill');
      bar.appendChild(fill);
      var status = h('div', 'status-icons');
      var img = spriteImg(e.speciesId, { shiny: e.shiny, cls: e.boss ? 'boss-sprite' : 'enemy-sprite' });
      var platform = h('div', 'platform');
      node.appendChild(lvlTag); node.appendChild(bar); node.appendChild(status);
      node.appendChild(img); node.appendChild(platform);
      node.addEventListener('pointerdown', function (ev) {
        lastTapXY = { x: ev.clientX, y: ev.clientY };
        Battle.tapEnemy(i);
        node.classList.remove('flinch'); void node.offsetWidth; node.classList.add('flinch');
      });
      area.appendChild(node);
      enemyNodes.push({ root: node, fill: fill, status: status, img: img });
    });

    // allies (back sprites)
    var ally = $('ally-area');
    ally.innerHTML = '';
    allyNodes = [];
    B.slots.forEach(function (slot) {
      var mon = s.mons[slot.uid];
      var node = h('div', 'ally');
      if (mon) node.appendChild(spriteImg(mon.speciesId, { back: true, shiny: mon.shiny, cls: 'ally-sprite' }));
      ally.appendChild(node); // keep node even for released mons so indexes stay aligned
      allyNodes.push({ root: node });
    });

    if (B.boss) bossBanner(B.enemies[0].sp.name);
  }

  function bossBanner(name) {
    var b = $('top-banner');
    b.innerHTML = '<div class="boss-banner">⚠ BOSS BATTLE ⚠<span>' + esc(name) + '</span></div>';
    setTimeout(function () { b.innerHTML = ''; }, 2200);
  }

  // Convert viewport coords to top-screen local coords, honoring the #scaler transform
  function screenPos(clientX, clientY) {
    var scr = $('top-screen');
    var sr = scr.getBoundingClientRect();
    var k = scr.offsetWidth ? sr.width / scr.offsetWidth : 1;
    return { x: (clientX - sr.left) / k, y: (clientY - sr.top) / k };
  }

  function floatAt(x, y, text, cls) {
    var fx = $('fx-layer');
    var node = h('div', 'float-text ' + (cls || ''), text);
    node.style.left = x + 'px';
    node.style.top = y + 'px';
    fx.appendChild(node);
    setTimeout(function () { if (node.parentNode) node.parentNode.removeChild(node); }, 1100);
  }

  function floatOverEnemy(idx, text, cls) {
    var n = enemyNodes[idx];
    if (!n) return;
    var r = n.root.getBoundingClientRect();
    var p = screenPos(r.left + r.width / 2, r.top + r.height * 0.35);
    floatAt(p.x + (Math.random() * 40 - 20), p.y + (Math.random() * 16 - 8), text, cls);
  }

  function floatOverAlly(slotIdx, text, cls) {
    var n = allyNodes[slotIdx];
    if (!n) return;
    var r = n.root.getBoundingClientRect();
    var p = screenPos(r.left + r.width / 2, r.top);
    floatAt(p.x, p.y, text, cls);
  }

  function shakeScreen() {
    var scr = $('top-screen');
    scr.classList.remove('shake'); void scr.offsetWidth; scr.classList.add('shake');
  }

  /* ================= fight panel ================= */

  function renderFightPanel() {
    var s = ST.s;
    var B = Battle.B;
    var panel = $('panel-fight');
    panel.innerHTML = '';
    fightCards = [];
    if (!B || !B.slots.length) {
      panel.appendChild(h('div', 'empty-hint',
        s.party.length ? 'Get ready…' :
        '🫥 No Pokémon in your party!<br>You can still <b>tap enemies</b> to fight — win a battle to catch a Pokémon, or manage your TEAM.'));
      return;
    }
    var row = h('div', 'fight-row');
    B.slots.forEach(function (slot, i) {
      var mon = s.mons[slot.uid];
      if (!mon) { fightCards.push(null); return; } // released after the battle ended
      var sp = ST.species(mon);
      var card = h('div', 'fight-card');
      card.style.setProperty('--type-color', TYPES.COLORS[sp.types[0]]);

      var head = h('div', 'fc-head');
      head.appendChild(spriteImg(mon.speciesId, { shiny: mon.shiny, cls: 'fc-sprite' }));
      head.appendChild(h('div', 'fc-name', (mon.shiny ? '✦' : '') + esc(sp.name) + '<span class="fc-lvl">Lv.' + mon.level + '</span>'));
      var pinfo = DEX.PASSIVES[sp.passive];
      var pBtn = h('button', 'fc-passive', 'ℹ');
      pBtn.title = pinfo.name + ': ' + pinfo.desc;
      pBtn.addEventListener('click', function () { toast('<b>' + pinfo.name + '</b> — ' + pinfo.desc, 'info'); });
      head.appendChild(pBtn);
      card.appendChild(head);

      var hpBar = h('div', 'fc-hp'); var hpFill = h('div', 'fc-hp-fill');
      var shieldFill = h('div', 'fc-shield-fill');
      hpBar.appendChild(hpFill); hpBar.appendChild(shieldFill);
      var hpText = h('div', 'fc-hp-text');
      card.appendChild(hpBar); card.appendChild(hpText);

      var atkBtn = h('button', 'atk-btn', '<span class="cd-overlay"></span><span class="atk-label">ATTACK</span><span class="cd-text"></span>');
      atkBtn.addEventListener('pointerdown', function () {
        if (Battle.attack(i)) {
          atkBtn.classList.remove('pressed'); void atkBtn.offsetWidth; atkBtn.classList.add('pressed');
        }
      });
      var ultInfo = DEX.ULTS[sp.ult];
      var ultBtn = h('button', 'ult-btn', '<span class="ult-fill"></span><span class="ult-label">★ ' + esc(ultInfo.name) + '</span>');
      ultBtn.title = ultInfo.desc;
      ultBtn.addEventListener('pointerdown', function () { Battle.useUlt(i); });
      card.appendChild(atkBtn);
      card.appendChild(ultBtn);

      row.appendChild(card);
      fightCards.push({
        root: card, hpFill: hpFill, shieldFill: shieldFill, hpText: hpText,
        atkBtn: atkBtn, cdOverlay: atkBtn.querySelector('.cd-overlay'),
        cdText: atkBtn.querySelector('.cd-text'),
        ultBtn: ultBtn, ultFill: ultBtn.querySelector('.ult-fill'),
        ultLabel: ultBtn.querySelector('.ult-label')
      });
    });
    panel.appendChild(row);
    var tip = h('div', 'fight-tip', 'Tap enemies on the top screen for bonus damage · keys 1-3 attack, Q/W/E ult');
    panel.appendChild(tip);
  }

  /* ================= team panel ================= */

  function monMini(mon, onClick) {
    var sp = DEX.SPECIES[mon.speciesId];
    var cell = h('div', 'mon-cell');
    cell.style.setProperty('--type-color', TYPES.COLORS[sp.types[0]]);
    cell.appendChild(spriteImg(mon.speciesId, { shiny: mon.shiny, cls: 'mini-sprite' }));
    cell.appendChild(h('div', 'mon-cell-name', (mon.shiny ? '✦' : '') + esc(sp.name)));
    cell.appendChild(h('div', 'mon-cell-lvl', 'Lv.' + mon.level));
    if (mon.heldItem) {
      var it = ITEMS.heldById(mon.heldItem);
      cell.appendChild(h('div', 'mon-cell-item', it ? it.icon : '❔'));
    }
    cell.addEventListener('click', onClick);
    return cell;
  }

  function renderTeamPanel() {
    var s = ST.s;
    var panel = $('panel-team');
    panel.innerHTML = '';
    panel.appendChild(h('div', 'panel-title', '⚔ PARTY <span class="sub">(' + s.party.length + '/3 — these battle for you)</span>'));
    var party = h('div', 'party-row');
    for (var i = 0; i < 3; i++) {
      if (s.party[i]) {
        var mon = s.mons[s.party[i]];
        party.appendChild(monMini(mon, monDetailOpener(mon.uid)));
      } else {
        party.appendChild(h('div', 'mon-cell empty', '<div class="empty-slot">+</div>'));
      }
    }
    panel.appendChild(party);

    panel.appendChild(h('div', 'panel-title', '📦 BOX'));
    var grid = h('div', 'mon-grid');
    var boxed = Object.keys(s.mons)
      .filter(function (u) { return s.party.indexOf(u) === -1; })
      .map(function (u) { return s.mons[u]; })
      .sort(function (a, b) { return b.level - a.level; });
    if (!boxed.length) grid.appendChild(h('div', 'empty-hint', 'Your Box is empty. Catch, hatch and breed more Pokémon!'));
    boxed.forEach(function (m) { grid.appendChild(monMini(m, monDetailOpener(m.uid))); });
    panel.appendChild(grid);
  }

  function monDetailOpener(uid) { return function () { openMonDetail(uid); }; }

  function openMonDetail(uid) {
    var s = ST.s;
    var mon = s.mons[uid];
    if (!mon) return;
    openModal(function (box, close) {
      buildMonDetail(box, close, uid);
    });
  }

  function buildMonDetail(box, close, uid) {
    var s = ST.s;
    var mon = s.mons[uid];
    if (!mon) { close(); return; }
    var sp = ST.species(mon);
    var pinfo = DEX.PASSIVES[sp.passive];
    var uinfo = DEX.ULTS[sp.ult];
    var rar = DEX.RARITY[sp.rarity];
    var inParty = s.party.indexOf(uid) !== -1;
    var xpNeed = ST.xpToNext(mon.level);
    var candyCost = 1 + Math.floor(mon.level / 15);
    var maxed = mon.level >= ST.MAX_LEVEL;

    box.innerHTML = '';
    box.className = 'modal-box mon-detail';
    var head = h('div', 'md-head');
    head.appendChild(spriteImg(mon.speciesId, { shiny: mon.shiny, cls: 'md-sprite' }));
    head.appendChild(h('div', 'md-title',
      '<div class="md-name">' + (mon.shiny ? '<span class="shiny-star">✦</span> ' : '') + esc(sp.name) + ' <span class="md-lvl">Lv.' + mon.level + '</span></div>' +
      '<div>' + typeChips(sp.types) + ' <span class="rarity-chip" style="color:' + rar.color + '">' + rar.name + '</span></div>'
    ));
    box.appendChild(head);

    box.appendChild(h('div', 'md-xp',
      '<div class="xp-bar"><div class="xp-fill" style="width:' + (maxed ? 100 : Math.min(100, mon.xp / xpNeed * 100)) + '%"></div></div>' +
      '<div class="xp-text">' + (maxed ? 'MAX LEVEL' : 'XP ' + fmt(mon.xp) + ' / ' + fmt(xpNeed)) + '</div>'
    ));

    box.appendChild(h('div', 'md-stats',
      '<div>❤️ HP <b>' + fmt(ST.maxHp(mon)) + '</b></div>' +
      '<div>⚔️ ATK <b>' + fmt(ST.atkOf(mon)) + '</b></div>' +
      '<div>⏱️ CD <b>' + ST.cooldownOf(mon).toFixed(2) + 's</b></div>' +
      '<div class="md-ivs">IV ' + mon.iv.hp + '/' + mon.iv.atk + '/' + mon.iv.spd +
      ' · TP ' + mon.tp.hp + '/' + mon.tp.atk + '/' + mon.tp.spd + '</div>'
    ));

    box.appendChild(h('div', 'md-moves',
      '<div class="md-move"><b>' + pinfo.name + '</b> <span class="tag">PASSIVE</span><br>' + pinfo.desc + '</div>' +
      '<div class="md-move"><b>★ ' + uinfo.name + '</b> <span class="tag">ULTIMATE</span><br>' + uinfo.desc + '</div>' +
      (sp.evolve ? '<div class="md-evolve">Evolves at Lv.' + sp.evolve.lvl + '</div>' : '')
    ));

    // held item
    var heldRow = h('div', 'md-held');
    var cur = ITEMS.heldById(mon.heldItem);
    heldRow.appendChild(h('span', '', 'Held: <b>' + (cur ? cur.icon + ' ' + cur.name : 'none') + '</b>'));
    var changeBtn = h('button', 'small-btn', 'Change');
    changeBtn.addEventListener('click', function () {
      var list = h('div', 'held-list');
      var opts = Object.keys(s.heldInv).filter(function (id) { return s.heldInv[id] > 0; });
      if (cur) {
        var offBtn = h('button', 'small-btn', 'Remove ' + cur.icon);
        offBtn.addEventListener('click', function () {
          s.heldInv[mon.heldItem] = (s.heldInv[mon.heldItem] || 0) + 1;
          mon.heldItem = null; ST.save();
          buildMonDetail(box, close, uid);
        });
        list.appendChild(offBtn);
      }
      if (!opts.length && !cur) list.appendChild(h('span', 'sub', ' No items — buy some in the SHOP!'));
      opts.forEach(function (id) {
        var it = ITEMS.heldById(id);
        var b = h('button', 'small-btn', it.icon + ' ' + it.name + ' ×' + s.heldInv[id]);
        b.title = it.desc;
        b.addEventListener('click', function () {
          if (mon.heldItem) s.heldInv[mon.heldItem] = (s.heldInv[mon.heldItem] || 0) + 1;
          s.heldInv[id]--;
          mon.heldItem = id; ST.save();
          buildMonDetail(box, close, uid);
        });
        list.appendChild(b);
      });
      heldRow.appendChild(list);
      changeBtn.disabled = true;
    });
    heldRow.appendChild(changeBtn);
    box.appendChild(heldRow);

    // actions
    var actions = h('div', 'md-actions');

    var partyBtn = h('button', 'chunky-btn', inParty ? 'REMOVE FROM PARTY' : 'ADD TO PARTY');
    partyBtn.addEventListener('click', function () {
      if (inParty) {
        if (s.party.length === 1) { toast('You need at least one party Pokémon!', 'bad'); return; }
        s.party.splice(s.party.indexOf(uid), 1);
      } else {
        if (s.party.length >= 3) { toast('Party is full (3 max) — remove someone first.', 'bad'); return; }
        s.party.push(uid);
      }
      ST.save();
      afterPartyChange();
      buildMonDetail(box, close, uid);
    });
    actions.appendChild(partyBtn);

    var candyBtn = h('button', 'chunky-btn candy', maxed ? 'MAX LEVEL' : '🍬 LEVEL UP (' + candyCost + ')');
    candyBtn.disabled = maxed || s.candy < candyCost;
    candyBtn.addEventListener('click', function () {
      if (maxed || s.candy < candyCost) return;
      s.candy -= candyCost;
      var evs = ST.addXp(mon, ST.xpToNext(mon.level) - mon.xp);
      ST.save();
      handleLevelEvents(evs);
      PC.SFX.play('levelup');
      buildMonDetail(box, close, uid);
    });
    actions.appendChild(candyBtn);

    var relCandy = DEX.RARITY[sp.rarity].candy + Math.floor(mon.level / 5);
    var relBtn = h('button', 'chunky-btn danger', 'RELEASE (+' + relCandy + '🍬)');
    relBtn.addEventListener('click', function () {
      if (Object.keys(s.mons).length <= 1) { toast('You can\'t release your last Pokémon!', 'bad'); return; }
      if (inParty && s.party.length === 1) { toast('That\'s your only party member!', 'bad'); return; }
      if (!relBtn.dataset.confirm) {
        relBtn.dataset.confirm = '1';
        relBtn.textContent = 'REALLY RELEASE?';
        return;
      }
      var pi = s.party.indexOf(uid);
      if (pi !== -1) s.party.splice(pi, 1);
      if (s.breeding && (s.breeding.a === uid || s.breeding.b === uid)) {
        s.breeding = null;
        toast('The daycare pair broke up…', 'info');
      }
      delete s.mons[uid];
      s.candy += relCandy;
      ST.save();
      afterPartyChange();
      toast('Bye bye, ' + sp.name + '! +' + relCandy + ' 🍬', 'info');
      close();
      if (activeTab === 'team') renderTeamPanel();
    });
    actions.appendChild(relBtn);

    var closeBtn = h('button', 'chunky-btn', 'CLOSE');
    closeBtn.addEventListener('click', function () {
      close();
      if (activeTab === 'team') renderTeamPanel();
    });
    actions.appendChild(closeBtn);
    box.appendChild(actions);
  }

  function afterPartyChange() {
    var B = Battle.B;
    if (B && !B.over) {
      Battle.retryStage();
      toast('Team changed — battle restarted!', 'info');
    } else {
      renderFightPanel();
    }
  }

  /* ================= train panel ================= */

  function renderTrainPanel() {
    var s = ST.s;
    var panel = $('panel-train');
    panel.innerHTML = '';
    panel.appendChild(h('div', 'panel-title', '🏋️ TRAINING <span id="energy-pips" class="sub"></span>'));

    var all = Object.keys(s.mons).map(function (u) { return s.mons[u]; })
      .sort(function (a, b) { return b.level - a.level; });
    if (!all.length) {
      panel.appendChild(h('div', 'empty-hint', 'No Pokémon to train yet — win a battle and catch one!'));
      return;
    }
    if (!trainSel || !s.mons[trainSel]) trainSel = s.party[0] || all[0].uid;

    var strip = h('div', 'train-strip');
    all.forEach(function (m) {
      var cell = monMini(m, function () {
        if (PC.Train.active) { toast('Finish the current drill first!', 'bad'); return; }
        trainSel = m.uid; renderTrainPanel();
      });
      if (m.uid === trainSel) cell.classList.add('selected');
      strip.appendChild(cell);
    });
    panel.appendChild(strip);

    var games = h('div', 'train-games');
    Object.keys(PC.Train.GAMES).forEach(function (gid) {
      var g = PC.Train.GAMES[gid];
      var card = h('div', 'train-card');
      card.appendChild(h('div', 'tc-title', g.icon + ' ' + g.name));
      card.appendChild(h('div', 'tc-desc', g.desc));
      var btn = h('button', 'chunky-btn go', 'TRAIN (1⚡)');
      btn.addEventListener('click', function () {
        if (PC.Train.active) return;
        PC.Train.start(gid, trainSel);
      });
      card.appendChild(btn);
      games.appendChild(card);
    });
    panel.appendChild(games);
    panel.appendChild(h('div', 'train-arena hidden'));
    panel.lastChild.id = 'train-arena';
  }

  /* ================= shop panel ================= */

  function shopSection(panel, title) {
    panel.appendChild(h('div', 'panel-title', title));
    var grid = h('div', 'shop-grid');
    panel.appendChild(grid);
    return grid;
  }

  function shopItem(grid, icon, name, desc, costText, canBuy, onBuy) {
    var card = h('div', 'shop-card');
    card.appendChild(h('div', 'sc-icon', icon));
    card.appendChild(h('div', 'sc-name', name));
    card.appendChild(h('div', 'sc-desc', desc));
    var btn = h('button', 'small-btn buy', costText);
    btn.addEventListener('click', function () { onBuy(); renderShopPanel(); });
    card.appendChild(btn);
    grid.appendChild(card);
    shopRefs.push({ btn: btn, canBuy: canBuy });
    return card;
  }

  function renderShopPanel() {
    var s = ST.s;
    var panel = $('panel-shop');
    panel.innerHTML = '';
    shopRefs = [];
    panel.appendChild(h('div', 'panel-title', '🛒 SHOP <span class="sub">— 🪙 <b id="shop-coins">' + fmt(s.coins) + '</b></span>'));

    var balls = shopSection(panel, '⭕ POKÉ BALLS <span class="sub">(you own: ' +
      ['poke', 'great', 'ultra'].map(function (b) { return ITEMS.BALLS[b].icon + '×' + (s.balls[b] || 0); }).join(' ') + ')</span>');
    Object.keys(ITEMS.BALLS).forEach(function (bid) {
      var b = ITEMS.BALLS[bid];
      shopItem(balls, b.icon, b.name, b.desc, '🪙' + fmt(b.cost),
        function () { return s.coins >= b.cost; },
        function () {
          if (s.coins < b.cost) { PC.SFX.play('error'); return; }
          s.coins -= b.cost; s.balls[bid] = (s.balls[bid] || 0) + 1;
          PC.SFX.play('buy'); ST.save();
        });
    });

    var gear = shopSection(panel, '🧰 TRAINER GEAR');
    ITEMS.GEAR.forEach(function (g) {
      var lvl = ST.gearLvl(g.id);
      var maxed = lvl >= g.max;
      var cost = ITEMS.gearCost(g, lvl);
      shopItem(gear, g.icon, g.name + ' <span class="sub">Lv.' + lvl + '/' + g.max + '</span>', g.desc,
        maxed ? 'MAX' : '🪙' + fmt(cost),
        function () { return !maxed && s.coins >= cost; },
        function () {
          if (maxed || s.coins < cost) { PC.SFX.play('error'); return; }
          s.coins -= cost; s.gear[g.id] = lvl + 1;
          PC.SFX.play('buy'); ST.save();
        });
    });

    var held = shopSection(panel, '🎒 HELD ITEMS <span class="sub">(equip via TEAM → Pokémon)</span>');
    ITEMS.HELD.forEach(function (it) {
      var owned = s.heldInv[it.id] || 0;
      shopItem(held, it.icon, it.name + (owned ? ' <span class="sub">×' + owned + '</span>' : ''), it.desc, '🪙' + fmt(it.cost),
        function () { return s.coins >= it.cost; },
        function () {
          if (s.coins < it.cost) { PC.SFX.play('error'); return; }
          s.coins -= it.cost; s.heldInv[it.id] = owned + 1;
          PC.SFX.play('buy'); ST.save();
        });
    });

    var eggs = shopSection(panel, '🥚 EGGS <span class="sub">(hatch in the EGGS tab)</span>');
    Object.keys(ITEMS.EGGS).forEach(function (eid) {
      var e = ITEMS.EGGS[eid];
      shopItem(eggs, e.icon, e.name, 'Hatches in ' + mmss(e.time * 1000) + ' — click to warm it up!', '🪙' + fmt(e.cost),
        function () { return s.coins >= e.cost && s.eggs.length < PC.Eggs.MAX_EGGS; },
        function () { PC.Eggs.buyEgg(eid); });
    });
  }

  /* ================= eggs panel ================= */

  function renderEggsPanel() {
    var s = ST.s;
    var panel = $('panel-eggs');
    panel.innerHTML = '';
    eggRefs = [];
    breedRef = null;
    panel.appendChild(h('div', 'panel-title', '🥚 INCUBATOR <span class="sub">(' + s.eggs.length + '/' + PC.Eggs.MAX_EGGS + ' — click eggs to warm them!)</span>'));

    var row = h('div', 'egg-row');
    if (!s.eggs.length) row.appendChild(h('div', 'empty-hint', 'No eggs yet — buy one in the SHOP, beat a boss, or breed below!'));
    s.eggs.forEach(function (egg, i) {
      var cell = h('div', 'egg-cell');
      var ready = egg.remainMs <= 0;
      var eggBtn = h('button', 'egg-btn' + (ready ? ' ready' : ''), '<span class="egg-icon">' + (ready ? '🐣' : egg.icon) + '</span>');
      eggBtn.addEventListener('pointerdown', function () {
        if (egg.remainMs > 0) {
          PC.Eggs.clickEgg(i);
          eggBtn.classList.remove('wobble'); void eggBtn.offsetWidth; eggBtn.classList.add('wobble');
        } else {
          var mon = PC.Eggs.hatch(i);
          if (mon) hatchModal(mon);
        }
      });
      cell.appendChild(eggBtn);
      cell.appendChild(h('div', 'egg-label', esc(egg.label)));
      var timeEl = h('div', 'egg-time' + (ready ? ' ready' : ''), ready ? 'HATCH ME!' : mmss(egg.remainMs));
      cell.appendChild(timeEl);
      var barW = Math.max(0, Math.min(100, 100 - egg.remainMs / egg.totalMs * 100));
      var bar = h('div', 'egg-bar', '<div class="egg-bar-fill" style="width:' + barW + '%"></div>');
      cell.appendChild(bar);
      row.appendChild(cell);
      eggRefs.push({ egg: egg, timeEl: timeEl, barFill: bar.firstChild });
    });
    panel.appendChild(row);

    // breeding
    panel.appendChild(h('div', 'panel-title', '💞 DAYCARE <span class="sub">(breed two Pokémon → egg with inherited IVs)</span>'));
    var br = s.breeding;
    var day = h('div', 'daycare');
    if (br) {
      var a = s.mons[br.a], b = s.mons[br.b];
      var namA = a ? DEX.SPECIES[a.speciesId].name : '???';
      var namB = b ? DEX.SPECIES[b.speciesId].name : '???';
      day.appendChild(h('div', 'daycare-pair', esc(namA) + ' 💕 ' + esc(namB)));
      if (br.remainMs > 0) {
        var brTime = h('div', 'egg-time', 'Egg in ' + mmss(br.remainMs));
        var brBar = h('div', 'egg-bar', '<div class="egg-bar-fill" style="width:' + (100 - br.remainMs / br.totalMs * 100) + '%"></div>');
        day.appendChild(brTime);
        day.appendChild(brBar);
        breedRef = { br: br, timeEl: brTime, barFill: brBar.firstChild };
      } else {
        var collectBtn = h('button', 'chunky-btn go', '🪺 COLLECT EGG');
        collectBtn.addEventListener('click', function () {
          if (PC.Eggs.collectBreed()) renderEggsPanel();
        });
        day.appendChild(collectBtn);
      }
    } else {
      var mons = Object.keys(s.mons);
      if (mons.length < 2) {
        day.appendChild(h('div', 'empty-hint', 'You need at least two Pokémon to breed.'));
      } else {
        var selA = h('select', 'breed-select'), selB = h('select', 'breed-select');
        [selA, selB].forEach(function (sel, si) {
          sel.appendChild(h('option', '', '— pick #' + (si + 1) + ' —'));
          mons.forEach(function (u) {
            var m = s.mons[u];
            var o = h('option', '', (m.shiny ? '✦' : '') + DEX.SPECIES[m.speciesId].name + ' Lv.' + m.level);
            o.value = u;
            sel.appendChild(o);
          });
        });
        var breedBtn = h('button', 'chunky-btn go', '💞 BREED');
        breedBtn.addEventListener('click', function () {
          var r = PC.Eggs.startBreed(selA.value, selB.value);
          if (!r.ok) { toast(r.msg, 'bad'); PC.SFX.play('error'); return; }
          PC.SFX.play('buy');
          renderEggsPanel();
        });
        day.appendChild(selA); day.appendChild(selB); day.appendChild(breedBtn);
        day.appendChild(h('div', 'sub daycare-tip', 'Tip: a parent holding a 🛎️ Soothe Bell breeds 40% faster. Shiny odds are boosted!'));
      }
    }
    panel.appendChild(day);
  }

  function hatchModal(mon) {
    var sp = DEX.SPECIES[mon.speciesId];
    openModal(function (box, close) {
      box.className = 'modal-box reveal-box';
      box.innerHTML = '<div class="reveal-title">🐣 Oh?</div>';
      var stage = h('div', 'reveal-stage');
      stage.appendChild(spriteImg(mon.speciesId, { shiny: mon.shiny, cls: 'reveal-sprite' }));
      box.appendChild(stage);
      box.appendChild(h('div', 'reveal-name',
        (mon.shiny ? '<span class="shiny-star">✦ SHINY ✦</span><br>' : '') + esc(sp.name) + ' hatched!' +
        '<div class="sub">IV ' + mon.iv.hp + '/' + mon.iv.atk + '/' + mon.iv.spd + '</div>'));
      var ok = h('button', 'chunky-btn', 'AWESOME!');
      ok.addEventListener('click', function () { close(); if (activeTab === 'eggs') renderEggsPanel(); });
      box.appendChild(ok);
    });
  }

  /* ================= dex panel ================= */

  function renderDexPanel() {
    var s = ST.s;
    var panel = $('panel-dex');
    panel.innerHTML = '';
    var caught = 0;
    DEX.ALL_IDS.forEach(function (id) { if (s.dex[id] && s.dex[id].caught) caught++; });
    panel.appendChild(h('div', 'panel-title', '📘 POKÉDEX <span class="sub">' + caught + ' / ' + DEX.ALL_IDS.length + ' caught</span>'));
    var grid = h('div', 'dex-grid');
    DEX.ALL_IDS.forEach(function (id) {
      var sp = DEX.SPECIES[id];
      var d = s.dex[id];
      var cell = h('div', 'dex-cell');
      if (d && d.caught) {
        cell.appendChild(spriteImg(id, { cls: 'mini-sprite' }));
        cell.classList.add('caught');
      } else if (d && d.seen) {
        var img = spriteImg(id, { cls: 'mini-sprite silhouette' });
        cell.appendChild(img);
      } else {
        cell.appendChild(h('div', 'dex-unknown', '?'));
      }
      cell.appendChild(h('div', 'dex-num', '#' + id));
      cell.title = (d && (d.caught || d.seen)) ? sp.name : '???';
      cell.addEventListener('click', function () {
        if (!d || (!d.caught && !d.seen)) { toast('Not discovered yet…', 'info'); return; }
        var rar = DEX.RARITY[sp.rarity];
        toast('<b>' + sp.name + '</b> ' + typeChips(sp.types) +
          ' <span style="color:' + rar.color + '">' + rar.name + '</span>' +
          (d.caught ? ' · caught ×' + d.caught : ' · seen only'), 'info');
      });
      grid.appendChild(cell);
    });
    panel.appendChild(grid);

    var st = s.stats;
    panel.appendChild(h('div', 'dex-stats',
      '⚔ Kills: ' + fmt(st.kills) + ' · 👑 Bosses: ' + fmt(st.bossKills) +
      ' · 🎯 Caught: ' + fmt(st.caught) + ' · 🐣 Hatched: ' + fmt(st.hatched) +
      ' · 💞 Bred: ' + fmt(st.bred) + ' · 👆 Clicks: ' + fmt(st.clicks)));
  }

  /* ================= catch modal ================= */

  function openCatchModal(defeated) {
    var s = ST.s;
    var candidates = defeated.filter(function (d) { return !d.gone; });
    if (!candidates.length) { Battle.nextStage(); return; }
    openModal(function (box, close) {
      var selected = -1;
      var caughtOne = false;
      var throwing = false;
      box.className = 'modal-box catch-box';
      box.appendChild(h('div', 'reveal-title', '🎉 VICTORY! Catch one?'));
      var grid = h('div', 'catch-grid');
      var cards = [];
      defeated.forEach(function (d, i) {
        if (d.gone) return;
        var sp = DEX.SPECIES[d.speciesId];
        var rar = DEX.RARITY[sp.rarity];
        var card = h('div', 'catch-card');
        card.appendChild(spriteImg(d.speciesId, { shiny: d.shiny, cls: 'mini-sprite' }));
        card.appendChild(h('div', 'mon-cell-name', (d.shiny ? '✦' : '') + esc(sp.name) + ' Lv.' + d.level));
        card.appendChild(h('div', 'rarity-chip', '<span style="color:' + rar.color + '">' + rar.name + '</span>'));
        card.addEventListener('click', function () {
          if (caughtOne || throwing) return;
          selected = i;
          cards.forEach(function (c) { c.el.classList.remove('selected'); });
          card.classList.add('selected');
          renderBalls();
        });
        grid.appendChild(card);
        cards.push({ el: card, idx: i });
      });
      box.appendChild(grid);

      var ballRow = h('div', 'ball-row');
      var result = h('div', 'catch-result');
      box.appendChild(ballRow);
      box.appendChild(result);

      function renderBalls() {
        ballRow.innerHTML = '';
        if (selected < 0) { ballRow.appendChild(h('div', 'sub', 'Pick a Pokémon above, then throw a ball!')); return; }
        var d = defeated[selected];
        var sp = DEX.SPECIES[d.speciesId];
        Object.keys(ITEMS.BALLS).forEach(function (bid) {
          var ball = ITEMS.BALLS[bid];
          var have = s.balls[bid] || 0;
          var rate = Math.round((DEX.RARITY[sp.rarity].catchRate[bid] || 0) * 100);
          var b = h('button', 'small-btn ball-btn', ball.icon + ' ' + ball.name + ' ×' + have + ' <span class="sub">(' + rate + '%)</span>');
          b.disabled = have < 1 || caughtOne;
          b.addEventListener('click', function () { throwBall(bid); });
          ballRow.appendChild(b);
        });
        if (!s.balls.poke && !s.balls.great && !s.balls.ultra) {
          ballRow.appendChild(h('div', 'sub', 'No balls! Buy more in the SHOP.'));
        }
      }

      function throwBall(bid) {
        if (selected < 0 || caughtOne || throwing) return;
        throwing = true;
        var idx = selected; // lock the throw to the mon shown when the ball left the hand
        var d = defeated[idx];
        result.innerHTML = '<span class="ball-anim">' + ITEMS.BALLS[bid].icon + '</span>';
        ballRow.querySelectorAll('button').forEach(function (b) { b.disabled = true; });
        skipBtn.disabled = true;
        PC.SFX.play('ball');
        var shakes = 0;
        var iv = setInterval(function () {
          shakes++;
          PC.SFX.play('shake', shakes);
          if (shakes >= 3) {
            clearInterval(iv);
            throwing = false;
            skipBtn.disabled = false;
            var r = Battle.attemptCatch(defeated, idx, bid);
            if (r && r.result === 'caught') {
              caughtOne = true;
              PC.SFX.play('catch');
              var sp = DEX.SPECIES[d.speciesId];
              result.innerHTML = '<div class="catch-good">GOTCHA! ' + (d.shiny ? '✦ ' : '') + esc(sp.name) + ' was caught!' +
                (s.party.indexOf(r.mon.uid) !== -1 ? ' <span class="sub">(joined your party)</span>' : ' <span class="sub">(sent to Box)</span>') + '</div>';
              ballRow.innerHTML = '';
              skipBtn.textContent = 'CONTINUE ▶';
            } else if (r === 'fled') {
              PC.SFX.play('flee');
              result.innerHTML = '<div class="catch-bad">Oh no! It fled!</div>';
              cards.forEach(function (c) { if (c.idx === idx) c.el.classList.add('gone'); });
              if (selected === idx) selected = -1;
              renderBalls();
            } else if (r === 'broke') {
              PC.SFX.play('flee');
              result.innerHTML = '<div class="catch-bad">It broke free! Try again?</div>';
              renderBalls();
            } else {
              result.innerHTML = '<div class="catch-bad">No balls of that kind!</div>';
              renderBalls();
            }
          }
        }, 350);
      }

      var skipBtn = h('button', 'chunky-btn', 'SKIP ▶');
      skipBtn.addEventListener('click', function () {
        close();
        Battle.nextStage();
      });
      box.appendChild(skipBtn);
      renderBalls();
    });
  }

  /* ================= other modals ================= */

  function starterModal() {
    var starters = [1, 4, 7, 495, 498, 501];
    openModal(function (box, close) {
      box.className = 'modal-box starter-box';
      box.appendChild(h('div', 'reveal-title', '👋 Welcome, Trainer!'));
      box.appendChild(h('div', 'sub center', 'Choose your first partner:'));
      var grid = h('div', 'catch-grid starters');
      starters.forEach(function (id) {
        var sp = DEX.SPECIES[id];
        var card = h('div', 'catch-card');
        card.appendChild(spriteImg(id, { cls: 'mini-sprite' }));
        card.appendChild(h('div', 'mon-cell-name', sp.name));
        card.appendChild(h('div', '', typeChips(sp.types)));
        card.addEventListener('click', function () {
          var mon = ST.newMon(id, { level: 5 });
          ST.s.party.push(mon.uid);
          ST.save();
          PC.SFX.play('catch');
          close();
          toast('<b>' + sp.name + '</b> joined you! Tap ATTACK to fight!', 'good');
          Battle.startStage(1);
        });
        grid.appendChild(card);
      });
      box.appendChild(grid);
    });
  }

  function wipeModal(stage) {
    openModal(function (box, close) {
      box.className = 'modal-box wipe-box';
      box.appendChild(h('div', 'reveal-title', '💀 Your team was defeated!'));
      box.appendChild(h('div', 'sub center', 'They\'ll be fully healed for the rematch.<br>Tip: train up, buy gear, or farm earlier stages with ◀.'));
      var retry = h('button', 'chunky-btn go', '🔁 RETRY STAGE ' + stage);
      retry.addEventListener('click', function () { close(); Battle.retryStage(); });
      box.appendChild(retry);
      if (stage > 1) {
        var back = h('button', 'chunky-btn', '◀ FARM STAGE ' + (stage - 1));
        back.addEventListener('click', function () { close(); Battle.prevStage(); });
        box.appendChild(back);
      }
    });
  }

  function evolutionModal(ev) {
    openModal(function (box, close) {
      box.className = 'modal-box reveal-box evolve-box';
      box.appendChild(h('div', 'reveal-title', '✨ What?!'));
      var stage = h('div', 'reveal-stage evolving');
      stage.appendChild(spriteImg(ev.mon.speciesId, { shiny: ev.mon.shiny, cls: 'reveal-sprite' }));
      box.appendChild(stage);
      box.appendChild(h('div', 'reveal-name', esc(ev.from) + ' evolved into<br><b>' + esc(ev.to) + '</b>!'));
      PC.SFX.play('evolve');
      var ok = h('button', 'chunky-btn', 'WHOA!');
      ok.addEventListener('click', function () {
        close();
        if (Battle.B && !Battle.B.over) renderFightPanel();
        renderTopScreenSafe();
      });
      box.appendChild(ok);
    });
  }

  function renderTopScreenSafe() { if (Battle.B) renderTopScreen(); }

  function settingsModal() {
    openModal(function (box, close) {
      var s = ST.s;
      box.className = 'modal-box';
      box.appendChild(h('div', 'reveal-title', '⚙ Settings'));
      var mute = h('button', 'chunky-btn', s.muted ? '🔇 SOUND: OFF' : '🔊 SOUND: ON');
      mute.addEventListener('click', function () {
        s.muted = !s.muted; ST.save();
        mute.textContent = s.muted ? '🔇 SOUND: OFF' : '🔊 SOUND: ON';
      });
      box.appendChild(mute);
      var reset = h('button', 'chunky-btn danger', '🗑 RESET SAVE');
      reset.addEventListener('click', function () {
        if (!reset.dataset.confirm) { reset.dataset.confirm = '1'; reset.textContent = '⚠ REALLY DELETE EVERYTHING?'; return; }
        ST.reset();
        location.reload();
      });
      box.appendChild(reset);
      box.appendChild(h('div', 'sub center', 'Poke-Click — a fan-made clicker.<br>Pokémon © Nintendo/Game Freak. Sprites via PokeAPI.'));
      var ok = h('button', 'chunky-btn', 'CLOSE');
      ok.addEventListener('click', close);
      box.appendChild(ok);
    });
  }

  /* ================= level events ================= */

  var levelToastAt = 0;
  function handleLevelEvents(events) {
    if (!events || !events.length) return;
    var now = Date.now();
    events.forEach(function (ev) {
      if (ev.type === 'level') {
        if (now - levelToastAt > 800) {
          levelToastAt = now;
          var sp = DEX.SPECIES[ev.mon.speciesId];
          toast('⬆ ' + sp.name + ' grew to Lv.' + ev.level + '!', 'good');
          PC.SFX.play('levelup');
        }
      } else if (ev.type === 'evolve') {
        evolutionModal(ev);
      }
    });
  }

  /* ================= per-frame updates ================= */

  function frame() {
    var s = ST.s;
    var B = Battle.B;
    $('hud-coins').textContent = '🪙 ' + fmt(s.coins);
    $('hud-candy').textContent = '🍬 ' + fmt(s.candy);

    if (B) {
      // fight cards
      for (var i = 0; i < fightCards.length; i++) {
        var c = fightCards[i], slot = B.slots[i];
        if (!c || !slot) continue;
        var hpPct = Math.max(0, slot.hp / slot.maxHp * 100);
        c.hpFill.style.width = hpPct + '%';
        c.hpFill.className = 'fc-hp-fill' + (hpPct < 25 ? ' low' : hpPct < 55 ? ' mid' : '');
        c.shieldFill.style.width = Math.min(100, slot.shield / slot.maxHp * 100) + '%';
        c.hpText.textContent = fmt(Math.ceil(slot.hp)) + (slot.shield > 0 ? ' +🛡' + fmt(Math.ceil(slot.shield)) : '') + ' / ' + fmt(slot.maxHp);
        var cdPct = slot.cdMax > 0 ? slot.cd / slot.cdMax : 0;
        c.cdOverlay.style.height = (cdPct * 100) + '%';
        c.cdText.textContent = slot.cd > 0 ? slot.cd.toFixed(1) : '';
        c.atkBtn.disabled = !slot.alive || slot.cd > 0 || B.over;
        c.atkBtn.classList.toggle('ready', slot.alive && slot.cd <= 0 && !B.over);
        c.atkBtn.classList.toggle('frenzy', slot.frenzy > 0);
        c.ultFill.style.width = slot.ult + '%';
        var ultReady = slot.alive && slot.ult >= 100 && !B.over;
        c.ultBtn.disabled = !ultReady;
        c.ultBtn.classList.toggle('ready', ultReady);
        c.root.classList.toggle('dead', !slot.alive);
      }
      // enemies
      for (i = 0; i < enemyNodes.length; i++) {
        var n = enemyNodes[i], e = B.enemies[i];
        if (!e) continue;
        n.fill.style.width = Math.max(0, e.hp / e.maxHp * 100) + '%';
        n.root.classList.toggle('dead', !e.alive);
        n.root.classList.toggle('targeted', B.target === i && e.alive);
        var icons = '';
        if (e.burn) icons += '🔥';
        if (e.para > 0) icons += '⚡';
        if (n.status.textContent !== icons) n.status.textContent = icons;
      }
      // allies
      for (i = 0; i < allyNodes.length; i++) {
        var slot2 = B.slots[i];
        if (slot2) allyNodes[i].root.classList.toggle('dead', !slot2.alive);
      }
    }

    // shop affordability
    if (activeTab === 'shop') {
      for (i = 0; i < shopRefs.length; i++) {
        var r = shopRefs[i];
        var ok = r.canBuy();
        if (r.btn.disabled === ok) r.btn.disabled = !ok;
      }
      var sc = $('shop-coins');
      if (sc) sc.textContent = fmt(s.coins);
    }

    // train energy
    if (activeTab === 'train') {
      var pips = $('energy-pips');
      if (pips) {
        var max = ST.energyMax();
        var txt = '⚡' + s.energy + '/' + max;
        if (s.energy < max) {
          var next = 30000 - (Date.now() - s.energyTs);
          txt += ' (next in ' + mmss(Math.max(0, next)) + ')';
        }
        if (pips.textContent !== txt) pips.textContent = txt;
      }
    }

    // eggs timers — update in place so breed dropdowns aren't wiped mid-choice
    if (activeTab === 'eggs') {
      for (i = 0; i < eggRefs.length; i++) {
        var er = eggRefs[i];
        if (er.egg.remainMs > 0) {
          var tt = mmss(er.egg.remainMs);
          if (er.timeEl.textContent !== tt) er.timeEl.textContent = tt;
          er.barFill.style.width = Math.max(0, Math.min(100, 100 - er.egg.remainMs / er.egg.totalMs * 100)) + '%';
        }
      }
      if (breedRef && breedRef.br.remainMs > 0) {
        var bt = 'Egg in ' + mmss(breedRef.br.remainMs);
        if (breedRef.timeEl.textContent !== bt) breedRef.timeEl.textContent = bt;
        breedRef.barFill.style.width = (100 - breedRef.br.remainMs / breedRef.br.totalMs * 100) + '%';
      }
    }

    // eggs tab badge
    var ready = 0;
    for (i = 0; i < s.eggs.length; i++) if (s.eggs[i].remainMs <= 0) ready++;
    if (s.breeding && s.breeding.remainMs <= 0) ready++;
    var badge = $('eggs-badge');
    if (badge) {
      badge.textContent = ready || '';
      badge.classList.toggle('show', ready > 0);
    }
  }

  /* ================= tabs & init ================= */

  function switchTab(name) {
    if (PC.Train.active) PC.Train.cancel(); // any tab render would strand a running mini-game
    activeTab = name;
    document.querySelectorAll('#tabs button').forEach(function (b) {
      b.classList.toggle('active', b.dataset.tab === name);
    });
    document.querySelectorAll('.panel').forEach(function (p) {
      p.classList.toggle('active', p.id === 'panel-' + name);
    });
    if (name === 'fight') renderFightPanel();
    if (name === 'team') renderTeamPanel();
    if (name === 'train') renderTrainPanel();
    if (name === 'shop') renderShopPanel();
    if (name === 'eggs') renderEggsPanel();
    if (name === 'dex') renderDexPanel();
    PC.SFX.play('click');
  }

  function bindEvents() {
    bus.on('battleStart', function () { renderTopScreen(); if (activeTab === 'fight') renderFightPanel(); });
    bus.on('dmg', function (m) {
      var cls = m.source === 'burn' ? 'burn' : m.source === 'tap' || m.source === 'auto' ? 'tap' :
        m.crit ? 'crit' : m.eff > 1 ? 'super' : m.eff < 1 ? 'weak' : '';
      var txt = (m.crit ? '💥' : '') + fmt(m.amount) + (m.eff > 1 ? '!' : '');
      if (m.source === 'tap' && lastTapXY) {
        var p = screenPos(lastTapXY.x, lastTapXY.y);
        floatAt(p.x + (Math.random() * 20 - 10), p.y - 10, txt, 'tap');
      } else {
        floatOverEnemy(m.enemyIdx, txt, cls);
      }
      var n = enemyNodes[m.enemyIdx];
      if (n && m.source !== 'tap') { n.root.classList.remove('flinch'); void n.root.offsetWidth; n.root.classList.add('flinch'); }
    });
    bus.on('heal', function (m) {
      var B = Battle.B;
      if (!B) return;
      var idx = B.slots.indexOf(m.slot);
      if (idx >= 0) floatOverAlly(idx, '+' + fmt(m.amount), 'heal');
    });
    bus.on('enemyDown', function (m) {
      floatOverEnemy(m.idx, '+🪙' + fmt(m.coins), 'coin');
      handleLevelEvents(m.levelEvents);
    });
    bus.on('stageWin', function (m) {
      setTimeout(function () { openCatchModal(m.defeated); }, 500);
    });
    bus.on('wipe', function (m) {
      setTimeout(function () { wipeModal(m.stage); }, 400);
    });
    bus.on('playerHit', function (m) {
      floatOverAlly(m.slotIdx, '-' + fmt(m.amount), 'hurt');
      var c = fightCards[m.slotIdx];
      if (c) { c.root.classList.remove('hit'); void c.root.offsetWidth; c.root.classList.add('hit'); }
    });
    bus.on('playerDown', function (m) {
      floatOverAlly(m.slotIdx, 'FAINTED', 'hurt');
    });
    bus.on('dodged', function (m) { floatOverAlly(m.slotIdx, m.illusion ? 'ILLUSION!' : 'MISS!', 'miss'); });
    bus.on('sash', function (m) { floatOverAlly(m.slotIdx, 'HUNG ON!', 'sash'); });
    bus.on('attacked', function (m) {
      var n = allyNodes[m.slotIdx];
      if (n) { n.root.classList.remove('lunge'); void n.root.offsetWidth; n.root.classList.add('lunge'); }
    });
    bus.on('ultCast', function (m) {
      shakeScreen();
      var flash = h('div', 'ult-flash');
      $('top-screen').appendChild(flash);
      setTimeout(function () { if (flash.parentNode) flash.parentNode.removeChild(flash); }, 500);
      var b = $('top-banner');
      b.innerHTML = '<div class="ult-banner">★ ' + esc(m.monName) + ' — ' + esc(m.ult.name) + '!</div>';
      setTimeout(function () { if (b.firstChild && b.firstChild.className === 'ult-banner') b.innerHTML = ''; }, 1400);
    });
    bus.on('ultReady', function () { PC.SFX.play('coin'); });
    bus.on('toast', function (m) { toast(m.text, m.kind); });
    bus.on('levelEvents', function (m) { handleLevelEvents(m.events); });
    bus.on('eggsChanged', function () { if (activeTab === 'eggs') renderEggsPanel(); });
    bus.on('trainDone', function () { renderTrainPanel(); });

    // tabs
    document.querySelectorAll('#tabs button').forEach(function (b) {
      b.addEventListener('click', function () { switchTab(b.dataset.tab); });
    });

    // hud (stage switching is blocked while a modal — e.g. the catch screen — is open)
    $('stage-prev').addEventListener('click', function () { if (!modalOpen) Battle.prevStage(); });
    $('stage-next').addEventListener('click', function () { if (!modalOpen) Battle.nextStage(); });
    $('settings-btn').addEventListener('click', settingsModal);

    // keyboard
    document.addEventListener('keydown', function (ev) {
      if (modalOpen) return;
      var k = ev.key.toLowerCase();
      if (k === '1') Battle.attack(0);
      if (k === '2') Battle.attack(1);
      if (k === '3') Battle.attack(2);
      if (k === 'q') Battle.useUlt(0);
      if (k === 'w') Battle.useUlt(1);
      if (k === 'e') Battle.useUlt(2);
    });
  }

  function init() {
    DEX = PC.DEX; ST = PC.State; ITEMS = PC.ITEMS; TYPES = PC.TYPES; bus = PC.bus; Battle = PC.Battle;
    bindEvents();
    switchTab('fight');
  }

  PC.UI = {
    init: init, frame: frame, toast: toast, starterModal: starterModal,
    switchTab: switchTab, handleLevelEvents: handleLevelEvents,
    get modalOpen() { return modalOpen; }
  };
})();
