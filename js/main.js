/* Poke-Click — boot & main loop */
(function () {
  'use strict';

  function boot() {
    var loaded = PC.State.load();
    var s = PC.State.s;

    PC.Battle.init();
    PC.UI.init();

    // offline progress for eggs/daycare & energy
    if (loaded) {
      var away = Date.now() - (s.lastSeen || Date.now());
      if (away > 5000) {
        PC.Eggs.applyOffline(away);
        PC.State.tickEnergy();
        if (away > 60000) PC.UI.toast('Welcome back! Your eggs kept incubating. 🥚', 'good');
      }
    }

    // first pointer unlocks audio (browser autoplay policy)
    var unlock = function () {
      PC.SFX.unlock();
      document.removeEventListener('pointerdown', unlock);
    };
    document.addEventListener('pointerdown', unlock);

    if (Object.keys(s.mons).length === 0 && !loaded) {
      PC.UI.starterModal();
    } else if (Object.keys(s.mons).length === 0) {
      // loaded a save with no mons at all (shouldn't happen, but recover)
      PC.UI.starterModal();
    } else {
      PC.Battle.startStage(Math.min(s.stage, s.bestStage));
    }

    // main loop
    var last = performance.now();
    function loop(now) {
      var dt = Math.min(100, now - last); // clamp long frames/tab switches
      last = now;
      if (!PC.UI.modalOpen) PC.Battle.tick(dt); // modals pause the battle (3DS style)
      PC.Train.tick(dt);
      PC.Eggs.tick(dt);
      PC.State.tickEnergy();
      PC.UI.frame(dt);
      requestAnimationFrame(loop);
    }
    requestAnimationFrame(loop);

    // autosave
    setInterval(PC.State.save, 10000);
    window.addEventListener('beforeunload', PC.State.save);

    // rAF stops in hidden tabs — credit that time to eggs/daycare on return
    var hiddenAt = 0;
    document.addEventListener('visibilitychange', function () {
      if (document.hidden) {
        hiddenAt = Date.now();
        PC.State.save();
      } else if (hiddenAt) {
        PC.Eggs.applyOffline(Date.now() - hiddenAt);
        hiddenAt = 0;
        PC.bus.emit('eggsChanged');
      }
    });

    // scale the console to fit the viewport
    function rescale() {
      var scaler = document.getElementById('scaler');
      var consoleEl = document.getElementById('console');
      var w = consoleEl.offsetWidth, hgt = consoleEl.offsetHeight;
      var scale = Math.min(1.15, (window.innerWidth - 8) / w, (window.innerHeight - 8) / hgt);
      scaler.style.transform = 'scale(' + scale + ')';
    }
    window.addEventListener('resize', rescale);
    rescale();
    setTimeout(rescale, 100);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
