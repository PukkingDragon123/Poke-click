/* Poke-Click — type chart + type colors (Gen 5 rules) */
(function () {
  'use strict';
  window.PC = window.PC || {};

  // Only non-neutral matchups listed. eff[attacker][defender] = multiplier
  var CHART = {
    normal:   { rock: .5, ghost: 0, steel: .5 },
    fire:     { fire: .5, water: .5, grass: 2, ice: 2, bug: 2, rock: .5, dragon: .5, steel: 2 },
    water:    { fire: 2, water: .5, grass: .5, ground: 2, rock: 2, dragon: .5 },
    electric: { water: 2, electric: .5, grass: .5, ground: 0, flying: 2, dragon: .5 },
    grass:    { fire: .5, water: 2, grass: .5, poison: .5, ground: 2, flying: .5, bug: .5, rock: 2, dragon: .5, steel: .5 },
    ice:      { fire: .5, water: .5, grass: 2, ice: .5, ground: 2, flying: 2, dragon: 2, steel: .5 },
    fighting: { normal: 2, ice: 2, poison: .5, flying: .5, psychic: .5, bug: .5, rock: 2, ghost: 0, dark: 2, steel: 2 },
    poison:   { grass: 2, poison: .5, ground: .5, rock: .5, ghost: .5, steel: 0 },
    ground:   { fire: 2, electric: 2, grass: .5, poison: 2, flying: 0, bug: .5, rock: 2, steel: 2 },
    flying:   { electric: .5, grass: 2, fighting: 2, bug: 2, rock: .5, steel: .5 },
    psychic:  { fighting: 2, poison: 2, psychic: .5, dark: 0, steel: .5 },
    bug:      { fire: .5, grass: 2, fighting: .5, poison: .5, flying: .5, psychic: 2, ghost: .5, dark: 2, steel: .5 },
    rock:     { fire: 2, ice: 2, fighting: .5, ground: .5, flying: 2, bug: 2, steel: .5 },
    ghost:    { normal: 0, psychic: 2, ghost: 2, dark: .5, steel: .5 },
    dragon:   { dragon: 2, steel: .5 },
    dark:     { fighting: .5, psychic: 2, ghost: 2, dark: .5, steel: .5 },
    steel:    { fire: .5, water: .5, electric: .5, ice: 2, rock: 2, steel: .5 }
  };

  var COLORS = {
    normal: '#A8A878', fire: '#F08030', water: '#6890F0', electric: '#F8D030',
    grass: '#78C850', ice: '#98D8D8', fighting: '#C03028', poison: '#A040A0',
    ground: '#E0C068', flying: '#A890F0', psychic: '#F85888', bug: '#A8B820',
    rock: '#B8A038', ghost: '#705898', dragon: '#7038F8', dark: '#705848',
    steel: '#B8B8D0'
  };

  // multiplier of `attType` attack against a defender with `defTypes` (array)
  function effMult(attType, defTypes) {
    var m = 1;
    var row = CHART[attType] || {};
    for (var i = 0; i < defTypes.length; i++) {
      var e = row[defTypes[i]];
      if (e !== undefined) m *= e;
    }
    return m;
  }

  PC.TYPES = { CHART: CHART, COLORS: COLORS, effMult: effMult };

  // Tiny event bus shared by all modules
  PC.bus = {
    _h: {},
    on: function (ev, fn) { (this._h[ev] = this._h[ev] || []).push(fn); },
    emit: function (ev, data) {
      var hs = this._h[ev] || [];
      for (var i = 0; i < hs.length; i++) {
        try { hs[i](data); } catch (e) { if (window.console) console.error(e); }
      }
    }
  };
})();
