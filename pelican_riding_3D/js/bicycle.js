/*
 * bicycle.js
 * A classic diamond-frame city bike: 3-cross spoked wheels on gumwall tyres,
 * swept-back bars, a sprung leather saddle, a single-speed drivetrain whose
 * chain rollers sit in the sprocket teeth, fenders and a wicker basket.
 *
 * Units are metres. +X is the direction of travel, +Y is up and +Z is the
 * drive side (the rider's right). The origin is on the ground below the
 * bottom bracket.
 */
PR.define('bicycle', function (THREE, PR) {
  'use strict';
  const U = PR.util;
  const { TAU } = U;
  const V = (x, y, z = 0) => new THREE.Vector3(x, y, z);

  /* ------------------------------------------------------------------ */
  /* Materials and textures                                              */
  /* ------------------------------------------------------------------ */

  function wickerTextures() {
    const size = 256;
    const rows = 16;
    const cols = 8;
    const draw = (ctx, w, h, bump) => {
      const rh = h / rows;
      const cw = w / cols;
      ctx.fillStyle = bump ? '#000' : '#2e1f10';
      ctx.fillRect(0, 0, w, h);
      const stake = (x) => {
        const g = ctx.createLinearGradient(x - 6, 0, x + 6, 0);
        g.addColorStop(0, bump ? '#303030' : '#7a5530');
        g.addColorStop(0.5, bump ? '#9a9a9a' : '#c2925a');
        g.addColorStop(1, bump ? '#303030' : '#7a5530');
        ctx.fillStyle = g;
        ctx.fillRect(x - 6, 0, 12, h);
      };
      for (let c = 0; c < cols; c++) stake((c + 0.5) * cw);
      for (let r = 0; r < rows; r++) {
        const y = r * rh + 1.5;
        const g = ctx.createLinearGradient(0, y, 0, y + rh - 3);
        const tone = bump ? 0 : (r * 37) % 11;
        g.addColorStop(0, bump ? '#404040' : `rgb(${150 + tone},${106 + tone},${58})`);
        g.addColorStop(0.45, bump ? '#ffffff' : `rgb(${226 + tone},${183 + tone},${118})`);
        g.addColorStop(1, bump ? '#404040' : `rgb(${128 + tone},${88 + tone},${46})`);
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.roundRect(0, y, w, rh - 3, (rh - 3) / 2);
        ctx.fill();
      }
      // Where a weaver passes under a stake, draw the stake back on top.
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          if ((r + c) % 2) continue;
          const x = (c + 0.5) * cw;
          const g = ctx.createLinearGradient(x - 6, 0, x + 6, 0);
          g.addColorStop(0, bump ? '#505050' : '#8a6238');
          g.addColorStop(0.5, bump ? '#d0d0d0' : '#d8a86a');
          g.addColorStop(1, bump ? '#505050' : '#8a6238');
          ctx.fillStyle = g;
          ctx.fillRect(x - 6, r * rh - 1, 12, rh + 2);
        }
      }
    };
    const map = U.canvasTexture(size, size, (ctx, w, h) => draw(ctx, w, h, false));
    const bump = U.canvasTexture(size, size, (ctx, w, h) => draw(ctx, w, h, true), { linear: true });
    return { map, bump };
  }

  function tyreTreadNormal() {
    const w = 64, h = 32;
    const height = new Float32Array(w * h);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        // Small chevron blocks across the tread.
        const cx = ((x + Math.abs(y - h / 2) * 0.9) % 16) / 16;
        height[y * w + x] = cx < 0.55 ? 1 : 0;
      }
    }
    return U.normalMapFromHeight(height, w, h, 1.2);
  }

  function createMaterials() {
    const wicker = wickerTextures();
    const tread = tyreTreadNormal();
    tread.repeat.set(90, 1);
    return {
      paint: new THREE.MeshPhysicalMaterial({
        color: 0xc0392b, roughness: 0.28, metalness: 0.05, clearcoat: 1, clearcoatRoughness: 0.04,
      }),
      cream: new THREE.MeshPhysicalMaterial({
        color: 0xf0e6cf, roughness: 0.32, clearcoat: 0.9, clearcoatRoughness: 0.1,
      }),
      chrome: new THREE.MeshStandardMaterial({ color: 0xf4f6f8, metalness: 1, roughness: 0.08 }),
      alloy: new THREE.MeshStandardMaterial({ color: 0xcfd4d9, metalness: 1, roughness: 0.25 }),
      steel: new THREE.MeshStandardMaterial({ color: 0xa5adb4, metalness: 1, roughness: 0.3 }),
      chain: new THREE.MeshStandardMaterial({ color: 0x70767c, metalness: 0.9, roughness: 0.4 }),
      rubber: new THREE.MeshStandardMaterial({ color: 0x1c1b1a, roughness: 0.92 }),
      tyre: new THREE.MeshStandardMaterial({
        vertexColors: true, roughness: 0.82, normalMap: tread, normalScale: new THREE.Vector2(0.6, 0.6),
      }),
      leather: new THREE.MeshStandardMaterial({ color: 0x6b3b1f, roughness: 0.48 }),
      grip: new THREE.MeshStandardMaterial({ color: 0x7a4726, roughness: 0.6 }),
      wicker: new THREE.MeshStandardMaterial({
        map: wicker.map, bumpMap: wicker.bump, bumpScale: 3, roughness: 0.8, side: THREE.DoubleSide,
      }),
      amber: new THREE.MeshStandardMaterial({ color: 0xff8c1a, roughness: 0.2, emissive: 0x3a1600 }),
      red: new THREE.MeshStandardMaterial({ color: 0xd21f1f, roughness: 0.2, emissive: 0x300000 }),
      lens: new THREE.MeshStandardMaterial({ color: 0xfff4d6, roughness: 0.05, emissive: 0x000000 }),
      dark: new THREE.MeshStandardMaterial({ color: 0x2b2d30, roughness: 0.55, metalness: 0.4 }),
    };
  }

  /* ------------------------------------------------------------------ */
  /* Part builders                                                       */
  /* ------------------------------------------------------------------ */

  // Lathe around the wheel axle (+Z). profile: [[radius, z], ...] counter-clockwise.
  function latheZ(profile, segments, phiStart, phiLength) {
    const pts = profile.map(([r, z]) => new THREE.Vector2(r, z));
    const geo = new THREE.LatheGeometry(pts, segments, phiStart, phiLength);
    geo.rotateX(Math.PI / 2);
    return geo;
  }

  function sprocketGeometry(teeth, pitch, thickness, windows) {
    const R = pitch / (2 * Math.sin(Math.PI / teeth));
    const rootR = R - 0.0042;
    const tipR = R + 0.0045;
    const step = TAU / teeth;
    const shape = new THREE.Shape();
    const pts = [];
    for (let k = 0; k < teeth; k++) {
      const a = k * step;
      pts.push([a, rootR], [a + 0.14 * step, rootR + 0.0005], [a + 0.32 * step, R + 0.0006],
        [a + 0.43 * step, tipR], [a + 0.57 * step, tipR], [a + 0.68 * step, R + 0.0006],
        [a + 0.86 * step, rootR + 0.0005]);
    }
    pts.forEach(([a, r], i) => {
      const x = Math.cos(a) * r, y = Math.sin(a) * r;
      if (i === 0) shape.moveTo(x, y);
      else shape.lineTo(x, y);
    });
    shape.closePath();
    if (windows) {
      const { count, rIn, rOut, arm } = windows;
      for (let k = 0; k < count; k++) {
        const c = (k + 0.5) * (TAU / count);
        const half = TAU / count / 2 - arm;
        const a0 = c - half, a1 = c + half;
        const hole = new THREE.Path();
        hole.moveTo(Math.cos(a1) * rIn, Math.sin(a1) * rIn);
        hole.lineTo(Math.cos(a1) * rOut, Math.sin(a1) * rOut);
        hole.absarc(0, 0, rOut, a1, a0, true);
        hole.lineTo(Math.cos(a0) * rIn, Math.sin(a0) * rIn);
        hole.absarc(0, 0, rIn, a0, a1, false);
        shape.holes.push(hole);
      }
    } else {
      const hole = new THREE.Path();
      hole.absarc(0, 0, 0.012, 0, TAU, true);
      shape.holes.push(hole);
    }
    const geo = new THREE.ExtrudeGeometry(shape, {
      depth: thickness, bevelEnabled: true, bevelThickness: 0.0006, bevelSize: 0.0006,
      bevelSegments: 1, curveSegments: 10,
    });
    geo.translate(0, 0, -thickness / 2);
    return { geo, R };
  }

  // Tapered arm from the origin to (len, 0) in the XY plane, extruded along Z.
  function crankArmGeometry(len, r0, r1, thick) {
    const s = new THREE.Shape();
    const n = 14;
    const ang = Math.asin((r0 - r1) / len);
    for (let i = 0; i <= n; i++) {
      const a = Math.PI / 2 + ang + (i / n) * (Math.PI - 2 * ang);
      const x = Math.cos(a) * r0, y = Math.sin(a) * r0;
      if (i === 0) s.moveTo(x, y);
      else s.lineTo(x, y);
    }
    for (let i = 0; i <= n; i++) {
      const a = -Math.PI / 2 + ang + (i / n) * (Math.PI - 2 * ang);
      s.lineTo(len + Math.cos(a) * r1, Math.sin(a) * r1);
    }
    s.closePath();
    const geo = new THREE.ExtrudeGeometry(s, {
      depth: thick, bevelEnabled: true, bevelThickness: 0.0025, bevelSize: 0.0025, bevelSegments: 2,
    });
    geo.translate(0, 0, -thick / 2);
    return geo;
  }

  function buildWheel(M, spec) {
    const { rimR, tyreTube, flangeZ, rear } = spec;
    const spin = new THREE.Group();

    // Rim: box-section alloy hoop.
    const rimProfile = [
      [rimR - 0.0175, -0.0085], [rimR - 0.0105, -0.0105], [rimR - 0.0015, -0.0112], [rimR + 0.0005, -0.0096],
      [rimR + 0.0005, 0.0096], [rimR - 0.0015, 0.0112], [rimR - 0.0105, 0.0105], [rimR - 0.0175, 0.0085],
      [rimR - 0.0195, 0], [rimR - 0.0175, -0.0085],
    ];
    const rim = new THREE.Mesh(latheZ(rimProfile, 128), M.alloy);
    spin.add(rim);

    // Tyre: torus with gumwall sidewalls and a dark tread, coloured per vertex.
    const tyreCentre = rimR + tyreTube * 0.72;
    const tyreGeo = new THREE.TorusGeometry(tyreCentre, tyreTube, 18, 160);
    const pos = tyreGeo.attributes.position;
    const col = new Float32Array(pos.count * 3);
    const tread = new THREE.Color(0x1e1c1a);
    const gum = new THREE.Color(0xb98a55);
    const c = new THREE.Color();
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
      const rho = Math.sqrt(x * x + y * y);
      const a = Math.atan2(z, rho - tyreCentre); // 0 on the tread, +-pi/2 on the sidewalls
      const t = U.smoothstep(0.75, 1.05, Math.abs(a));
      const inner = U.smoothstep(2.3, 2.6, Math.abs(a));
      c.copy(tread).lerp(gum, t * (1 - inner));
      col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
    }
    tyreGeo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const tyre = new THREE.Mesh(tyreGeo, M.tyre);
    tyre.castShadow = true;
    spin.add(tyre);

    // Hub shell with two flanges.
    const hp = [
      [0.001, -0.037], [0.013, -0.037], [0.0135, -flangeZ - 0.003], [0.03, -flangeZ - 0.0015],
      [0.03, -flangeZ + 0.0015], [0.0135, -flangeZ + 0.003], [0.0125, 0], [0.0135, flangeZ - 0.003],
      [0.03, flangeZ - 0.0015], [0.03, flangeZ + 0.0015], [0.0135, flangeZ + 0.003], [0.013, 0.037],
      [0.001, 0.037],
    ];
    spin.add(new THREE.Mesh(latheZ(hp, 32), M.alloy));

    // 36 spokes, 3-cross: each leaves its hub hole 60 degrees ahead of or behind its rim hole.
    const spokes = [];
    const nS = 36;
    for (let i = 0; i < nS; i++) {
      const side = i % 2 === 0 ? 1 : -1;
      const rimA = (i / nS) * TAU;
      const lead = Math.floor(i / 2) % 2 === 0 ? 1 : -1;
      const hubA = rimA + lead * (TAU / 6);
      const a = V(Math.cos(hubA) * 0.0265, Math.sin(hubA) * 0.0265, side * flangeZ);
      const b = V(Math.cos(rimA) * (rimR - 0.018), Math.sin(rimA) * (rimR - 0.018), side * 0.0025);
      spokes.push(U.cylinderBetween(a, b, 0.00115, 0.00115, 5, true));
    }
    const spokeMesh = new THREE.Mesh(U.mergeGeometries(spokes), M.steel);
    spin.add(spokeMesh);

    // Valve and a spoke reflector.
    const valve = new THREE.Mesh(new THREE.CylinderGeometry(0.003, 0.003, 0.03, 8), M.alloy);
    valve.position.set(0, rimR - 0.03, 0);
    spin.add(valve);
    const refl = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.022, 0.008), M.amber);
    const ra = TAU * (rear ? 0.62 : 0.13);
    refl.position.set(Math.cos(ra) * 0.19, Math.sin(ra) * 0.19, 0);
    refl.rotation.z = ra;
    spin.add(refl);

    spin.traverse((o) => {
      if (o.isMesh) o.castShadow = true;
    });
    return spin;
  }

  function buildSaddle(M) {
    const g = new THREE.Group();
    // Top view outline of a sprung touring saddle (nose at +X).
    const half = [
      [0.135, 0], [0.128, 0.022], [0.09, 0.03], [0.03, 0.04], [-0.02, 0.065], [-0.065, 0.1],
      [-0.1, 0.113], [-0.123, 0.1], [-0.132, 0.06], [-0.134, 0],
    ];
    const loop = half.concat(half.slice(1, -1).reverse().map(([x, z]) => [x, -z]));
    const shape = new THREE.Shape();
    const curve = new THREE.CatmullRomCurve3(loop.map(([x, z]) => V(x, z, 0)), true, 'centripetal');
    curve.getPoints(80).forEach((p, i) => (i === 0 ? shape.moveTo(p.x, p.y) : shape.lineTo(p.x, p.y)));
    const geo = new THREE.ExtrudeGeometry(shape, {
      depth: 0.016, bevelEnabled: true, bevelThickness: 0.009, bevelSize: 0.008, bevelSegments: 4, curveSegments: 8,
    });
    geo.rotateX(-Math.PI / 2); // extrusion axis -> +Y
    const domeY = (z) => -1.4 * z * z;
    const p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      // Domed top, slight nose lift, skirts that roll down at the back.
      const dome = domeY(z);
      const nose = 0.1 * Math.max(0, x - 0.06);
      const skirt = y < 0.004 ? -0.02 * U.smoothstep(0.06, 0.11, Math.abs(z)) : 0;
      p.setY(i, y + dome + nose + skirt);
    }
    geo.computeVertexNormals();
    const top = new THREE.Mesh(geo, M.leather);
    top.position.y = 0.012;
    g.add(top);

    // Rivets along the cantle.
    for (let i = -2; i <= 2; i++) {
      const rv = new THREE.Mesh(new THREE.SphereGeometry(0.0045, 10, 6), M.chrome);
      const z = i * 0.04;
      rv.position.set(-0.131 + Math.abs(i) * 0.005, 0.03 + domeY(z), z);
      g.add(rv);
    }
    const noseRivet = new THREE.Mesh(new THREE.SphereGeometry(0.004, 10, 6), M.chrome);
    noseRivet.position.set(0.128, 0.032, 0);
    g.add(noseRivet);

    // Rails and coil springs under the cantle.
    for (const s of [-1, 1]) {
      const rail = new THREE.CatmullRomCurve3([
        V(0.12, 0.008, s * 0.012), V(0.06, -0.022, s * 0.022), V(-0.03, -0.03, s * 0.034),
        V(-0.075, -0.04, s * 0.05),
      ]);
      g.add(new THREE.Mesh(new THREE.TubeGeometry(rail, 20, 0.0032, 8), M.chrome));
      const helix = new THREE.Curve();
      helix.getPoint = (t, out = new THREE.Vector3()) => {
        const a = t * TAU * 6;
        return out.set(-0.075 + Math.cos(a) * 0.012, -0.045 + t * 0.052, s * 0.05 + Math.sin(a) * 0.012);
      };
      g.add(new THREE.Mesh(new THREE.TubeGeometry(helix, 120, 0.0022, 6), M.chrome));
    }
    const clamp = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.02, 0.05), M.steel);
    clamp.position.set(-0.01, -0.035, 0);
    g.add(clamp);
    g.traverse((o) => {
      if (o.isMesh) o.castShadow = true;
    });
    return g;
  }

  function buildPedal(M, side) {
    const g = new THREE.Group();
    const spindle = new THREE.Mesh(new THREE.CylinderGeometry(0.0055, 0.0055, 0.06, 10), M.steel);
    spindle.rotation.x = Math.PI / 2;
    spindle.position.z = -side * 0.03;
    g.add(spindle);
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.012, 0.07), M.dark);
    g.add(body);
    for (const x of [-0.024, 0.024]) {
      const pad = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.02, 0.068), M.rubber);
      pad.position.set(x, 0, 0);
      g.add(pad);
    }
    for (const x of [-0.047, 0.047]) {
      const r = new THREE.Mesh(new THREE.BoxGeometry(0.004, 0.011, 0.04), M.amber);
      r.position.set(x, 0, 0);
      g.add(r);
    }
    g.traverse((o) => {
      if (o.isMesh) o.castShadow = true;
    });
    return g;
  }

  function buildBell(M) {
    const g = new THREE.Group();
    const dome = new THREE.Mesh(new THREE.SphereGeometry(0.026, 24, 12, 0, TAU, 0, Math.PI * 0.5), M.chrome);
    dome.position.y = 0.012;
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.022, 0.012, 20), M.steel);
    base.position.y = 0.006;
    const lever = new THREE.Group();
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.004, 0.008), M.chrome);
    arm.position.x = 0.02;
    lever.add(arm);
    lever.position.set(0.012, 0.01, 0.012);
    g.add(dome, base, lever);
    g.userData.dome = dome;
    g.userData.lever = lever;
    return g;
  }

  function buildHeadlamp(M) {
    const g = new THREE.Group();
    const prof = [
      [0.0, -0.045], [0.012, -0.043], [0.024, -0.03], [0.03, -0.01], [0.032, 0.02], [0.033, 0.03],
      [0.036, 0.032], [0.036, 0.038], [0.0, 0.038],
    ].map(([r, y]) => new THREE.Vector2(r, y));
    const shell = new THREE.Mesh(new THREE.LatheGeometry(prof, 28), M.chrome);
    shell.rotation.z = -Math.PI / 2; // lathe +Y -> +X
    const lens = new THREE.Mesh(new THREE.CircleGeometry(0.031, 28), M.lens);
    lens.rotation.y = Math.PI / 2;
    lens.position.x = 0.0385;
    g.add(shell, lens);
    g.userData.lens = lens;
    return g;
  }

  function buildBasket(M, size) {
    const { lx0, lz0, lx1, lz1, h } = size;
    const g = new THREE.Group();
    const n = 6; // superellipse exponent: rounded rectangle
    const se = (t, a, b) => {
      const c = Math.cos(t), s = Math.sin(t);
      return [a * Math.sign(c) * Math.pow(Math.abs(c), 2 / n), b * Math.sign(s) * Math.pow(Math.abs(s), 2 / n)];
    };
    const rows = 6, around = 72;
    const wallGeo = U.gridGeometry(rows, around, (i, j, out) => {
      const v = i / rows;
      const [x, z] = se((j / around) * TAU, U.lerp(lx0, lx1, v), U.lerp(lz0, lz1, v));
      out.set(x, v * h, z);
    }, { closedV: true });
    // Wrap the weave around the perimeter a few times.
    const uv = wallGeo.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 10, uv.getY(i) * 2.4);
    const wall = new THREE.Mesh(wallGeo, M.wicker);
    wall.castShadow = true;
    wall.receiveShadow = true;
    g.add(wall);
    const bottomShape = new THREE.Shape();
    for (let j = 0; j <= around; j++) {
      const [x, z] = se((j / around) * TAU, lx0, lz0);
      if (j === 0) bottomShape.moveTo(x, z);
      else bottomShape.lineTo(x, z);
    }
    const bottomGeo = new THREE.ShapeGeometry(bottomShape);
    bottomGeo.rotateX(Math.PI / 2);
    const buv = bottomGeo.attributes.uv;
    for (let i = 0; i < buv.count; i++) buv.setXY(i, buv.getX(i) * 12, buv.getY(i) * 12);
    const bottom = new THREE.Mesh(bottomGeo, M.wicker);
    bottom.position.y = 0.004;
    g.add(bottom);
    const rimCurve = new THREE.CatmullRomCurve3(
      Array.from({ length: 48 }, (_, j) => {
        const [x, z] = se((j / 48) * TAU, lx1, lz1);
        return V(x, h, z);
      }),
      true
    );
    const rimMat = M.wicker.clone();
    rimMat.map = M.wicker.map.clone();
    rimMat.map.repeat.set(30, 1);
    rimMat.map.needsUpdate = true;
    const rim = new THREE.Mesh(new THREE.TubeGeometry(rimCurve, 160, 0.011, 10, true), rimMat);
    rim.castShadow = true;
    g.add(rim);
    return g;
  }

  /* ------------------------------------------------------------------ */
  /* Fish (used in the basket and by the fish toss)                      */
  /* ------------------------------------------------------------------ */

  function fishGeometry(len) {
    // Mackerel: body lofted along +X from the tail stalk (0) to the snout (len).
    const nu = 28, nv = 18;
    const H = len * 0.2, W = len * 0.12;
    const body = U.gridGeometry(nu, nv, (i, j, out) => {
      const u = i / nu;
      const a = (j / nv) * TAU;
      const env = Math.pow(Math.sin(Math.PI * Math.min(1, 0.06 + u * 0.97)), 0.75);
      const stalk = 0.16 + 0.84 * U.smoothstep(0.0, 0.35, u);
      const snout = u > 0.9 ? Math.sqrt(Math.max(0, 1 - Math.pow((u - 0.9) / 0.1, 2))) : 1;
      const hh = H * env * stalk * snout * 0.5 + 0.0004;
      const ww = W * env * stalk * snout * 0.5 + 0.0004;
      out.set(u * len, Math.cos(a) * hh - (u > 0.8 ? (u - 0.8) * 0.05 * len : 0), Math.sin(a) * ww);
    }, { closedV: true, flip: true });
    const pos = body.attributes.position;
    const col = new Float32Array(pos.count * 3);
    const back = new THREE.Color(0x1f4f63), belly = new THREE.Color(0xe8eef0), stripe = new THREE.Color(0x0f2430);
    const c = new THREE.Color();
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i) / len, y = pos.getY(i);
      const up = U.smoothstep(-0.2 * H, 0.25 * H, y);
      c.copy(belly).lerp(back, up);
      const bars = Math.sin(x * 60 + Math.sin(x * 23) * 2) > 0.35 && y > 0.1 * H ? 1 : 0;
      c.lerp(stripe, bars * 0.7 * up);
      col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
    }
    body.setAttribute('color', new THREE.BufferAttribute(col, 3));
    // Forked tail fin in the XY plane behind the stalk.
    const tail = new THREE.Shape();
    const t = len * 0.22;
    tail.moveTo(0.004 * len, 0);
    tail.quadraticCurveTo(-t * 0.5, t * 0.35, -t, t * 0.62);
    tail.quadraticCurveTo(-t * 0.62, t * 0.1, -t * 0.55, 0);
    tail.quadraticCurveTo(-t * 0.62, -t * 0.1, -t, -t * 0.62);
    tail.quadraticCurveTo(-t * 0.5, -t * 0.35, 0.004 * len, 0);
    const tailGeo = new THREE.ShapeGeometry(tail, 8);
    U.paint(tailGeo, 0x284a58);
    return { body, tailGeo };
  }

  function buildFish(len, material, finMaterial) {
    const { body, tailGeo } = fishGeometry(len);
    const g = new THREE.Group();
    const bodyMesh = new THREE.Mesh(body, material);
    bodyMesh.castShadow = true;
    g.add(bodyMesh);
    const tailPivot = new THREE.Group();
    tailPivot.position.x = len * 0.02;
    const tailMesh = new THREE.Mesh(tailGeo, finMaterial);
    tailPivot.add(tailMesh);
    g.add(tailPivot);
    const eyeGeo = new THREE.SphereGeometry(len * 0.017, 10, 8);
    const eyeMat = new THREE.MeshStandardMaterial({ color: 0x0a0a0a, roughness: 0.1 });
    for (const s of [-1, 1]) {
      const eye = new THREE.Mesh(eyeGeo, eyeMat);
      eye.position.set(len * 0.875, len * 0.008, s * len * 0.021);
      g.add(eye);
    }
    g.userData.tail = tailPivot;
    return g;
  }

  /* ------------------------------------------------------------------ */
  /* Assembly                                                            */
  /* ------------------------------------------------------------------ */

  function createBicycle() {
    const M = createMaterials();
    const G = {
      wheelR: 0.34,
      rimR: 0.303,
      tyreTube: 0.021,
      chainstay: 0.43,
      bbDrop: 0.065,
      wheelbase: 1.05,
      seatAngle: U.deg(72),
      seatTube: 0.42,
      headAngle: U.deg(70),
      headTube: 0.15,
      rake: 0.05,
      forkLength: 0.395,
      crank: 0.165,
      ringTeeth: 44,
      cogTeeth: 18,
      pitch: 0.0127,
      chainZ: 0.046,
      pedalZ: 0.122,
      seatpost: 0.05,
    };
    const Rw = G.wheelR;
    const R1 = G.pitch / (2 * Math.sin(Math.PI / G.ringTeeth)); // pitch radius of the chainring
    const R2 = G.pitch / (2 * Math.sin(Math.PI / G.cogTeeth)); // pitch radius of the cog
    // Like a real single-speed, slide the rear axle in its dropouts until the
    // chain is a whole, even number of links.
    const chainLength = (d) => {
      const beta = Math.acos((R1 - R2) / d);
      return 2 * Math.sqrt(d * d - (R1 - R2) ** 2) + R1 * (TAU - 2 * beta) + R2 * 2 * beta;
    };
    let nLinks = Math.round(chainLength(G.chainstay) / G.pitch);
    if (nLinks % 2) nLinks += 1;
    let lo = 0.36, hi = 0.5;
    for (let i = 0; i < 60; i++) {
      const mid = (lo + hi) / 2;
      if (chainLength(mid) < nLinks * G.pitch) lo = mid;
      else hi = mid;
    }
    G.chainstay = (lo + hi) / 2;
    const bb = V(0, Rw - G.bbDrop);
    const rearAxle = V(-Math.sqrt(G.chainstay ** 2 - G.bbDrop ** 2), Rw);
    const frontAxle = V(rearAxle.x + G.wheelbase, Rw);
    const seatDir = V(-Math.cos(G.seatAngle), Math.sin(G.seatAngle));
    const seatTop = bb.clone().addScaledVector(seatDir, G.seatTube);
    const steerUp = V(-Math.cos(G.headAngle), Math.sin(G.headAngle));
    const steerFwd = V(Math.sin(G.headAngle), Math.cos(G.headAngle));
    const axisPoint = frontAxle.clone().addScaledVector(steerFwd, -G.rake);
    const crown = axisPoint.clone().addScaledVector(steerUp, G.forkLength);
    const headBottom = crown.clone().addScaledVector(steerUp, 0.012);
    const headTop = headBottom.clone().addScaledVector(steerUp, G.headTube);

    // The whole bike is built in real metres, then shrunk a little so a
    // pelican's legs can reach the pedals.
    const SCALE = 0.9;
    const bike = new THREE.Group();
    bike.name = 'bicycle';
    bike.scale.setScalar(SCALE);

    /* ---------------- frame ---------------- */
    const frameParts = [];
    const tube = (a, b, r0, r1 = r0, seg = 18) => frameParts.push(U.cylinderBetween(a, b, r0, r1, seg));
    const ttRear = bb.clone().addScaledVector(seatDir, G.seatTube - 0.035);
    const ttFront = headTop.clone().addScaledVector(steerUp, -0.028);
    const dtFront = headBottom.clone().addScaledVector(steerUp, 0.032);
    const cluster = bb.clone().addScaledVector(seatDir, G.seatTube - 0.058);
    tube(bb, seatTop.clone().addScaledVector(seatDir, 0.012), 0.0145);
    tube(ttRear, ttFront, 0.0128);
    tube(bb, dtFront, 0.0148);
    tube(headBottom.clone().addScaledVector(steerUp, 0.004), headTop.clone().addScaledVector(steerUp, -0.004), 0.018);
    for (const s of [-1, 1]) {
      // Chainstays and seatstays run from the centre plane out to the 130 mm rear dropouts.
      tube(V(bb.x - 0.025, bb.y + 0.004, s * 0.024), V(rearAxle.x + 0.014, rearAxle.y + 0.002, s * 0.062), 0.0105, 0.0075, 12);
      tube(V(rearAxle.x + 0.01, rearAxle.y + 0.014, s * 0.061), V(cluster.x + 0.012, cluster.y, s * 0.017), 0.007, 0.0092, 12);
    }
    frameParts.push(U.cylinderBetween(V(bb.x, bb.y, -0.036), V(bb.x, bb.y, 0.036), 0.021, 0.021, 20));
    const frameGeo = U.mergeGeometries(frameParts);
    const frame = new THREE.Mesh(frameGeo, M.paint);
    frame.castShadow = true;
    frame.receiveShadow = true;
    bike.add(frame);

    // Cream head tube band and chrome lugs.
    const lugParts = [];
    lugParts.push(U.cylinderBetween(headBottom.clone().addScaledVector(steerUp, -0.004), headBottom.clone().addScaledVector(steerUp, 0.02), 0.0205, 0.0195, 20));
    lugParts.push(U.cylinderBetween(headTop.clone().addScaledVector(steerUp, -0.022), headTop.clone().addScaledVector(steerUp, 0.004), 0.0195, 0.0205, 20));
    lugParts.push(U.cylinderBetween(seatTop.clone().addScaledVector(seatDir, -0.05), seatTop.clone().addScaledVector(seatDir, 0.014), 0.0168, 0.0168, 20));
    const lugs = new THREE.Mesh(U.mergeGeometries(lugParts), M.chrome);
    lugs.castShadow = true;
    bike.add(lugs);
    const band = new THREE.Mesh(
      U.cylinderBetween(headBottom.clone().addScaledVector(steerUp, 0.045), headTop.clone().addScaledVector(steerUp, -0.045), 0.0184, 0.0184, 20),
      M.cream
    );
    bike.add(band);

    // Rear dropouts.
    for (const s of [-1, 1]) {
      const d = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.03, 0.005), M.steel);
      d.position.set(rearAxle.x + 0.012, rearAxle.y + 0.006, s * 0.063);
      d.rotation.z = 0.5;
      bike.add(d);
    }

    /* ---------------- seatpost and saddle ---------------- */
    const postTop = seatTop.clone().addScaledVector(seatDir, G.seatpost);
    const post = new THREE.Mesh(U.cylinderBetween(seatTop.clone().addScaledVector(seatDir, -0.03), postTop, 0.0126, 0.0126, 16), M.chrome);
    post.castShadow = true;
    bike.add(post);
    const saddle = buildSaddle(M);
    saddle.position.copy(postTop).add(V(0.0, 0.05, 0));
    bike.add(saddle);
    const saddleTop = saddle.position.clone().add(V(-0.03, 0.032, 0));

    /* ---------------- wheels ---------------- */
    const rearWheel = new THREE.Group();
    rearWheel.position.copy(rearAxle);
    const rearSpin = buildWheel(M, { rimR: G.rimR, tyreTube: G.tyreTube, flangeZ: 0.03, rear: true });
    rearWheel.add(rearSpin);
    bike.add(rearWheel);

    /* ---------------- drivetrain ---------------- */
    const ring = sprocketGeometry(G.ringTeeth, G.pitch, 0.0032, { count: 5, rIn: 0.03, rOut: 0.066, arm: 0.2 });
    const cog = sprocketGeometry(G.cogTeeth, G.pitch, 0.003, null);
    const crankset = new THREE.Group();
    crankset.position.copy(bb);
    bike.add(crankset);
    const ringMesh = new THREE.Mesh(ring.geo, M.alloy);
    ringMesh.position.z = G.chainZ;
    ringMesh.castShadow = true;
    crankset.add(ringMesh);
    const spindle = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.009, 0.16, 12), M.steel);
    spindle.rotation.x = Math.PI / 2;
    crankset.add(spindle);
    const armGeo = crankArmGeometry(G.crank, 0.019, 0.012, 0.011);
    const armR = new THREE.Mesh(armGeo, M.alloy);
    armR.position.z = 0.068;
    const armL = new THREE.Mesh(armGeo, M.alloy);
    armL.position.z = -0.068;
    armL.rotation.z = Math.PI;
    armR.castShadow = armL.castShadow = true;
    crankset.add(armR, armL);
    const boltGeo = new THREE.CylinderGeometry(0.009, 0.009, 0.006, 12);
    for (const s of [-1, 1]) {
      const bolt = new THREE.Mesh(boltGeo, M.chrome);
      bolt.rotation.x = Math.PI / 2;
      bolt.position.z = s * 0.076;
      crankset.add(bolt);
    }
    const cogMesh = new THREE.Mesh(cog.geo, M.steel);
    cogMesh.position.z = G.chainZ;
    rearSpin.add(cogMesh);
    const cogHolder = cogMesh;

    // Pedals ride on the crank ends but stay level-ish (the rider's ankles decide).
    const pedals = [buildPedal(M, 1), buildPedal(M, -1)];
    pedals.forEach((p) => bike.add(p));

    // Chain path: ring (front, radius R1) and cog (rear, R2) joined by the two outer tangents.
    const c1 = new THREE.Vector2(bb.x, bb.y);
    const c2 = new THREE.Vector2(rearAxle.x, rearAxle.y);
    const d12 = c2.clone().sub(c1);
    const dist = d12.length();
    const th = Math.atan2(d12.y, d12.x);
    const beta = Math.acos((R1 - R2) / dist);
    const phiTop = th - beta; // normal of the upper tangent (points up)
    const phiBot = th + beta - TAU; // normal of the lower tangent (points down)
    const pt = (c, r, a) => new THREE.Vector2(c.x + Math.cos(a) * r, c.y + Math.sin(a) * r);
    const T1t = pt(c1, R1, phiTop), T2t = pt(c2, R2, phiTop);
    const T1b = pt(c1, R1, phiBot), T2b = pt(c2, R2, phiBot);
    const runLen = T1t.distanceTo(T2t);
    const arc1 = phiTop - phiBot; // clockwise around the front of the ring
    const arc2 = TAU - arc1; // clockwise around the back of the cog
    const segs = [runLen, R1 * arc1, runLen, R2 * arc2];
    const pathLen = segs.reduce((a, b) => a + b, 0);
    const linkPitch = pathLen / nLinks; // equals G.pitch up to rounding
    const chainPoint = (s, out) => {
      s = ((s % pathLen) + pathLen) % pathLen;
      if (s < segs[0]) return out.copy(T2t).lerp(T1t, s / segs[0]);
      s -= segs[0];
      if (s < segs[1]) return out.copy(pt(c1, R1, phiTop - s / R1));
      s -= segs[1];
      if (s < segs[2]) return out.copy(T1b).lerp(T2b, s / segs[2]);
      s -= segs[2];
      return out.copy(pt(c2, R2, phiBot - s / R2));
    };
    // Phase so rollers on the ring sit in the tooth valleys (valleys at angles k * step - crank).
    const ringStep = TAU / G.ringTeeth;
    const arcStartAngle = phiTop;
    const chainPhase = ((arcStartAngle + segs[0] / R1) % ringStep) * R1;
    // Matching phase for the cog, which turns with the rear wheel at R1/R2 of the crank speed.
    const cogStep = TAU / G.cogTeeth;
    const s3 = segs[0] + segs[1] + segs[2];
    const cogPhase = ((((phiBot + (s3 - chainPhase) / R2) % cogStep) + cogStep) % cogStep);

    const rollerGeo = new THREE.CylinderGeometry(0.0039, 0.0039, 0.0078, 8);
    rollerGeo.rotateX(Math.PI / 2);
    const plateShape = (len) => {
      const s = new THREE.Shape();
      const r = 0.0048;
      s.absarc(0, 0, r, Math.PI / 2, Math.PI * 1.5, false);
      s.absarc(len, 0, r, -Math.PI / 2, Math.PI / 2, false);
      s.closePath();
      return s;
    };
    const plateGeo = (zOff) => {
      const a = new THREE.ExtrudeGeometry(plateShape(linkPitch), { depth: 0.0011, bevelEnabled: false, curveSegments: 4 });
      const b = a.clone();
      a.translate(0, 0, zOff);
      b.translate(0, 0, -zOff - 0.0011);
      return U.mergeGeometries([a, b]);
    };
    const rollers = new THREE.InstancedMesh(rollerGeo, M.chain, nLinks);
    const innerPlates = new THREE.InstancedMesh(plateGeo(0.0036), M.chain, nLinks / 2);
    const outerPlates = new THREE.InstancedMesh(plateGeo(0.0052), M.chain, nLinks / 2);
    for (const im of [rollers, innerPlates, outerPlates]) {
      im.castShadow = true;
      im.frustumCulled = false;
      bike.add(im);
    }

    /* ---------------- steering assembly ---------------- */
    const steerPivot = new THREE.Group();
    steerPivot.position.copy(headBottom);
    bike.add(steerPivot);
    const steer = new THREE.Group();
    steer.position.copy(headBottom).multiplyScalar(-1);
    steerPivot.add(steer);

    // Fork: crown plus two blades that bend forward into the rake.
    const forkParts = [];
    const crownL = crown.clone().addScaledVector(steerUp, 0.004);
    forkParts.push(U.cylinderBetween(V(crownL.x, crownL.y, -0.045), V(crownL.x, crownL.y, 0.045), 0.012, 0.012, 14));
    for (const s of [-1, 1]) {
      const top = V(crown.x, crown.y, s * 0.036);
      const mid = axisPoint.clone().addScaledVector(steerUp, 0.12);
      mid.z = s * 0.047;
      const end = V(frontAxle.x, frontAxle.y, s * 0.051);
      const blade = new THREE.QuadraticBezierCurve3(top, mid, end);
      forkParts.push(U.taperedTube(blade, (t) => U.lerp(0.0125, 0.0068, t), 20, 12));
    }
    const fork = new THREE.Mesh(U.mergeGeometries(forkParts), M.paint);
    fork.castShadow = true;
    steer.add(fork);

    const frontWheel = new THREE.Group();
    frontWheel.position.copy(frontAxle);
    const frontSpin = buildWheel(M, { rimR: G.rimR, tyreTube: G.tyreTube, flangeZ: 0.026, rear: false });
    frontWheel.add(frontSpin);
    steer.add(frontWheel);

    // Quill stem and North Road style bars.
    const stemTop = headTop.clone().addScaledVector(steerUp, 0.085);
    const clampPt = stemTop.clone().add(V(0.055, -0.004, 0));
    const stemParts = [
      U.cylinderBetween(headTop.clone().addScaledVector(steerUp, -0.01), stemTop, 0.0115, 0.0115, 14),
      U.cylinderBetween(stemTop.clone().add(V(-0.008, 0, 0)), clampPt, 0.011, 0.0105, 14),
      new THREE.SphereGeometry(0.0125, 14, 10).translate(stemTop.x, stemTop.y, stemTop.z),
      new THREE.CylinderGeometry(0.0145, 0.0145, 0.045, 16).rotateX(Math.PI / 2).translate(clampPt.x, clampPt.y, 0),
    ];
    const stem = new THREE.Mesh(U.mergeGeometries(stemParts), M.chrome);
    stem.castShadow = true;
    steer.add(stem);
    const barPts = (s) =>
      [V(0, 0, 0), V(0.012, 0.004, 0.07), V(0.002, 0.02, 0.15), V(-0.062, 0.034, 0.22), V(-0.14, 0.04, 0.257), V(-0.21, 0.038, 0.272)].map(
        (p) => V(clampPt.x + p.x, clampPt.y + p.y, s * p.z)
      );
    const bars = [];
    const grips = [];
    for (const s of [-1, 1]) {
      const curve = new THREE.CatmullRomCurve3(barPts(s), false, 'centripetal');
      bars.push(U.taperedTube(curve, () => 0.0112, 60, 12));
      // Leather grip on the last 11 cm of the bar.
      const gA = curve.getPointAt(0.72), gB = curve.getPointAt(1);
      const gripCurve = new THREE.CatmullRomCurve3([gA, curve.getPointAt(0.86), gB]);
      const gripGeo = U.taperedTube(gripCurve, (t) => 0.0155 + 0.002 * Math.sin(t * Math.PI), 24, 16);
      const grip = new THREE.Mesh(gripGeo, M.grip);
      grip.castShadow = true;
      steer.add(grip);
      const anchor = new THREE.Object3D();
      anchor.position.copy(gripCurve.getPointAt(0.5));
      U.basisFromXY(anchor, gB.clone().sub(gA), V(0, 1, 0));
      anchor.userData.side = s;
      steer.add(anchor);
      grips.push(anchor);
    }
    const barMesh = new THREE.Mesh(U.mergeGeometries(bars), M.chrome);
    barMesh.castShadow = true;
    steer.add(barMesh);

    const bell = buildBell(M);
    const bellPt = new THREE.CatmullRomCurve3(barPts(-1), false, 'centripetal').getPointAt(0.52);
    bell.position.copy(bellPt).add(V(0, 0.008, 0));
    steer.add(bell);

    // Front rack and basket over the front wheel.
    const rackY = crown.y + 0.03;
    const rackX = frontAxle.x + 0.035;
    const rack = new THREE.Group();
    const rackParts = [];
    const rx0 = rackX - 0.13, rx1 = rackX + 0.13;
    for (const z of [-0.1, 0.1]) rackParts.push(U.cylinderBetween(V(rx0, rackY, z), V(rx1, rackY, z), 0.004, 0.004, 8));
    for (const x of [rx0, rackX, rx1]) rackParts.push(U.cylinderBetween(V(x, rackY, -0.1), V(x, rackY, 0.1), 0.004, 0.004, 8));
    for (const s of [-1, 1]) {
      rackParts.push(U.cylinderBetween(V(rx1, rackY, s * 0.1), V(frontAxle.x + 0.005, frontAxle.y + 0.012, s * 0.056), 0.0042, 0.0042, 8));
      rackParts.push(U.cylinderBetween(V(rx0, rackY, s * 0.04), V(crown.x + 0.01, crown.y + 0.005, s * 0.03), 0.0042, 0.0042, 8));
    }
    rack.add(new THREE.Mesh(U.mergeGeometries(rackParts), M.steel));
    steer.add(rack);
    const basket = buildBasket(M, { lx0: 0.135, lz0: 0.15, lx1: 0.16, lz1: 0.18, h: 0.2 });
    basket.position.set(rackX, rackY + 0.006, 0);
    steer.add(basket);

    // Three mackerel in the basket, one of which occasionally flips its tail.
    const fishMat = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.25, metalness: 0.35, clearcoat: 0.8, clearcoatRoughness: 0.2 });
    const finMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.4, side: THREE.DoubleSide });
    const basketFish = [];
    const fishPoses = [
      { p: V(-0.07, 0.13, -0.06), r: [0.35, 0.15, 0.95], len: 0.23 },
      { p: V(0.06, 0.12, 0.05), r: [-0.3, 2.9, 1.0], len: 0.21 },
      { p: V(0.0, 0.1, 0.0), r: [1.4, 0.6, 0.55], len: 0.2 },
    ];
    for (const fp of fishPoses) {
      const f = buildFish(fp.len, fishMat, finMat);
      f.position.copy(fp.p);
      f.rotation.set(fp.r[0], fp.r[1], fp.r[2]);
      basket.add(f);
      basketFish.push(f);
    }

    // Headlamp on the rack front.
    const lamp = buildHeadlamp(M);
    lamp.position.set(rx1 + 0.028, rackY - 0.035, 0);
    steer.add(lamp);
    const lampBracket = new THREE.Mesh(U.cylinderBetween(V(rx1, rackY, 0), V(rx1 + 0.02, rackY - 0.03, 0), 0.004, 0.004, 8), M.steel);
    steer.add(lampBracket);

    // Front fender (turns with the fork).
    const fenderProfile = (Rf) => {
      const out = [];
      for (let i = 0; i <= 8; i++) {
        const z = -0.031 + (i / 8) * 0.062;
        out.push([Rf - 11 * z * z, z]);
      }
      for (let i = 8; i >= 0; i--) {
        const z = -0.031 + (i / 8) * 0.062;
        out.push([Rf - 11 * z * z - 0.0022, z]);
      }
      return out;
    };
    const fenderMesh = (alpha0, alpha1) =>
      new THREE.Mesh(latheZ(fenderProfile(Rw + 0.024), 64, alpha0 + Math.PI / 2, alpha1 - alpha0), M.cream);
    const frontFender = fenderMesh(U.deg(-12), U.deg(205));
    frontFender.position.copy(frontAxle);
    frontFender.castShadow = true;
    steer.add(frontFender);
    const fstay = [];
    for (const s of [-1, 1]) {
      const a = U.deg(-12);
      fstay.push(U.cylinderBetween(
        V(frontAxle.x + Math.cos(a) * (Rw + 0.02), frontAxle.y + Math.sin(a) * (Rw + 0.02), s * 0.03),
        V(frontAxle.x, frontAxle.y, s * 0.054), 0.0022, 0.0022, 6));
    }
    steer.add(new THREE.Mesh(U.mergeGeometries(fstay), M.chrome));

    /* ---------------- rear fender, reflector, kickstand ---------------- */
    const rearFender = fenderMesh(U.deg(18), U.deg(200));
    rearFender.position.copy(rearAxle);
    rearFender.castShadow = true;
    bike.add(rearFender);
    const rstay = [];
    for (const s of [-1, 1]) {
      const a = U.deg(200);
      rstay.push(U.cylinderBetween(
        V(rearAxle.x + Math.cos(a) * (Rw + 0.02), rearAxle.y + Math.sin(a) * (Rw + 0.02), s * 0.03),
        V(rearAxle.x, rearAxle.y, s * 0.064), 0.0022, 0.0022, 6));
    }
    bike.add(new THREE.Mesh(U.mergeGeometries(rstay), M.chrome));
    const tail = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.04, 0.05), M.red);
    const ta = U.deg(172);
    tail.position.set(rearAxle.x + Math.cos(ta) * (Rw + 0.03), rearAxle.y + Math.sin(ta) * (Rw + 0.03), 0);
    tail.rotation.z = ta;
    bike.add(tail);
    const stand = new THREE.Mesh(U.cylinderBetween(V(bb.x - 0.05, bb.y - 0.01, -0.045), V(rearAxle.x + 0.1, rearAxle.y - 0.035, -0.075), 0.0055, 0.0045, 8), M.alloy);
    stand.castShadow = true;
    bike.add(stand);

    // Anchors other modules can attach to.
    const saddleAnchor = new THREE.Object3D();
    saddleAnchor.position.copy(saddleTop);
    bike.add(saddleAnchor);

    /* ---------------- per-frame state ---------------- */
    cogHolder.rotation.z = cogPhase;
    const tmp2 = new THREE.Vector2();
    const tmp2b = new THREE.Vector2();
    const mtx = new THREE.Matrix4();
    const quat = new THREE.Quaternion();
    const one = V(1, 1, 1);
    const posV = V(0, 0, 0);
    const zAxis = V(0, 0, 1);
    const bellState = { t: 1, ringing: false };
    const lampLight = { on: false };
    let flopTimer = 2.5;
    let flop = 0;

    function updateChain(crankAngle) {
      const offset = crankAngle * R1 + chainPhase;
      for (let i = 0; i < nLinks; i++) {
        chainPoint(i * linkPitch + offset, tmp2);
        posV.set(tmp2.x, tmp2.y, G.chainZ);
        quat.identity();
        mtx.compose(posV, quat, one);
        rollers.setMatrixAt(i, mtx);
        chainPoint((i + 1) * linkPitch + offset, tmp2b);
        const ang = Math.atan2(tmp2b.y - tmp2.y, tmp2b.x - tmp2.x);
        quat.setFromAxisAngle(zAxis, ang);
        mtx.compose(posV, quat, one);
        if (i % 2 === 0) innerPlates.setMatrixAt(i / 2, mtx);
        else outerPlates.setMatrixAt((i - 1) / 2, mtx);
      }
      rollers.instanceMatrix.needsUpdate = true;
      innerPlates.instanceMatrix.needsUpdate = true;
      outerPlates.instanceMatrix.needsUpdate = true;
    }

    function update(state, dt) {
      const { crankAngle, wheelAngle, steerAngle, pedalPitch } = state;
      crankset.rotation.z = -crankAngle;
      rearSpin.rotation.z = -wheelAngle;
      frontSpin.rotation.z = -wheelAngle;
      steerPivot.quaternion.setFromAxisAngle(steerUp, steerAngle);
      for (let k = 0; k < 2; k++) {
        const side = k === 0 ? 1 : -1; // 0 = right (drive side), 1 = left
        const a = -crankAngle + (k === 0 ? 0 : Math.PI);
        const p = pedals[k];
        p.position.set(bb.x + Math.cos(a) * G.crank, bb.y + Math.sin(a) * G.crank, side * G.pedalZ);
        p.rotation.z = pedalPitch ? pedalPitch[k] : 0;
      }
      updateChain(crankAngle);

      // Bell: the dome shivers and the lever flicks while ringing.
      if (bellState.ringing) {
        bellState.t += dt;
        const t = bellState.t;
        const ring = Math.exp(-t * 4) * Math.sin(t * 90);
        bell.userData.dome.rotation.z = ring * 0.08;
        bell.userData.lever.rotation.y = t < 0.35 ? Math.sin(Math.min(1, t / 0.12) * Math.PI) * 0.9 : 0;
        if (t > 1.2) {
          bellState.ringing = false;
          bell.userData.dome.rotation.z = 0;
        }
      }

      // One fish flips its tail now and then.
      flopTimer -= dt;
      if (flopTimer < 0) {
        flop = 1;
        flopTimer = 3 + Math.random() * 5;
      }
      if (flop > 0) {
        flop = Math.max(0, flop - dt * 1.4);
        const f = basketFish[1];
        f.userData.tail.rotation.y = Math.sin((1 - flop) * 30) * 0.7 * flop;
        f.rotation.z = fishPoses[1].r[2] + Math.sin((1 - flop) * 30) * 0.05 * flop;
      }
    }

    function ringBell() {
      bellState.t = 0;
      bellState.ringing = true;
    }

    function setLamp(on) {
      lampLight.on = on;
      M.lens.emissive.set(on ? 0xfff2c8 : 0x000000);
      M.lens.emissiveIntensity = on ? 3 : 0;
      M.red.emissiveIntensity = on ? 6 : 1;
    }

    function setFrameColor(hex) {
      M.paint.color.set(hex);
    }

    bike.traverse((o) => {
      if (o.isMesh && o.castShadow !== true) o.castShadow = true;
    });

    return {
      group: bike,
      G,
      M,
      scale: SCALE,
      points: { bb, rearAxle, frontAxle, seatTop, headTop, headBottom, saddleTop, steerUp, clampPt },
      anchors: { saddle: saddleAnchor, grips, pedals, lamp },
      steerGroup: steer,
      // Rear wheel turns at the chain speed over the cog pitch radius (about 44/18).
      gearRatio: R1 / R2,
      update,
      ringBell,
      setLamp,
      setFrameColor,
      buildFish,
      fishMaterials: { fishMat, finMat },
    };
  }

  return { createBicycle, buildFish };
});
