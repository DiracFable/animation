/*
 * ui.js
 * Wires the on-page controls to the scene: play/pause, cadence, bell, fish
 * toss, camera shots, species and light, keyboard shortcuts, and the
 * cyclocomputer readout.
 */
PR.define('ui', function (THREE, PR) {
  'use strict';

  const PAUSE_PATH = 'M7 5h3.5v14H7zM13.5 5H17v14h-3.5z';
  const PLAY_PATH = 'M8 5.2v13.6L19 12z';
  const VIEWS = ['orbit', 'side', 'front', 'chase', 'cinema'];

  function bind(api) {
    const $ = (id) => document.getElementById(id);
    const play = $('play');
    const playLabel = $('playLabel');
    const playIcon = $('playIcon');
    const cadence = $('cadence');
    const cadOut = $('cadOut');
    const spd = $('spd');
    const cad = $('cad');
    const dst = $('dst');
    const speciesName = $('speciesName');
    const speciesLatin = $('speciesLatin');
    const dock = $('dock');
    const more = $('more');
    const fishBtn = $('fish');

    function setPaused(p) {
      api.setPaused(p);
      play.setAttribute('aria-pressed', String(p));
      playLabel.textContent = p ? 'Ride' : 'Pause';
      playIcon.setAttribute('d', p ? PLAY_PATH : PAUSE_PATH);
    }
    play.addEventListener('click', () => setPaused(!api.sim.paused));
    setPaused(api.sim.paused);

    function setCadence(v) {
      const n = Math.max(30, Math.min(120, Math.round(v)));
      cadence.value = String(n);
      cadOut.textContent = String(n);
      api.setCadence(n);
    }
    cadence.addEventListener('input', () => setCadence(+cadence.value));
    setCadence(+cadence.value);

    const ring = () => api.ringBell();
    const toss = () => {
      if (api.sim.paused) setPaused(false);
      api.tossFish();
    };
    $('bell').addEventListener('click', ring);
    fishBtn.addEventListener('click', toss);

    // Segmented groups: one pressed button per group.
    function group(id, attr, onPick) {
      const root = $(id);
      const buttons = [...root.querySelectorAll('button')];
      const select = (value) => {
        for (const b of buttons) b.setAttribute('aria-pressed', String(b.dataset[attr] === value));
      };
      for (const b of buttons) {
        b.addEventListener('click', () => {
          select(b.dataset[attr]);
          onPick(b.dataset[attr]);
        });
      }
      return select;
    }
    const selectView = group('viewSeg', 'view', (v) => api.setView(v));
    group('riderSeg', 'species', (v) => setSpecies(v));
    group('lightSeg', 'time', (v) => api.setTimeOfDay(v));
    api.ui.onMode = (m) => selectView(m);

    function setSpecies(name) {
      api.setSpecies(name);
      const info = api.pelican && api.pelican.speciesInfo(name);
      if (info) {
        speciesName.textContent = info.name;
        speciesLatin.textContent = info.latin;
      }
    }

    more.addEventListener('click', () => {
      const open = !dock.classList.contains('open');
      dock.classList.toggle('open', open);
      more.setAttribute('aria-expanded', String(open));
    });

    // Keyboard shortcuts (ignored while typing in or operating a control).
    window.addEventListener('keydown', (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const t = e.target;
      const inControl = t && (t.tagName === 'INPUT' || t.tagName === 'BUTTON' || t.tagName === 'TEXTAREA');
      const k = e.key.toLowerCase();
      if (k === ' ' && !inControl) {
        e.preventDefault();
        setPaused(!api.sim.paused);
      } else if (k === 'b') {
        ring();
      } else if (k === 'f') {
        toss();
      } else if (k >= '1' && k <= '5') {
        const v = VIEWS[+k - 1];
        selectView(v);
        api.setView(v);
      } else if (!inControl && (k === 'arrowup' || k === 'arrowdown')) {
        e.preventDefault();
        setCadence(+cadence.value + (k === 'arrowup' ? 5 : -5));
      }
    });

    // Cyclocomputer: refresh about ten times a second.
    let acc = 0;
    let lastT = performance.now();
    api.ui.onFrame = (sim) => {
      const now = performance.now();
      acc += now - lastT;
      lastT = now;
      if (acc < 100) return;
      acc = 0;
      spd.textContent = (sim.speed * 3.6).toFixed(1);
      cad.textContent = String(Math.round(sim.paused ? 0 : sim.rpm));
      dst.textContent = (sim.distance / 1000).toFixed(2);
      fishBtn.disabled = !!(api.pelican && api.pelican.busy);
    };

    setSpecies(api.pelican ? api.pelican.species : 'white');
  }

  return { bind };
});
