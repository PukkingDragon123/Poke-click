/* Poke-Click — tiny WebAudio chiptune synth (no audio files needed) */
(function () {
  'use strict';
  window.PC = window.PC || {};

  var ctx = null;
  function ac() {
    if (!ctx) {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
    }
    if (ctx.state === 'suspended') ctx.resume();
    return ctx;
  }

  // One square/triangle blip
  function blip(freq, dur, type, vol, when, slide) {
    var a = ac(); if (!a) return;
    var t = a.currentTime + (when || 0);
    var o = a.createOscillator(), g = a.createGain();
    o.type = type || 'square';
    o.frequency.setValueAtTime(freq, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, slide), t + dur);
    g.gain.setValueAtTime(vol || 0.06, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(a.destination);
    o.start(t); o.stop(t + dur + 0.02);
  }

  function noise(dur, vol, when) {
    var a = ac(); if (!a) return;
    var t = a.currentTime + (when || 0);
    var len = Math.floor(a.sampleRate * dur);
    var buf = a.createBuffer(1, len, a.sampleRate);
    var d = buf.getChannelData(0);
    for (var i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
    var src = a.createBufferSource(); src.buffer = buf;
    var g = a.createGain(); g.gain.value = vol || 0.05;
    src.connect(g); g.connect(a.destination);
    src.start(t);
  }

  var FX = {
    tap:     function () { blip(220, 0.05, 'square', 0.03); },
    hit:     function () { blip(340, 0.07, 'square', 0.05, 0, 120); noise(0.05, 0.03); },
    crit:    function () { blip(500, 0.1, 'square', 0.07, 0, 150); noise(0.09, 0.05); },
    super:   function () { blip(600, 0.08, 'square', 0.06, 0, 200); blip(900, 0.08, 'square', 0.05, 0.06, 300); },
    weak:    function () { blip(160, 0.09, 'triangle', 0.05, 0, 90); },
    ult:     function () { blip(196, 0.1, 'sawtooth', 0.08, 0, 392); blip(392, 0.12, 'sawtooth', 0.08, 0.08, 784); noise(0.25, 0.06, 0.1); },
    faint:   function () { blip(300, 0.3, 'triangle', 0.06, 0, 60); },
    win:     function () { blip(523, 0.09, 'square', 0.06); blip(659, 0.09, 'square', 0.06, 0.09); blip(784, 0.09, 'square', 0.06, 0.18); blip(1047, 0.18, 'square', 0.07, 0.27); },
    coin:    function () { blip(988, 0.05, 'square', 0.05); blip(1319, 0.12, 'square', 0.05, 0.05); },
    ball:    function () { blip(700, 0.05, 'square', 0.05, 0, 400); },
    shake:   function (i) { blip(320 - i * 40, 0.06, 'square', 0.05); },
    catch:   function () { blip(523, 0.08, 'square', 0.06); blip(523, 0.08, 'square', 0.06, 0.1); blip(784, 0.2, 'square', 0.07, 0.2); },
    flee:    function () { blip(400, 0.15, 'triangle', 0.06, 0, 100); },
    levelup: function () { blip(659, 0.07, 'square', 0.06); blip(784, 0.07, 'square', 0.06, 0.07); blip(988, 0.07, 'square', 0.06, 0.14); blip(1319, 0.15, 'square', 0.07, 0.21); },
    evolve:  function () { for (var i = 0; i < 6; i++) blip(300 + i * 120, 0.1, 'triangle', 0.05, i * 0.07); blip(1200, 0.3, 'square', 0.07, 0.45); },
    hatch:   function () { blip(400, 0.06, 'square', 0.05); noise(0.08, 0.05, 0.05); blip(800, 0.1, 'square', 0.06, 0.12); blip(1000, 0.15, 'square', 0.06, 0.2); },
    buy:     function () { blip(880, 0.06, 'square', 0.05); blip(1175, 0.1, 'square', 0.05, 0.06); },
    error:   function () { blip(180, 0.12, 'square', 0.06); blip(140, 0.15, 'square', 0.06, 0.1); },
    click:   function () { blip(660, 0.03, 'square', 0.03); },
    train:   function () { blip(440, 0.06, 'square', 0.05); blip(587, 0.08, 'square', 0.05, 0.05); },
    wipe:    function () { blip(392, 0.15, 'triangle', 0.07); blip(311, 0.15, 'triangle', 0.07, 0.15); blip(233, 0.3, 'triangle', 0.07, 0.3); },
    boss:    function () { blip(98, 0.25, 'sawtooth', 0.09); blip(98, 0.25, 'sawtooth', 0.09, 0.3); blip(131, 0.4, 'sawtooth', 0.09, 0.6); }
  };

  PC.SFX = {
    play: function (name, arg) {
      if (PC.State && PC.State.s.muted) return;
      try { if (FX[name]) FX[name](arg); } catch (e) { /* audio is optional */ }
    },
    unlock: function () { ac(); }
  };
})();
