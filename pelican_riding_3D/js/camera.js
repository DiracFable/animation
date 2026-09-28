/*
 * camera.js
 * Orbit camera with damping, pinch zoom and a few framed shots. The bike stays
 * near the origin (the world scrolls past it), so every shot is relative to
 * the rider. A "Cinema" mode cuts between shots on its own.
 */
PR.define('camera', function (THREE, PR) {
  'use strict';
  const U = PR.util;

  // az: angle around the rider (0 = drive side, +pi/2 = in front), el: elevation.
  const SHOTS = {
    orbit: { az: 0.78, el: 0.14, dist: 3.9, tx: 0.12, ty: 0.86, tz: 0, fov: 36 },
    side: { az: 0.0, el: 0.05, dist: 3.6, tx: 0.06, ty: 0.8, tz: 0, fov: 36 },
    front: { az: 1.18, el: 0.03, dist: 2.7, tx: 0.2, ty: 0.98, tz: 0, fov: 38 },
    chase: { az: -2.35, el: 0.24, dist: 3.5, tx: 0.2, ty: 0.9, tz: 0, fov: 38 },
  };
  const CINEMA = [
    { az: 0.62, el: 0.12, dist: 3.9, tx: 0.12, ty: 0.86, tz: 0, fov: 36, drift: 0.035 },
    { az: 1.3, el: 0.01, dist: 2.4, tx: 0.25, ty: 1.02, tz: 0, fov: 40, drift: -0.03 },
    { focus: 'head', az: 0.95, el: 0.08, dist: 1.05, fov: 34, drift: 0.04 },
    { az: 0.18, el: 0.07, dist: 1.25, tx: -0.08, ty: 0.36, tz: 0.08, fov: 38, drift: 0.05 },
    { az: -0.55, el: 0.3, dist: 6.2, tx: 0.1, ty: 0.9, tz: 0, fov: 34, drift: 0.03 },
    { az: -2.1, el: 0.16, dist: 3.1, tx: 0.2, ty: 0.9, tz: 0, fov: 40, drift: -0.03 },
  ];

  function createCameraRig(camera, dom, opts = {}) {
    const cur = Object.assign({}, SHOTS.orbit);
    const goal = Object.assign({}, SHOTS.orbit);
    let mode = 'orbit';
    let lambda = 3;
    let idle = 0;
    let shotIndex = 0;
    let shotTime = 0;
    const autoRotate = opts.autoRotate !== false;
    const onUserMode = opts.onUserMode || (() => {});
    const focus = { head: new THREE.Vector3(0.4, 1.4, 0) };

    const wrapNear = (a, ref) => {
      while (a - ref > Math.PI) a -= Math.PI * 2;
      while (a - ref < -Math.PI) a += Math.PI * 2;
      return a;
    };

    function applyShot(s) {
      Object.assign(goal, s);
      if (s.focus === 'head') {
        goal.tx = focus.head.x;
        goal.ty = focus.head.y;
        goal.tz = focus.head.z;
      }
      goal.az = wrapNear(goal.az, cur.az);
    }

    function setMode(m) {
      mode = m;
      idle = 0;
      lambda = 2.2;
      if (m === 'cinema') {
        shotIndex = 0;
        shotTime = 0;
        applyShot(CINEMA[0]);
      } else if (SHOTS[m]) {
        applyShot(SHOTS[m]);
      }
    }

    /* ---------------- input ---------------- */
    const pointers = new Map();
    let pinchDist = 0;
    const takeControl = () => {
      idle = 0;
      lambda = 9;
      if (mode !== 'orbit') {
        mode = 'orbit';
        onUserMode('orbit');
      }
    };
    dom.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      dom.setPointerCapture(e.pointerId);
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pointers.size === 2) {
        const [a, b] = [...pointers.values()];
        pinchDist = Math.hypot(a.x - b.x, a.y - b.y);
      }
    });
    dom.addEventListener('pointermove', (e) => {
      const p = pointers.get(e.pointerId);
      if (!p) return;
      const dx = e.clientX - p.x;
      const dy = e.clientY - p.y;
      p.x = e.clientX;
      p.y = e.clientY;
      if (pointers.size === 1) {
        if (Math.abs(dx) + Math.abs(dy) < 0.5) return;
        takeControl();
        goal.az -= dx * 0.0065;
        goal.el = U.clamp(goal.el + dy * 0.0048, -0.04, 1.3);
      } else if (pointers.size === 2) {
        const [a, b] = [...pointers.values()];
        const d = Math.hypot(a.x - b.x, a.y - b.y);
        if (pinchDist > 0) {
          takeControl();
          goal.dist = U.clamp(goal.dist * (pinchDist / d), 0.8, 14);
        }
        pinchDist = d;
      }
    });
    const release = (e) => {
      pointers.delete(e.pointerId);
      pinchDist = 0;
    };
    dom.addEventListener('pointerup', release);
    dom.addEventListener('pointercancel', release);
    dom.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        takeControl();
        goal.dist = U.clamp(goal.dist * Math.exp(e.deltaY * 0.0011), 0.8, 14);
      },
      { passive: false }
    );

    /* ---------------- per frame ---------------- */
    const target = new THREE.Vector3();
    function update(dt, subject) {
      if (subject && subject.head) focus.head.copy(subject.head);
      idle += dt;

      if (mode === 'cinema') {
        shotTime += dt;
        const shot = CINEMA[shotIndex];
        goal.az += (shot.drift || 0) * dt;
        if (shot.focus === 'head') {
          goal.tx = focus.head.x;
          goal.ty = focus.head.y;
          goal.tz = focus.head.z;
        }
        if (shotTime > 6.5) {
          shotTime = 0;
          shotIndex = (shotIndex + 1) % CINEMA.length;
          applyShot(CINEMA[shotIndex]);
          lambda = 1.6;
        }
      } else if (mode === 'orbit' && autoRotate && idle > 8 && pointers.size === 0) {
        // A slow, gentle swing around the rider when nobody is steering the view.
        goal.az += dt * 0.05;
        lambda = 2;
      }

      const k = lambda;
      cur.az = U.damp(cur.az, goal.az, k, dt);
      cur.el = U.damp(cur.el, goal.el, k, dt);
      cur.dist = U.damp(cur.dist, goal.dist, k, dt);
      cur.tx = U.damp(cur.tx, goal.tx, k, dt);
      cur.ty = U.damp(cur.ty, goal.ty, k, dt);
      cur.tz = U.damp(cur.tz, goal.tz, k, dt);
      cur.fov = U.damp(cur.fov, goal.fov, k, dt);

      target.set(cur.tx, cur.ty, cur.tz);
      const ce = Math.cos(cur.el);
      // Step back on narrow (portrait) screens so the whole bike stays in frame.
      const dist = cur.dist * (camera.aspect < 1.25 ? Math.pow(1.25 / camera.aspect, 0.62) : 1);
      camera.position.set(
        target.x + dist * ce * Math.sin(cur.az),
        target.y + dist * Math.sin(cur.el),
        target.z + dist * ce * Math.cos(cur.az)
      );
      if (camera.position.y < 0.12) camera.position.y = 0.12;
      camera.lookAt(target);
      if (Math.abs(camera.fov - cur.fov) > 1e-3) {
        camera.fov = cur.fov;
        camera.updateProjectionMatrix();
      }
    }

    // Jump straight to a framing (used by tests and on first load).
    function snap(shot) {
      Object.assign(cur, shot);
      Object.assign(goal, shot);
    }

    return {
      update,
      setMode,
      snap,
      get mode() {
        return mode;
      },
      shots: SHOTS,
    };
  }

  return { createCameraRig };
});
