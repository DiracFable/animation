/*
 * world.js
 * The seaside: sky (also baked into the environment map), Gerstner-wave ocean
 * with shore foam, dunes, a plank boardwalk with a rope railing, lamps, palms,
 * beach umbrellas, a lifeguard tower, beach huts, a headland with a lighthouse,
 * gulls and a line of pelicans skimming the waves.
 *
 * The rider stays near the origin and the world scrolls toward -X by the
 * distance travelled, so every scrolling surface takes `uTravel` into account.
 */
PR.define('world', function (THREE, PR) {
  'use strict';
  const U = PR.util;
  const { TAU } = U;

  const SEA_LEVEL = -0.52;
  const SHORE_Z = -7.4; // where the beach meets the water at rest

  const PRESETS = {
    day: {
      sunDir: [0.42, 0.72, 0.55], sunColor: '#fff2dc', sunI: 3.1,
      hemiSky: '#d4e6ff', hemiGround: '#b39c7a', hemiI: 0.35,
      zenith: '#2c6bb4', horizon: '#bcd9ea', horizonAway: '#b3d2e6', below: '#9dbdc8', island: '#8aa0b0',
      glow: 0.35, sunSize: 0.022, disk: 14, clouds: 0.45, cloudLit: '#ffffff', cloudShade: '#b5c4d4',
      fogDensity: 0.0021, exposure: 1.0, env: 1.0,
      shallow: '#3aa19c', deep: '#0c4a5f', foam: '#f4fbff', stars: 0, lamps: 0,
    },
    sunset: {
      sunDir: [0.78, 0.15, -0.44], sunColor: '#ffb36b', sunI: 3.3,
      hemiSky: '#9fb2dc', hemiGround: '#6e5a48', hemiI: 0.34,
      zenith: '#3a5d9c', horizon: '#f8b271', horizonAway: '#e4ab94', below: '#a88a8e', island: '#7d6f86',
      glow: 1.0, sunSize: 0.028, disk: 7, clouds: 0.5, cloudLit: '#ffcfa3', cloudShade: '#8a7a9c',
      fogDensity: 0.0019, exposure: 1.02, env: 0.9,
      shallow: '#4b9896', deep: '#1b3d57', foam: '#fff0e0', stars: 0, lamps: 0.25,
    },
    night: {
      sunDir: [-0.38, 0.52, -0.76], sunColor: '#a8c3ff', sunI: 0.62,
      hemiSky: '#2b4270', hemiGround: '#14120f', hemiI: 0.5,
      zenith: '#030916', horizon: '#15243f', horizonAway: '#111d35', below: '#0b1523', island: '#0c1628',
      glow: 0.3, sunSize: 0.02, disk: 3, clouds: 0.35, cloudLit: '#3d4c68', cloudShade: '#121a29',
      fogDensity: 0.0028, exposure: 1.3, env: 1.0,
      shallow: '#1a3a48', deep: '#05121b', foam: '#9db3c7', stars: 1, lamps: 1,
    },
  };

  // Shared GLSL helpers. `ss` is a smoothstep that also accepts reversed edges.
  const GLSL_COMMON = /* glsl */ `
    float ss(float a, float b, float x) { float t = clamp((x - a) / (b - a), 0.0, 1.0); return t * t * (3.0 - 2.0 * t); }
    float hash12(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
    float vnoise(vec2 p) {
      vec2 i = floor(p); vec2 f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);
      return mix(mix(hash12(i), hash12(i + vec2(1.0, 0.0)), u.x), mix(hash12(i + vec2(0.0, 1.0)), hash12(i + vec2(1.0, 1.0)), u.x), u.y);
    }
    float fbm(vec2 p) {
      float s = 0.0; float a = 0.5;
      for (int i = 0; i < 5; i++) { s += a * vnoise(p); p = p * 2.03 + vec2(17.1, 3.7); a *= 0.5; }
      return s;
    }
  `;

  // Terrain height: identical in GLSL (vertex shader) and JS (prop placement).
  const GLSL_TERRAIN = /* glsl */ `
    float terrainH(float x, float z) {
      float b;
      if (z > 1.8) b = -0.32 + 0.55 * ss(1.8, 8.0, z);
      else if (z > -1.8) b = -0.32;
      else b = -0.32 - 0.30 * ss(-1.8, -11.0, z) - 0.04 * max(0.0, -11.0 - z);
      float m = ss(2.4, 6.5, z);
      float d = 0.25 + 0.22 * sin(0.13 * x + 0.31 * z) + 0.14 * sin(0.29 * x - 0.23 * z + 1.7) + 0.08 * sin(0.61 * x + 0.47 * z + 0.3);
      float r = 0.018 * sin(1.7 * x + 2.0 * sin(0.4 * z)) * ss(-2.5, -4.0, z) * ss(-10.5, -8.0, z);
      return b + m * d + r;
    }
  `;
  function terrainH(x, z) {
    const ss = U.smoothstep;
    let b;
    if (z > 1.8) b = -0.32 + 0.55 * ss(1.8, 8.0, z);
    else if (z > -1.8) b = -0.32;
    else b = -0.32 - 0.3 * ss(-1.8, -11.0, z) - 0.04 * Math.max(0, -11.0 - z);
    const m = ss(2.4, 6.5, z);
    const d = 0.25 + 0.22 * Math.sin(0.13 * x + 0.31 * z) + 0.14 * Math.sin(0.29 * x - 0.23 * z + 1.7) + 0.08 * Math.sin(0.61 * x + 0.47 * z + 0.3);
    const r = 0.018 * Math.sin(1.7 * x + 2.0 * Math.sin(0.4 * z)) * ss(-2.5, -4.0, z) * ss(-10.5, -8.0, z);
    return b + m * d + r;
  }

  /* ------------------------------------------------------------------ */
  /* Textures                                                            */
  /* ------------------------------------------------------------------ */

  function plankTexture() {
    // 8 planks across 1.2 m of travel; each plank spans the full 3.2 m deck width.
    return U.canvasTexture(512, 1024, (ctx, w, h) => {
      const r = U.rng(7);
      const noise = U.makeNoise2(11);
      const pw = w / 8;
      ctx.fillStyle = '#2a2119';
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 8; i++) {
        const x0 = i * pw + 2;
        const base = [150 + r() * 26, 128 + r() * 22, 104 + r() * 18];
        const img = ctx.createImageData(Math.ceil(pw - 4), h);
        const seed = r() * 100;
        for (let y = 0; y < h; y++) {
          for (let x = 0; x < img.width; x++) {
            const grain = noise(x * 0.09 + seed, y * 0.006 + seed) * 0.6 + noise(x * 0.4 + seed, y * 0.02) * 0.25;
            const streak = Math.sin((x + grain * 18) * 0.55) * 0.5 + 0.5;
            const k = 0.84 + grain * 0.2 + streak * 0.08;
            const edge = Math.min(x, img.width - 1 - x) < 2 ? 0.8 : 1;
            const o = (y * img.width + x) * 4;
            img.data[o] = base[0] * k * edge;
            img.data[o + 1] = base[1] * k * edge;
            img.data[o + 2] = base[2] * k * edge;
            img.data[o + 3] = 255;
          }
        }
        ctx.putImageData(img, x0, 0);
        // Nail heads where the plank crosses a joist.
        ctx.fillStyle = 'rgba(40, 34, 30, 0.8)';
        for (const jy of [0.03, 0.27, 0.52, 0.76, 0.97]) {
          for (const dx of [0.28, 0.72]) {
            ctx.beginPath();
            ctx.arc(x0 + dx * (pw - 4), jy * h, 2.2, 0, TAU);
            ctx.fill();
          }
        }
        // A knot or two.
        for (let k = 0; k < 2; k++) {
          if (r() < 0.5) continue;
          const kx = x0 + (0.2 + r() * 0.6) * (pw - 4), ky = r() * h;
          const g = ctx.createRadialGradient(kx, ky, 0, kx, ky, 7);
          g.addColorStop(0, 'rgba(70,50,35,0.9)');
          g.addColorStop(1, 'rgba(70,50,35,0)');
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.ellipse(kx, ky, 5, 9, 0, 0, TAU);
          ctx.fill();
        }
      }
    });
  }

  function fasciaTexture() {
    return U.canvasTexture(512, 64, (ctx, w, h) => {
      const noise = U.makeNoise2(5);
      const img = ctx.createImageData(w, h);
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          const g = noise(x * 0.01, y * 0.25) * 0.5 + 0.5;
          const k = 0.75 + g * 0.25;
          const o = (y * w + x) * 4;
          img.data[o] = 118 * k; img.data[o + 1] = 98 * k; img.data[o + 2] = 80 * k; img.data[o + 3] = 255;
        }
      }
      ctx.putImageData(img, 0, 0);
      ctx.fillStyle = 'rgba(30,24,20,0.7)';
      ctx.fillRect(0, h / 2 - 1, w, 2);
    });
  }

  function sandTextures() {
    const size = 256;
    const noise = U.makeNoise2(21);
    const r = U.rng(3);
    const height = new Float32Array(size * size);
    const map = U.canvasTexture(size, size, (ctx, w, h) => {
      const img = ctx.createImageData(w, h);
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          const low = U.fbm(noise, x / 64, y / 64, 3, 4, 4);
          const grain = r();
          const ripple = Math.sin((x + noise(x / 40, y / 40, 6.4, 6.4) * 30) * 0.19) * 0.5 + 0.5;
          height[y * w + x] = grain * 0.35 + ripple * 0.65 + low;
          const k = 0.92 + low * 0.1 + (grain - 0.5) * 0.12;
          const o = (y * w + x) * 4;
          img.data[o] = 226 * k; img.data[o + 1] = 207 * k; img.data[o + 2] = 170 * k; img.data[o + 3] = 255;
        }
      }
      ctx.putImageData(img, 0, 0);
    });
    const normal = U.normalMapFromHeight(height, size, size, 2.2);
    return { map, normal };
  }

  function waterNormalTexture() {
    const size = 256;
    const noise = U.makeNoise2(33);
    const height = new Float32Array(size * size);
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const u = x / size, v = y / size;
        height[y * size + x] = U.fbm(noise, u * 8, v * 8, 4, 8, 8) + 0.35 * Math.sin((u + v * 0.3) * TAU * 6 + noise(u * 4, v * 4, 4, 4) * 3);
      }
    }
    return U.normalMapFromHeight(height, size, size, 6);
  }

  function stripeTexture(colors, n, vertical = true) {
    return U.canvasTexture(256, 256, (ctx, w, h) => {
      for (let i = 0; i < n; i++) {
        ctx.fillStyle = colors[i % colors.length];
        if (vertical) ctx.fillRect((i / n) * w, 0, w / n + 1, h);
        else ctx.fillRect(0, (i / n) * h, w, h / n + 1);
      }
    });
  }

  function frondTexture() {
    return U.canvasTexture(256, 64, (ctx, w, h) => {
      ctx.clearRect(0, 0, w, h);
      ctx.lineCap = 'round';
      for (let i = 0; i < 46; i++) {
        const t = i / 46;
        const x = 8 + t * (w - 18);
        const len = (h * 0.48) * Math.sin(Math.PI * Math.min(1, 0.12 + t * 0.95)) + 2;
        for (const s of [-1, 1]) {
          const g = 90 + (i % 3) * 12;
          ctx.strokeStyle = `rgb(${38 + (i % 4) * 6},${g},${40})`;
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.moveTo(x, h / 2);
          ctx.quadraticCurveTo(x + 6, h / 2 + s * len * 0.5, x + 12, h / 2 + s * len);
          ctx.stroke();
        }
      }
      ctx.strokeStyle = '#6b7a3a';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(2, h / 2);
      ctx.lineTo(w - 4, h / 2);
      ctx.stroke();
    });
  }

  /* ------------------------------------------------------------------ */
  /* Geometry helpers                                                    */
  /* ------------------------------------------------------------------ */

  // A flat XZ grid with rows/columns packed densely near the origin.
  function denseGrid(xHalf, nx, px, z0, z1, nz, pz) {
    const pos = [];
    const idx = [];
    for (let j = 0; j <= nz; j++) {
      const v = j / nz;
      const z = z0 + (z1 - z0) * Math.pow(v, pz);
      for (let i = 0; i <= nx; i++) {
        const u = (i / nx) * 2 - 1;
        const x = Math.sign(u) * xHalf * Math.pow(Math.abs(u), px);
        pos.push(x, 0, z);
      }
    }
    for (let j = 0; j < nz; j++) {
      for (let i = 0; i < nx; i++) {
        const a = j * (nx + 1) + i, b = a + 1, c = a + nx + 1, d = c + 1;
        idx.push(a, c, b, b, c, d);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(new Array(pos.length).fill(0).map((_, k) => (k % 3 === 1 ? 1 : 0)), 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(new Array((pos.length / 3) * 2).fill(0), 2));
    geo.setIndex(idx);
    return geo;
  }

  const std = (color, extra = {}) => new THREE.MeshStandardMaterial(Object.assign({ color, roughness: 0.8 }, extra));

  function shadowAll(obj, cast = true, receive = false) {
    obj.traverse((o) => {
      if (o.isMesh) {
        o.castShadow = cast;
        o.receiveShadow = receive;
      }
    });
    return obj;
  }

  /* ------------------------------------------------------------------ */
  /* Props                                                               */
  /* ------------------------------------------------------------------ */

  function buildLamp(mats) {
    const g = new THREE.Group();
    const iron = mats.iron;
    const parts = [];
    parts.push(new THREE.CylinderGeometry(0.11, 0.15, 0.35, 12).translate(0, 0.175, 0));
    parts.push(new THREE.CylinderGeometry(0.05, 0.065, 3.1, 10).translate(0, 1.85, 0));
    parts.push(new THREE.TorusGeometry(0.07, 0.012, 6, 16).rotateX(Math.PI / 2).translate(0, 0.9, 0));
    parts.push(new THREE.CylinderGeometry(0.075, 0.05, 0.12, 12).translate(0, 3.42, 0));
    // Lantern cage: base plate, four posts and a roof.
    parts.push(new THREE.CylinderGeometry(0.14, 0.11, 0.05, 4).rotateY(Math.PI / 4).translate(0, 3.5, 0));
    for (let i = 0; i < 4; i++) {
      const a = Math.PI / 4 + (i * Math.PI) / 2;
      parts.push(new THREE.BoxGeometry(0.018, 0.34, 0.018).translate(Math.cos(a) * 0.13, 3.7, Math.sin(a) * 0.13));
    }
    parts.push(new THREE.ConeGeometry(0.22, 0.2, 4).rotateY(Math.PI / 4).translate(0, 3.97, 0));
    parts.push(new THREE.SphereGeometry(0.035, 8, 6).translate(0, 4.09, 0));
    const body = new THREE.Mesh(U.mergeGeometries(parts), iron);
    g.add(body);
    const glass = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.1, 0.33, 4, 1, true).rotateY(Math.PI / 4), mats.lampGlass);
    glass.position.y = 3.7;
    g.add(glass);
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.05, 12, 8), mats.bulb);
    bulb.position.y = 3.68;
    g.add(bulb);
    shadowAll(g, true, false);
    glass.castShadow = false;
    bulb.castShadow = false;
    g.userData.head = new THREE.Vector3(0, 3.68, 0);
    return g;
  }

  function buildBench(mats) {
    const g = new THREE.Group();
    const wood = [];
    const iron = [];
    for (let i = 0; i < 4; i++) wood.push(new THREE.BoxGeometry(1.7, 0.03, 0.09).translate(0, 0.45, -0.18 + i * 0.12));
    for (let i = 0; i < 3; i++) {
      wood.push(new THREE.BoxGeometry(1.7, 0.09, 0.03).rotateX(-0.18).translate(0, 0.62 + i * 0.12, 0.25 + i * 0.02));
    }
    for (const x of [-0.72, 0.72]) {
      iron.push(new THREE.BoxGeometry(0.06, 0.45, 0.5).translate(x, 0.225, 0.02));
      iron.push(new THREE.BoxGeometry(0.05, 0.5, 0.05).rotateX(-0.18).translate(x, 0.72, 0.28));
    }
    g.add(new THREE.Mesh(U.mergeGeometries(wood), mats.benchWood));
    g.add(new THREE.Mesh(U.mergeGeometries(iron), mats.iron));
    return shadowAll(g, true, true);
  }

  function buildPalm(mats, seed, height) {
    const r = U.rng(seed);
    const g = new THREE.Group();
    const lean = new THREE.Vector3((r() - 0.5) * 1.2, 0, (r() - 0.5) * 1.2);
    const top = new THREE.Vector3(lean.x, height, lean.z);
    const curve = new THREE.QuadraticBezierCurve3(
      new THREE.Vector3(0, -0.2, 0),
      new THREE.Vector3(lean.x * 0.1, height * 0.55, lean.z * 0.1),
      top
    );
    const trunkGeo = U.taperedTube(curve, (t) => U.lerp(0.19, 0.12, t) * (1 + 0.06 * Math.sin(t * 90)), 40, 10);
    const uv = trunkGeo.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setY(i, uv.getY(i) * height * 3);
    const trunk = new THREE.Mesh(trunkGeo, mats.trunk);
    g.add(trunk);
    const crown = new THREE.Group();
    crown.position.copy(top);
    g.add(crown);
    const nF = 11;
    const fronds = [];
    const m = new THREE.Matrix4();
    for (let i = 0; i < nF; i++) {
      const a = (i / nF) * TAU + r() * 0.4;
      const len = 1.9 + r() * 0.8;
      const droop = 0.6 + r() * 0.5;
      const rise = 0.35 + r() * 0.35;
      const frondGeo = U.gridGeometry(14, 2, (ii, jj, out) => {
        const t = ii / 14;
        const w = 0.34 * Math.sin(Math.PI * Math.min(1, 0.1 + t)) * (jj - 1);
        const x = t * len;
        const y = rise * Math.sin(t * Math.PI * 0.7) - droop * t * t * 1.3;
        out.set(x, y + Math.abs(w) * 0.25, w);
      });
      // The leaf texture runs along u, so swap the grid's (across, along) coordinates.
      const fuv = frondGeo.attributes.uv;
      for (let k = 0; k < fuv.count; k++) fuv.setXY(k, fuv.getY(k), fuv.getX(k));
      m.makeRotationFromEuler(new THREE.Euler((r() - 0.5) * 0.3, a, 0, 'YXZ'));
      frondGeo.applyMatrix4(m);
      fronds.push(frondGeo);
    }
    crown.add(new THREE.Mesh(U.mergeGeometries(fronds), mats.frond));
    const nuts = [];
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * TAU;
      nuts.push(new THREE.SphereGeometry(0.09, 10, 8).translate(Math.cos(a) * 0.14, -0.12, Math.sin(a) * 0.14));
    }
    crown.add(new THREE.Mesh(U.mergeGeometries(nuts), mats.coconut));
    crown.userData.phase = r() * TAU;
    g.userData.crown = crown;
    return shadowAll(g, true, false);
  }

  function buildUmbrella(mats, colors, seed) {
    const r = U.rng(seed);
    const g = new THREE.Group();
    const tilt = new THREE.Group();
    tilt.rotation.z = (r() - 0.5) * 0.35;
    tilt.rotation.x = (r() - 0.5) * 0.35;
    g.add(tilt);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 2.2, 8), mats.pole);
    pole.position.y = 1.0;
    tilt.add(pole);
    const tex = stripeTexture(colors, 16);
    const canopy = new THREE.Mesh(
      new THREE.ConeGeometry(1.1, 0.42, 16, 1, true),
      new THREE.MeshStandardMaterial({ map: tex, roughness: 0.75, side: THREE.DoubleSide })
    );
    canopy.position.y = 2.0;
    tilt.add(canopy);
    const towel = new THREE.Mesh(
      new THREE.BoxGeometry(0.85, 0.015, 1.7),
      new THREE.MeshStandardMaterial({ map: stripeTexture([colors[0], '#f7f3ea', colors[1] || colors[0]], 9, false), roughness: 0.95 })
    );
    towel.position.set(0.9 + r() * 0.3, 0.01, (r() - 0.5) * 0.6);
    towel.rotation.y = (r() - 0.5) * 0.6;
    g.add(towel);
    return shadowAll(g, true, true);
  }

  function buildLifeguardTower(mats) {
    const g = new THREE.Group();
    const white = mats.paintWhite, red = mats.paintRed;
    for (const x of [-0.8, 0.8]) {
      for (const z of [-0.7, 0.7]) {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(0.1, 1.9, 0.1), white);
        leg.position.set(x, 0.95, z);
        g.add(leg);
      }
    }
    const deck = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.08, 1.9), white);
    deck.position.y = 1.9;
    g.add(deck);
    const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.8, 1.1, 1.5), red);
    cabin.position.set(0, 2.5, 0.1);
    g.add(cabin);
    const windowMat = new THREE.MeshStandardMaterial({ color: 0x1d2d3a, roughness: 0.15, metalness: 0.4 });
    const win = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.45, 0.02), windowMat);
    win.position.set(0, 2.65, 0.86);
    g.add(win);
    const roof = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 1.45, 0.55, 4, 1), white);
    roof.rotation.y = Math.PI / 4;
    roof.scale.set(1.25, 1, 1.05);
    roof.position.set(0, 3.33, 0.1);
    g.add(roof);
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(1.82, 0.14, 1.52), white);
    stripe.position.set(0, 2.1, 0.1);
    g.add(stripe);
    const ramp = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.05, 2.6), white);
    ramp.position.set(0.4, 0.95, -1.95);
    ramp.rotation.x = -0.8;
    g.add(ramp);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 1.5, 6), mats.pole);
    pole.position.set(0.75, 4.1, 0.1);
    g.add(pole);
    const flag = new THREE.Mesh(new THREE.PlaneGeometry(0.55, 0.35), new THREE.MeshStandardMaterial({ color: 0xd8342a, side: THREE.DoubleSide, roughness: 0.8 }));
    flag.position.set(1.03, 4.65, 0.1);
    g.add(flag);
    g.userData.flag = flag;
    return shadowAll(g, true, true);
  }

  function buildHut(color, seed) {
    const r = U.rng(seed);
    const g = new THREE.Group();
    const wall = new THREE.MeshStandardMaterial({ color, roughness: 0.7 });
    const trim = new THREE.MeshStandardMaterial({ color: 0xf6f1e6, roughness: 0.6 });
    const body = new THREE.Mesh(new THREE.BoxGeometry(2.0, 1.9, 1.8), wall);
    body.position.y = 0.95;
    g.add(body);
    const roofShape = new THREE.Shape();
    roofShape.moveTo(-1.18, 0);
    roofShape.lineTo(0, 0.75);
    roofShape.lineTo(1.18, 0);
    roofShape.closePath();
    const roof = new THREE.Mesh(new THREE.ExtrudeGeometry(roofShape, { depth: 2.0, bevelEnabled: false }), trim);
    roof.position.set(0, 1.9, -1.0);
    g.add(roof);
    const door = new THREE.Mesh(new THREE.BoxGeometry(0.8, 1.45, 0.04), trim);
    door.position.set(r() < 0.5 ? -0.35 : 0.35, 0.78, -0.92);
    g.add(door);
    return shadowAll(g, true, true);
  }

  function buildGull() {
    const g = new THREE.Group();
    const white = new THREE.MeshStandardMaterial({ color: 0xf4f4f2, roughness: 0.7 });
    const grey = new THREE.MeshStandardMaterial({ color: 0x9aa4ad, roughness: 0.7, side: THREE.DoubleSide });
    const black = new THREE.MeshStandardMaterial({ color: 0x1b1b1d, roughness: 0.7, side: THREE.DoubleSide });
    const body = new THREE.Mesh(new THREE.SphereGeometry(0.1, 12, 8), white);
    body.scale.set(2.1, 0.8, 0.8);
    g.add(body);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.055, 10, 8), white);
    head.position.set(0.22, 0.04, 0);
    g.add(head);
    const beak = new THREE.Mesh(new THREE.ConeGeometry(0.014, 0.07, 6), new THREE.MeshStandardMaterial({ color: 0xf2c230 }));
    beak.rotation.z = -Math.PI / 2;
    beak.position.set(0.3, 0.035, 0);
    g.add(beak);
    const tail = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.01, 0.1), white);
    tail.position.set(-0.24, 0, 0);
    g.add(tail);
    const wings = [];
    for (const s of [-1, 1]) {
      const inner = new THREE.Group();
      inner.position.set(0.02, 0.03, s * 0.05);
      const innerMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.2, 0.36).rotateX(-Math.PI / 2).translate(0, 0, s * 0.18), grey);
      inner.add(innerMesh);
      const outer = new THREE.Group();
      outer.position.set(0, 0, s * 0.36);
      const outerMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.16, 0.3).rotateX(-Math.PI / 2).translate(-0.02, 0, s * 0.15), black);
      outer.add(outerMesh);
      inner.add(outer);
      g.add(inner);
      wings.push({ inner, outer, s });
    }
    g.userData.wings = wings;
    return g;
  }

  // A distant pelican in flight: neck folded back, bill resting on the breast.
  function buildFlyingPelican(bodyMat, darkMat, billMat) {
    const g = new THREE.Group();
    const body = new THREE.Mesh(new THREE.SphereGeometry(0.2, 14, 10), bodyMat);
    body.scale.set(2.2, 0.85, 0.9);
    g.add(body);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.1, 12, 8), bodyMat);
    head.position.set(0.36, 0.12, 0);
    g.add(head);
    const bill = new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.62, 8), billMat);
    bill.rotation.z = -Math.PI / 2 - 0.35;
    bill.position.set(0.66, 0.0, 0);
    bill.scale.set(1, 1, 0.8);
    g.add(bill);
    const wings = [];
    for (const s of [-1, 1]) {
      const inner = new THREE.Group();
      inner.position.set(0.05, 0.08, s * 0.12);
      const iw = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.75).rotateX(-Math.PI / 2).translate(0, 0, s * 0.37), bodyMat);
      inner.add(iw);
      const outer = new THREE.Group();
      outer.position.set(0, 0, s * 0.74);
      const ow = new THREE.Mesh(new THREE.PlaneGeometry(0.34, 0.62).rotateX(-Math.PI / 2).translate(-0.02, 0, s * 0.3), darkMat);
      outer.add(ow);
      inner.add(outer);
      g.add(inner);
      wings.push({ inner, outer, s });
    }
    g.userData.wings = wings;
    return g;
  }

  function buildHeadland(mats) {
    const g = new THREE.Group();
    const geo = new THREE.SphereGeometry(1, 96, 48, 0, TAU, 0, Math.PI / 2);
    const noise = U.makeNoise2(77);
    const pos = geo.attributes.position;
    const col = new Float32Array(pos.count * 3);
    const grass = new THREE.Color(0x5f7a3e), rock = new THREE.Color(0xa38d6d), dark = new THREE.Color(0x6e5d4a);
    const c = new THREE.Color();
    for (let i = 0; i < pos.count; i++) {
      let x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
      const n = U.fbm(noise, x * 3 + 5, z * 3 + 5, 4);
      // Flat-topped cliffs: squash the dome and steepen the sides.
      const top = Math.pow(Math.max(0, y), 0.35);
      const scale = 1 + n * 0.35;
      x *= scale;
      z *= scale;
      y = top * (0.8 + n * 0.5);
      pos.setXYZ(i, x, y, z);
      const steep = U.smoothstep(0.55, 0.9, top);
      c.copy(dark).lerp(rock, U.smoothstep(0.1, 0.5, top)).lerp(grass, steep);
      col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geo.computeVertexNormals();
    const land = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 }));
    land.scale.set(170, 52, 90);
    g.add(land);

    // Lighthouse on the crest.
    const lh = new THREE.Group();
    const towerTex = stripeTexture(['#f4f1ea', '#c8342b'], 6, false);
    towerTex.wrapS = THREE.RepeatWrapping;
    const tower = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 3.1, 18, 20), new THREE.MeshStandardMaterial({ map: towerTex, roughness: 0.6 }));
    tower.position.y = 9;
    lh.add(tower);
    const gallery = new THREE.Mesh(new THREE.CylinderGeometry(3.0, 3.0, 0.6, 20), mats.iron);
    gallery.position.y = 18.3;
    lh.add(gallery);
    const lantern = new THREE.Mesh(new THREE.CylinderGeometry(1.7, 1.7, 2.6, 16), mats.lighthouseGlass);
    lantern.position.y = 19.9;
    lh.add(lantern);
    const cap = new THREE.Mesh(new THREE.ConeGeometry(2.1, 1.8, 16), mats.iron);
    cap.position.y = 22.1;
    lh.add(cap);
    const beamGeo = new THREE.ConeGeometry(9, 120, 24, 1, true);
    beamGeo.translate(0, -60, 0);
    beamGeo.rotateZ(Math.PI / 2);
    const beam = new THREE.Mesh(beamGeo, mats.beam);
    beam.position.y = 19.9;
    const beamPivot = new THREE.Group();
    beamPivot.position.y = 0;
    beamPivot.add(beam);
    const beam2 = beam.clone();
    beam2.rotation.y = Math.PI;
    beamPivot.add(beam2);
    lh.add(beamPivot);
    lh.position.set(-30, 50, 10);
    g.add(lh);
    g.userData.beam = beamPivot;
    return g;
  }

  /* ------------------------------------------------------------------ */
  /* The world                                                           */
  /* ------------------------------------------------------------------ */

  function createWorld(renderer, scene, ctx) {
    const uni = {
      uTime: { value: 0 },
      uTravel: { value: 0 },
    };

    /* ---------------- sky ---------------- */
    const skyUniforms = {
      uSunDir: { value: new THREE.Vector3(0, 1, 0) },
      uZenith: { value: new THREE.Color() },
      uHorizon: { value: new THREE.Color() },
      uHorizonAway: { value: new THREE.Color() },
      uBelow: { value: new THREE.Color() },
      uSunColor: { value: new THREE.Color() },
      uCloudLit: { value: new THREE.Color() },
      uCloudShade: { value: new THREE.Color() },
      uSunSize: { value: 0.02 },
      uGlow: { value: 1 },
      uDisk: { value: 8 },
      uClouds: { value: 0.5 },
      uStars: { value: 0 },
      uDrift: { value: 0 },
      uTime: uni.uTime,
    };
    const skyMat = new THREE.ShaderMaterial({
      uniforms: skyUniforms,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      toneMapped: false,
      vertexShader: /* glsl */ `
        varying vec3 vDir;
        void main() {
          vDir = position;
          vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          gl_Position = p.xyww;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uSunDir, uZenith, uHorizon, uHorizonAway, uBelow, uSunColor, uCloudLit, uCloudShade;
        uniform float uSunSize, uGlow, uDisk, uClouds, uStars, uDrift, uTime;
        varying vec3 vDir;
        ${GLSL_COMMON}
        void main() {
          vec3 d = normalize(vDir);
          float h = d.y;
          float mu = dot(d, uSunDir);
          float t = pow(clamp(h, 0.0, 1.0), 0.42);
          // The horizon is warmer toward the sun and cooler (pinker at dusk) away from it.
          float az = dot(normalize(d.xz + 1e-5), normalize(uSunDir.xz + 1e-5)) * 0.5 + 0.5;
          vec3 horizon = mix(uHorizonAway, uHorizon, az * az);
          vec3 col = mix(horizon, uZenith, t);
          col += uSunColor * uGlow * (0.24 * pow(max(mu, 0.0), 3.0) * (1.0 - t * 0.7) + 0.45 * pow(max(mu, 0.0), 28.0));
          col = mix(col, uBelow, ss(0.0, -0.05, h));
          float cloud = 0.0;
          if (h > 0.0) {
            vec2 uv = d.xz / (h + 0.07) * 0.85 + vec2(uDrift, uDrift * 0.35);
            float n = fbm(uv * 0.5) * 0.72 + fbm(uv * 2.2 + 9.0) * 0.28;
            float cov = mix(0.7, 0.45, uClouds);
            cloud = ss(cov, cov + 0.2, n) * ss(0.0, 0.14, h) * (1.0 - ss(0.5, 0.95, h));
            float lit = clamp(0.5 + 0.5 * mu, 0.0, 1.0);
            vec3 cc = mix(uCloudShade, uCloudLit, lit * lit);
            cc += uSunColor * uGlow * 0.5 * pow(max(mu, 0.0), 10.0);
            col = mix(col, cc, cloud * 0.92);
          }
          float disk = ss(cos(uSunSize), cos(uSunSize * 0.75), mu) * (1.0 - cloud * 0.85);
          col = mix(col, uSunColor * uDisk, disk);
          if (uStars > 0.0 && h > 0.0) {
            vec2 sp = d.xz / (h + 0.35) * 170.0;
            vec2 cell = floor(sp);
            float r = hash12(cell);
            vec2 off = vec2(hash12(cell + 3.1), hash12(cell + 7.7)) - 0.5;
            float dd = length(fract(sp) - 0.5 - off * 0.6);
            float star = step(0.982, r) * ss(0.09, 0.0, dd) * (0.65 + 0.35 * sin(uTime * 2.3 + r * 60.0));
            col += vec3(star) * uStars * ss(0.02, 0.3, h) * (1.0 - cloud);
          }
          gl_FragColor = vec4(col, 1.0);
          #include <colorspace_fragment>
        }
      `,
    });
    const skyGeo = new THREE.SphereGeometry(2000, 48, 24);
    const sky = new THREE.Mesh(skyGeo, skyMat);
    sky.renderOrder = -10;
    sky.frustumCulled = false;
    scene.add(sky);

    // Environment map: the same sky rendered into a PMREM cube.
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envScene = new THREE.Scene();
    envScene.add(new THREE.Mesh(skyGeo, skyMat));
    let envRT = null;
    function bakeEnvironment() {
      const next = pmrem.fromScene(envScene, 0, 0.1, 5000);
      if (envRT) envRT.dispose();
      envRT = next;
      scene.environment = envRT.texture;
    }

    /* ---------------- lights ---------------- */
    const sun = new THREE.DirectionalLight(0xffffff, 3);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    Object.assign(sun.shadow.camera, { left: -4.5, right: 4.5, top: 4.5, bottom: -4.5, near: 1, far: 90 });
    sun.shadow.bias = -0.0003;
    sun.shadow.normalBias = 0.015;
    sun.shadow.radius = 2.5;
    scene.add(sun, sun.target);
    const hemi = new THREE.HemisphereLight(0xffffff, 0x886644, 0.3);
    scene.add(hemi);

    scene.fog = new THREE.FogExp2(0xbcd9ea, 0.002);

    /* ---------------- ocean ---------------- */
    const waterNormal = waterNormalTexture();
    const oceanUniforms = {
      uWaterNormal: { value: waterNormal },
      uShallow: { value: new THREE.Color() },
      uDeep: { value: new THREE.Color() },
      uFoam: { value: new THREE.Color() },
      uShoreZ: { value: SHORE_Z },
    };
    const oceanMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.06, metalness: 0 });
    oceanMat.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, uni, oceanUniforms);
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
          uniform float uTime; uniform float uTravel;
          varying vec3 vWPos; varying vec3 vWaveN;
          vec3 gerstner(vec4 wave, float amp, vec2 p, inout vec3 tangent, inout vec3 binormal) {
            float steep = wave.z * amp; float wl = wave.w;
            float k = 6.2831853 / wl; float c = sqrt(9.8 / k); vec2 d = normalize(wave.xy);
            float f = k * (dot(d, p) - c * uTime);
            float a = steep / k;
            tangent += vec3(-d.x * d.x * (steep * sin(f)), d.x * (steep * cos(f)), -d.x * d.y * (steep * sin(f)));
            binormal += vec3(-d.x * d.y * (steep * sin(f)), d.y * (steep * cos(f)), -d.y * d.y * (steep * sin(f)));
            return vec3(d.x * (a * cos(f)), a * sin(f), d.y * (a * cos(f)));
          }
          ${GLSL_COMMON}`
        )
        .replace(
          '#include <beginnormal_vertex>',
          `vec2 wp = vec2(position.x + uTravel, position.z);
          float amp = mix(0.35, 1.0, ss(-8.0, -26.0, position.z));
          vec3 tangentW = vec3(1.0, 0.0, 0.0); vec3 binormalW = vec3(0.0, 0.0, 1.0);
          vec3 disp = vec3(0.0);
          disp += gerstner(vec4(0.12, 1.0, 0.10, 17.0), amp, wp, tangentW, binormalW);
          disp += gerstner(vec4(-0.35, 1.0, 0.08, 9.5), amp, wp, tangentW, binormalW);
          disp += gerstner(vec4(0.45, 1.0, 0.06, 5.7), amp, wp, tangentW, binormalW);
          disp += gerstner(vec4(-0.12, 1.0, 0.05, 3.3), amp, wp, tangentW, binormalW);
          vec3 objectNormal = normalize(cross(binormalW, tangentW));
          vWaveN = objectNormal;`
        )
        .replace(
          '#include <begin_vertex>',
          `vec3 transformed = vec3(position) + disp;
          vWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;`
        );
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
          uniform float uTime; uniform float uTravel; uniform sampler2D uWaterNormal;
          uniform vec3 uShallow; uniform vec3 uDeep; uniform vec3 uFoam; uniform float uShoreZ;
          varying vec3 vWPos; varying vec3 vWaveN;
          ${GLSL_COMMON}`
        )
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
          float dShore = uShoreZ - vWPos.z;
          vec2 wuv = vec2(vWPos.x + uTravel, vWPos.z);
          diffuseColor.rgb = mix(uShallow, uDeep, ss(0.0, 22.0, dShore));
          float warp = texture2D(uWaterNormal, wuv * 0.035).r;
          float bands = sin(dShore * 1.25 - uTime * 1.7 + warp * 5.0) * 0.5 + 0.5;
          float lace = texture2D(uWaterNormal, wuv * 0.21 + vec2(0.0, uTime * 0.04)).g;
          float edge = ss(4.5, 0.0, dShore);
          float foamAmt = clamp(edge * ss(0.62, 0.95, bands + (lace - 0.5) * 0.6) + ss(0.9, 0.0, dShore) * 0.9, 0.0, 1.0);
          foamAmt += ss(0.72, 0.9, lace) * ss(0.12, 0.3, vWPos.y - ${SEA_LEVEL.toFixed(2)}) * 0.6;
          foamAmt = clamp(foamAmt, 0.0, 1.0);
          diffuseColor.rgb = mix(diffuseColor.rgb, uFoam, foamAmt * 0.9);`
        )
        .replace(
          '#include <roughnessmap_fragment>',
          `#include <roughnessmap_fragment>
          roughnessFactor = mix(roughnessFactor, 0.85, foamAmt);`
        )
        .replace(
          '#include <normal_fragment_maps>',
          `{
            vec2 q = vec2(vWPos.x + uTravel, vWPos.z);
            vec3 n1 = texture2D(uWaterNormal, q * 0.045 + vec2(uTime * 0.011, uTime * 0.019)).xyz * 2.0 - 1.0;
            vec3 n2 = texture2D(uWaterNormal, q * 0.14 + vec2(-uTime * 0.018, uTime * 0.012)).xyz * 2.0 - 1.0;
            float fade = 1.0 / (1.0 + length(vWPos - cameraPosition) * 0.025);
            vec2 slope = (n1.xy + n2.xy) * 0.32 * fade * (1.0 - foamAmt * 0.7);
            vec3 wn = normalize(vWaveN + vec3(slope.x, 0.0, slope.y));
            normal = normalize((viewMatrix * vec4(wn, 0.0)).xyz);
          }`
        );
    };
    const oceanGeo = denseGrid(1400, 240, 2.3, -3, -1600, 170, 2.3);
    const ocean = new THREE.Mesh(oceanGeo, oceanMat);
    ocean.position.y = SEA_LEVEL;
    ocean.frustumCulled = false;
    scene.add(ocean);

    /* ---------------- terrain (beach and dunes) ---------------- */
    const sand = sandTextures();
    const terrainUniforms = { uSandScale: { value: 0.28 }, uSeaLevel: { value: SEA_LEVEL } };
    const terrainMat = new THREE.MeshStandardMaterial({
      color: 0xffffff, map: sand.map, normalMap: sand.normal, normalScale: new THREE.Vector2(0.7, 0.7), roughness: 0.96,
    });
    terrainMat.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, uni, terrainUniforms);
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
          uniform float uTime; uniform float uTravel; uniform float uSandScale;
          varying vec3 vWPos;
          ${GLSL_COMMON}
          ${GLSL_TERRAIN}`
        )
        .replace(
          '#include <uv_vertex>',
          `#include <uv_vertex>
          vec2 sandUv = vec2(position.x + uTravel, position.z) * uSandScale;
          #ifdef USE_MAP
            vMapUv = sandUv;
          #endif
          #ifdef USE_NORMALMAP
            vNormalMapUv = sandUv;
          #endif`
        )
        .replace(
          '#include <beginnormal_vertex>',
          `float tx = position.x + uTravel;
          float th = terrainH(tx, position.z);
          float e = 0.2;
          float hx = (terrainH(tx + e, position.z) - terrainH(tx - e, position.z)) / (2.0 * e);
          float hz = (terrainH(tx, position.z + e) - terrainH(tx, position.z - e)) / (2.0 * e);
          vec3 objectNormal = normalize(vec3(-hx, 1.0, -hz));
          #ifdef USE_TANGENT
            vec3 objectTangent = vec3(1.0, 0.0, 0.0);
          #endif`
        )
        .replace(
          '#include <begin_vertex>',
          `vec3 transformed = vec3(position.x, th, position.z);
          vWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;`
        );
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
          uniform float uTime; uniform float uTravel; uniform float uSeaLevel;
          varying vec3 vWPos;
          ${GLSL_COMMON}`
        )
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
          // Wet sand near the water line, dry grass tint on the dunes.
          float wet = ss(${(SEA_LEVEL + 0.2).toFixed(2)}, ${(SEA_LEVEL + 0.02).toFixed(2)}, vWPos.y) * ss(-2.5, -5.0, vWPos.z);
          diffuseColor.rgb *= mix(1.0, 0.62, wet);
          float grass = ss(3.0, 6.0, vWPos.z) * ss(0.35, 0.75, vnoise(vec2(vWPos.x + uTravel, vWPos.z) * 0.35));
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.42, 0.47, 0.25), grass * 0.55);`
        )
        .replace(
          '#include <roughnessmap_fragment>',
          `#include <roughnessmap_fragment>
          roughnessFactor = mix(roughnessFactor, 0.28, wet);`
        );
    };
    // Normals are computed in the shader; the grid only needs positions.
    const terrainGeo = denseGrid(700, 260, 1.9, -30, 160, 120, 1.0);
    // Rebuild z rows so they are dense near the boardwalk and beach.
    {
      const p = terrainGeo.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const z = p.getZ(i);
        const v = (z + 30) / 190; // 0..1
        const zz = v < 0.3 ? -30 + (v / 0.3) * 45 : 15 + Math.pow((v - 0.3) / 0.7, 2) * 145;
        p.setZ(i, zz);
      }
    }
    const terrain = new THREE.Mesh(terrainGeo, terrainMat);
    terrain.receiveShadow = true;
    terrain.frustumCulled = false;
    scene.add(terrain);

    /* ---------------- boardwalk ---------------- */
    const DECK_LEN = 400;
    const TILE = 1.2; // metres of travel per plank texture tile
    const planks = plankTexture();
    planks.repeat.set(DECK_LEN / TILE, 1);
    const deckMat = new THREE.MeshStandardMaterial({ map: planks, roughness: 0.82 });
    const fascia = fasciaTexture();
    fascia.repeat.set(DECK_LEN / 2.4, 1);
    const fasciaMat = new THREE.MeshStandardMaterial({ map: fascia, roughness: 0.85 });
    const deckTop = new THREE.Mesh(new THREE.PlaneGeometry(DECK_LEN, 3.2), deckMat);
    deckTop.rotation.x = -Math.PI / 2;
    deckTop.receiveShadow = true;
    scene.add(deckTop);
    for (const s of [-1, 1]) {
      const sideGeo = new THREE.PlaneGeometry(DECK_LEN, 0.42);
      if (s < 0) {
        // Rotated to face the sea, so mirror u to keep the grain scrolling the same way.
        const uv = sideGeo.attributes.uv;
        for (let i = 0; i < uv.count; i++) uv.setX(i, 1 - uv.getX(i));
      }
      const side = new THREE.Mesh(sideGeo, fasciaMat);
      side.position.set(0, -0.21, s * 1.6);
      if (s < 0) side.rotation.y = Math.PI;
      side.receiveShadow = true;
      scene.add(side);
    }

    // Scrolling props share one pattern: a base x that wraps around a window.
    const movers = [];
    const WINDOW = 260;
    function addMover(obj, baseX, z, opts = {}) {
      obj.userData.baseX = baseX;
      obj.userData.z = z;
      obj.userData.onTerrain = !!opts.onTerrain;
      obj.userData.yOffset = opts.y || 0;
      obj.position.z = z;
      movers.push(obj);
      scene.add(obj);
      return obj;
    }
    function wrapX(baseX, travel) {
      const w = (((baseX - travel) % WINDOW) + WINDOW) % WINDOW;
      return w - WINDOW / 2;
    }

    const mats = {
      iron: std(0x22292e, { roughness: 0.45, metalness: 0.6 }),
      lampGlass: new THREE.MeshStandardMaterial({ color: 0xfff1d0, roughness: 0.1, transparent: true, opacity: 0.55, emissive: 0x000000 }),
      bulb: new THREE.MeshStandardMaterial({ color: 0xfff4dc, emissive: 0x000000 }),
      benchWood: std(0x9a6a43, { roughness: 0.7 }),
      trunk: new THREE.MeshStandardMaterial({ map: stripeTexture(['#8a7152', '#6f5a41', '#9a8260'], 6, false), roughness: 0.95 }),
      frond: new THREE.MeshStandardMaterial({ map: frondTexture(), alphaTest: 0.4, side: THREE.DoubleSide, roughness: 0.75 }),
      coconut: std(0x5a3d22),
      pole: std(0xe9e4da, { roughness: 0.5 }),
      paintWhite: std(0xf2efe8, { roughness: 0.6 }),
      paintRed: std(0xd4452f, { roughness: 0.55 }),
      lighthouseGlass: new THREE.MeshStandardMaterial({ color: 0xfff4c8, emissive: 0x000000, roughness: 0.1 }),
      beam: new THREE.MeshBasicMaterial({ color: 0xfff1c4, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false }),
    };
    mats.trunk.map.repeat.set(1, 1);

    // Rope railing on the sea side: posts every 2.4 m, rope swagged between them.
    const RAIL_Z = -1.52;
    const POST_STEP = 2.4;
    const postCount = Math.round(WINDOW / POST_STEP);
    const postGeo = U.mergeGeometries([
      new THREE.CylinderGeometry(0.055, 0.06, 1.3, 10).translate(0, 0.33, 0),
      new THREE.SphereGeometry(0.062, 10, 6, 0, TAU, 0, Math.PI / 2).translate(0, 0.98, 0),
    ]);
    const posts = new THREE.InstancedMesh(postGeo, std(0x7d6448, { roughness: 0.9 }), postCount);
    posts.castShadow = true;
    posts.receiveShadow = true;
    posts.frustumCulled = false;
    scene.add(posts);
    const ropeCurve = new THREE.CatmullRomCurve3(
      Array.from({ length: 9 }, (_, i) => {
        const t = i / 8;
        return new THREE.Vector3(t * POST_STEP, 0.84 - 0.1 * Math.sin(Math.PI * t), 0);
      })
    );
    const ropeTex = stripeTexture(['#c9b48a', '#a8916a'], 2, true);
    ropeTex.repeat.set(POST_STEP * 18, 1);
    ropeTex.rotation = 0.6;
    const ropes = new THREE.InstancedMesh(
      new THREE.TubeGeometry(ropeCurve, 12, 0.018, 7),
      new THREE.MeshStandardMaterial({ map: ropeTex, roughness: 0.9 }),
      postCount
    );
    ropes.castShadow = true;
    ropes.frustumCulled = false;
    scene.add(ropes);
    const mtx = new THREE.Matrix4();

    // Deck posts under the boardwalk edges.
    const pileCount = Math.round(WINDOW / POST_STEP) * 2;
    const piles = new THREE.InstancedMesh(new THREE.BoxGeometry(0.16, 0.9, 0.16), std(0x5c4a38, { roughness: 0.95 }), pileCount);
    piles.frustumCulled = false;
    scene.add(piles);

    // Lamps every 14.4 m (every sixth rail post), benches on the landward edge.
    const lamps = [];
    for (let i = 0; i < Math.round(WINDOW / 14.4); i++) {
      lamps.push(addMover(buildLamp(mats), i * 14.4 + 7.2, RAIL_Z - 0.02));
    }
    for (let i = 0; i < 7; i++) {
      addMover(buildBench(mats), i * 37 + 11, 1.3); // faces the sea
    }

    // Palms: some on the dunes, some on the beach.
    const palms = [];
    const palmSpots = [
      [4, 5.2], [19, -3.3], [31, 7.5], [44, 4.2], [58, -4.4], [77, 6.3], [96, -2.9], [118, 5.0],
      [139, -3.8], [152, 8.6], [171, 4.4], [190, -4.9], [214, 6.9], [236, -3.2],
    ];
    palmSpots.forEach(([x, z], i) => {
      const p = buildPalm(mats, 100 + i, 5.2 + (i % 4) * 0.9);
      palms.push(addMover(p, x, z, { onTerrain: true }));
    });

    // Beach life.
    const umbrellaColors = [
      ['#e4572e', '#f3efe6'], ['#2e86ab', '#f3efe6'], ['#f2c14e', '#f3efe6'], ['#3bb273', '#f3efe6'], ['#7e5fbd', '#f3efe6'],
    ];
    [[12, -4.6], [26, -5.8], [49, -3.9], [71, -5.1], [103, -4.4], [126, -6.0], [162, -4.2], [201, -5.4], [228, -4.8]].forEach(([x, z], i) => {
      addMover(buildUmbrella(mats, umbrellaColors[i % umbrellaColors.length], 300 + i), x, z, { onTerrain: true });
    });
    const tower = addMover(buildLifeguardTower(mats), 84, -5.2, { onTerrain: true });
    tower.rotation.y = Math.PI;
    const hutColors = [0x3d8eb9, 0xf2c14e, 0xe4572e, 0x71b48d, 0xf49ac1, 0xf7f3ea];
    for (let i = 0; i < 6; i++) {
      addMover(buildHut(hutColors[i], 400 + i), 140 + i * 2.9, 9.5 + (i % 2) * 0.3, { onTerrain: true });
    }

    // Dune grass tufts.
    const tuftParts = [];
    const tr = U.rng(9);
    for (let b = 0; b < 16; b++) {
      const a = tr() * TAU;
      const h = 0.3 + tr() * 0.4;
      const blade = new THREE.PlaneGeometry(0.045, h, 1, 3);
      const bp = blade.attributes.position;
      for (let k = 0; k < bp.count; k++) {
        const y = bp.getY(k) + h / 2;
        bp.setY(k, y);
        bp.setX(k, bp.getX(k) * (1 - y / h) + Math.sin(a) * y * y * 0.5);
        bp.setZ(k, Math.cos(a) * y * y * 0.5);
      }
      blade.rotateY(a);
      tuftParts.push(blade);
    }
    const tuftGeo = U.mergeGeometries(tuftParts);
    tuftGeo.computeVertexNormals();
    const TUFTS = 420;
    const tufts = new THREE.InstancedMesh(tuftGeo, new THREE.MeshStandardMaterial({ color: 0x9aa35a, roughness: 0.9, side: THREE.DoubleSide }), TUFTS);
    tufts.frustumCulled = false;
    const tuftData = [];
    for (let i = 0; i < TUFTS; i++) {
      const onBeach = tr() < 0.18;
      tuftData.push({
        x: tr() * WINDOW,
        z: onBeach ? -1.9 - tr() * 1.4 : 2.0 + tr() * 14,
        s: 0.7 + tr() * 0.8,
        r: tr() * TAU,
      });
    }
    const tc = new THREE.Color();
    for (let i = 0; i < TUFTS; i++) {
      tc.setHSL(0.16 + tr() * 0.06, 0.35 + tr() * 0.2, 0.36 + tr() * 0.14);
      tufts.setColorAt(i, tc);
    }
    scene.add(tufts);

    /* ---------------- far scenery ---------------- */
    const headland = buildHeadland(mats);
    headland.position.set(520, SEA_LEVEL - 2, -430);
    scene.add(headland);
    const islands = [];
    for (const [x, z, sx, sy] of [[-420, -900, 120, 18], [-120, -1100, 70, 10], [260, -1250, 160, 26]]) {
      const isl = new THREE.Mesh(
        new THREE.SphereGeometry(1, 32, 12, 0, TAU, 0, Math.PI / 2),
        new THREE.MeshBasicMaterial({ color: 0x6f7f74, fog: false })
      );
      isl.scale.set(sx, sy, sx * 0.4);
      isl.position.set(x, SEA_LEVEL - 1, z);
      scene.add(isl);
      islands.push(isl);
    }
    const hills = [];
    {
      const noise = U.makeNoise2(55);
      const geo = new THREE.PlaneGeometry(3000, 240, 160, 12);
      geo.rotateX(-Math.PI / 2);
      const p = geo.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i), z = p.getZ(i);
        const ridge = Math.max(0, 1 - Math.abs(z) / 120);
        p.setY(i, (26 + U.fbm(noise, x / 260, z / 90, 4) * 60) * ridge + 4);
      }
      geo.computeVertexNormals();
      const h = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: 0x6d7c52, roughness: 1 }));
      h.position.set(0, 0, 420);
      scene.add(h);
      hills.push(h);
    }

    /* ---------------- birds ---------------- */
    const gulls = [];
    for (let i = 0; i < 5; i++) {
      const gl = buildGull();
      gl.userData.r = 7 + i * 2.3;
      gl.userData.h = 7 + (i % 3) * 2.2;
      gl.userData.speed = 0.22 + i * 0.03;
      gl.userData.phase = i * 1.7;
      gl.userData.cx = -4 + i * 3;
      gl.userData.cz = -9 - i * 1.5;
      scene.add(gl);
      gulls.push(gl);
    }
    const flyers = [];
    const flyBody = std(0x8d8479, { roughness: 0.85 });
    const flyDark = std(0x3b342e, { roughness: 0.85, side: THREE.DoubleSide });
    const flyBill = std(0xc79a6a, { roughness: 0.6 });
    flyBody.side = THREE.DoubleSide;
    for (let i = 0; i < 5; i++) {
      const f = buildFlyingPelican(flyBody, flyDark, flyBill);
      f.userData.offset = -i * 3.4;
      f.userData.phase = i * 0.35;
      scene.add(f);
      flyers.push(f);
    }
    let flyX = -22;

    /* ---------------- night lights ---------------- */
    const lampLights = [0, 1].map(() => {
      const l = new THREE.PointLight(0xffc27a, 0, 11, 1.6);
      scene.add(l);
      return l;
    });
    const headlight = new THREE.SpotLight(0xfff0cf, 0, 16, 0.45, 0.55, 1.4);
    headlight.target.position.set(6, 0, 0);
    scene.add(headlight, headlight.target);
    if (ctx.bike) {
      ctx.bike.anchors.lamp.add(headlight);
      headlight.position.set(0.05, 0, 0);
      ctx.bike.anchors.lamp.add(headlight.target);
      headlight.target.position.set(4, -0.9, 0);
    }

    /* ---------------- time of day ---------------- */
    const cur = {};
    const from = {};
    const to = {};
    let blend = 1;
    let current = 'sunset';
    const colorKeys = ['sunColor', 'hemiSky', 'hemiGround', 'zenith', 'horizon', 'horizonAway', 'below', 'island', 'cloudLit', 'cloudShade', 'shallow', 'deep', 'foam'];
    const numKeys = ['sunI', 'hemiI', 'glow', 'sunSize', 'disk', 'clouds', 'fogDensity', 'exposure', 'env', 'stars', 'lamps'];
    function load(target, p) {
      for (const k of colorKeys) {
        target[k] = target[k] || new THREE.Color();
        target[k].set(p[k]);
      }
      for (const k of numKeys) target[k] = p[k];
      target.sunDir = (target.sunDir || new THREE.Vector3()).set(p.sunDir[0], p.sunDir[1], p.sunDir[2]).normalize();
    }
    function mixInto(t) {
      const e = t * t * (3 - 2 * t);
      for (const k of colorKeys) cur[k].copy(from[k]).lerp(to[k], e);
      for (const k of numKeys) cur[k] = U.lerp(from[k], to[k], e);
      cur.sunDir.copy(from.sunDir).lerp(to.sunDir, e).normalize();
    }
    function apply() {
      skyUniforms.uSunDir.value.copy(cur.sunDir);
      skyUniforms.uZenith.value.copy(cur.zenith);
      skyUniforms.uHorizon.value.copy(cur.horizon);
      skyUniforms.uHorizonAway.value.copy(cur.horizonAway);
      for (const isl of islands) isl.material.color.copy(cur.island);
      skyUniforms.uBelow.value.copy(cur.below);
      skyUniforms.uSunColor.value.copy(cur.sunColor);
      skyUniforms.uCloudLit.value.copy(cur.cloudLit);
      skyUniforms.uCloudShade.value.copy(cur.cloudShade);
      skyUniforms.uSunSize.value = cur.sunSize;
      skyUniforms.uGlow.value = cur.glow;
      skyUniforms.uDisk.value = cur.disk;
      skyUniforms.uClouds.value = cur.clouds;
      skyUniforms.uStars.value = cur.stars;
      sun.color.copy(cur.sunColor);
      sun.intensity = cur.sunI;
      hemi.color.copy(cur.hemiSky);
      hemi.groundColor.copy(cur.hemiGround);
      hemi.intensity = cur.hemiI;
      scene.fog.density = cur.fogDensity;
      renderer.toneMappingExposure = cur.exposure;
      scene.environmentIntensity = cur.env;
      oceanUniforms.uShallow.value.copy(cur.shallow);
      oceanUniforms.uDeep.value.copy(cur.deep);
      oceanUniforms.uFoam.value.copy(cur.foam);
      const lampsOn = cur.lamps;
      mats.bulb.emissive.setRGB(1, 0.78, 0.45).multiplyScalar(lampsOn * 3);
      mats.lampGlass.emissive.setRGB(1, 0.72, 0.38).multiplyScalar(lampsOn * 1.3);
      for (const l of lampLights) l.intensity = lampsOn > 0.5 ? (lampsOn - 0.5) * 2 * 7 : 0;
      headlight.intensity = cur.stars > 0.5 ? (cur.stars - 0.5) * 2 * 30 : 0;
      const beamOn = cur.stars;
      mats.beam.opacity = beamOn * 0.18;
      mats.lighthouseGlass.emissive.setRGB(1, 0.9, 0.6).multiplyScalar(beamOn * 2.5);
    }
    load(cur, PRESETS[current]);
    load(from, PRESETS[current]);
    load(to, PRESETS[current]);
    apply();
    bakeEnvironment();
    let bakeCountdown = 0;

    function setTimeOfDay(name, instant) {
      if (!PRESETS[name]) return;
      for (const k of colorKeys) from[k].copy(cur[k]);
      for (const k of numKeys) from[k] = cur[k];
      from.sunDir.copy(cur.sunDir);
      load(to, PRESETS[name]);
      current = name;
      blend = instant ? 1 : 0;
      if (instant) {
        mixInto(1);
        apply();
        bakeEnvironment();
      }
    }

    /* ---------------- per frame ---------------- */
    const tmpV = new THREE.Vector3();
    const q = new THREE.Quaternion();
    const up = new THREE.Vector3(0, 1, 0);
    const scl = new THREE.Vector3(1, 1, 1);
    const sunTarget = new THREE.Vector3(0.15, 0.8, 0);
    const nearest = [];

    function update(dt, sim, camera) {
      uni.uTime.value += dt;
      const travel = sim.distance;
      uni.uTravel.value = travel;
      skyUniforms.uDrift.value += dt * 0.004;
      sky.position.copy(camera.position);
      // Match the fog to the horizon colour the camera is looking at.
      camera.getWorldDirection(tmpV);
      const lookAz = tmpV.x * cur.sunDir.x + tmpV.z * cur.sunDir.z;
      const norm = Math.hypot(tmpV.x, tmpV.z) * Math.hypot(cur.sunDir.x, cur.sunDir.z) || 1;
      const w = (lookAz / norm) * 0.5 + 0.5;
      scene.fog.color.copy(cur.horizonAway).lerp(cur.horizon, w * w);

      if (blend < 1) {
        blend = Math.min(1, blend + dt / 2.2);
        mixInto(blend);
        apply();
        bakeCountdown -= 1;
        if (bakeCountdown <= 0 || blend >= 1) {
          bakeEnvironment();
          bakeCountdown = 8;
        }
      }

      // Keep the shadow frustum centred on the rider.
      sun.target.position.copy(sunTarget);
      sun.position.copy(sunTarget).addScaledVector(cur.sunDir, 40);

      // Boardwalk surfaces scroll with the distance travelled.
      planks.offset.x = travel / TILE;
      fascia.offset.x = travel / 2.4;

      // Rail posts, ropes and piles.
      for (let i = 0; i < postCount; i++) {
        const x = wrapX(i * POST_STEP, travel);
        mtx.makeTranslation(x, 0, RAIL_Z);
        posts.setMatrixAt(i, mtx);
        mtx.makeTranslation(x, 0, RAIL_Z);
        ropes.setMatrixAt(i, mtx);
      }
      posts.instanceMatrix.needsUpdate = true;
      ropes.instanceMatrix.needsUpdate = true;
      for (let i = 0; i < pileCount; i++) {
        const side = i % 2 ? 1 : -1;
        const x = wrapX(Math.floor(i / 2) * POST_STEP + 1.2, travel);
        mtx.makeTranslation(x, -0.62, side * 1.52);
        piles.setMatrixAt(i, mtx);
      }
      piles.instanceMatrix.needsUpdate = true;

      for (const m of movers) {
        const x = wrapX(m.userData.baseX, travel);
        m.position.x = x;
        if (m.userData.onTerrain) m.position.y = terrainH(x + travel, m.userData.z) + m.userData.yOffset;
      }
      for (const p of palms) {
        const crown = p.userData.crown;
        const t = uni.uTime.value + crown.userData.phase;
        crown.rotation.z = Math.sin(t * 1.1) * 0.035;
        crown.rotation.x = Math.sin(t * 0.8) * 0.03;
      }
      tower.userData.flag.rotation.y = Math.sin(uni.uTime.value * 5) * 0.25;

      for (let i = 0; i < TUFTS; i++) {
        const d = tuftData[i];
        const x = wrapX(d.x, travel);
        tmpV.set(x, terrainH(x + travel, d.z) - 0.02, d.z);
        q.setFromAxisAngle(up, d.r);
        mtx.compose(tmpV, q, scl.setScalar(d.s));
        tufts.setMatrixAt(i, mtx);
      }
      tufts.instanceMatrix.needsUpdate = true;

      // Far scenery drifts slowly (parallax) and wraps after a long while.
      const far = (x0, k, span) => ((((x0 - travel * k) + span) % (2 * span)) + 2 * span) % (2 * span) - span;
      headland.position.x = far(520, 0.12, 1600);
      islands.forEach((isl, i) => (isl.position.x = far([-420, -120, 260][i], 0.05, 1800)));
      headland.userData.beam.rotation.y = uni.uTime.value * 0.9;

      // Gulls wheel overhead, loosely following the ride.
      const t = uni.uTime.value;
      for (const gl of gulls) {
        const u = gl.userData;
        const a = t * u.speed + u.phase;
        gl.position.set(u.cx + Math.cos(a) * u.r, u.h + Math.sin(a * 2) * 0.6, u.cz + Math.sin(a) * u.r * 0.6);
        // Face along the circle: velocity is (-sin a, 0.6 cos a) in x/z.
        gl.rotation.y = Math.atan2(-0.6 * Math.cos(a), -Math.sin(a));
        gl.rotation.z = Math.sin(a * 2) * 0.15;
        const flap = Math.sin(t * 7 + u.phase * 3);
        const glide = Math.sin(t * 0.5 + u.phase) > 0.2 ? 0.25 : 1;
        for (const w of gl.userData.wings) {
          w.inner.rotation.x = w.s * (0.1 + flap * 0.45 * glide);
          w.outer.rotation.x = w.s * (flap * 0.35 * glide);
        }
      }

      // A line of pelicans skimming the swell, slowly overtaking the rider.
      flyX += dt * (7.5 - sim.speed);
      if (flyX > 170) flyX = -170;
      if (flyX < -170) flyX = 170;
      flyers.forEach((f, i) => {
        const u = f.userData;
        const x = flyX + u.offset;
        f.position.set(x, SEA_LEVEL + 2.6 + Math.sin(t * 0.8 + i) * 0.15, -17 - i * 0.5);
        const wave = Math.sin(t * 0.9 - u.phase * 2);
        const flapping = wave > 0.6 ? Math.sin(t * 5 - u.phase * 4) : 0;
        for (const w of u.wings) {
          w.inner.rotation.x = w.s * (0.05 + flapping * 0.35);
          w.outer.rotation.x = w.s * (-0.08 + flapping * 0.3);
        }
      });

      // Night: the two lamps closest to the rider light the scene.
      if (cur.lamps > 0.5) {
        nearest.length = 0;
        for (const l of lamps) nearest.push(l);
        nearest.sort((a, b) => Math.abs(a.position.x) - Math.abs(b.position.x));
        for (let i = 0; i < lampLights.length; i++) {
          const l = nearest[i];
          lampLights[i].position.set(l.position.x, 3.6, l.position.z + 0.2);
        }
      }
    }

    return {
      update,
      setTimeOfDay,
      get timeOfDay() {
        return current;
      },
      terrainH,
      seaLevel: SEA_LEVEL,
      sun,
    };
  }

  return { createWorld, PRESETS };
});
