/* Poke-Click — battle engine: click attacks, cooldowns, ults, passives, bosses */
(function () {
  'use strict';
  window.PC = window.PC || {};
  var DEX, ST, ITEMS, TYPES, bus;

  var B = null; // current battle runtime

  function init() {
    DEX = PC.DEX; ST = PC.State; ITEMS = PC.ITEMS; TYPES = PC.TYPES; bus = PC.bus;
  }

  function rand() { return Math.random(); }
  function rint(n) { return Math.floor(Math.random() * n); }

  /* ---------------- battle construction ---------------- */

  function makeEnemy(speciesId, level, isBoss) {
    var sp = DEX.speciesAtLevel(speciesId, level);
    var stage = B.stage;
    var hp = Math.floor(sp.base.hp * 0.95 * Math.pow(1.13, stage - 1) * (isBoss ? 8 : 1));
    var atk = (3 + sp.base.atk * 0.28) * Math.pow(1.078, stage - 1) * (isBoss ? 1.9 : 1);
    var cd = isBoss ? 3.6 : (2.8 + rand() * 1.4);
    ST.markSeen(sp.id);
    return {
      speciesId: sp.id, sp: sp, level: level, boss: isBoss,
      hp: hp, maxHp: hp, atk: atk,
      atkCd: cd, atkTimer: cd * (0.7 + rand() * 0.6), // small grace period
      burn: null, para: 0, alive: true,
      shiny: rand() < 1 / 128
    };
  }

  function makeSlot(uid) {
    var mon = ST.s.mons[uid];
    var hp = ST.maxHp(mon);
    var sp = ST.species(mon);
    var shield = 0;
    if (sp.passive === 'torrent') shield = Math.floor(hp * DEX.PASSIVES.torrent.pct);
    return {
      uid: uid, hp: hp, maxHp: hp, shield: shield,
      cd: 0, cdMax: ST.cooldownOf(mon),
      ult: 0, alive: true,
      attacksMade: 0, rampStacks: 0, moxieStacks: 0, metroStacks: 0,
      sashUsed: false, firstHitUsed: false, frenzy: 0
    };
  }

  function startStage(stage) {
    var s = ST.s;
    s.stage = stage;
    var isBoss = stage % 5 === 0;
    B = {
      stage: stage, boss: isBoss,
      region: DEX.regionForStage(stage),
      enemies: [], target: 0,
      slots: s.party.map(makeSlot),
      teamBuff: null,
      over: false, won: false,
      autoAcc: 0, elapsed: 0,
      defeated: []
    };
    if (isBoss) {
      var bossId = DEX.bossSpeciesFor(stage);
      B.enemies.push(makeEnemy(bossId, stage + 2, true));
      PC.SFX.play('boss');
    } else {
      var n = Math.min(3, 1 + rint(2) + (stage >= 8 ? 1 : 0));
      for (var i = 0; i < n; i++) {
        B.enemies.push(makeEnemy(DEX.wildSpeciesFor(stage), stage + rint(2), false));
      }
    }
    bus.emit('battleStart', B);
  }

  /* ---------------- damage helpers ---------------- */

  function slotMon(slot) { return ST.s.mons[slot.uid]; }

  function ignoresResist(sp) {
    var p = DEX.PASSIVES[sp.passive];
    return p && (p.kind === 'nores' || p.kind === 'noresCrit' || p.kind === 'noresBurn');
  }

  function anyEnemyBurning() {
    for (var i = 0; i < B.enemies.length; i++)
      if (B.enemies[i].alive && B.enemies[i].burn) return true;
    return false;
  }

  // Outgoing damage multiplier chain for a party mon
  function damageOf(slot, attackType, opts) {
    opts = opts || {};
    var mon = slotMon(slot), sp = ST.species(mon);
    var p = DEX.PASSIVES[sp.passive];
    var held = ITEMS.heldById(mon.heldItem);
    var enemy = opts.target;
    var dmg = ST.atkOf(mon) * (opts.mult || 1);

    var eff = TYPES.effMult(attackType, enemy.sp.types);
    if (eff < 1 && ignoresResist(sp)) eff = 1;
    dmg *= eff;

    if (p) {
      if (p.kind === 'guts' && slot.hp < slot.maxHp * 0.5) dmg *= 1 + p.pct;
      if (p.kind === 'burnboost' && anyEnemyBurning()) dmg *= 1 + p.pct;
      if (p.kind === 'ramp') dmg *= 1 + Math.min(p.cap, slot.rampStacks * p.pct);
      if (p.kind === 'moxie') dmg *= 1 + Math.min(p.cap, slot.moxieStacks * p.pct);
      if (p.kind === 'hustle') dmg *= 1 + p.pct;
      if (p.kind === 'nthhit' && opts.basic && slot.attacksMade % p.n === 0) dmg *= p.mult;
    }
    if (held && held.kind === 'ramp') dmg *= 1 + Math.min(held.cap, slot.metroStacks * held.pct);
    if (B.teamBuff) dmg *= 1 + B.teamBuff.pct;

    // crits
    var critChance = opts.critBonus || 0;
    if (p && (p.kind === 'crit' || p.kind === 'noresCrit')) critChance += p.chance;
    if (held && held.kind === 'crit') critChance += held.chance;
    var crit = rand() < critChance;
    if (crit) dmg *= 2;

    dmg *= 0.9 + rand() * 0.2; // variance
    return { amount: Math.max(1, Math.floor(dmg)), crit: crit, eff: eff };
  }

  function healSlot(slot, amount) {
    if (!slot.alive || amount <= 0) return;
    var before = slot.hp;
    slot.hp = Math.min(slot.maxHp, slot.hp + amount);
    if (slot.hp > before) bus.emit('heal', { slot: slot, amount: Math.floor(slot.hp - before) });
  }

  function applyBurn(enemy, attackerAtk, pct, dur, stronger) {
    var dps = attackerAtk * pct * (stronger ? 1.5 : 1);
    if (enemy.burn && enemy.burn.dps > dps) { enemy.burn.remain = Math.max(enemy.burn.remain, dur); return; }
    enemy.burn = { dps: dps, remain: dur, acc: 0 };
  }

  function hitEnemy(idx, amount, meta) {
    var e = B.enemies[idx];
    if (!e || !e.alive) return 0;
    var dealt = Math.min(e.hp, amount);
    e.hp -= amount;
    meta = meta || {};
    meta.enemyIdx = idx; meta.amount = amount;
    bus.emit('dmg', meta);
    if (e.hp <= 0) {
      e.hp = 0; e.alive = false;
      onEnemyDown(idx, meta.slot);
    }
    return dealt;
  }

  function onEnemyDown(idx, killerSlot) {
    var e = B.enemies[idx];
    var s = ST.s;
    s.stats.kills++;
    if (e.boss) s.stats.bossKills++;
    B.defeated.push({ speciesId: e.speciesId, level: e.level, shiny: e.shiny, boss: e.boss });

    // coins
    var coins = (5 + B.stage * 2) * Math.pow(1.095, B.stage - 1) * (e.boss ? 10 : 1);
    coins *= ST.gearMult('amulet');
    var splash = false, hustleCoins = 0;
    for (var i = 0; i < B.slots.length; i++) {
      if (!B.slots[i].alive) continue;
      var psp = ST.species(slotMon(B.slots[i]));
      if (psp.passive === 'splash') splash = true;
    }
    if (splash) coins *= 1 + DEX.PASSIVES.splash.pct;
    if (killerSlot) {
      var ksp = ST.species(slotMon(killerSlot));
      var kp = DEX.PASSIVES[ksp.passive];
      if (kp && kp.kind === 'hustle') hustleCoins = kp.coins;
    }
    coins = Math.floor(coins * (1 + hustleCoins));
    s.coins += coins;

    // xp for the team (+ benched Exp. Share holders)
    var xp = Math.floor(e.level * 9 * (e.boss ? 6 : 1));
    var events = [];
    for (i = 0; i < B.slots.length; i++) {
      if (B.slots[i].alive) events = events.concat(ST.addXp(slotMon(B.slots[i]), xp));
    }
    for (var uid in s.mons) {
      if (s.party.indexOf(uid) !== -1) continue;
      var benched = s.mons[uid];
      var held = ITEMS.heldById(benched.heldItem);
      if (held && held.kind === 'expshare') events = events.concat(ST.addXp(benched, Math.floor(xp / 2)));
    }

    // candy
    if (e.boss) s.candy += DEX.RARITY[e.sp.rarity].candy;
    else if (rand() < 0.06) s.candy += 1;

    // boss egg drop
    if (e.boss && rand() < 0.4) {
      PC.Eggs.addRegionEgg(B.region);
      bus.emit('toast', { text: 'The boss dropped an Egg! 🥚', kind: 'good' });
    }

    // killer passives
    if (killerSlot && killerSlot.alive) {
      var sp2 = ST.species(slotMon(killerSlot));
      var p2 = DEX.PASSIVES[sp2.passive];
      if (p2) {
        if (p2.kind === 'killcdr') killerSlot.cd *= 1 - p2.pct;
        if (p2.kind === 'moxie') killerSlot.moxieStacks++;
        if (p2.kind === 'soulkill') {
          healSlot(killerSlot, Math.floor(killerSlot.maxHp * p2.pct));
          gainUlt(killerSlot, p2.charge);
        }
      }
    }

    bus.emit('enemyDown', { idx: idx, coins: coins, xp: xp, levelEvents: events });
    PC.SFX.play('faint');

    // retarget
    if (B.target === idx) {
      for (i = 0; i < B.enemies.length; i++) {
        if (B.enemies[i].alive) { B.target = i; break; }
      }
    }
    checkWin();
  }

  function checkWin() {
    if (B.over) return;
    for (var i = 0; i < B.enemies.length; i++) if (B.enemies[i].alive) return;
    B.over = true; B.won = true;
    var s = ST.s;
    if (B.stage === s.bestStage) s.bestStage = B.stage + 1;
    PC.SFX.play('win');
    ST.save();
    bus.emit('stageWin', { stage: B.stage, defeated: B.defeated.slice() });
  }

  function gainUlt(slot, amount) {
    if (!slot.alive) return;
    var before = slot.ult;
    slot.ult = Math.min(100, slot.ult + amount * ST.ultRateOf(slotMon(slot)));
    if (before < 100 && slot.ult >= 100) bus.emit('ultReady', { slot: slot });
  }

  /* ---------------- player actions ---------------- */

  function aliveTarget() {
    var e = B.enemies[B.target];
    if (e && e.alive) return B.target;
    for (var i = 0; i < B.enemies.length; i++) if (B.enemies[i].alive) { B.target = i; return i; }
    return -1;
  }

  // Click a party slot's ATTACK button
  function attack(slotIdx) {
    if (!B || B.over) return false;
    var slot = B.slots[slotIdx];
    if (!slot || !slot.alive || slot.cd > 0) return false;
    var ti = aliveTarget();
    if (ti < 0) return false;

    var mon = slotMon(slot), sp = ST.species(mon);
    var enemy = B.enemies[ti];
    slot.attacksMade++; // count this attack first so "every Nth hit" lands on the Nth
    var p = DEX.PASSIVES[sp.passive];
    var held = ITEMS.heldById(mon.heldItem);
    var r = damageOf(slot, sp.types[0], { target: enemy, basic: true });
    if (p && p.kind === 'ramp') slot.rampStacks++;
    if (held && held.kind === 'ramp') slot.metroStacks++;

    // riders before the hit lands (burn/para can apply even on the killing blow)
    if (p) {
      if (p.kind === 'burn' && rand() < p.chance) applyBurn(enemy, ST.atkOf(mon), p.pct, p.dur);
      if (p.kind === 'noresBurn' && rand() < p.chance) applyBurn(enemy, ST.atkOf(mon), p.pct, p.dur);
      if (p.kind === 'paralyze' && rand() < p.chance) { enemy.para = Math.max(enemy.para, p.dur); bus.emit('status', { enemyIdx: ti, status: 'para' }); }
    }
    if (sp.passive === 'swarmheart') applyBurn(enemy, ST.atkOf(mon), 0.2, 3000, true);

    // lifesteal
    var lifesteal = 0;
    if (p && p.kind === 'lifesteal') lifesteal += p.pct;
    if (held && held.kind === 'lifesteal') lifesteal += held.pct;

    // start the cooldown BEFORE the hit lands, so on-kill effects (Motor Drive) can refund it
    gainUlt(slot, 16);
    slot.cdMax = ST.cooldownOf(mon);
    slot.cd = slot.frenzy > 0 ? 0.08 : slot.cdMax;

    var dealt = hitEnemy(ti, r.amount, { slot: slot, slotIdx: slotIdx, crit: r.crit, eff: r.eff, source: 'attack' });
    if (lifesteal > 0) healSlot(slot, Math.floor(dealt * lifesteal));

    PC.SFX.play(r.crit ? 'crit' : (r.eff > 1 ? 'super' : (r.eff < 1 ? 'weak' : 'hit')));
    bus.emit('attacked', { slotIdx: slotIdx });
    return true;
  }

  // Click the ULT button
  function useUlt(slotIdx) {
    if (!B || B.over) return false;
    var slot = B.slots[slotIdx];
    if (!slot || !slot.alive || slot.ult < 100) return false;
    var mon = slotMon(slot), sp = ST.species(mon);
    var ult = DEX.ULTS[sp.ult];
    if (!ult) return false;
    var ti = aliveTarget();
    if (ti < 0) return false;

    slot.ult = 0;
    PC.SFX.play('ult');
    bus.emit('ultCast', { slotIdx: slotIdx, ult: ult, monName: sp.name });

    var i, e, r, dealt;
    var atk = ST.atkOf(mon);

    function ultHit(idx, mult, opts) {
      opts = opts || {};
      var en = B.enemies[idx];
      if (!en || !en.alive) return 0;
      var rr = damageOf(slot, ult.type, { target: en, mult: mult, critBonus: ult.crit || 0 });
      var extra = 0;
      if (opts.execPct) extra = Math.floor(en.hp * opts.execPct);
      var total = rr.amount + extra;
      if (ult.bossMult && en.boss) total = Math.floor(total * ult.bossMult);
      return hitEnemy(idx, total, { slot: slot, slotIdx: slotIdx, crit: rr.crit, eff: rr.eff, source: 'ult' });
    }

    switch (ult.kind) {
      case 'nuke':
        dealt = ultHit(ti, ult.mult);
        if (ult.stun) { e = B.enemies[ti]; if (e && e.alive) e.para = Math.max(e.para, ult.stun); }
        break;
      case 'drain':
        dealt = ultHit(ti, ult.mult);
        healSlot(slot, Math.floor(dealt * ult.pct));
        break;
      case 'execute':
        ultHit(ti, ult.mult, { execPct: ult.pct });
        break;
      case 'aoe':
      case 'aoeburn':
      case 'aoepara':
        for (i = B.enemies.length - 1; i >= 0; i--) {
          e = B.enemies[i];
          if (!e.alive) continue;
          if (ult.kind === 'aoeburn') applyBurn(e, atk, ult.pct, ult.dur, sp.passive === 'swarmheart');
          if (ult.kind === 'aoepara') e.para = Math.max(e.para, ult.dur);
          ultHit(i, ult.mult);
        }
        break;
      case 'healteam':
        for (i = 0; i < B.slots.length; i++) healSlot(B.slots[i], Math.floor(B.slots[i].maxHp * ult.pct));
        break;
      case 'shieldteam':
        for (i = 0; i < B.slots.length; i++) if (B.slots[i].alive) B.slots[i].shield += Math.floor(B.slots[i].maxHp * ult.pct);
        break;
      case 'atkbuff':
        B.teamBuff = { pct: ult.pct, remain: ult.dur };
        break;
      case 'frenzy':
        slot.frenzy = ult.dur;
        slot.cd = 0;
        break;
    }
    return true;
  }

  // Tap the enemy sprite directly
  function tapEnemy(idx) {
    if (!B || B.over) return;
    var e = B.enemies[idx];
    if (!e || !e.alive) return;
    B.target = idx;
    ST.s.stats.clicks++;
    var dmg = tapDamage();
    hitEnemy(idx, dmg, { source: 'tap' });
    PC.SFX.play('tap');
  }

  function tapDamage() {
    var s = ST.s, sum = 0, n = 0;
    for (var i = 0; i < B.slots.length; i++) {
      sum += ST.atkOf(slotMon(B.slots[i])); n++;
    }
    var avg = n ? sum / n : 3;
    return Math.max(1, Math.floor(avg * 0.12 * (1 + ST.gearLvl('glove') * ITEMS.gearById('glove').pct)));
  }

  function setTarget(idx) {
    if (B && B.enemies[idx] && B.enemies[idx].alive) B.target = idx;
  }

  /* ---------------- enemy actions ---------------- */

  function enemyAttack(ei) {
    var e = B.enemies[ei];
    // choose random living slot
    var living = [];
    for (var i = 0; i < B.slots.length; i++) if (B.slots[i].alive) living.push(i);
    if (!living.length) return;
    var si = living[rint(living.length)];
    var slot = B.slots[si];
    var mon = slotMon(slot), sp = ST.species(mon);
    var p = DEX.PASSIVES[sp.passive];
    var held = ITEMS.heldById(mon.heldItem);

    // dodge
    var dodge = 0;
    if (p && (p.kind === 'dodge' || p.kind === 'dodgedef')) dodge += p.chance;
    if (dodge > 0 && rand() < dodge) {
      bus.emit('dodged', { slotIdx: si });
      return;
    }
    // illusion: ignore first hit
    if (p && p.kind === 'firsthit' && !slot.firstHitUsed) {
      slot.firstHitUsed = true;
      bus.emit('dodged', { slotIdx: si, illusion: true });
      return;
    }

    var dmg = e.atk * (0.9 + rand() * 0.2);
    // intimidate: any alive party member with it weakens all enemies
    for (i = 0; i < B.slots.length; i++) {
      if (!B.slots[i].alive) continue;
      if (ST.species(slotMon(B.slots[i])).passive === 'intimidate') { dmg *= 1 - DEX.PASSIVES.intimidate.pct; break; }
    }
    if (p && p.kind === 'defense') dmg *= 1 - p.pct;
    if (p && p.kind === 'dodgedef') dmg *= 1 - p.pct;
    dmg = Math.max(1, Math.floor(dmg));

    // shield soaks first
    var toHp = dmg;
    if (slot.shield > 0) {
      var soaked = Math.min(slot.shield, toHp);
      slot.shield -= soaked;
      toHp -= soaked;
    }
    if (toHp > 0) {
      // focus sash
      if (toHp >= slot.hp && held && held.kind === 'sash' && !slot.sashUsed) {
        slot.sashUsed = true;
        slot.hp = 1;
        bus.emit('sash', { slotIdx: si });
      } else {
        slot.hp -= toHp;
      }
    }
    gainUlt(slot, 8);
    bus.emit('playerHit', { slotIdx: si, amount: dmg });

    // thorns
    if (p && p.kind === 'thorns' && e.alive) {
      hitEnemy(ei, Math.max(1, Math.floor(dmg * p.pct)), { source: 'thorns' });
    }

    if (slot.hp <= 0) {
      slot.hp = 0; slot.alive = false;
      bus.emit('playerDown', { slotIdx: si });
      PC.SFX.play('faint');
      checkWipe();
    }
  }

  function checkWipe() {
    if (B.over) return; // a thorns reflex may have just won the battle
    for (var i = 0; i < B.slots.length; i++) if (B.slots[i].alive) return;
    B.over = true; B.won = false;
    PC.SFX.play('wipe');
    bus.emit('wipe', { stage: B.stage });
  }

  /* ---------------- catching ---------------- */

  // Try to catch a defeated mon with a ball type. `defeated` is the snapshot array
  // the catch modal received, so stage changes can't redirect the throw.
  // Returns 'caught' | 'broke' | 'fled' | 'noball'
  function attemptCatch(defeated, defIdx, ballId) {
    var s = ST.s;
    var d = defeated[defIdx];
    if (!d || d.gone) return 'noball';
    if ((s.balls[ballId] || 0) < 1) return 'noball';
    s.balls[ballId]--;
    var sp = DEX.SPECIES[d.speciesId];
    var rate = DEX.RARITY[sp.rarity].catchRate[ballId] || 0;
    if (rand() < rate) {
      var mon = ST.newMon(d.speciesId, {
        level: Math.max(1, d.level - 2),
        shiny: d.shiny || rand() < 1 / 128
      });
      s.stats.caught++;
      if (s.party.length < 3) s.party.push(mon.uid);
      d.gone = true;
      ST.save();
      return { result: 'caught', mon: mon };
    }
    // broke free — 35% chance it flees for good
    if (rand() < 0.35) { d.gone = true; return 'fled'; }
    return 'broke';
  }

  /* ---------------- stage navigation ---------------- */

  function nextStage() { startStage(Math.min(ST.s.bestStage, ST.s.stage + 1)); }
  function prevStage() { if (ST.s.stage > 1) startStage(ST.s.stage - 1); }
  function retryStage() { startStage(ST.s.stage); }

  /* ---------------- tick ---------------- */

  function tick(dt) { // dt in ms
    if (!B || B.over) return;
    if (!B.slots.length) return;
    B.elapsed += dt;
    var sec = dt / 1000;
    var i, e, slot;

    // team buff timer
    if (B.teamBuff) {
      B.teamBuff.remain -= dt;
      if (B.teamBuff.remain <= 0) B.teamBuff = null;
    }

    // party slots
    for (i = 0; i < B.slots.length; i++) {
      slot = B.slots[i];
      if (!slot.alive) continue;
      if (slot.cd > 0) slot.cd = Math.max(0, slot.cd - sec);
      if (slot.frenzy > 0) { slot.frenzy -= dt; if (slot.frenzy < 0) slot.frenzy = 0; }
      var mon = slotMon(slot), sp = ST.species(mon);
      var p = DEX.PASSIVES[sp.passive];
      var held = ITEMS.heldById(mon.heldItem);
      var regen = 0;
      if (p && p.kind === 'regen') regen += p.pct;
      if (held && held.kind === 'regen') regen += held.pct;
      if (regen > 0) {
        slot.regenAcc = (slot.regenAcc || 0) + slot.maxHp * regen * sec;
        if (slot.regenAcc >= 1) {
          var h = Math.floor(slot.regenAcc);
          slot.regenAcc -= h;
          if (slot.hp < slot.maxHp) healSlot(slot, h);
        }
      }
    }

    // auto-clicker gear
    var drones = ST.gearLvl('drone');
    if (drones > 0) {
      B.autoAcc += dt;
      while (B.autoAcc >= 1000) {
        B.autoAcc -= 1000;
        var ti = aliveTarget();
        if (ti >= 0) hitEnemy(ti, tapDamage() * drones, { source: 'auto' });
        if (B.over) return;
      }
    }

    // enemies
    for (i = 0; i < B.enemies.length; i++) {
      e = B.enemies[i];
      if (!e.alive) continue;
      // burn dot
      if (e.burn) {
        e.burn.remain -= dt;
        e.burn.acc += e.burn.dps * sec;
        if (e.burn.acc >= 1) {
          var bd = Math.floor(e.burn.acc);
          e.burn.acc -= bd;
          hitEnemy(i, bd, { source: 'burn' });
          if (B.over) return;
          if (!e.alive) continue;
        }
        if (e.burn && e.burn.remain <= 0) e.burn = null;
      }
      // paralysis pauses their attack timer
      if (e.para > 0) { e.para -= dt; continue; }
      e.atkTimer -= sec;
      if (e.atkTimer <= 0) {
        e.atkTimer = e.atkCd * (0.85 + rand() * 0.3);
        enemyAttack(i);
        if (B.over) return;
      }
    }
  }

  PC.Battle = {
    init: init,
    get B() { return B; },
    startStage: startStage, nextStage: nextStage, prevStage: prevStage, retryStage: retryStage,
    attack: attack, useUlt: useUlt, tapEnemy: tapEnemy, setTarget: setTarget,
    attemptCatch: attemptCatch, tapDamage: tapDamage, tick: tick
  };
})();
