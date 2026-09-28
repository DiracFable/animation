/*
 * audio.js
 * Synthesised sounds (no audio files): a two-strike bicycle bell and a gulp.
 * The audio context starts on the first user gesture, as browsers require.
 */
PR.define('audio', function () {
  'use strict';
  let ctx = null;
  let master = null;

  function context() {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = 0.9;
      master.connect(ctx.destination);
    }
    if (ctx.state === 'suspended') ctx.resume();
    return ctx;
  }

  // One strike of a small steel dome: inharmonic partials plus a slightly
  // detuned twin of the fundamental, which gives a bell its shimmer.
  function strike(a, t, level) {
    const out = a.createGain();
    out.gain.value = 0.16 * level;
    out.connect(master);
    const f0 = 2380;
    const partials = [[1, 1], [1.0045, 0.65], [2.73, 0.32], [5.32, 0.16], [8.83, 0.07]];
    for (const [ratio, amp] of partials) {
      const o = a.createOscillator();
      o.type = 'sine';
      o.frequency.value = f0 * ratio;
      const g = a.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(amp, t + 0.003);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 1.5 / Math.sqrt(ratio));
      o.connect(g);
      g.connect(out);
      o.start(t);
      o.stop(t + 1.7);
    }
    // The click of the striker.
    const len = Math.floor(a.sampleRate * 0.012);
    const buf = a.createBuffer(1, len, a.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = a.createBufferSource();
    src.buffer = buf;
    const hp = a.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 3000;
    const cg = a.createGain();
    cg.gain.value = 0.25 * level;
    src.connect(hp);
    hp.connect(cg);
    cg.connect(out);
    src.start(t);
  }

  function bell() {
    const a = context();
    if (!a) return;
    const t = a.currentTime + 0.01;
    strike(a, t, 1);
    strike(a, t + 0.17, 0.8);
  }

  function gulp() {
    const a = context();
    if (!a) return;
    const t = a.currentTime + 0.01;
    for (const [dt, f0, lvl] of [[0, 240, 0.32], [0.32, 180, 0.24]]) {
      const o = a.createOscillator();
      o.type = 'sine';
      o.frequency.setValueAtTime(f0, t + dt);
      o.frequency.exponentialRampToValueAtTime(62, t + dt + 0.22);
      const g = a.createGain();
      g.gain.setValueAtTime(0.0001, t + dt);
      g.gain.exponentialRampToValueAtTime(lvl, t + dt + 0.025);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dt + 0.26);
      o.connect(g);
      g.connect(master);
      o.start(t + dt);
      o.stop(t + dt + 0.3);
    }
  }

  return { bell, gulp, context };
});
