/* Poke-Click — egg incubator & breeding */
(function () {
  'use strict';
  window.PC = window.PC || {};

  var MAX_EGGS = 4;
  var CLICK_WARM_MS = 1500;      // each click on an egg shaves this much off
  var BREED_MS = 240000;         // 4 minutes
  var BOSS_EGG_MS = 180000;

  // child speciesId -> parent speciesId (built from evolution data)
  var parentOf = null;
  function buildParents() {
    parentOf = {};
    var S = PC.DEX.SPECIES;
    for (var id in S) {
      var ev = S[id].evolve;
      if (!ev) continue;
      if (ev.branches) {
        for (var i = 0; i < ev.branches.length; i++) parentOf[ev.branches[i]] = S[id].id;
      } else if (ev.to) {
        parentOf[ev.to] = S[id].id;
      }
    }
  }
  function baseForm(speciesId) {
    if (!parentOf) buildParents();
    var id = speciesId, guard = 0;
    while (parentOf[id] !== undefined && guard++ < 6) id = parentOf[id];
    return id;
  }

  function rollFromPool(pool) {
    var total = 0, i;
    for (i = 0; i < pool.length; i++) total += pool[i][1];
    var r = Math.random() * total;
    for (i = 0; i < pool.length; i++) {
      r -= pool[i][1];
      if (r <= 0) return pool[i][0];
    }
    return pool[0][0];
  }

  function addEgg(egg) {
    var s = PC.State.s;
    if (s.eggs.length >= MAX_EGGS) return false;
    s.eggs.push(egg);
    PC.bus.emit('eggsChanged');
    return true;
  }

  // Buy an egg from the shop
  function buyEgg(typeId) {
    var s = PC.State.s;
    var type = PC.ITEMS.EGGS[typeId];
    if (!type) return false;
    if (s.eggs.length >= MAX_EGGS) {
      PC.bus.emit('toast', { text: 'Incubator is full!', kind: 'bad' });
      return false;
    }
    if (s.coins < type.cost) { PC.SFX.play('error'); return false; }
    s.coins -= type.cost;
    addEgg({
      label: type.name, icon: type.icon,
      speciesId: rollFromPool(type.pool),
      shiny: Math.random() < 1 / 64,
      iv: null,
      totalMs: type.time * 1000, remainMs: type.time * 1000
    });
    PC.SFX.play('buy');
    PC.State.save();
    return true;
  }

  // Boss egg drop — if the incubator is full, convert to coins
  function addRegionEgg(region) {
    var s = PC.State.s;
    var pool = region.pool.map(function (p) { return [baseForm(p[0]), p[1]]; });
    var egg = {
      label: region.name + ' Egg', icon: '🥚',
      speciesId: rollFromPool(pool),
      shiny: Math.random() < 1 / 64,
      iv: null,
      totalMs: BOSS_EGG_MS, remainMs: BOSS_EGG_MS
    };
    if (!addEgg(egg)) {
      s.coins += 200;
      PC.bus.emit('toast', { text: 'Incubator full — egg sold for 🪙200', kind: 'info' });
    }
  }

  function clickEgg(i) {
    var s = PC.State.s;
    var egg = s.eggs[i];
    if (!egg || egg.remainMs <= 0) return;
    egg.remainMs = Math.max(0, egg.remainMs - CLICK_WARM_MS);
    PC.SFX.play('click');
    if (egg.remainMs === 0) { // clicked all the way to hatching
      PC.bus.emit('toast', { text: 'An egg is ready to hatch! 🐣', kind: 'good' });
      PC.bus.emit('eggsChanged');
      PC.State.save();
    } else {
      PC.bus.emit('eggWarmed', { idx: i });
    }
  }

  function hatch(i) {
    var s = PC.State.s;
    var egg = s.eggs[i];
    if (!egg || egg.remainMs > 0) return null;
    s.eggs.splice(i, 1);
    var mon = PC.State.newMon(egg.speciesId, {
      level: 1,
      shiny: egg.shiny,
      iv: egg.iv || undefined
    });
    s.stats.hatched++;
    if (s.party.length < 3) s.party.push(mon.uid);
    PC.SFX.play('hatch');
    PC.State.save();
    PC.bus.emit('eggsChanged');
    return mon;
  }

  /* ---------------- breeding ---------------- */

  function breedTimeFor(a, b) {
    var ms = BREED_MS;
    var ha = PC.ITEMS.heldById(a.heldItem), hb = PC.ITEMS.heldById(b.heldItem);
    var best = 0;
    if (ha && ha.kind === 'breed') best = Math.max(best, ha.pct);
    if (hb && hb.kind === 'breed') best = Math.max(best, hb.pct);
    return Math.floor(ms * (1 - best));
  }

  function startBreed(uidA, uidB) {
    var s = PC.State.s;
    if (s.breeding) return { ok: false, msg: 'The daycare is busy!' };
    if (uidA === uidB) return { ok: false, msg: 'Pick two different Pokémon!' };
    var a = s.mons[uidA], b = s.mons[uidB];
    if (!a || !b) return { ok: false, msg: 'Pick two Pokémon!' };
    var ms = breedTimeFor(a, b);
    s.breeding = { a: uidA, b: uidB, totalMs: ms, remainMs: ms };
    PC.State.save();
    PC.bus.emit('eggsChanged');
    return { ok: true };
  }

  // When breeding completes, the egg still needs an incubator slot
  function collectBreed() {
    var s = PC.State.s;
    var br = s.breeding;
    if (!br || br.remainMs > 0) return false;
    if (s.eggs.length >= MAX_EGGS) {
      PC.bus.emit('toast', { text: 'Free an incubator slot first!', kind: 'bad' });
      return false;
    }
    var a = s.mons[br.a], b = s.mons[br.b];
    var pick = (Math.random() < 0.5 && a) ? a : (b || a);
    if (!pick) { s.breeding = null; return false; } // parents released mid-breed
    var iv = { hp: 0, atk: 0, spd: 0 };
    ['hp', 'atk', 'spd'].forEach(function (st) {
      var va = a ? a.iv[st] : 0, vb = b ? b.iv[st] : 0;
      iv[st] = Math.min(15, Math.max(va, vb) + (Math.random() < 0.5 ? 1 : 0));
    });
    addEgg({
      label: 'Bred Egg', icon: '🪺',
      speciesId: baseForm(pick.speciesId),
      shiny: Math.random() < 1 / 32,
      iv: iv,
      totalMs: 120000, remainMs: 120000
    });
    s.stats.bred++;
    s.breeding = null;
    PC.SFX.play('buy');
    PC.State.save();
    PC.bus.emit('eggsChanged');
    return true;
  }

  function tick(dt) {
    var s = PC.State.s;
    var changed = false;
    for (var i = 0; i < s.eggs.length; i++) {
      var egg = s.eggs[i];
      if (egg.remainMs > 0) {
        egg.remainMs = Math.max(0, egg.remainMs - dt);
        if (egg.remainMs === 0) { changed = true; PC.bus.emit('toast', { text: 'An egg is ready to hatch! 🐣', kind: 'good' }); }
      }
    }
    if (s.breeding && s.breeding.remainMs > 0) {
      s.breeding.remainMs = Math.max(0, s.breeding.remainMs - dt);
      if (s.breeding.remainMs === 0) {
        changed = true;
        PC.bus.emit('toast', { text: 'The daycare found an egg! 🪺', kind: 'good' });
      }
    }
    if (changed) PC.bus.emit('eggsChanged');
  }

  // Apply time that passed while the game was closed
  function applyOffline(elapsedMs) {
    if (elapsedMs <= 0) return;
    var s = PC.State.s;
    for (var i = 0; i < s.eggs.length; i++) {
      s.eggs[i].remainMs = Math.max(0, s.eggs[i].remainMs - elapsedMs);
    }
    if (s.breeding) s.breeding.remainMs = Math.max(0, s.breeding.remainMs - elapsedMs);
  }

  PC.Eggs = {
    MAX_EGGS: MAX_EGGS,
    buyEgg: buyEgg, addRegionEgg: addRegionEgg, clickEgg: clickEgg, hatch: hatch,
    startBreed: startBreed, collectBreed: collectBreed, breedTimeFor: breedTimeFor,
    baseForm: baseForm, tick: tick, applyOffline: applyOffline
  };
})();
