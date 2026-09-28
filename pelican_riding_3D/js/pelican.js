/*
 * pelican.js
 * The rider. Body and head are signed-distance shapes turned into meshes;
 * the neck is re-lofted along a Bezier every frame so the head can stay
 * steady while the body bobs (birds stabilise their heads). The bill is a
 * lofted upper mandible with a hooked nail over a pair of lower-jaw rami
 * that carry the gular pouch. Wings are posed with two-bone IK so the
 * primaries wrap the grips; legs use IK to webbed feet planted on the pedals.
 *
 * Frames: the pelican's root sits on the saddle (X forward, Y up, Z right).
 * The body and head each have their own local frame, described below.
 */
PR.define('pelican', function (THREE, PR) {
  'use strict';
  const U = PR.util;
  const { TAU } = U;
  const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

  const SPECIES = {
    white: {
      name: 'American white pelican', latin: 'Pelecanus erythrorhynchos',
      plumage: '#f7f4ee', shade: '#e4ddcf', breast: '#f4e7c0', belly: '#efe9dd',
      head: '#f7f4ee', crown: '#f7f4ee', hindneck: '#f7f4ee', foreneck: '#f7f4ee', crest: '#f0dc98',
      covert: '#f7f4ee', flight: '#1e1d20', secondary: '#252428', tail: '#f3efe7', thigh: '#f3efe7',
      bill: '#f39035', billTip: '#e4532b', billRidge: '#f7ae57', horn: '#ef7b32', hornOn: true,
      pouch: '#f49a35', pouchLow: '#f6b64a', skin: '#f38a2a', iris: '#f4efdd', irisRing: '#c8b98c',
      legs: '#f2772a', claw: '#3b2d22', streaks: 0, eyePatch: 0.0135,
    },
    brown: {
      name: 'Brown pelican', latin: 'Pelecanus occidentalis',
      plumage: '#8d877e', shade: '#6d6760', breast: '#5b4b3f', belly: '#4b3e34',
      head: '#f4efe4', crown: '#efd47c', hindneck: '#4b2a1c', foreneck: '#f2eee4', crest: '#e9cd7a',
      covert: '#a39c91', flight: '#2b2521', secondary: '#3a322c', tail: '#7e776e', thigh: '#4e4238',
      bill: '#c9b59e', billTip: '#c4593c', billRidge: '#dccab2', horn: '#c9b59e', hornOn: false,
      pouch: '#a9362c', pouchLow: '#8a2b25', skin: '#dc8e8c', iris: '#efe9d6', irisRing: '#b5aa8c',
      legs: '#302c29', claw: '#1a1715', streaks: 1, eyePatch: 0.015,
    },
    rosy: {
      name: 'Great white pelican', latin: 'Pelecanus onocrotalus',
      plumage: '#f9ede9', shade: '#eed7d1', breast: '#f5d9ce', belly: '#f4dbd4',
      head: '#f9ede9', crown: '#f9ede9', hindneck: '#f9ede9', foreneck: '#f9ede9', crest: '#f3dec5',
      covert: '#f9ede9', flight: '#1e1d20', secondary: '#28262b', tail: '#f5e6e1', thigh: '#f5e6e1',
      bill: '#a3b3c1', billTip: '#d7463b', billRidge: '#bfcbd6', horn: '#a3b3c1', hornOn: false,
      pouch: '#f7c747', pouchLow: '#f0b43a', skin: '#f3a58f', iris: '#7c2c1f', irisRing: '#4b1a12',
      legs: '#f1a49b', claw: '#5b3b31', streaks: 0, eyePatch: 0.024,
    },
  };

  // Pose and proportions (metres). Body/head points are in their own frames.
  const P = {
    bodyPos: V(0.03, 0.11, 0),
    bodyPitch: 0.06,
    headPos: V(0.335, 0.515, 0),
    headPitch: -0.2,
    neckBase: V(0.2, 0.1, 0), // body frame
    neckBaseDir: V(0.55, 1, 0), // body frame: leaves the chest going up and forward
    neckHandle0: 0.1,
    neckSocket: V(-0.07, -0.058, 0), // head frame
    neckSocketDir: V(1, 0.55, 0), // head frame: the neck enters the skull from behind
    neckHandle1: 0.13,
    shoulder: V(0.1, 0.075, 0.13), // body frame (z mirrored per side)
    hip: V(0.02, -0.088, 0.086), // body frame
    upperArm: 0.15,
    forearm: 0.235,
    thigh: 0.3,
    shank: 0.35,
  };

  // Bill layout in the head frame.
  const BILL = { x0: 0.066, len: 0.34, hingeX: 0.04 };
  const billW = (u) => {
    let w = u < 0.25 ? U.lerp(0.0285, 0.021, U.smoothstep(0, 0.25, u)) : U.lerp(0.021, 0.0222, U.smoothstep(0.25, 0.85, u));
    if (u > 0.9) w *= Math.sqrt(Math.max(0, 1 - Math.pow((u - 0.9) / 0.1, 2)));
    return w;
  };
  const billTop = (u) => U.lerp(0.037, 0.0125, U.smoothstep(0, 0.32, u)) + 0.004 * U.smoothstep(0.86, 0.95, u);
  const gape = (u) => -0.013 - 0.012 * u;
  const hook = (u) => 0.019 * Math.pow(U.smoothstep(0.88, 1.0, u), 1.4);

  /* ------------------------------------------------------------------ */
  /* Textures                                                            */
  /* ------------------------------------------------------------------ */

  // Greyscale feather with barbs and rachis; alpha holds the silhouette.
  function featherTexture() {
    return U.canvasTexture(256, 64, (ctx, w, h) => {
      const img = ctx.createImageData(w, h);
      const r = U.rng(4);
      const notches = Array.from({ length: 12 }, () => [r(), r() * 0.25]);
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          const u = x / (w - 1);
          const v = (y / (h - 1)) * 2 - 1;
          let half = Math.pow(Math.sin(Math.PI * Math.min(1, 0.06 + u * 0.96)), 0.55) * 0.96;
          for (const [nu, depth] of notches) {
            if (Math.abs(u - nu) < 0.012 && v * (nu > 0.5 ? 1 : -1) > 0) half -= depth * 0.4;
          }
          const inside = Math.abs(v) < half;
          const barb = 0.5 + 0.5 * Math.sin(u * 140 - Math.abs(v) * 22);
          const edge = U.smoothstep(half, half - 0.25, Math.abs(v));
          const rachis = Math.abs(v) < 0.04 ? 0.82 : 1;
          const k = (0.92 + 0.08 * barb) * (0.88 + 0.12 * edge) * rachis;
          const o = (y * w + x) * 4;
          img.data[o] = img.data[o + 1] = img.data[o + 2] = 255 * k;
          img.data[o + 3] = inside ? 255 : 0;
        }
      }
      ctx.putImageData(img, 0, 0);
    });
  }

  function irisTexture() {
    return U.canvasTexture(128, 128, (ctx, w, h) => {
      // Neutral grey levels; the material colour tints the iris.
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, w, h);
      const cx = w / 2, cy = h / 2;
      for (let i = 0; i < 90; i++) {
        const a = (i / 90) * TAU;
        ctx.strokeStyle = `rgba(0,0,0,${0.05 + (i % 3) * 0.03})`;
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(a) * 16, cy + Math.sin(a) * 16);
        ctx.lineTo(cx + Math.cos(a) * 44, cy + Math.sin(a) * 44);
        ctx.stroke();
      }
      const ring = ctx.createRadialGradient(cx, cy, 36, cx, cy, 50);
      ring.addColorStop(0, 'rgba(0,0,0,0)');
      ring.addColorStop(1, 'rgba(0,0,0,0.55)');
      ctx.fillStyle = ring;
      ctx.beginPath();
      ctx.arc(cx, cy, 64, 0, TAU);
      ctx.fill();
      ctx.fillStyle = '#050505';
      ctx.beginPath();
      ctx.arc(cx, cy, 15, 0, TAU);
      ctx.fill();
    });
  }

  function scalesNormal() {
    const w = 64, h = 64;
    const height = new Float32Array(w * h);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const row = Math.floor(y / 8);
        const xx = (x + (row % 2) * 8) % 16;
        const yy = y % 8;
        const d = Math.hypot(xx - 8, (yy - 4) * 1.6);
        height[y * w + x] = Math.max(0, 1 - d / 8);
      }
    }
    return U.normalMapFromHeight(height, w, h, 2.5);
  }

  /*
   * Procedural feather relief, bumped into the normal. Body and head use
   * triplanar object-space coordinates (feather tips pointing back and down);
   * the neck's vertices move every frame, so it uses its UVs instead.
   */
  function addFeatherRelief(material, opts) {
    const useUv = !!opts.uv;
    const coords = useUv
      ? `vFeatherP = vec3(uv * vec2(${opts.uv[0].toFixed(2)}, ${opts.uv[1].toFixed(2)}), 0.0); vFeatherN = vec3(0.0, 0.0, 1.0);`
      : 'vFeatherP = position; vFeatherN = normal;';
    const height = useUv
      ? 'vec2 fp = vFeatherP.xy; float h = featherH(fp); float fw = length(fwidth(fp));'
      : `vec3 p = vFeatherP * uFeatherScale;
         vec3 w = pow(abs(normalize(vFeatherN)), vec3(4.0)); w /= (w.x + w.y + w.z);
         float h = w.x * featherH(vec2(p.z, -p.y)) + w.y * featherH(vec2(p.z, -p.x)) + w.z * featherH(vec2(p.y, -p.x));
         float fw = length(fwidth(p));`;
    material.customProgramCacheKey = () => 'feather-relief-' + (useUv ? 'uv' : 'tri');
    material.onBeforeCompile = (shader) => {
      shader.uniforms.uFeatherScale = { value: opts.scale || 1 };
      shader.uniforms.uFeatherStrength = { value: opts.strength };
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vFeatherP; varying vec3 vFeatherN;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\n' + coords);
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
          varying vec3 vFeatherP; varying vec3 vFeatherN;
          uniform float uFeatherScale; uniform float uFeatherStrength;
          // Overlapping scalloped feathers: each rises gently toward its rounded
          // tip, then steps down onto the row below.
          float featherH(vec2 p) {
            float row = floor(p.y);
            p.x += mod(row, 2.0) * 0.5;
            vec2 f = vec2(fract(p.x) - 0.5, fract(p.y));
            float tip = 1.0 - 0.45 * (4.0 * f.x * f.x);
            float ramp = clamp(f.y / tip, 0.0, 1.0);
            return ramp * ramp * (1.0 - smoothstep(tip - 0.12, tip, f.y));
          }
          vec3 featherPerturb(vec3 surfPos, vec3 surfNorm, vec2 dHdxy, float faceDir) {
            vec3 sx = dFdx(surfPos); vec3 sy = dFdy(surfPos);
            vec3 r1 = cross(sy, surfNorm); vec3 r2 = cross(surfNorm, sx);
            float det = dot(sx, r1) * faceDir;
            vec3 grad = sign(det) * (dHdxy.x * r1 + dHdxy.y * r2);
            return normalize(abs(det) * surfNorm - grad);
          }`
        )
        .replace(
          '#include <normal_fragment_maps>',
          `#include <normal_fragment_maps>
          {
            ${height}
            float fade = 1.0 - smoothstep(0.2, 0.6, fw);
            vec2 dh = vec2(dFdx(h), dFdy(h)) * uFeatherStrength * fade;
            normal = featherPerturb(-vViewPosition, normal, dh, faceDirection);
          }`
        );
    };
  }

  /* ------------------------------------------------------------------ */
  /* Feather cards                                                       */
  /* ------------------------------------------------------------------ */

  // A slightly curved feather lying in its local XZ plane, length along +X.
  function featherGeometry(len, width, curl = 0.08, cup = 0.15) {
    return U.gridGeometry(10, 2, (i, j, out) => {
      const u = i / 10;
      const v = j / 2 - 0.5;
      const x = u * len;
      const z = v * width;
      const y = -curl * len * u * u - cup * Math.abs(v) * width;
      out.set(x, y, z);
    });
  }

  function orientCard(mesh, xAxis, yAxis) {
    const x = xAxis.clone().normalize();
    const z = new THREE.Vector3().crossVectors(x, yAxis).normalize();
    const y = new THREE.Vector3().crossVectors(z, x).normalize();
    mesh.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z));
  }

  /* ------------------------------------------------------------------ */
  /* Body and head (signed distance shapes)                              */
  /* ------------------------------------------------------------------ */

  function bodyGeometry() {
    const prims = [
      { type: 'ellipsoid', c: [0, 0, 0], r: [0.265, 0.14, 0.15] },
      { type: 'ellipsoid', c: [0.13, -0.012, 0], r: [0.15, 0.124, 0.13], k: 0.07 },
      { type: 'ellipsoid', c: [0.03, 0.045, 0], r: [0.22, 0.094, 0.162], k: 0.06 },
      { type: 'ellipsoid', c: [-0.17, 0.0, 0], r: [0.14, 0.105, 0.12], k: 0.06 },
      { type: 'ellipsoid', c: [-0.28, 0.024, 0], r: [0.085, 0.034, 0.074], rot: [0, 0, 0.1], k: 0.04 },
      { type: 'cone', a: [0.15, 0.05, 0], b: [0.23, 0.17, 0], ra: 0.078, rb: 0.064, k: 0.07 },
      { type: 'ellipsoid', c: [0.02, -0.092, 0.084], r: [0.09, 0.065, 0.056], k: 0.04 },
      { type: 'ellipsoid', c: [0.02, -0.092, -0.084], r: [0.09, 0.065, 0.056], k: 0.04 },
    ];
    return U.surfaceNets(U.sdfModel(prims), [-0.47, -0.22, -0.21], [0.35, 0.26, 0.21], 0.0075);
  }

  function headGeometry() {
    const prims = [
      { type: 'ellipsoid', c: [-0.016, 0.008, 0], r: [0.068, 0.046, 0.045] },
      { type: 'ellipsoid', c: [0.044, 0.0, 0], r: [0.064, 0.031, 0.032], rot: [0, 0, -0.1], k: 0.04 },
      { type: 'ellipsoid', c: [0.028, -0.02, 0], r: [0.06, 0.024, 0.033], k: 0.03 },
      { type: 'cone', a: [-0.04, -0.005, 0], b: [-0.074, -0.056, 0], ra: 0.038, rb: 0.04, k: 0.03 },
      { type: 'ellipsoid', c: [-0.066, 0.036, 0], r: [0.036, 0.014, 0.013], rot: [0, 0, -0.3], k: 0.016 },
    ];
    return U.surfaceNets(U.sdfModel(prims), [-0.13, -0.11, -0.065], [0.125, 0.075, 0.065], 0.0034);
  }

  /* ------------------------------------------------------------------ */
  /* Bill and pouch (head frame)                                         */
  /* ------------------------------------------------------------------ */

  function upperMandibleGeometry() {
    const nu = 56, nv = 24;
    const geo = U.gridGeometry(nu, nv, (i, j, out) => {
      const u = i / nu;
      const a = (j / nv) * TAU;
      const w = billW(u);
      const t = billTop(u);
      const e = 0.0035;
      const s = Math.cos(a);
      const sn = Math.sin(a);
      const y = sn >= 0 ? e + (t - e) * Math.pow(sn, 0.75) : -0.0022 * Math.pow(-sn, 0.6);
      out.set(BILL.x0 + u * BILL.len, gape(u) - hook(u) + y, s * w);
    }, { closedV: true, flip: true, poleRows: [nu] });
    // Colour: base to tip gradient, lighter ridge, darker nail.
    const pos = geo.attributes.position;
    const col = new Float32Array(pos.count * 3);
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geo.userData.paint = (sp) => {
      const base = new THREE.Color(sp.bill), tip = new THREE.Color(sp.billTip), ridge = new THREE.Color(sp.billRidge);
      const c = new THREE.Color();
      for (let i = 0; i < pos.count; i++) {
        const u = (pos.getX(i) - BILL.x0) / BILL.len;
        const zz = Math.abs(pos.getZ(i)) / (billW(Math.min(0.999, Math.max(0, u))) + 1e-4);
        c.copy(base).lerp(tip, U.smoothstep(0.55, 1.0, u) * 0.45);
        c.lerp(ridge, (1 - U.smoothstep(0.0, 0.35, zz)) * 0.55 * U.smoothstep(0.1, 0.3, u) * (pos.getY(i) > gape(u) ? 1 : 0));
        c.lerp(tip, U.smoothstep(0.93, 0.98, u));
        col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
      }
      geo.attributes.color.needsUpdate = true;
    };
    return geo;
  }

  function ramusCurve(side) {
    const pts = [];
    for (let k = 0; k <= 16; k++) {
      const u = k / 16;
      const x = BILL.hingeX + u * (BILL.x0 + BILL.len - 0.006 - BILL.hingeX);
      const ub = (x - BILL.x0) / BILL.len;
      const w = ub < 0 ? 0.03 : billW(Math.min(ub, 0.985)) * 0.92;
      pts.push(V(x, gape(Math.max(0, ub)) - 0.004 - hook(Math.max(0, ub)) * 0.35, side * Math.max(0.0015, w)));
    }
    return new THREE.CatmullRomCurve3(pts);
  }

  function hornGeometry() {
    const s = new THREE.Shape();
    // The breeding-season "horn": a thin fibrous plate on top of the upper bill.
    s.moveTo(0, 0);
    s.lineTo(0.036, 0);
    s.lineTo(0.03, 0.012);
    s.quadraticCurveTo(0.02, 0.017, 0.008, 0.014);
    s.closePath();
    const g = new THREE.ExtrudeGeometry(s, { depth: 0.0024, bevelEnabled: true, bevelThickness: 0.0008, bevelSize: 0.0008, bevelSegments: 2 });
    g.translate(0, -0.0015, -0.0012);
    return g;
  }

  /* ------------------------------------------------------------------ */
  /* Wings, legs and feet                                                */
  /* ------------------------------------------------------------------ */

  // A wing segment along +X (0..L), trailing edge toward -Y, thickness along Z.
  function wingSegmentGeometry(L, chord0, chord1, thick0, thick1) {
    const nu = 18, nv = 16;
    return U.gridGeometry(nu, nv, (i, j, out) => {
      const t = i / nu;
      const a = (j / nv) * TAU;
      const cap = Math.pow(Math.max(0, 1 - Math.pow(Math.abs(t - 0.5) * 2, 6)), 0.5);
      const chord = U.lerp(chord0, chord1, t) * cap;
      const thick = U.lerp(thick0, thick1, t) * cap;
      const x = -0.03 * L + t * L * 1.06;
      out.set(x, -chord * 0.35 + Math.cos(a) * chord * 0.5, Math.sin(a) * thick * 0.5);
    }, { closedV: true, flip: true, poleRows: [0, nu] });
  }

  function footGeometry(side) {
    // Foot frame: origin at the base of the toes, +X forward, +Y up, +Z outward (per side).
    const toes = [
      { a: -1.15, len: 0.062 }, // hallux, points inward
      { a: -0.44, len: 0.11 },
      { a: 0.0, len: 0.13 },
      { a: 0.42, len: 0.122 },
    ];
    const tip = (t) => V(Math.cos(t.a) * t.len, -0.004, Math.sin(t.a) * t.len * side);
    const parts = [];
    const claws = [];
    for (const t of toes) {
      const end = tip(t);
      const mid = end.clone().multiplyScalar(0.5).add(V(0, 0.006, 0));
      const curve = new THREE.QuadraticBezierCurve3(V(0, 0.004, 0), mid, end);
      parts.push(U.taperedTube(curve, (u) => U.lerp(0.0085, 0.004, u), 10, 8));
      const claw = new THREE.ConeGeometry(0.0034, 0.014, 6);
      claw.rotateZ(-Math.PI / 2);
      const dir = end.clone().normalize();
      const q = new THREE.Quaternion().setFromUnitVectors(V(1, 0, 0), dir);
      claw.applyQuaternion(q);
      claw.translate(end.x + dir.x * 0.006, end.y - 0.001, end.z + dir.z * 0.006);
      claws.push(claw);
    }
    // Webbing: a fan from the toe base through each tip, scalloped between toes.
    const ring = [];
    for (let k = 0; k < toes.length; k++) {
      ring.push(tip(toes[k]).multiplyScalar(0.97));
      if (k < toes.length - 1) {
        const a = tip(toes[k]), b = tip(toes[k + 1]);
        const m = a.clone().add(b).multiplyScalar(0.5).multiplyScalar(0.8);
        m.y = -0.009;
        ring.push(m);
      }
    }
    const webPos = [0, 0.001, 0];
    ring.forEach((p) => webPos.push(p.x, p.y, p.z));
    const webIdx = [];
    for (let k = 1; k < ring.length; k++) webIdx.push(0, k, k + 1);
    const web = new THREE.BufferGeometry();
    web.setAttribute('position', new THREE.Float32BufferAttribute(webPos, 3));
    web.setIndex(webIdx);
    web.computeVertexNormals();
    web.setAttribute('uv', new THREE.Float32BufferAttribute(new Array((webPos.length / 3) * 2).fill(0), 2));
    return { toes: U.mergeGeometries(parts), web, claws: U.mergeGeometries(claws) };
  }

  /* ------------------------------------------------------------------ */
  /* Assembly                                                            */
  /* ------------------------------------------------------------------ */

  function createPelican(bike) {
    const featherTex = featherTexture();
    const plumage = () =>
      new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.88, sheen: 0.7, sheenRoughness: 0.55, sheenColor: new THREE.Color(0xffffff) });
    const mats = {
      plumage: plumage(),
      plumageHead: plumage(),
      plumageNeck: plumage(),
      covert: new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.85, sheen: 0.6, sheenRoughness: 0.55, sheenColor: new THREE.Color(0xffffff) }),
      thigh: new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.9, sheen: 0.5, sheenRoughness: 0.6, sheenColor: new THREE.Color(0xffffff) }),
      feather: new THREE.MeshStandardMaterial({ map: featherTex, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.8 }),
      flight: new THREE.MeshStandardMaterial({ map: featherTex, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.7 }),
      secondary: new THREE.MeshStandardMaterial({ map: featherTex, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.72 }),
      tail: new THREE.MeshStandardMaterial({ map: featherTex, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.8 }),
      bill: new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.36, clearcoat: 0.35, clearcoatRoughness: 0.35 }),
      horn: new THREE.MeshStandardMaterial({ roughness: 0.45 }),
      pouch: new THREE.MeshPhysicalMaterial({ roughness: 0.42, sheen: 0.4, sheenRoughness: 0.4, side: THREE.DoubleSide, vertexColors: true }),
      skin: new THREE.MeshStandardMaterial({ roughness: 0.55, normalMap: scalesNormal(), normalScale: new THREE.Vector2(0.28, 0.28) }),
      claw: new THREE.MeshStandardMaterial({ roughness: 0.35 }),
      iris: new THREE.MeshPhysicalMaterial({ map: irisTexture(), roughness: 0.12, clearcoat: 1, clearcoatRoughness: 0.04 }),
      lid: new THREE.MeshStandardMaterial({ roughness: 0.6, side: THREE.DoubleSide }),
    };
    mats.skin.normalMap.repeat.set(4, 12);
    addFeatherRelief(mats.plumage, { scale: 34, strength: 0.0013 });
    addFeatherRelief(mats.plumageHead, { scale: 90, strength: 0.0004 });
    addFeatherRelief(mats.plumageNeck, { uv: [16, -14], strength: 0.0011 });

    const root = new THREE.Group();
    root.name = 'pelican';
    // Place the root on the saddle, in rig space (the bike group is scaled).
    const saddle = bike.anchors.saddle.position.clone().multiplyScalar(bike.scale);
    root.position.copy(saddle);

    const castAll = (o) => o.traverse((m) => {
      if (m.isMesh) m.castShadow = true;
    });

    /* ---------------- body ---------------- */
    const body = new THREE.Group();
    body.position.copy(P.bodyPos);
    body.rotation.z = P.bodyPitch;
    root.add(body);
    const bodyGeo = bodyGeometry();
    bodyGeo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(bodyGeo.attributes.position.count * 3), 3));
    const bodyMesh = new THREE.Mesh(bodyGeo, mats.plumage);
    body.add(bodyMesh);

    // Tail: a short fan of stiff feathers off the rump.
    const tailGroup = new THREE.Group();
    tailGroup.position.set(-0.3, 0.038, 0);
    tailGroup.rotation.z = -0.1;
    body.add(tailGroup);
    const tailFeathers = [];
    for (let k = 0; k < 11; k++) {
      const a = ((k - 5) / 5) * 0.55;
      const f = new THREE.Mesh(featherGeometry(0.15 - Math.abs(k - 5) * 0.006, 0.042, 0.05, 0.1), mats.tail);
      orientCard(f, V(-Math.cos(a), -0.08, Math.sin(a)), V(0, 1, 0));
      f.position.set(0.02, 0.004 * Math.abs(k - 5) * 0.2 + (k % 2) * 0.002, Math.sin(a) * 0.03);
      f.userData.base = f.quaternion.clone();
      f.userData.phase = k * 0.7;
      tailGroup.add(f);
      tailFeathers.push(f);
    }


    /* ---------------- head ---------------- */
    const head = new THREE.Group();
    head.position.copy(P.headPos);
    root.add(head);
    const headGeo = headGeometry();
    headGeo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(headGeo.attributes.position.count * 3), 3));
    const headMesh = new THREE.Mesh(headGeo, mats.plumageHead);
    head.add(headMesh);

    const upperGeo = upperMandibleGeometry();
    const upper = new THREE.Mesh(upperGeo, mats.bill);
    head.add(upper);
    const horn = new THREE.Mesh(hornGeometry(), mats.horn);
    horn.position.set(BILL.x0 + 0.5 * BILL.len, gape(0.5) + billTop(0.5) - 0.002, 0);
    head.add(horn);

    // Lower jaw: two rami hinged below the eye; the pouch hangs between them.
    const jaw = new THREE.Group();
    jaw.position.set(BILL.hingeX, gape(0), 0);
    head.add(jaw);
    const ramusGeos = [-1, 1].map((s) => {
      const g = U.taperedTube(ramusCurve(s), (t) => [U.lerp(0.0048, 0.0035, t), U.lerp(0.0032, 0.0026, t)], 40, 8);
      g.translate(-BILL.hingeX, -gape(0), 0);
      return g;
    });
    const rami = new THREE.Mesh(U.mergeGeometries(ramusGeos), mats.bill);
    U.paint(rami.geometry, 0xffffff);
    jaw.add(rami);

    // Pouch: lofted each frame from throat (v = 0) to bill tip (v = 1).
    const pouchState = { depth: 0.092, open: 0, flutter: 0, bulge: 0, swing: 0 };
    const X_THROAT = -0.052;
    const X_TIP = BILL.x0 + BILL.len - 0.012;
    const hinge = V(BILL.hingeX, gape(0), 0);
    const pr = V();
    function pouchRim(v, side, out) {
      const x = U.lerp(X_THROAT, X_TIP, v);
      const ub = (x - BILL.x0) / BILL.len;
      let y, z;
      if (x >= BILL.hingeX) {
        const w = ub < 0 ? 0.03 : billW(Math.min(ub, 0.985)) * 0.92;
        y = gape(Math.max(0, ub)) - 0.005 - hook(Math.max(0, ub)) * 0.35;
        z = Math.max(0.0015, w);
        // Swing the jaw part open about the hinge.
        const ang = -pouchState.open;
        const dx = x - hinge.x, dy = y - hinge.y;
        const blend = U.smoothstep(BILL.hingeX, BILL.hingeX + 0.04, x);
        const c = Math.cos(ang * blend), sn = Math.sin(ang * blend);
        out.set(hinge.x + dx * c - dy * sn, hinge.y + dx * sn + dy * c, side * z);
      } else {
        const k = (BILL.hingeX - x) / (BILL.hingeX - X_THROAT);
        y = gape(0) - 0.006 - k * 0.042;
        z = U.lerp(0.03, 0.028, k);
        out.set(x, y, side * z);
      }
      return out;
    }
    const pouchGeo = U.gridGeometry(36, 16, (i, j, out) => {
      const v = i / 36;
      const s = (j / 16) * 2 - 1;
      pouchRim(v, 1, pr);
      const x = pr.x, yr = pr.y, zr = pr.z;
      const flutter = pouchState.flutter;
      let depth = pouchState.depth * (1 + pouchState.open * 1.2) * Math.pow(1 - v, 0.9) * (0.35 + 0.65 * U.smoothstep(0.0, 0.3, v));
      depth *= 1 + flutter;
      depth += pouchState.bulge * Math.exp(-Math.pow((v - 0.3) / 0.16, 2)) * 0.06;
      const sag = Math.pow(Math.max(0, 1 - s * s), 0.72);
      const bulgeOut = 1 + 0.2 * (1 - s * s) + pouchState.bulge * 0.8 * (1 - s * s) * Math.exp(-Math.pow((v - 0.3) / 0.2, 2));
      out.set(x - sag * depth * 0.18 + pouchState.swing * sag * depth, yr - depth * sag, s * zr * bulgeOut);
    });
    {
      const pos = pouchGeo.attributes.position;
      pouchGeo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(pos.count * 3), 3));
    }
    const pouch = new THREE.Mesh(pouchGeo, mats.pouch);
    head.add(pouch);

    // Eyes with lids.
    const eyes = [];
    for (const s of [-1, 1]) {
      const eg = new THREE.Group();
      eg.position.set(0.042, 0.011, s * 0.0292);
      // Local +X is the gaze: mostly sideways, a little forward.
      orientCard(eg, V(0.5, 0.05, s * 0.87), V(0, 1, 0));
      const eyeGeo = new THREE.SphereGeometry(0.0118, 24, 16);
      const uv = eyeGeo.attributes.uv;
      const p = eyeGeo.attributes.position;
      for (let i = 0; i < p.count; i++) {
        // Planar projection along +X puts the iris on the gaze axis.
        uv.setXY(i, 0.5 + (p.getZ(i) / 0.0118) * 0.5 * 0.92, 0.5 + (p.getY(i) / 0.0118) * 0.5 * 0.92);
      }
      const ball = new THREE.Mesh(eyeGeo, mats.iris);
      eg.add(ball);
      const lid = new THREE.Mesh(new THREE.SphereGeometry(0.0128, 20, 10, 0, TAU, 0, Math.PI * 0.5), mats.lid);
      eg.add(lid);
      head.add(eg);
      eyes.push({ group: eg, lid, s });
    }

    /* ---------------- neck (re-lofted every frame) ---------------- */
    const neck = { p0: V(), p1: V(), p2: V(), p3: V(), bulge: 0, bulgeAt: 0 };
    const nb = V(), nt = V(), nB = V(), nN = V(), ref = V(0, 0, 1);
    function bezier(t, out) {
      const a = 1 - t;
      return out.set(0, 0, 0)
        .addScaledVector(neck.p0, a * a * a)
        .addScaledVector(neck.p1, 3 * a * a * t)
        .addScaledVector(neck.p2, 3 * a * t * t)
        .addScaledVector(neck.p3, t * t * t);
    }
    function bezierTangent(t, out) {
      const a = 1 - t;
      out.set(0, 0, 0)
        .addScaledVector(neck.p1.clone().sub(neck.p0), 3 * a * a)
        .addScaledVector(neck.p2.clone().sub(neck.p1), 6 * a * t)
        .addScaledVector(neck.p3.clone().sub(neck.p2), 3 * t * t);
      return out.normalize();
    }
    const neckRadius = (t) => {
      let r = U.lerp(0.068, 0.04, U.smoothstep(0, 0.6, t)) + 0.005 * U.smoothstep(0.78, 1.0, t);
      // Flare where the neck plunges into the chest so the join has no crease.
      r += 0.035 * Math.pow(Math.max(0, 1 - t / 0.16), 2);
      r += neck.bulge * Math.exp(-Math.pow((t - neck.bulgeAt) / 0.09, 2));
      return r;
    };
    const NECK_NU = 28, NECK_NV = 18;
    const neckGeo = U.gridGeometry(NECK_NU, NECK_NV, (i, j, out) => {
      const t = i / NECK_NU;
      bezier(t, nb);
      bezierTangent(t, nt);
      nB.copy(ref).addScaledVector(nt, -ref.dot(nt)).normalize();
      nN.crossVectors(nB, nt).normalize();
      const a = (j / NECK_NV) * TAU;
      const r = neckRadius(t);
      out.copy(nb).addScaledVector(nN, Math.cos(a) * r * 1.04).addScaledVector(nB, Math.sin(a) * r * 0.96);
    }, { closedV: true, flip: true });
    neckGeo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(neckGeo.attributes.position.count * 3), 3));
    const neckMesh = new THREE.Mesh(neckGeo, mats.plumageNeck);
    neckMesh.frustumCulled = false;
    root.add(neckMesh);

    /* ---------------- wings ---------------- */
    const upperArmGeo = wingSegmentGeometry(P.upperArm, 0.17, 0.12, 0.04, 0.034);
    const forearmGeo = wingSegmentGeometry(P.forearm, 0.1, 0.055, 0.034, 0.024);
    const secondaryGeo = featherGeometry(0.165, 0.05, 0.06, 0.12);
    const covertGeo = featherGeometry(0.125, 0.05, 0.05, 0.15);
    const tertialGeo = featherGeometry(0.2, 0.062, 0.06, 0.15);
    const wings = [];
    for (const s of [-1, 1]) {
      const upperArm = new THREE.Group();
      upperArm.add(new THREE.Mesh(upperArmGeo, mats.covert));
      root.add(upperArm);
      const forearm = new THREE.Group();
      forearm.add(new THREE.Mesh(forearmGeo, mats.covert));
      root.add(forearm);
      // Secondaries sweep back from the forearm along the flank, like a folded wing;
      // a row of white greater coverts hides their bases.
      const secondaries = [];
      for (let k = 0; k < 9; k++) {
        const t = 0.1 + (k / 8) * 0.8;
        const f = new THREE.Mesh(secondaryGeo, mats.secondary);
        f.position.set(t * P.forearm, -0.03 - 0.004 * k, s * (0.006 + k * 0.0016));
        orientCard(f, V(-1, -0.42 - 0.03 * k, 0), V(0, 0, 1));
        f.userData.base = f.quaternion.clone();
        f.userData.phase = k * 0.6;
        forearm.add(f);
        secondaries.push(f);
        const c = new THREE.Mesh(covertGeo, mats.feather);
        c.position.set(t * P.forearm + 0.01, -0.018 - 0.003 * k, s * (0.012 + k * 0.0016));
        orientCard(c, V(-1, -0.5, 0), V(0, 0, 1));
        forearm.add(c);
      }
      for (let k = 0; k < 4; k++) {
        const f = new THREE.Mesh(tertialGeo, mats.feather);
        f.position.set(0.01 + k * 0.035, -0.035 - 0.01 * k, s * (0.014 + k * 0.002));
        orientCard(f, V(-1, -0.35, 0), V(0, 0, 1));
        upperArm.add(f);
      }

      // Hand: primaries curled around the grip, built in the grip anchor's frame.
      const grip = bike.anchors.grips.find((g) => g.userData.side === s);
      const hand = new THREE.Group();
      hand.scale.setScalar(1 / bike.scale); // cancel the bike scale so feathers keep their size
      grip.add(hand);
      const primaries = [];
      for (let k = 0; k < 6; k++) {
        const x0 = -0.034 + k * 0.0135;
        const R = 0.0205 + k * 0.0011;
        const phi0 = -1.15 + k * 0.06, phi1 = 3.1 + k * 0.08;
        const geo = U.gridGeometry(24, 2, (i, j, out) => {
          const u = i / 24;
          const phi = U.lerp(phi0, phi1, u);
          const rr = R * (1 + 0.55 * U.smoothstep(0.78, 1, u));
          const w = 0.0125 * Math.pow(Math.sin(Math.PI * Math.min(1, 0.1 + u * 0.95)), 0.5);
          const x = x0 + (j - 1) * w + u * 0.004;
          out.set(x, rr * Math.cos(phi), s * rr * Math.sin(phi));
        });
        const fuv = geo.attributes.uv;
        for (let q = 0; q < fuv.count; q++) fuv.setXY(q, fuv.getY(q), fuv.getX(q));
        const m = new THREE.Mesh(geo, mats.flight);
        hand.add(m);
        primaries.push(m);
      }
      const knuckle = new THREE.Mesh(new THREE.SphereGeometry(0.022, 14, 10), mats.covert);
      knuckle.scale.set(1.5, 0.9, 1);
      knuckle.position.set(0.004, 0.022, -s * 0.012);
      hand.add(knuckle);
      const wristAnchor = new THREE.Object3D();
      wristAnchor.position.set(0.018, 0.026, -s * 0.014);
      hand.add(wristAnchor);
      wings.push({ s, upperArm, forearm, secondaries, wristAnchor, hand });
    }

    /* ---------------- legs and feet ---------------- */
    const legs = [];
    const thighSleeve = U.taperedTube(
      new THREE.LineCurve3(V(0, -0.02, 0), V(0, P.thigh * 0.5, 0)),
      (t) => U.lerp(0.05, 0.03, t) * (1 + 0.1 * Math.sin(t * Math.PI)),
      10, 14
    );
    const tibiaGeo = U.taperedTube(new THREE.LineCurve3(V(0, P.thigh * 0.4, 0), V(0, P.thigh, 0)), (t) => U.lerp(0.02, 0.016, t), 8, 12, { up: V(1, 0, 0) });
    const tarsusGeo = U.taperedTube(new THREE.LineCurve3(V(0, 0, 0), V(0, P.shank, 0)), (t) => U.lerp(0.018, 0.0145, t), 10, 12, { up: V(1, 0, 0) });
    for (const s of [-1, 1]) {
      const thigh = new THREE.Group();
      const sleeve = new THREE.Mesh(thighSleeve, mats.thigh);
      thigh.add(sleeve);
      thigh.add(new THREE.Mesh(tibiaGeo, mats.skin));
      root.add(thigh);
      const ankle = new THREE.Mesh(new THREE.SphereGeometry(0.021, 14, 10), mats.skin);
      root.add(ankle);
      const shank = new THREE.Group();
      shank.add(new THREE.Mesh(tarsusGeo, mats.skin));
      root.add(shank);
      // Foot rides on the pedal.
      const pedal = bike.anchors.pedals[s > 0 ? 0 : 1];
      const foot = new THREE.Group();
      foot.scale.setScalar(1 / bike.scale);
      foot.position.set(-0.024, 0.019, 0);
      pedal.add(foot);
      const fg = footGeometry(s);
      foot.add(new THREE.Mesh(fg.toes, mats.skin));
      foot.add(new THREE.Mesh(fg.web, mats.skin));
      foot.add(new THREE.Mesh(fg.claws, mats.claw));
      // The tarsus meets the foot at a small "heel pad".
      const pad = new THREE.Mesh(new THREE.SphereGeometry(0.017, 12, 8), mats.skin);
      pad.position.set(-0.004, 0.006, 0);
      foot.add(pad);
      const footAnchor = new THREE.Object3D();
      footAnchor.position.set(-0.004, 0.012, 0);
      foot.add(footAnchor);
      legs.push({ s, thigh, ankle, shank, foot, footAnchor });
    }

    castAll(root);
    for (const w of wings) castAll(w.hand);
    for (const l of legs) castAll(l.foot);

    /* ---------------- species / colours ---------------- */
    let species = 'white';
    const noise = U.makeNoise2(99);
    function paintVertexColors(geo, fn) {
      const pos = geo.attributes.position;
      const nrm = geo.attributes.normal;
      const col = geo.attributes.color;
      const c = new THREE.Color();
      for (let i = 0; i < pos.count; i++) {
        fn(pos.getX(i), pos.getY(i), pos.getZ(i), nrm ? nrm.getY(i) : 0, c, i);
        col.setXYZ(i, c.r, c.g, c.b);
      }
      col.needsUpdate = true;
    }
    function setSpecies(name) {
      const sp = SPECIES[name];
      if (!sp) return;
      species = name;
      const C = (h) => new THREE.Color(h);
      const plum = C(sp.plumage), shade = C(sp.shade), breast = C(sp.breast), belly = C(sp.belly);
      const headC = C(sp.head), crown = C(sp.crown), skin = C(sp.skin), crest = C(sp.crest);
      const hind = C(sp.hindneck), fore = C(sp.foreneck);
      paintVertexColors(bodyGeo, (x, y, z, ny, c) => {
        c.copy(plum);
        c.lerp(belly, U.smoothstep(0.1, -0.7, ny) * (sp.streaks ? 0.95 : 0.55));
        c.lerp(breast, U.smoothstep(0.05, 0.22, x) * U.smoothstep(0.06, -0.06, y) * 0.65);
        if (sp.streaks) {
          const n = noise(x * 34, z * 34 + y * 20);
          c.lerp(shade, U.clamp(0.35 + 0.5 * n, 0, 1) * U.smoothstep(-0.3, 0.3, ny));
        } else {
          c.lerp(shade, U.smoothstep(0.1, -0.9, ny) * 0.4);
        }
        // The back of the neck base takes the hindneck colour so the join is invisible.
        const neckW = U.smoothstep(0.12, 0.2, x) * U.smoothstep(0.08, 0.18, y);
        if (sp.streaks) c.lerp(hind, neckW * 0.7);
      });
      paintVertexColors(headGeo, (x, y, z, ny, c) => {
        c.copy(headC);
        c.lerp(crown, U.smoothstep(0.02, 0.045, y) * U.smoothstep(0.08, 0.02, x));
        c.lerp(crest, U.smoothstep(-0.03, -0.07, x) * U.smoothstep(0.02, 0.045, y));
        // Bare skin around the eye and at the base of the bill.
        const de = Math.hypot(x - 0.042, y - 0.011, Math.abs(z) - 0.0292);
        c.lerp(skin, U.smoothstep(sp.eyePatch, sp.eyePatch * 0.55, de));
        c.lerp(skin, U.smoothstep(0.07, 0.1, x) * U.smoothstep(0.03, 0.0, Math.abs(y + 0.004)) * 0.9);
        if (name === 'rosy') {
          const band = U.smoothstep(0.02, 0.1, x) * U.smoothstep(0.03, 0.005, Math.abs(y - 0.006));
          c.lerp(skin, band * 0.9);
        }
        if (sp.streaks) c.lerp(hind, U.smoothstep(-0.045, -0.075, x) * U.smoothstep(0.0, -0.05, y));
      });
      paintVertexColors(neckGeo, (x, y, z, ny, c, i) => {
        const j = i % (NECK_NV + 1);
        const t = Math.floor(i / (NECK_NV + 1)) / NECK_NU;
        const back = Math.cos((j / NECK_NV) * TAU); // +1 at the back of the neck
        c.copy(fore).lerp(hind, U.smoothstep(0.1, 0.6, back));
        // Blend into the head colour at the top and the breast at the bottom.
        c.lerp(headC, U.smoothstep(0.84, 1.0, t) * (1 - U.smoothstep(0.3, 0.8, back)));
        if (sp.streaks) c.lerp(breast, U.smoothstep(0.25, 0.0, t) * U.smoothstep(0.2, -0.6, back));
      });
      paintVertexColors(pouchGeo, (x, y, z, ny, c, i) => {
        const j = i % 17;
        const s = (j / 16) * 2 - 1;
        c.set(sp.pouch).lerp(C(sp.pouchLow), 1 - s * s);
      });
      upperGeo.userData.paint(sp);
      mats.covert.color.set(sp.covert);
      mats.feather.color.set(sp.covert);
      mats.thigh.color.set(sp.thigh);
      mats.flight.color.set(sp.flight);
      mats.secondary.color.set(sp.secondary);
      mats.tail.color.set(sp.tail);
      mats.horn.color.set(sp.horn);
      horn.visible = sp.hornOn;
      mats.skin.color.set(sp.legs);
      mats.claw.color.set(sp.claw);
      mats.iris.color.set(sp.iris);
      mats.lid.color.set(sp.skin);
      rami.geometry.attributes.color.array.fill(1);
      mats.bill.color.set(0xffffff);
      paintRami(sp);
    }
    function paintRami(sp) {
      const col = rami.geometry.attributes.color;
      const c = new THREE.Color(sp.bill).lerp(new THREE.Color(sp.billTip), 0.2);
      for (let i = 0; i < col.count; i++) col.setXYZ(i, c.r, c.g, c.b);
      col.needsUpdate = true;
    }
    setSpecies('white');

    /* ---------------- behaviour state ---------------- */
    let time = 0;
    let blinkIn = 2;
    let blink = 0;
    let lookTimer = 4;
    const look = { yaw: 0, pitch: 0, yawGoal: 0, pitchGoal: 0, mode: 'road', hold: 0 };
    let flutterTime = 0;
    let flutterIn = 7;
    let pouchVel = 0;
    let pouchOffset = 0;
    let headTilt = 0;
    const tmp = V(), tmp2 = V(), tmp3 = V();
    const qTmp = new THREE.Quaternion();
    const shoulderW = V(), wristW = V(), elbowW = V();
    const hipW = V(), ankleW = V(), footW = V();

    // Convert a world position into the pelican root's space.
    function toRoot(v) {
      return root.worldToLocal(v);
    }

    function bodyPoint(local, s, out) {
      out.set(local.x, local.y, local.z * s);
      return out.applyMatrix4(body.matrix);
    }

    function update(dt, state, sim, camera) {
      time += dt;
      const crank = state.crankAngle;
      const effort = U.clamp(sim.rpm / 80, 0, 1.4);

      // Body: a little bob per pedal stroke and a roll toward the pushing leg.
      body.position.copy(P.bodyPos);
      body.position.y += 0.006 * Math.sin(2 * crank + 0.6) * effort;
      body.rotation.set(0.035 * Math.sin(crank) * effort, 0, P.bodyPitch + 0.012 * Math.sin(2 * crank) * effort);
      body.updateMatrix();

      // Refresh bike anchor matrices (pedals and bars moved this frame).
      root.parent.updateMatrixWorld(true);

      // Head: steady in space, looking around now and then.
      lookTimer -= dt;
      if (lookTimer <= 0) {
        const r = Math.random();
        if (r < 0.35 && camera) {
          look.mode = 'camera';
          lookTimer = 2.2 + Math.random() * 1.5;
        } else if (r < 0.55) {
          look.mode = 'basket';
          lookTimer = 1.6 + Math.random();
        } else if (r < 0.75) {
          look.mode = 'sea';
          lookTimer = 2 + Math.random() * 2;
        } else {
          look.mode = 'road';
          lookTimer = 3 + Math.random() * 3;
        }
      }
      if (look.mode === 'camera' && camera) {
        tmp.copy(camera.position);
        toRoot(tmp);
        tmp.sub(P.headPos);
        look.yawGoal = U.clamp(Math.atan2(-tmp.z, tmp.x), -1.0, 1.0);
        look.pitchGoal = U.clamp(Math.atan2(tmp.y, Math.hypot(tmp.x, tmp.z)) * 0.6, -0.4, 0.35);
      } else if (look.mode === 'basket') {
        look.yawGoal = 0.05;
        look.pitchGoal = -0.55;
      } else if (look.mode === 'sea') {
        look.yawGoal = 0.7;
        look.pitchGoal = -0.05;
      } else {
        look.yawGoal = 0.04 * Math.sin(time * 0.5);
        look.pitchGoal = 0;
      }
      if (overrideLook) {
        look.yawGoal = overrideLook.yaw;
        look.pitchGoal = overrideLook.pitch;
      }
      look.yaw = U.damp(look.yaw, look.yawGoal, 5, dt);
      look.pitch = U.damp(look.pitch, look.pitchGoal, 5, dt);

      head.position.copy(P.headPos);
      head.position.x += look.pitch * 0.04;
      head.position.y += look.pitch * 0.05 + headLift;
      // Undo the rig's lean so the head stays level with the horizon.
      head.rotation.set(-state.lean + headTilt, look.yaw, P.headPitch + look.pitch + headRaise, 'YXZ');
      head.updateMatrix();

      // Blinks.
      blinkIn -= dt;
      if (blinkIn <= 0) {
        blink = 1;
        blinkIn = 2 + Math.random() * 4;
      }
      if (blink > 0) blink = Math.max(0, blink - dt * 7);
      const lidAngle = Math.sin((1 - blink) * Math.PI) * (blink > 0 ? 1 : 0);
      // The lid is a cap tucked above the eye; blinking swings it down over the gaze.
      for (const e of eyes) e.lid.rotation.z = 0.75 - lidAngle * 2.3;

      // Neck from the chest to the back of the skull.
      bodyPoint(P.neckBase, 1, neck.p0);
      tmp.copy(P.neckBaseDir).normalize().applyQuaternion(body.quaternion);
      neck.p1.copy(neck.p0).addScaledVector(tmp, P.neckHandle0);
      neck.p3.copy(P.neckSocket).applyMatrix4(head.matrix);
      tmp2.copy(P.neckSocketDir).normalize().applyQuaternion(head.quaternion);
      neck.p2.copy(neck.p3).addScaledVector(tmp2, -P.neckHandle1);
      U.refreshGrid(neckGeo);

      // Pouch: a damped spring driven by the road, plus gular fluttering now and then.
      const bump = Math.sin(2 * crank) * 0.8 + Math.sin(time * 13.1) * 0.25;
      pouchVel += (-pouchOffset * 90 - pouchVel * 7 + bump * 3 * effort) * dt;
      pouchOffset += pouchVel * dt;
      flutterIn -= dt;
      if (flutterIn <= 0 && flutterTime <= 0) {
        flutterTime = 1.4;
        flutterIn = 9 + Math.random() * 8;
      }
      let flutter = 0;
      if (flutterTime > 0) {
        flutterTime -= dt;
        flutter = Math.sin(time * 34) * 0.12 * Math.min(1, flutterTime * 2);
      }
      pouchState.flutter = pouchOffset * 0.6 + flutter;
      pouchState.swing = pouchOffset * 0.8;
      pouchState.open = billOpen;
      jaw.rotation.z = -billOpen;
      pouchState.bulge = pouchBulge;
      neck.bulge = neckBulge.amp;
      neck.bulgeAt = neckBulge.at;
      U.refreshGrid(pouchGeo);

      // Wings: shoulder -> elbow -> wrist on the grip.
      for (const w of wings) {
        bodyPoint(P.shoulder, w.s, shoulderW);
        w.wristAnchor.getWorldPosition(wristW);
        toRoot(wristW);
        // Elbow points back and a little out: the wing stays folded along the
        // flank and only the forearm reaches forward to the bars.
        tmp.copy(shoulderW).add(tmp3.set(-1, -0.35, w.s * 0.3));
        U.solveTwoBone(shoulderW, wristW, P.upperArm, P.forearm, tmp, elbowW);
        w.upperArm.position.copy(shoulderW);
        U.basisFromXY(w.upperArm, tmp.subVectors(elbowW, shoulderW), tmp2.set(0.15, 1, w.s * 0.25));
        w.forearm.position.copy(elbowW);
        tmp.subVectors(wristW, elbowW);
        const reach = tmp.length();
        U.basisFromXY(w.forearm, tmp, tmp2.set(0, 1, w.s * 0.3));
        w.forearm.scale.set(reach / P.forearm, 1, 1);
        // Feathers ripple a little in the wind.
        const gust = 0.03 + 0.05 * U.clamp(sim.speed / 6, 0, 1);
        for (const f of w.secondaries) {
          qTmp.setFromAxisAngle(tmp3.set(0, 0, 1), Math.sin(time * 9 + f.userData.phase) * gust);
          f.quaternion.copy(f.userData.base).multiply(qTmp);
        }
      }

      // Legs: hip -> ankle (heel points back, like a bird's) -> foot on the pedal.
      for (const l of legs) {
        bodyPoint(P.hip, l.s, hipW);
        l.footAnchor.getWorldPosition(footW);
        toRoot(footW);
        tmp.copy(hipW).add(tmp3.set(-0.7, -0.15, l.s * 0.18));
        U.solveTwoBone(hipW, footW, P.thigh, P.shank, tmp, ankleW);
        l.thigh.position.copy(hipW);
        U.basisFromYZ(l.thigh, tmp.subVectors(ankleW, hipW), tmp2.set(0, 0, 1));
        l.ankle.position.copy(ankleW);
        l.shank.position.copy(ankleW);
        tmp.subVectors(footW, ankleW);
        const len = tmp.length();
        U.basisFromYZ(l.shank, tmp, tmp2.set(0, 0, 1));
        l.shank.scale.set(1, len / P.shank, 1);
      }

      // Tail feathers flick with the wind.
      for (const f of tailFeathers) {
        qTmp.setFromAxisAngle(tmp3.set(1, 0, 0), Math.sin(time * 7 + f.userData.phase) * 0.04 * (0.4 + effort));
        f.quaternion.copy(f.userData.base).multiply(qTmp);
      }

      updateFish(dt);
    }

    /* ---------------- interactions ---------------- */
    let billOpen = 0;
    let pouchBulge = 0;
    let headRaise = 0;
    let headLift = 0;
    const neckBulge = { amp: 0, at: 1 };
    let overrideLook = null;
    let bellReact = 0;

    function onBell() {
      bellReact = 1.1;
    }

    // Fish toss: a mackerel arcs in, the pelican catches it, and swallows.
    const fishTossMat = bike.fishMaterials;
    const tossFishObj = bike.buildFish(0.2, fishTossMat.fishMat, fishTossMat.finMat);
    tossFishObj.visible = false;
    root.add(tossFishObj);
    castAll(tossFishObj);
    const toss = { active: false, t: 0, from: V(), ctrl: V(), dur: 1.1 };
    const billTipLocal = V(BILL.x0 + BILL.len * 0.55, gape(0.55) - 0.01, 0);

    function tossFish() {
      if (toss.active) return false;
      toss.active = true;
      toss.t = 0;
      toss.phase = 'fly';
      // Launch from the beach side, ahead of the bike, and arc over.
      toss.from.set(1.6, 0.2, -1.8);
      return true;
    }

    function updateFish(dt) {
      // Bell reaction: a quick glance down at the bell and a head shake.
      if (bellReact > 0) {
        bellReact = Math.max(0, bellReact - dt);
        const k = bellReact;
        headTilt = Math.sin(k * 20) * 0.12 * k;
      } else {
        headTilt = U.damp(headTilt, 0, 8, dt);
      }
      if (!toss.active) {
        billOpen = U.damp(billOpen, 0, 10, dt);
        pouchBulge = U.damp(pouchBulge, 0, 1.5, dt);
        headRaise = U.damp(headRaise, 0, 4, dt);
        headLift = U.damp(headLift, 0, 4, dt);
        overrideLook = null;
        return;
      }
      toss.t += dt;
      const T = toss.dur;
      head.updateMatrix();
      const target = billTipLocal.clone().applyMatrix4(head.matrix);
      if (toss.phase === 'fly') {
        const u = Math.min(1, toss.t / T);
        tossFishObj.visible = true;
        // Parabolic arc from the launch point to the (moving) open bill.
        const p = V().lerpVectors(toss.from, target, u);
        p.y += Math.sin(Math.PI * u) * 0.9;
        tossFishObj.position.copy(p);
        tossFishObj.rotation.set(u * 9, u * 3, u * 14);
        // Track the fish with the head and open wide just before it arrives.
        const d = p.clone().sub(P.headPos);
        overrideLook = { yaw: U.clamp(Math.atan2(-d.z, d.x), -0.9, 0.9), pitch: U.clamp(Math.atan2(d.y, Math.hypot(d.x, d.z)) * 0.7, -0.3, 0.5) };
        billOpen = U.damp(billOpen, u > 0.45 ? 0.62 : 0.1, 12, dt);
        if (u >= 1) {
          toss.phase = 'gulp';
          toss.t = 0;
          PR.audio.gulp();
        }
      } else if (toss.phase === 'gulp') {
        const g = toss.t;
        tossFishObj.visible = g < 0.25;
        if (tossFishObj.visible) {
          tossFishObj.position.copy(target);
          tossFishObj.rotation.set(0, head.rotation.y, -0.3);
        }
        billOpen = U.damp(billOpen, g < 0.2 ? 0.3 : 0, 12, dt);
        pouchBulge = U.damp(pouchBulge, g < 0.9 ? 1 : 0, 6, dt);
        // Head tips up to swallow, then the lump slides down the neck.
        overrideLook = { yaw: 0, pitch: 0 };
        headRaise = U.damp(headRaise, g > 0.35 && g < 1.4 ? 0.55 : 0, 5, dt);
        headLift = U.damp(headLift, g > 0.35 && g < 1.4 ? 0.03 : 0, 5, dt);
        if (g > 0.9 && g < 2.2) {
          const k = (g - 0.9) / 1.3;
          neckBulge.at = 1 - k;
          neckBulge.amp = 0.018 * Math.sin(Math.PI * Math.min(1, k * 1.2));
        } else {
          neckBulge.amp = 0;
        }
        if (g > 2.4) {
          toss.active = false;
          tossFishObj.visible = false;
          bellReact = 0.8;
        }
      }
    }

    function getHeadWorld(out) {
      return head.getWorldPosition(out);
    }

    return {
      group: root,
      update,
      setSpecies,
      get species() {
        return species;
      },
      speciesInfo: (name) => SPECIES[name || species],
      getHeadWorld,
      onBell,
      tossFish,
      get busy() {
        return toss.active;
      },
      parts: { body, head, neckMesh, pouch, wings, legs, eyes },
    };
  }

  return { createPelican, SPECIES };
});
