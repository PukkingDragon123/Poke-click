/* Poke-Click — gear (trainer upgrades), held items, balls, shop eggs */
(function () {
  'use strict';
  window.PC = window.PC || {};

  /* Gear: repeatable trainer upgrades. cost(level) = base * growth^level */
  var GEAR = [
    { id: 'glove',   icon: '🥊', name: 'Power Gloves',   desc: '+40% tap damage per level.',            base: 40,   growth: 1.7, max: 25, stat: 'tap',     pct: 0.40 },
    { id: 'badge',   icon: '🎖️', name: 'Trainer Badge',  desc: '+10% Pokémon damage per level.',        base: 120,  growth: 1.8, max: 20, stat: 'atk',     pct: 0.10 },
    { id: 'charm',   icon: '⏱️', name: 'Swift Charm',    desc: '-3% attack cooldowns per level.',       base: 200,  growth: 2.1, max: 10, stat: 'cd',      pct: 0.03 },
    { id: 'amulet',  icon: '🪙', name: 'Amulet Coin',    desc: '+15% coins per level.',                 base: 150,  growth: 1.8, max: 15, stat: 'coins',   pct: 0.15 },
    { id: 'battery', icon: '🔋', name: 'Ult Battery',    desc: '+12% ultimate charge rate per level.',  base: 250,  growth: 2.0, max: 10, stat: 'ult',     pct: 0.12 },
    { id: 'vest',    icon: '🦺', name: 'Team Vest',      desc: '+12% team max HP per level.',           base: 180,  growth: 1.8, max: 15, stat: 'hp',      pct: 0.12 },
    { id: 'whistle', icon: '📣', name: 'Coach Whistle',  desc: '+1 max Training Energy per level.',     base: 300,  growth: 2.2, max: 10, stat: 'energy',  pct: 1 },
    { id: 'drone',   icon: '🤖', name: 'Auto-Clicker',   desc: 'Auto-taps the enemy once per second, per level.', base: 2500, growth: 2.4, max: 8, stat: 'auto', pct: 1 }
  ];

  /* Held items: one per Pokémon. Effects applied by the battle engine / stats calc. */
  var HELD = [
    { id: 'choiceband', icon: '🎗️', name: 'Choice Band',  cost: 400,  desc: '+30% damage.',                              kind: 'atk',      pct: 0.30 },
    { id: 'leftovers',  icon: '🍙', name: 'Leftovers',    cost: 350,  desc: 'Regenerates 2% max HP per second.',         kind: 'regen',    pct: 0.02 },
    { id: 'quickclaw',  icon: '🪝', name: 'Quick Claw',   cost: 450,  desc: '-15% attack cooldown.',                     kind: 'cd',       pct: 0.15 },
    { id: 'focussash',  icon: '🎽', name: 'Focus Sash',   cost: 600,  desc: 'Survives a lethal hit with 1 HP (once per battle).', kind: 'sash' },
    { id: 'shellbell',  icon: '🔔', name: 'Shell Bell',   cost: 500,  desc: 'Heals 10% of damage dealt.',                kind: 'lifesteal', pct: 0.10 },
    { id: 'luckyegg',   icon: '🥚', name: 'Lucky Egg',    cost: 550,  desc: '+50% XP from battles.',                     kind: 'xp',       pct: 0.50 },
    { id: 'metronome',  icon: '🎵', name: 'Metronome',    cost: 700,  desc: 'Each attack: +3% damage this battle (stacks to +60%).', kind: 'ramp', pct: 0.03, cap: 0.60 },
    { id: 'scopelens',  icon: '🔍', name: 'Scope Lens',   cost: 650,  desc: '+15% critical hit chance.',                 kind: 'crit',     chance: 0.15 },
    { id: 'ultorb',     icon: '🔮', name: 'Ult Orb',      cost: 800,  desc: '+35% ultimate charge rate.',                kind: 'ult',      pct: 0.35 },
    { id: 'bighp',      icon: '💗', name: 'HP Bracer',    cost: 500,  desc: '+25% max HP.',                              kind: 'hp',       pct: 0.25 },
    { id: 'soothebell', icon: '🛎️', name: 'Soothe Bell',  cost: 900,  desc: 'Breeding with this holder is 40% faster.',  kind: 'breed',    pct: 0.40 },
    { id: 'expshare',   icon: '📡', name: 'Exp. Share',   cost: 1200, desc: 'Holder earns XP even when benched.',        kind: 'expshare' }
  ];

  var BALLS = {
    poke:  { id: 'poke',  icon: '⚪', name: 'Poké Ball',  cost: 25,  desc: 'Good for common Pokémon.' },
    great: { id: 'great', icon: '🔵', name: 'Great Ball', cost: 120, desc: 'Reliable for rarer finds.' },
    ultra: { id: 'ultra', icon: '🟡', name: 'Ultra Ball', cost: 500, desc: 'Your best shot at Epics & Legends.' }
  };

  /* Shop eggs: pool = species ids with weights. time in seconds. */
  var EGGS = {
    basic:  { id: 'basic',  icon: '🥚', name: 'Basic Egg',  cost: 300,  time: 120,
      pool: [[129, 25], [66, 20], [551, 20], [25, 10], [495, 8], [498, 8], [501, 8], [1, 6], [4, 6], [7, 6]] },
    great:  { id: 'great',  icon: '🪺', name: 'Great Egg',  cost: 1200, time: 300,
      pool: [[25, 15], [1, 12], [4, 12], [7, 12], [92, 12], [63, 12], [607, 10], [133, 6], [147, 5], [610, 5]] },
    mystic: { id: 'mystic', icon: '💎', name: 'Mystic Egg', cost: 5000, time: 600,
      pool: [[133, 18], [147, 15], [610, 15], [246, 14], [447, 14], [633, 12], [636, 10], [570, 10]] }
  };

  function gearCost(g, lvl) { return Math.floor(g.base * Math.pow(g.growth, lvl)); }
  function heldById(id) {
    for (var i = 0; i < HELD.length; i++) if (HELD[i].id === id) return HELD[i];
    return null;
  }
  function gearById(id) {
    for (var i = 0; i < GEAR.length; i++) if (GEAR[i].id === id) return GEAR[i];
    return null;
  }

  PC.ITEMS = { GEAR: GEAR, HELD: HELD, BALLS: BALLS, EGGS: EGGS,
    gearCost: gearCost, heldById: heldById, gearById: gearById };
})();
