/* Poke-Click — game state, persistence and stat math */
(function () {
  'use strict';
  window.PC = window.PC || {};

  var SAVE_KEY = 'pokeclick.save.v1';
  var uidSeq = 1;

  function defaultState() {
    return {
      v: 1,
      coins: 50,
      candy: 0,
      balls: { poke: 5, great: 0, ultra: 0 },
      gear: {},                       // gearId -> level
      heldInv: {},                    // heldItemId -> count (unequipped)
      energy: 10, energyMax: 10, energyTs: Date.now(),
      stage: 1, bestStage: 1,
      party: [],                      // mon uids (max 3)
      mons: {},                       // uid -> mon
      eggs: [],                       // { egg, speciesId, shiny, iv, totalMs, remainMs }
      breeding: null,                 // { a, b, totalMs, remainMs }
      dex: {},                        // speciesId -> { seen, caught }
      stats: { clicks: 0, kills: 0, bossKills: 0, hatched: 0, bred: 0, caught: 0 },
      muted: false,
      lastSeen: Date.now()
    };
  }

  var s = defaultState();

  /* ---------- mons ---------- */
  function rint(n) { return Math.floor(Math.random() * n); }

  function newMon(speciesId, opts) {
    opts = opts || {};
    var uid = 'm' + (uidSeq++) + '_' + Date.now().toString(36) + rint(1e4).toString(36);
    var mon = {
      uid: uid,
      speciesId: speciesId,
      level: opts.level || 1,
      xp: 0,
      iv: opts.iv || { hp: rint(16), atk: rint(16), spd: rint(16) },
      tp: { hp: 0, atk: 0, spd: 0 },   // training points
      heldItem: null,
      shiny: !!opts.shiny
    };
    s.mons[uid] = mon;
    markDex(speciesId, true);
    return mon;
  }

  function species(mon) { return PC.DEX.SPECIES[mon.speciesId]; }

  function markDex(id, caught) {
    var d = s.dex[id] || (s.dex[id] = { seen: 0, caught: 0 });
    if (caught) d.caught++; else d.seen++;
  }
  function markSeen(id) {
    var d = s.dex[id] || (s.dex[id] = { seen: 0, caught: 0 });
    d.seen++;
  }

  /* ---------- gear helpers ---------- */
  function gearLvl(id) { return s.gear[id] || 0; }
  function gearMult(id) {
    var g = PC.ITEMS.gearById(id);
    return g ? 1 + gearLvl(id) * g.pct : 1;
  }

  /* ---------- stat math ---------- */
  function ivMult(iv) { return 1 + iv / 60; } // 0..15 -> up to +25%

  function maxHp(mon) {
    var sp = species(mon);
    var hp = sp.base.hp * (1 + 0.13 * (mon.level - 1)) * ivMult(mon.iv.hp);
    hp += mon.tp.hp * 8;
    if (sp.passive === 'thickfat') hp *= 1 + PC.DEX.PASSIVES.thickfat.pct;
    var held = PC.ITEMS.heldById(mon.heldItem);
    if (held && held.kind === 'hp') hp *= 1 + held.pct;
    hp *= gearMult('vest');
    if (mon.shiny) hp *= 1.1;
    return Math.max(1, Math.floor(hp));
  }

  function atkOf(mon) {
    var sp = species(mon);
    var atk = sp.base.atk * (1 + 0.11 * (mon.level - 1)) * ivMult(mon.iv.atk);
    atk += mon.tp.atk * 3.5;
    var held = PC.ITEMS.heldById(mon.heldItem);
    if (held && held.kind === 'atk') atk *= 1 + held.pct;
    atk *= gearMult('badge');
    if (mon.shiny) atk *= 1.1;
    return Math.max(1, Math.floor(atk));
  }

  function cooldownOf(mon) {
    var sp = species(mon);
    var red = Math.min(0.35, mon.tp.spd * 0.005 + mon.iv.spd * 0.003); // trained + iv speed
    var held = PC.ITEMS.heldById(mon.heldItem);
    if (held && held.kind === 'cd') red += held.pct;
    red += gearLvl('charm') * PC.ITEMS.gearById('charm').pct;
    red = Math.min(0.6, red);
    return Math.max(0.4, sp.base.cd * (1 - red));
  }

  function ultRateOf(mon) {
    var sp = species(mon), rate = 1;
    var p = PC.DEX.PASSIVES[sp.passive];
    if (p && p.kind === 'ultrate') rate += p.pct;
    var held = PC.ITEMS.heldById(mon.heldItem);
    if (held && held.kind === 'ult') rate += held.pct;
    rate *= gearMult('battery');
    return rate;
  }

  /* ---------- xp / leveling ---------- */
  var MAX_LEVEL = 100;
  function xpToNext(lvl) { return Math.floor(18 * Math.pow(lvl, 1.55)); }

  // Returns events: [{type:'level'|'evolve'|'branch', ...}]
  function addXp(mon, amount) {
    var events = [];
    if (mon.level >= MAX_LEVEL) return events;
    var held = PC.ITEMS.heldById(mon.heldItem);
    if (held && held.kind === 'xp') amount = Math.floor(amount * (1 + held.pct));
    mon.xp += amount;
    while (mon.level < MAX_LEVEL && mon.xp >= xpToNext(mon.level)) {
      mon.xp -= xpToNext(mon.level);
      mon.level++;
      events.push({ type: 'level', mon: mon, level: mon.level });
      var ev = checkEvolution(mon);
      if (ev) events.push(ev);
    }
    return events;
  }

  function checkEvolution(mon) {
    var sp = species(mon);
    if (!sp.evolve) return null;
    if (mon.level < sp.evolve.lvl) return null;
    var from = sp.name, to;
    if (sp.evolve.branches) {
      to = sp.evolve.branches[rint(sp.evolve.branches.length)];
    } else {
      to = sp.evolve.to;
    }
    mon.speciesId = to;
    markDex(to, true);
    return { type: 'evolve', mon: mon, from: from, to: PC.DEX.SPECIES[to].name };
  }

  /* ---------- energy ---------- */
  var ENERGY_REGEN_MS = 30000;
  function energyMax() { return 10 + gearLvl('whistle'); }
  function tickEnergy(now) {
    now = now || Date.now();
    var max = energyMax();
    if (s.energy >= max) { s.energyTs = now; return; }
    var elapsed = now - s.energyTs;
    var gained = Math.floor(elapsed / ENERGY_REGEN_MS);
    if (gained > 0) {
      s.energy = Math.min(max, s.energy + gained);
      s.energyTs = now - (elapsed % ENERGY_REGEN_MS);
    }
  }
  function spendEnergy(n) {
    if (s.energy < n) return false;
    if (s.energy >= energyMax()) s.energyTs = Date.now(); // start regen clock
    s.energy -= n;
    return true;
  }

  /* ---------- number formatting ---------- */
  var SUFFIX = ['', 'K', 'M', 'B', 'T', 'Qa', 'Qi'];
  function fmt(n) {
    n = Math.floor(n);
    if (n < 1000) return String(n);
    var t = 0;
    var x = n;
    while (x >= 1000 && t < SUFFIX.length - 1) { x /= 1000; t++; }
    return (x >= 100 ? Math.floor(x) : x.toFixed(1).replace(/\.0$/, '')) + SUFFIX[t];
  }

  /* ---------- persistence ---------- */
  function save() {
    try {
      s.lastSeen = Date.now();
      localStorage.setItem(SAVE_KEY, JSON.stringify(s));
    } catch (e) { /* storage may be unavailable; keep playing */ }
  }

  function load() {
    var raw = null;
    try { raw = localStorage.getItem(SAVE_KEY); } catch (e) { /* ignore */ }
    if (!raw) return false;
    try {
      var data = JSON.parse(raw);
      if (!data || data.v !== 1 || !data.mons) return false;
      var base = defaultState();
      for (var k in base) if (data[k] !== undefined) base[k] = data[k];
      // deep-merge nested objects so saves from older versions gain new keys
      var fresh = defaultState();
      ['balls', 'stats'].forEach(function (key) {
        var merged = {};
        for (var kk in fresh[key]) merged[kk] = fresh[key][kk];
        for (kk in base[key]) merged[kk] = base[key][kk];
        base[key] = merged;
      });
      s = base;
      // Restore uid sequence past any loaded uid
      var maxSeq = 0;
      for (var uid in s.mons) {
        var m = /^m(\d+)_/.exec(uid);
        if (m) maxSeq = Math.max(maxSeq, parseInt(m[1], 10));
      }
      uidSeq = maxSeq + 1;
      // Drop party entries whose mons vanished
      s.party = s.party.filter(function (u) { return !!s.mons[u]; });
      tickEnergy();
      return true;
    } catch (e) { return false; }
  }

  function reset() {
    try { localStorage.removeItem(SAVE_KEY); } catch (e) { /* ignore */ }
    s = defaultState(); // PC.State.s getter closes over this variable
  }

  PC.State = {
    get s() { return s; },
    SAVE_KEY: SAVE_KEY, MAX_LEVEL: MAX_LEVEL,
    defaultState: defaultState, newMon: newMon, species: species,
    markDex: markDex, markSeen: markSeen,
    gearLvl: gearLvl, gearMult: gearMult,
    maxHp: maxHp, atkOf: atkOf, cooldownOf: cooldownOf, ultRateOf: ultRateOf,
    xpToNext: xpToNext, addXp: addXp, checkEvolution: checkEvolution,
    energyMax: energyMax, tickEnergy: tickEnergy, spendEnergy: spendEnergy,
    fmt: fmt, save: save, load: load, reset: reset
  };
})();
