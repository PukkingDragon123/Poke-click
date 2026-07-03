/* Poke-Click — training mini-games (Power Strike / Endurance / Reflex) */
(function () {
  'use strict';
  window.PC = window.PC || {};

  var TP_CAP = 99;

  var GAMES = {
    strike: {
      id: 'strike', icon: '🥊', stat: 'atk', name: 'Power Strike',
      desc: 'Stop the marker dead-center to land a perfect blow. Trains ATK.'
    },
    endure: {
      id: 'endure', icon: '💗', stat: 'hp', name: 'Endurance Rush',
      desc: 'Tap like crazy for 5 seconds. Trains HP.'
    },
    reflex: {
      id: 'reflex', icon: '⚡', stat: 'spd', name: 'Reflex Dash',
      desc: 'Wait for GO! then react instantly. Trains SPEED (lower cooldown).'
    }
  };

  var G = null; // running game state

  function el() { return document.getElementById('train-arena'); }

  function start(gameId, uid) {
    var s = PC.State.s;
    var mon = s.mons[uid];
    if (!mon || G) return false;
    if (!PC.State.spendEnergy(1)) {
      PC.bus.emit('toast', { text: 'Not enough energy! It refills over time.', kind: 'bad' });
      PC.SFX.play('error');
      return false;
    }
    G = { game: gameId, uid: uid, phase: 'play', t: 0 };
    PC.SFX.play('train');
    if (gameId === 'strike') {
      G.pos = 0; G.dir = 1; G.speed = 1.7; // bar positions 0..1, ping-pong
      render(
        '<div class="train-title">🥊 POWER STRIKE</div>' +
        '<div class="train-hint">Hit STOP when the marker is on the center!</div>' +
        '<div id="strike-bar"><div class="zone ok"></div><div class="zone good"></div><div class="zone perfect"></div><div id="strike-marker"></div></div>' +
        '<button id="train-action" class="chunky-btn go">STOP!</button>'
      );
      document.getElementById('train-action').onclick = strikeStop;
    } else if (gameId === 'endure') {
      G.taps = 0; G.remain = 5000;
      render(
        '<div class="train-title">💗 ENDURANCE RUSH</div>' +
        '<div class="train-hint">TAP! TAP! TAP!</div>' +
        '<div id="endure-count">0</div><div id="endure-timer">5.0s</div>' +
        '<button id="train-action" class="chunky-btn go big-tap">TAP!</button>'
      );
      document.getElementById('train-action').onclick = function () {
        if (G && G.phase === 'play') { G.taps++; document.getElementById('endure-count').textContent = G.taps; PC.SFX.play('click'); }
      };
    } else if (gameId === 'reflex') {
      G.phase = 'wait'; G.goAt = 1000 + Math.random() * 2200; G.reacted = false;
      render(
        '<div class="train-title">⚡ REFLEX DASH</div>' +
        '<div class="train-hint">Wait for it…</div>' +
        '<div id="reflex-light" class="wait">●</div>' +
        '<button id="train-action" class="chunky-btn">GO!</button>'
      );
      document.getElementById('train-action').onclick = reflexClick;
    }
    return true;
  }

  function render(html) {
    var arena = el();
    if (!arena) return;
    arena.innerHTML = html;
    arena.classList.remove('hidden');
  }

  function strikeStop() {
    if (!G || G.phase !== 'play') return;
    var d = Math.abs(G.pos - 0.5);
    var score = d <= 0.05 ? 3 : d <= 0.13 ? 2 : d <= 0.28 ? 1 : 0;
    finish(score, score === 3 ? 'PERFECT!!' : score === 2 ? 'GREAT!' : score === 1 ? 'Good' : 'Whiff…');
  }

  function reflexClick() {
    if (!G) return;
    if (G.phase === 'wait') { // clicked too early
      finish(0, 'Too early!');
      return;
    }
    if (G.phase === 'go' && !G.reacted) {
      G.reacted = true;
      var ms = G.t - G.goAt;
      var score = ms <= 260 ? 3 : ms <= 430 ? 2 : ms <= 650 ? 1 : 0;
      finish(score, Math.round(ms) + 'ms — ' + (score === 3 ? 'LIGHTNING!!' : score === 2 ? 'Quick!' : score === 1 ? 'Not bad' : 'Zzz…'));
    }
  }

  function finish(score, verdict) {
    var s = PC.State.s;
    var mon = s.mons[G.uid];
    var game = GAMES[G.game];
    G.phase = 'done';
    var xp = 0, events = [], candy = false;
    if (mon && score > 0) {
      mon.tp[game.stat] = Math.min(TP_CAP, mon.tp[game.stat] + score);
      xp = score * (10 + mon.level);
      events = PC.State.addXp(mon, xp);
      if (score === 3 && Math.random() < 0.3) { s.candy++; candy = true; }
      PC.SFX.play(score === 3 ? 'levelup' : 'train');
    } else {
      PC.SFX.play('error');
    }
    var statLabel = game.stat === 'spd' ? 'SPEED' : game.stat.toUpperCase();
    render(
      '<div class="train-title">' + game.icon + ' ' + verdict + '</div>' +
      '<div class="train-result">' +
        (score > 0
          ? '+' + score + ' ' + statLabel + ' TP &nbsp;·&nbsp; +' + xp + ' XP' + (candy ? ' &nbsp;·&nbsp; +1 🍬' : '')
          : 'No gains this time…') +
      '</div>' +
      '<button id="train-action" class="chunky-btn">DONE</button>'
    );
    document.getElementById('train-action').onclick = function () {
      G = null;
      var arena = el();
      if (arena) { arena.classList.add('hidden'); arena.innerHTML = ''; }
      PC.bus.emit('trainDone', { events: events });
    };
    PC.State.save();
    // surface level-ups / evolutions immediately
    PC.bus.emit('levelEvents', { events: events });
  }

  function tick(dt) {
    if (!G) return;
    G.t = (G.t || 0) + dt;
    if (G.game === 'strike' && G.phase === 'play') {
      G.pos += G.dir * G.speed * (dt / 1000);
      if (G.pos > 1) { G.pos = 2 - G.pos; G.dir = -1; }
      if (G.pos < 0) { G.pos = -G.pos; G.dir = 1; }
      var m = document.getElementById('strike-marker');
      if (m) m.style.left = (G.pos * 100) + '%';
    } else if (G.game === 'endure' && G.phase === 'play') {
      G.remain -= dt;
      var t = document.getElementById('endure-timer');
      if (t) t.textContent = Math.max(0, G.remain / 1000).toFixed(1) + 's';
      if (G.remain <= 0) {
        var taps = G.taps;
        var score = taps >= 32 ? 3 : taps >= 20 ? 2 : taps >= 9 ? 1 : 0;
        finish(score, taps + ' taps!');
      }
    } else if (G.game === 'reflex') {
      if (G.phase === 'wait' && G.t >= G.goAt) {
        G.phase = 'go';
        var light = document.getElementById('reflex-light');
        if (light) { light.classList.remove('wait'); light.classList.add('go'); light.textContent = 'GO!'; }
        var hint = el().querySelector('.train-hint');
        if (hint) hint.textContent = 'NOW! CLICK GO!';
        PC.SFX.play('coin');
      }
      if (G.phase === 'go' && !G.reacted && G.t - G.goAt > 1500) {
        finish(0, 'Too slow…');
      }
    }
  }

  function cancel() {
    if (!G) return;
    if (G.phase !== 'done') { // refund the energy if the drill never finished
      var s = PC.State.s;
      s.energy = Math.min(PC.State.energyMax(), s.energy + 1);
    }
    G = null;
    var arena = el();
    if (arena) { arena.classList.add('hidden'); arena.innerHTML = ''; }
  }

  PC.Train = { GAMES: GAMES, start: start, tick: tick, cancel: cancel,
    get active() { return !!G; } };
})();
