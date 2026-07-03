/* Poke-Click — species data, passives, ultimates, regions & bosses.
   Sprites: Gen 5 (Black/White) animated sprites via PokeAPI's sprite CDN. */
(function () {
  'use strict';
  window.PC = window.PC || {};

  var RARITY = {
    common:    { name: 'Common',    color: '#9fb4c7', catchRate: { poke: 1.00, great: 1.00, ultra: 1.00 }, candy: 1 },
    uncommon:  { name: 'Uncommon',  color: '#6fd66f', catchRate: { poke: 0.70, great: 1.00, ultra: 1.00 }, candy: 2 },
    rare:      { name: 'Rare',      color: '#59a7ff', catchRate: { poke: 0.40, great: 0.75, ultra: 1.00 }, candy: 4 },
    epic:      { name: 'Epic',      color: '#c77dff', catchRate: { poke: 0.15, great: 0.45, ultra: 0.85 }, candy: 8 },
    legendary: { name: 'Legendary', color: '#ffb347', catchRate: { poke: 0.03, great: 0.10, ultra: 0.30 }, candy: 20 }
  };

  /* ---------------- Passives ----------------
     Hooks used by the battle engine:
       onAttack  – chance-based rider when this mon attacks
       onKill    – when this mon lands a killing blow
       onStart   – battle start
       mod       – static stat modifiers (checked when relevant)
  */
  var PASSIVES = {
    overgrow:    { name: 'Overgrow',     desc: 'Heals 15% of damage it deals.', kind: 'lifesteal', pct: 0.15 },
    blaze:       { name: 'Blaze',        desc: '25% chance to Burn the target (damage over time).', kind: 'burn', chance: 0.25, pct: 0.25, dur: 4000 },
    torrent:     { name: 'Torrent',      desc: 'Starts battle with a shield worth 25% of its max HP.', kind: 'shield', pct: 0.25 },
    static:      { name: 'Static',       desc: '18% chance to Paralyze the target for 2.5s (halts its attacks).', kind: 'paralyze', chance: 0.18, dur: 2500 },
    adaptable:   { name: 'Adaptability', desc: 'Ultimate charges 25% faster.', kind: 'ultrate', pct: 0.25 },
    hydration:   { name: 'Hydration',    desc: 'Regenerates 1.5% of max HP every second.', kind: 'regen', pct: 0.015 },
    motordrive:  { name: 'Motor Drive',  desc: 'Kills instantly refresh 50% of its remaining cooldown.', kind: 'killcdr', pct: 0.5 },
    flashfire:   { name: 'Flash Fire',   desc: '+30% damage while any enemy is Burning.', kind: 'burnboost', pct: 0.30 },
    guts:        { name: 'Guts',         desc: '+35% damage while below half HP.', kind: 'guts', pct: 0.35 },
    dodgy:       { name: 'Levitate',     desc: '22% chance to dodge enemy attacks.', kind: 'dodge', chance: 0.22 },
    souldrain:   { name: 'Soul Drain',   desc: 'Kills restore 15% HP and grant 20 ultimate charge.', kind: 'soulkill', pct: 0.15, charge: 20 },
    marvelscale: { name: 'Marvel Scale', desc: 'Takes 25% less damage.', kind: 'defense', pct: 0.25 },
    splash:      { name: 'Splash?!',     desc: '+60% coins from kills. It flops around usefully!', kind: 'coins', pct: 0.60 },
    intimidate:  { name: 'Intimidate',   desc: 'Enemies deal 20% less damage.', kind: 'intimidate', pct: 0.20 },
    thickfat:    { name: 'Thick Fat',    desc: '+40% max HP.', kind: 'maxhp', pct: 0.40 },
    contrary:    { name: 'Contrary',     desc: 'Each attack grants +4% damage this battle (stacks).', kind: 'ramp', pct: 0.04, cap: 1.0 },
    reckless:    { name: 'Reckless',     desc: '22% chance to land a critical hit (2x damage).', kind: 'crit', chance: 0.22 },
    shellblade:  { name: 'Shell Blade',  desc: 'Every 3rd attack deals double damage.', kind: 'nthhit', n: 3, mult: 2 },
    illusion:    { name: 'Illusion',     desc: 'Ignores the first hit it takes each battle.', kind: 'firsthit' },
    moldbreaker: { name: 'Mold Breaker', desc: 'Attacks are never "not very effective".', kind: 'nores' },
    flamebody:   { name: 'Flame Body',   desc: 'Reflects 15% of damage taken back to a random enemy.', kind: 'thorns', pct: 0.15 },
    moxie:       { name: 'Moxie',        desc: 'Kills grant +10% damage this battle (stacks).', kind: 'moxie', pct: 0.10, cap: 1.0 },
    sandveil:    { name: 'Sand Veil',    desc: '15% dodge and takes 10% less damage.', kind: 'dodgedef', chance: 0.15, pct: 0.10 },
    innerfocus:  { name: 'Inner Focus',  desc: 'Ultimate charges 40% faster.', kind: 'ultrate', pct: 0.40 },
    swarmheart:  { name: 'Swarm Heart',  desc: 'Burns it inflicts deal 50% more damage.', kind: 'burnpower', pct: 0.5 },
    hustle:      { name: 'Hustle',       desc: '+15% damage and +10% coins from kills.', kind: 'hustle', pct: 0.15, coins: 0.10 },
    teravolt:    { name: 'Teravolt',     desc: 'Never resisted, and 20% chance to crit.', kind: 'noresCrit', chance: 0.20 },
    turboblaze:  { name: 'Turboblaze',   desc: 'Never resisted, and burns on 30% of hits.', kind: 'noresBurn', chance: 0.30, pct: 0.25, dur: 4000 }
  };

  /* ---------------- Ultimates ----------------
     kinds handled by engine:
       nuke        – mult x ATK to target
       aoe         – mult x ATK to all enemies
       aoeburn     – aoe + burn all
       aoepara     – aoe + paralyze all
       healteam    – heal party pct of max HP
       atkbuff     – party +pct damage for dur
       frenzy      – no cooldown for this mon for dur
       execute     – mult x ATK + pct of target's CURRENT hp
       shieldteam  – party shields worth pct max HP
       drain       – nuke + heal self pct of damage dealt
  */
  var ULTS = {
    solarbeam:   { name: 'Solar Beam',    kind: 'nuke', mult: 7, type: 'grass',   desc: 'Blast the target for 700% ATK.' },
    inferno:     { name: 'Inferno',       kind: 'aoeburn', mult: 3.6, type: 'fire', pct: 0.3, dur: 4000, desc: 'Hit ALL enemies for 360% ATK and Burn them.' },
    hydrocannon: { name: 'Hydro Cannon',  kind: 'drain', mult: 5.5, type: 'water', pct: 0.3, desc: '550% ATK; heals for 30% of damage dealt.' },
    gigavolt:    { name: 'Gigavolt Havoc',kind: 'aoepara', mult: 4, type: 'electric', dur: 2000, desc: '400% ATK to ALL enemies and Paralyze them.' },
    lastresort:  { name: 'Last Resort',   kind: 'nuke', mult: 6, type: 'normal', desc: 'A loyal burst for 600% ATK.' },
    aquaring:    { name: 'Aqua Ring',     kind: 'healteam', pct: 0.40, type: 'water', desc: 'Heal the whole team for 40% max HP.' },
    thunder:     { name: 'Thunder',       kind: 'aoe', mult: 4.6, type: 'electric', desc: '460% ATK to ALL enemies.' },
    overheat:    { name: 'Overheat',      kind: 'nuke', mult: 7.5, type: 'fire', desc: 'A colossal 750% ATK blast.' },
    dynamicpunch:{ name: 'Dynamic Punch', kind: 'nuke', mult: 5.5, type: 'fighting', stun: 2000, desc: '550% ATK and Paralyzes the target.' },
    psystrike:   { name: 'Psystrike',     kind: 'aoe', mult: 4.2, type: 'psychic', desc: '420% ATK to ALL enemies.' },
    nightshade:  { name: 'Night Shade',   kind: 'aoe', mult: 4.4, type: 'ghost', desc: '440% ATK to ALL enemies.' },
    dracometeor: { name: 'Draco Meteor',  kind: 'nuke', mult: 7.5, type: 'dragon', desc: 'Meteors for 750% ATK.' },
    flail:       { name: 'Flail',         kind: 'frenzy', dur: 4000, type: 'normal', desc: 'NO cooldown for 4 seconds. Flop wildly!' },
    hyperbeam:   { name: 'Hyper Beam',    kind: 'nuke', mult: 8, type: 'normal', desc: 'Devastate the target for 800% ATK.' },
    bodyslam:    { name: 'Body Slam',     kind: 'nuke', mult: 5, type: 'normal', stun: 2500, desc: '500% ATK and Paralyzes the target.' },
    leafstorm:   { name: 'Leaf Storm',    kind: 'aoe', mult: 4.2, type: 'grass', desc: '420% ATK to ALL enemies.' },
    flareblitz:  { name: 'Flare Blitz',   kind: 'nuke', mult: 6.8, type: 'fire', desc: 'Reckless charge for 680% ATK.' },
    razorshell:  { name: 'Razor Shell',   kind: 'execute', mult: 3.5, pct: 0.20, type: 'water', desc: '350% ATK plus 20% of the target\'s current HP.' },
    nightdaze:   { name: 'Night Daze',    kind: 'aoepara', mult: 3.8, type: 'dark', dur: 1800, desc: '380% ATK to ALL enemies and dazes them.' },
    guillotine:  { name: 'Guillotine',    kind: 'execute', mult: 3, pct: 0.30, type: 'dragon', desc: '300% ATK plus 30% of the target\'s current HP.' },
    mysticfire:  { name: 'Mystical Fire', kind: 'aoeburn', mult: 3.4, type: 'fire', pct: 0.35, dur: 5000, desc: '340% ATK to ALL enemies with strong Burns.' },
    crunch:      { name: 'Crunch',        kind: 'execute', mult: 4, pct: 0.15, type: 'dark', desc: '400% ATK plus 15% of the target\'s current HP.' },
    stoneedge:   { name: 'Stone Edge',    kind: 'nuke', mult: 6, type: 'rock', crit: 0.5, desc: '600% ATK with a 50% crit chance.' },
    aurasphere:  { name: 'Aura Sphere',   kind: 'nuke', mult: 5, type: 'fighting', bossMult: 2, desc: '500% ATK — doubled against Bosses.' },
    fierydance:  { name: 'Fiery Dance',   kind: 'aoeburn', mult: 3.8, type: 'fire', pct: 0.3, dur: 4000, desc: '380% ATK to ALL enemies and Burns.' },
    dragonrush:  { name: 'Dragon Rush',   kind: 'aoe', mult: 4.5, type: 'dragon', desc: '450% ATK to ALL enemies.' },
    boltstrike:  { name: 'Bolt Strike',   kind: 'aoe', mult: 6, type: 'electric', desc: 'Legendary lightning: 600% ATK to ALL enemies.' },
    blueflare:   { name: 'Blue Flare',    kind: 'aoeburn', mult: 5.5, type: 'fire', pct: 0.35, dur: 5000, desc: 'Legendary flames: 550% ATK to ALL and Burns.' },
    warcry:      { name: 'War Cry',       kind: 'atkbuff', pct: 0.5, dur: 6000, type: 'normal', desc: 'Whole team deals +50% damage for 6s.' },
    bulwark:     { name: 'Bulwark',       kind: 'shieldteam', pct: 0.35, type: 'steel', desc: 'Shield the team for 35% of max HP.' }
  };

  /* ---------------- Species ----------------
     base: hp / atk at level 1, cd = attack cooldown in seconds.
     evolve: { to, lvl }  (eevee has `branches` instead)
  */
  var S = {};
  function def(id, name, types, rarity, hp, atk, cd, passive, ult, evolve) {
    S[id] = { id: id, name: name, types: types, rarity: rarity,
      base: { hp: hp, atk: atk, cd: cd }, passive: passive, ult: ult, evolve: evolve || null };
  }

  // Kanto starters
  def(1, 'Bulbasaur',  ['grass', 'poison'], 'uncommon', 52, 9,  2.2, 'overgrow', 'solarbeam', { to: 2, lvl: 16 });
  def(2, 'Ivysaur',    ['grass', 'poison'], 'rare',     70, 13, 2.2, 'overgrow', 'solarbeam', { to: 3, lvl: 32 });
  def(3, 'Venusaur',   ['grass', 'poison'], 'epic',     95, 19, 2.3, 'overgrow', 'solarbeam');
  def(4, 'Charmander', ['fire'],            'uncommon', 44, 11, 2.0, 'blaze', 'inferno', { to: 5, lvl: 16 });
  def(5, 'Charmeleon', ['fire'],            'rare',     60, 16, 2.0, 'blaze', 'inferno', { to: 6, lvl: 36 });
  def(6, 'Charizard',  ['fire', 'flying'],  'epic',     84, 24, 2.1, 'blaze', 'inferno');
  def(7, 'Squirtle',   ['water'],           'uncommon', 50, 9,  2.1, 'torrent', 'hydrocannon', { to: 8, lvl: 16 });
  def(8, 'Wartortle',  ['water'],           'rare',     66, 14, 2.1, 'torrent', 'hydrocannon', { to: 9, lvl: 36 });
  def(9, 'Blastoise',  ['water'],           'epic',     90, 20, 2.2, 'torrent', 'hydrocannon');
  // Pikachu
  def(25, 'Pikachu', ['electric'], 'uncommon', 40, 12, 1.4, 'static', 'gigavolt', { to: 26, lvl: 24 });
  def(26, 'Raichu',  ['electric'], 'rare',     62, 20, 1.4, 'static', 'gigavolt');
  // Abra line
  def(63, 'Abra',     ['psychic'], 'uncommon', 32, 14, 1.8, 'dodgy', 'psystrike', { to: 64, lvl: 16 });
  def(64, 'Kadabra',  ['psychic'], 'rare',     44, 20, 1.8, 'dodgy', 'psystrike', { to: 65, lvl: 36 });
  def(65, 'Alakazam', ['psychic'], 'epic',     58, 30, 1.7, 'dodgy', 'psystrike');
  // Machop line
  def(66, 'Machop',   ['fighting'], 'common',  56, 10, 2.4, 'guts', 'dynamicpunch', { to: 67, lvl: 18 });
  def(67, 'Machoke',  ['fighting'], 'uncommon',76, 15, 2.4, 'guts', 'dynamicpunch', { to: 68, lvl: 36 });
  def(68, 'Machamp',  ['fighting'], 'epic',    98, 22, 2.5, 'guts', 'dynamicpunch');
  // Gastly line
  def(92, 'Gastly',  ['ghost', 'poison'], 'uncommon', 36, 13, 1.7, 'souldrain', 'nightshade', { to: 93, lvl: 18 });
  def(93, 'Haunter', ['ghost', 'poison'], 'rare',     50, 19, 1.7, 'souldrain', 'nightshade', { to: 94, lvl: 36 });
  def(94, 'Gengar',  ['ghost', 'poison'], 'epic',     66, 28, 1.6, 'souldrain', 'nightshade');
  // Magikarp
  def(129, 'Magikarp', ['water'],           'common', 30, 4,  1.0, 'splash', 'flail', { to: 130, lvl: 20 });
  def(130, 'Gyarados', ['water', 'flying'], 'epic',   96, 25, 2.6, 'intimidate', 'hyperbeam');
  // Eevee & friends
  def(133, 'Eevee',    ['normal'],   'rare', 55, 11, 1.9, 'adaptable', 'lastresort', { branches: [134, 135, 136], lvl: 25 });
  def(134, 'Vaporeon', ['water'],    'epic', 92, 17, 2.0, 'hydration', 'aquaring');
  def(135, 'Jolteon',  ['electric'], 'epic', 62, 22, 1.3, 'motordrive', 'thunder');
  def(136, 'Flareon',  ['fire'],     'epic', 68, 24, 2.0, 'flashfire', 'overheat');
  // Snorlax
  def(143, 'Snorlax', ['normal'], 'epic', 150, 16, 3.2, 'thickfat', 'bodyslam');
  // Dratini line
  def(147, 'Dratini',   ['dragon'],           'rare', 44, 12, 2.0, 'marvelscale', 'dracometeor', { to: 148, lvl: 24 });
  def(148, 'Dragonair', ['dragon'],           'epic', 62, 18, 2.0, 'marvelscale', 'dracometeor', { to: 149, lvl: 48 });
  def(149, 'Dragonite', ['dragon', 'flying'], 'epic', 92, 27, 2.1, 'marvelscale', 'dracometeor');
  // Larvitar line
  def(246, 'Larvitar',  ['rock', 'ground'], 'rare', 50, 11, 2.3, 'sandveil', 'stoneedge', { to: 247, lvl: 24 });
  def(247, 'Pupitar',   ['rock', 'ground'], 'epic', 70, 16, 2.3, 'sandveil', 'stoneedge', { to: 248, lvl: 48 });
  def(248, 'Tyranitar', ['rock', 'dark'],   'epic', 100, 26, 2.5, 'sandveil', 'stoneedge');
  // Riolu line
  def(447, 'Riolu',   ['fighting'],          'rare', 45, 12, 1.8, 'innerfocus', 'aurasphere', { to: 448, lvl: 30 });
  def(448, 'Lucario', ['fighting', 'steel'], 'epic', 70, 24, 1.7, 'innerfocus', 'aurasphere');
  // Unova starters (Black & White!)
  def(495, 'Snivy',    ['grass'], 'uncommon', 45, 9,  1.9, 'contrary', 'leafstorm', { to: 496, lvl: 17 });
  def(496, 'Servine',  ['grass'], 'rare',     60, 13, 1.9, 'contrary', 'leafstorm', { to: 497, lvl: 36 });
  def(497, 'Serperior',['grass'], 'epic',     78, 19, 1.8, 'contrary', 'leafstorm');
  def(498, 'Tepig',    ['fire'],             'uncommon', 55, 10, 2.3, 'reckless', 'flareblitz', { to: 499, lvl: 17 });
  def(499, 'Pignite',  ['fire', 'fighting'], 'rare',     74, 15, 2.3, 'reckless', 'flareblitz', { to: 500, lvl: 36 });
  def(500, 'Emboar',   ['fire', 'fighting'], 'epic',     98, 22, 2.4, 'reckless', 'flareblitz');
  def(501, 'Oshawott', ['water'], 'uncommon', 48, 10, 2.1, 'shellblade', 'razorshell', { to: 502, lvl: 17 });
  def(502, 'Dewott',   ['water'], 'rare',     64, 15, 2.1, 'shellblade', 'razorshell', { to: 503, lvl: 36 });
  def(503, 'Samurott', ['water'], 'epic',     86, 21, 2.2, 'shellblade', 'razorshell');
  // Unova wilds
  def(551, 'Sandile',    ['ground', 'dark'], 'common',   42, 10, 2.0, 'moxie', 'crunch', { to: 552, lvl: 18 });
  def(552, 'Krokorok',   ['ground', 'dark'], 'uncommon', 58, 15, 2.0, 'moxie', 'crunch', { to: 553, lvl: 40 });
  def(553, 'Krookodile', ['ground', 'dark'], 'epic',     84, 23, 2.1, 'moxie', 'crunch');
  def(570, 'Zorua',   ['dark'], 'rare', 42, 14, 1.7, 'illusion', 'nightdaze', { to: 571, lvl: 30 });
  def(571, 'Zoroark', ['dark'], 'epic', 62, 25, 1.6, 'illusion', 'nightdaze');
  def(607, 'Litwick',    ['ghost', 'fire'], 'uncommon', 40, 12, 1.9, 'flamebody', 'mysticfire', { to: 608, lvl: 22 });
  def(608, 'Lampent',    ['ghost', 'fire'], 'rare',     54, 17, 1.9, 'flamebody', 'mysticfire', { to: 609, lvl: 41 });
  def(609, 'Chandelure', ['ghost', 'fire'], 'epic',     70, 27, 1.8, 'flamebody', 'mysticfire');
  def(610, 'Axew',    ['dragon'], 'rare', 46, 13, 2.1, 'moldbreaker', 'guillotine', { to: 611, lvl: 22 });
  def(611, 'Fraxure', ['dragon'], 'epic', 64, 19, 2.1, 'moldbreaker', 'guillotine', { to: 612, lvl: 44 });
  def(612, 'Haxorus', ['dragon'], 'epic', 84, 29, 2.2, 'moldbreaker', 'guillotine');
  def(633, 'Deino',     ['dark', 'dragon'], 'rare', 48, 12, 2.2, 'hustle', 'dragonrush', { to: 634, lvl: 25 });
  def(634, 'Zweilous',  ['dark', 'dragon'], 'epic', 66, 18, 2.2, 'hustle', 'dragonrush', { to: 635, lvl: 50 });
  def(635, 'Hydreigon', ['dark', 'dragon'], 'epic', 88, 28, 2.3, 'hustle', 'dragonrush');
  def(636, 'Larvesta',  ['bug', 'fire'], 'rare', 50, 12, 2.2, 'swarmheart', 'fierydance', { to: 637, lvl: 30 });
  def(637, 'Volcarona', ['bug', 'fire'], 'epic', 82, 26, 2.0, 'swarmheart', 'fierydance');
  // Legendaries (boss encounters)
  def(644, 'Zekrom',   ['dragon', 'electric'], 'legendary', 120, 34, 2.4, 'teravolt', 'boltstrike');
  def(643, 'Reshiram', ['dragon', 'fire'],     'legendary', 120, 34, 2.4, 'turboblaze', 'blueflare');

  /* ---------------- Regions (10 stages each, looping) ---------------- */
  var REGIONS = [
    { name: 'Verdant Fields', bg: 'fields',
      pool: [[129, 30], [66, 25], [25, 14], [495, 10], [1, 10], [551, 20], [133, 4], [7, 8], [498, 10]],
      bosses: [130, 143] },
    { name: 'Ember Canyon', bg: 'canyon',
      pool: [[4, 16], [498, 16], [607, 14], [551, 26], [66, 22], [636, 6], [129, 12]],
      bosses: [6, 500, 553] },
    { name: 'Crystal Lake', bg: 'lake',
      pool: [[7, 18], [501, 18], [129, 30], [147, 8], [25, 14], [133, 5], [63, 12]],
      bosses: [9, 130, 503] },
    { name: 'Shadow Hollow', bg: 'hollow',
      pool: [[92, 20], [570, 10], [63, 16], [607, 16], [633, 8], [551, 18], [447, 8]],
      bosses: [94, 571, 609, 65] },
    { name: "Dragon's Spine", bg: 'spine',
      pool: [[610, 18], [147, 14], [246, 14], [633, 12], [447, 12], [636, 10], [92, 12]],
      bosses: [612, 149, 248, 635, 448, 637] }
  ];

  function regionForStage(stage) {
    return REGIONS[(Math.ceil(stage / 10) - 1) % REGIONS.length];
  }

  // Weighted random pick from region pool
  function wildSpeciesFor(stage, rand) {
    var pool = regionForStage(stage).pool, total = 0, i;
    for (i = 0; i < pool.length; i++) total += pool[i][1];
    var r = (rand || Math.random)() * total;
    for (i = 0; i < pool.length; i++) {
      r -= pool[i][1];
      if (r <= 0) return pool[i][0];
    }
    return pool[0][0];
  }

  // Legendary bosses every 25 stages, otherwise region boss table
  function bossSpeciesFor(stage) {
    if (stage % 25 === 0) return (stage % 50 === 0) ? 643 : 644;
    var b = regionForStage(stage).bosses;
    return b[(Math.floor(stage / 5) - 1) % b.length];
  }

  // Walk the evolution chain so wilds appear evolved at higher levels
  function speciesAtLevel(id, lvl) {
    var sp = S[id], guard = 0;
    while (sp && sp.evolve && guard++ < 5) {
      if (sp.evolve.branches) break; // eevee never auto-evolves in the wild
      if (lvl >= sp.evolve.lvl && S[sp.evolve.to]) sp = S[sp.evolve.to];
      else break;
    }
    return sp || S[id];
  }

  /* ---------------- Sprites ---------------- */
  var CDN = 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/';
  function spriteUrl(id, opts) {
    opts = opts || {};
    var p = CDN + 'versions/generation-v/black-white/animated/';
    if (opts.back) p += 'back/';
    if (opts.shiny) p += 'shiny/';
    return p + id + '.gif';
  }
  function spriteFallbackUrl(id, opts) {
    opts = opts || {};
    var p = CDN + 'versions/generation-v/black-white/';
    if (opts.back) p += 'back/';
    if (opts.shiny) p += 'shiny/';
    return p + id + '.png';
  }

  var ALL_IDS = Object.keys(S).map(Number).sort(function (a, b) { return a - b; });

  PC.DEX = {
    RARITY: RARITY, PASSIVES: PASSIVES, ULTS: ULTS, SPECIES: S, REGIONS: REGIONS,
    ALL_IDS: ALL_IDS,
    regionForStage: regionForStage, wildSpeciesFor: wildSpeciesFor,
    bossSpeciesFor: bossSpeciesFor, speciesAtLevel: speciesAtLevel,
    spriteUrl: spriteUrl, spriteFallbackUrl: spriteFallbackUrl
  };
})();
