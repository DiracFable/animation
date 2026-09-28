/*
 * main.js
 * Creates the renderer, assembles bike + pelican + world, runs the ride
 * simulation and wires the on-page controls.
 */
PR.define('main', function (THREE, PR) {
  'use strict';
  const U = PR.util;
  const { TAU } = U;

  function start(opts = {}) {
    const stage = document.getElementById('stage');
    let renderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance', preserveDrawingBuffer: !!opts.preserveDrawingBuffer });
    } catch {
      PR.fail(
        'WebGL is switched off',
        'This scene needs WebGL. Try a current Chrome, Edge, Firefox or Safari with hardware acceleration turned on.'
      );
      return null;
    }
    // Start sharp; step the pixel ratio down if this device can't keep up.
    const quality = { dpr: Math.min(window.devicePixelRatio || 1, 2), min: 0.75, acc: 0, n: 0, wait: 2.5 };
    renderer.setPixelRatio(quality.dpr);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.toneMapping = THREE.NeutralToneMapping;
    renderer.toneMappingExposure = 1.0;
    stage.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(36, 1, 0.05, 5000);

    // The rig leans and sways; the bike and rider ride inside it.
    const rig = new THREE.Group();
    scene.add(rig);
    const bike = PR.bicycle.createBicycle();
    rig.add(bike.group);
    const pelican = PR.pelican.createPelican(bike);
    rig.add(pelican.group);
    const world = PR.world.createWorld(renderer, scene, { bike, rig });

    const reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const ui = { onMode: () => {} };
    const cam = PR.camera.createCameraRig(camera, renderer.domElement, {
      autoRotate: !reduceMotion,
      onUserMode: (m) => ui.onMode(m),
    });

    /* ---------------- ride simulation ---------------- */
    const sim = {
      cadence: 72, // target crank rpm
      rpm: 72, // actual, eases toward the target
      crankAngle: 0,
      wheelAngle: 0,
      distance: 0,
      speed: 0, // m/s
      time: 0,
      paused: !!reduceMotion,
    };
    const state = { crankAngle: 0, wheelAngle: 0, steerAngle: 0, pedalPitch: [0, 0], lean: 0 };

    function step(dt) {
      sim.time += dt;
      sim.rpm = U.damp(sim.rpm, sim.cadence, 2.2, dt);
      const omega = (sim.rpm / 60) * TAU;
      sim.crankAngle += omega * dt;
      sim.wheelAngle = sim.crankAngle * bike.gearRatio;
      sim.speed = omega * bike.gearRatio * bike.G.wheelR * bike.scale;
      sim.distance += sim.speed * dt;

      const c = sim.crankAngle;
      // Each downstroke rocks the bike a little and nudges the bars.
      const effort = U.clamp(sim.rpm / 90, 0.2, 1.4);
      state.crankAngle = c;
      state.wheelAngle = sim.wheelAngle;
      state.steerAngle = 0.022 * effort * Math.sin(c + 0.4) + 0.012 * Math.sin(sim.time * 0.7);
      state.lean = 0.018 * effort * Math.sin(c) + 0.006 * Math.sin(sim.time * 0.7 + 1);
      // Pedal pitch: toes dip on the back of the stroke, heel drops over the top.
      for (let k = 0; k < 2; k++) {
        const a = -c + k * Math.PI;
        state.pedalPitch[k] = -0.1 + 0.2 * Math.sin(a - 0.6);
      }
      rig.rotation.x = state.lean;
      bike.update(state, dt);
      pelican.update(dt, state, sim, camera);
      world.update(dt, sim, camera);
    }

    /* ---------------- resize ---------------- */
    function resize() {
      const w = stage.clientWidth || window.innerWidth;
      const h = stage.clientHeight || window.innerHeight;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    }
    resize();
    if (window.ResizeObserver) new ResizeObserver(resize).observe(stage);
    else window.addEventListener('resize', resize);

    /* ---------------- loop ---------------- */
    let last = performance.now();
    let external = false; // tests drive frames themselves
    const headWorld = new THREE.Vector3();
    function tick(rawDt) {
      const dt = sim.paused ? 0 : rawDt;
      step(dt);
      pelican.getHeadWorld(headWorld);
      cam.update(rawDt, { head: headWorld });
    }
    function renderFrame(rawDt) {
      tick(rawDt);
      renderer.render(scene, camera);
      if (ui.onFrame) ui.onFrame(sim);
    }
    function adaptQuality(frameDt) {
      quality.wait -= frameDt;
      if (quality.wait > 0) return;
      quality.acc += frameDt;
      quality.n += 1;
      if (quality.n < 90) return;
      const avg = quality.acc / quality.n;
      quality.acc = 0;
      quality.n = 0;
      if (avg > 1 / 40 && quality.dpr > quality.min) {
        quality.dpr = Math.max(quality.min, quality.dpr - (quality.dpr > 1.25 ? 0.5 : 0.25));
        renderer.setPixelRatio(quality.dpr);
        resize();
        quality.wait = 1.5;
      }
    }
    function frame(now) {
      const frameDt = Math.max(0, (now - last) / 1000);
      const rawDt = Math.min(0.05, frameDt);
      last = now;
      if (!external) {
        renderFrame(rawDt);
        if (frameDt < 0.5) adaptQuality(frameDt);
      }
      requestAnimationFrame(frame);
    }

    // Warm up one frame so shaders compile before the loader goes away.
    renderFrame(0);
    requestAnimationFrame(frame);

    const api = {
      THREE, renderer, scene, camera, rig, bike, pelican, world, cam, sim, ui,
      setPaused(p) { sim.paused = p; },
      setCadence(v) { sim.cadence = v; },
      ringBell() {
        bike.ringBell();
        PR.audio.bell();
        pelican.onBell();
      },
      tossFish() { return pelican.tossFish(); },
      setSpecies(name) { pelican.setSpecies(name); },
      setTimeOfDay(name) { world.setTimeOfDay(name); bike.setLamp(name === 'night'); },
      setView(m) { cam.setMode(m); },
      // Test hooks: take over the clock and step it deterministically.
      takeOver() { external = true; },
      advance(seconds, fps = 60) {
        const n = Math.max(1, Math.round(seconds * fps));
        for (let i = 0; i < n; i++) tick(1 / fps);
        renderer.render(scene, camera);
        if (ui.onFrame) ui.onFrame(sim);
      },
      snap(shot) { cam.snap(shot); },
      render() { renderFrame(0); },
    };
    PR.ui.bind(api);
    window.__pelican = api;
    PR.ready();
    return api;
  }

  return { start };
});
