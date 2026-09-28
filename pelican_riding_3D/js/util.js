/*
 * util.js
 * Math helpers, procedural geometry and canvas textures shared by the scene.
 * Everything here is pure construction code: no scene state lives in this file.
 */
PR.define('util', function (THREE) {
  'use strict';

  const TAU = Math.PI * 2;
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const lerp = (a, b, t) => a + (b - a) * t;
  const smoothstep = (a, b, x) => {
    const t = clamp((x - a) / (b - a), 0, 1);
    return t * t * (3 - 2 * t);
  };
  // Frame-rate independent exponential smoothing.
  const damp = (current, target, lambda, dt) => lerp(current, target, 1 - Math.exp(-lambda * dt));
  const deg = (d) => (d * Math.PI) / 180;

  /* ------------------------------------------------------------------ */
  /* Deterministic randomness and noise                                  */
  /* ------------------------------------------------------------------ */

  function rng(seed) {
    let s = seed >>> 0;
    return function () {
      s = (s + 0x6d2b79f5) | 0;
      let t = Math.imul(s ^ (s >>> 15), 1 | s);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // 2D gradient noise, optionally periodic (for tileable textures). Range about [-1, 1].
  function makeNoise2(seed) {
    const r = rng(seed);
    const p = new Uint16Array(256);
    for (let i = 0; i < 256; i++) p[i] = i;
    for (let i = 255; i > 0; i--) {
      const j = Math.floor(r() * (i + 1));
      const t = p[i];
      p[i] = p[j];
      p[j] = t;
    }
    const perm = new Uint16Array(512);
    for (let i = 0; i < 512; i++) perm[i] = p[i & 255];
    const gx = new Float32Array(256);
    const gy = new Float32Array(256);
    for (let i = 0; i < 256; i++) {
      const a = r() * TAU;
      gx[i] = Math.cos(a);
      gy[i] = Math.sin(a);
    }
    const fade = (t) => t * t * t * (t * (t * 6 - 15) + 10);
    return function (x, y, px, py) {
      const xi = Math.floor(x);
      const yi = Math.floor(y);
      const xf = x - xi;
      const yf = y - yi;
      let x0 = xi, x1 = xi + 1, y0 = yi, y1 = yi + 1;
      if (px) {
        x0 = ((x0 % px) + px) % px;
        x1 = ((x1 % px) + px) % px;
      }
      if (py) {
        y0 = ((y0 % py) + py) % py;
        y1 = ((y1 % py) + py) % py;
      }
      x0 &= 255; x1 &= 255; y0 &= 255; y1 &= 255;
      const h00 = perm[x0 + perm[y0]];
      const h10 = perm[x1 + perm[y0]];
      const h01 = perm[x0 + perm[y1]];
      const h11 = perm[x1 + perm[y1]];
      const n00 = gx[h00] * xf + gy[h00] * yf;
      const n10 = gx[h10] * (xf - 1) + gy[h10] * yf;
      const n01 = gx[h01] * xf + gy[h01] * (yf - 1);
      const n11 = gx[h11] * (xf - 1) + gy[h11] * (yf - 1);
      const u = fade(xf);
      const v = fade(yf);
      return lerp(lerp(n00, n10, u), lerp(n01, n11, u), v) * 1.41;
    };
  }

  function fbm(noise, x, y, octaves, px, py) {
    let sum = 0, amp = 0.5, freq = 1, norm = 0;
    for (let o = 0; o < octaves; o++) {
      sum += amp * noise(x * freq, y * freq, px ? px * freq : 0, py ? py * freq : 0);
      norm += amp;
      amp *= 0.5;
      freq *= 2;
    }
    return sum / norm;
  }

  /* ------------------------------------------------------------------ */
  /* Signed distance functions                                           */
  /* ------------------------------------------------------------------ */

  function smin(a, b, k) {
    if (k <= 0) return Math.min(a, b);
    const h = Math.max(k - Math.abs(a - b), 0) / k;
    return Math.min(a, b) - h * h * k * 0.25;
  }
  function smax(a, b, k) {
    return -smin(-a, -b, k);
  }

  // Ellipsoid (Inigo Quilez's bound), centred at the origin.
  function sdEllipsoid(x, y, z, rx, ry, rz) {
    const ax = x / rx, ay = y / ry, az = z / rz;
    const k0 = Math.sqrt(ax * ax + ay * ay + az * az);
    const bx = ax / rx, by = ay / ry, bz = az / rz;
    const k1 = Math.sqrt(bx * bx + by * by + bz * bz);
    return k1 > 1e-12 ? (k0 * (k0 - 1)) / k1 : -Math.min(rx, ry, rz);
  }

  // Capsule whose radius changes from ra at a to rb at b.
  function sdRoundCone(x, y, z, ax, ay, az, bx, by, bz, r1, r2) {
    const bax = bx - ax, bay = by - ay, baz = bz - az;
    const l2 = bax * bax + bay * bay + baz * baz;
    const rr = r1 - r2;
    const a2 = l2 - rr * rr;
    const il2 = 1 / l2;
    const pax = x - ax, pay = y - ay, paz = z - az;
    const yy = pax * bax + pay * bay + paz * baz;
    const zz = yy - l2;
    const qx = pax * l2 - bax * yy, qy = pay * l2 - bay * yy, qz = paz * l2 - baz * yy;
    const x2 = qx * qx + qy * qy + qz * qz;
    const y2 = yy * yy * l2;
    const z2 = zz * zz * l2;
    const k = Math.sign(rr) * rr * rr * x2;
    if (Math.sign(zz) * a2 * z2 > k) return Math.sqrt(x2 + z2) * il2 - r2;
    if (Math.sign(yy) * a2 * y2 < k) return Math.sqrt(x2 + y2) * il2 - r1;
    return (Math.sqrt(x2 * a2 * il2) + yy * rr) * il2 - r1;
  }

  // Rotation (Euler XYZ, radians) baked into a 3x3 matrix that maps world -> local.
  function inverseRotation(rx, ry, rz) {
    const m = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz));
    m.transpose();
    const e = m.elements; // column-major
    return [e[0], e[4], e[8], e[1], e[5], e[9], e[2], e[6], e[10]];
  }

  /*
   * Build a distance function from a list of primitives, combined in order.
   *   { type: 'ellipsoid', c: [x,y,z], r: [rx,ry,rz], rot?: [ex,ey,ez], k?: blend, sub?: bool }
   *   { type: 'cone', a: [x,y,z], b: [x,y,z], ra, rb, k?: blend, sub?: bool }
   * The first primitive starts the field; later ones blend in with smooth-min
   * (or carve with smooth-max when sub is set).
   */
  function sdfModel(prims) {
    const fns = prims.map((p) => {
      let fn;
      if (p.type === 'ellipsoid') {
        const [cx, cy, cz] = p.c;
        const [rx, ry, rz] = p.r;
        if (p.rot) {
          const m = inverseRotation(p.rot[0], p.rot[1], p.rot[2]);
          fn = (x, y, z) => {
            const dx = x - cx, dy = y - cy, dz = z - cz;
            return sdEllipsoid(
              m[0] * dx + m[1] * dy + m[2] * dz,
              m[3] * dx + m[4] * dy + m[5] * dz,
              m[6] * dx + m[7] * dy + m[8] * dz,
              rx, ry, rz
            );
          };
        } else {
          fn = (x, y, z) => sdEllipsoid(x - cx, y - cy, z - cz, rx, ry, rz);
        }
      } else if (p.type === 'cone') {
        const [ax, ay, az] = p.a;
        const [bx, by, bz] = p.b;
        fn = (x, y, z) => sdRoundCone(x, y, z, ax, ay, az, bx, by, bz, p.ra, p.rb);
      } else {
        throw new Error('Unknown SDF primitive ' + p.type);
      }
      return { fn, k: p.k || 0, sub: !!p.sub };
    });
    return function (x, y, z) {
      let d = fns[0].fn(x, y, z);
      for (let i = 1; i < fns.length; i++) {
        const f = fns[i];
        const di = f.fn(x, y, z);
        d = f.sub ? smax(d, -di, f.k) : smin(d, di, f.k);
      }
      return d;
    };
  }

  /*
   * Naive surface nets: polygonise the zero level set of `sdf` inside the box
   * [min, max] with cubic cells of size h. Vertices are snapped onto the true
   * surface and shaded with the analytic gradient, so the result is smooth.
   */
  function surfaceNets(sdf, min, max, h) {
    const nx = Math.ceil((max[0] - min[0]) / h) + 1;
    const ny = Math.ceil((max[1] - min[1]) / h) + 1;
    const nz = Math.ceil((max[2] - min[2]) / h) + 1;
    const F = new Float32Array(nx * ny * nz);
    let n = 0;
    for (let k = 0; k < nz; k++) {
      const z = min[2] + k * h;
      for (let j = 0; j < ny; j++) {
        const y = min[1] + j * h;
        for (let i = 0; i < nx; i++) F[n++] = sdf(min[0] + i * h, y, z);
      }
    }
    const sy = nx, sz = nx * ny;
    const cx = nx - 1, cy = ny - 1, cz = nz - 1;
    const cellVert = new Int32Array(cx * cy * cz).fill(-1);
    const corner = [0, 1, sy, 1 + sy, sz, 1 + sz, sy + sz, 1 + sy + sz];
    const cxyz = [
      [0, 0, 0], [1, 0, 0], [0, 1, 0], [1, 1, 0],
      [0, 0, 1], [1, 0, 1], [0, 1, 1], [1, 1, 1],
    ];
    const edges = [
      [0, 1], [2, 3], [4, 5], [6, 7],
      [0, 2], [1, 3], [4, 6], [5, 7],
      [0, 4], [1, 5], [2, 6], [3, 7],
    ];
    const v = new Float32Array(8);
    const pos = [];
    for (let k = 0; k < cz; k++) {
      for (let j = 0; j < cy; j++) {
        for (let i = 0; i < cx; i++) {
          const base = i + j * sy + k * sz;
          let mask = 0;
          for (let c = 0; c < 8; c++) {
            v[c] = F[base + corner[c]];
            if (v[c] < 0) mask |= 1 << c;
          }
          if (mask === 0 || mask === 255) continue;
          let ax = 0, ay = 0, az = 0, cnt = 0;
          for (let e = 0; e < 12; e++) {
            const a = edges[e][0], b = edges[e][1];
            if (v[a] < 0 === v[b] < 0) continue;
            const t = v[a] / (v[a] - v[b]);
            const A = cxyz[a], B = cxyz[b];
            ax += A[0] + t * (B[0] - A[0]);
            ay += A[1] + t * (B[1] - A[1]);
            az += A[2] + t * (B[2] - A[2]);
            cnt++;
          }
          cellVert[i + j * cx + k * cx * cy] = pos.length / 3;
          pos.push(min[0] + (i + ax / cnt) * h, min[1] + (j + ay / cnt) * h, min[2] + (k + az / cnt) * h);
        }
      }
    }
    const cell = (i, j, k) => cellVert[i + j * cx + k * cx * cy];
    const index = [];
    const quad = (a, b, c, d, inside) => {
      if (a < 0 || b < 0 || c < 0 || d < 0) return;
      if (inside) index.push(a, b, c, a, c, d);
      else index.push(a, d, c, a, c, b);
    };
    for (let k = 0; k < nz; k++) {
      for (let j = 0; j < ny; j++) {
        for (let i = 0; i < nx; i++) {
          const s0 = F[i + j * sy + k * sz] < 0;
          if (i < cx && j > 0 && k > 0 && j < cy && k < cz) {
            if (s0 !== F[i + 1 + j * sy + k * sz] < 0)
              quad(cell(i, j - 1, k - 1), cell(i, j, k - 1), cell(i, j, k), cell(i, j - 1, k), s0);
          }
          if (j < cy && i > 0 && k > 0 && i < cx && k < cz) {
            if (s0 !== F[i + (j + 1) * sy + k * sz] < 0)
              quad(cell(i - 1, j, k - 1), cell(i - 1, j, k), cell(i, j, k), cell(i, j, k - 1), s0);
          }
          if (k < cz && i > 0 && j > 0 && i < cx && j < cy) {
            if (s0 !== F[i + j * sy + (k + 1) * sz] < 0)
              quad(cell(i - 1, j - 1, k), cell(i, j - 1, k), cell(i, j, k), cell(i - 1, j, k), s0);
          }
        }
      }
    }
    // Snap vertices onto the surface and take normals from the gradient.
    const count = pos.length / 3;
    const P = new Float32Array(pos);
    const N = new Float32Array(count * 3);
    const e = h * 0.35;
    for (let q = 0; q < count; q++) {
      let x = P[q * 3], y = P[q * 3 + 1], z = P[q * 3 + 2];
      let gx = 0, gy = 0, gz = 0;
      for (let it = 0; it < 3; it++) {
        const d = sdf(x, y, z);
        gx = sdf(x + e, y, z) - sdf(x - e, y, z);
        gy = sdf(x, y + e, z) - sdf(x, y - e, z);
        gz = sdf(x, y, z + e) - sdf(x, y, z - e);
        const gl = Math.sqrt(gx * gx + gy * gy + gz * gz) || 1;
        gx /= gl; gy /= gl; gz /= gl;
        if (it < 2) {
          const step = clamp(d, -h, h);
          x -= gx * step; y -= gy * step; z -= gz * step;
        }
      }
      P[q * 3] = x; P[q * 3 + 1] = y; P[q * 3 + 2] = z;
      N[q * 3] = gx; N[q * 3 + 1] = gy; N[q * 3 + 2] = gz;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(P, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(N, 3));
    geo.setIndex(count > 65535 ? new THREE.Uint32BufferAttribute(index, 1) : new THREE.Uint16BufferAttribute(index, 1));
    geo.computeBoundingSphere();
    return geo;
  }

  /* ------------------------------------------------------------------ */
  /* Parametric surfaces                                                 */
  /* ------------------------------------------------------------------ */

  /*
   * A (nu+1) x (nv+1) grid of vertices produced by write(i, j, outVector3).
   * Options:
   *   closedV  – the j = 0 and j = nv columns coincide; their normals are welded
   *   poleRows – list of i rows that collapse to a point; their normals are averaged
   *   flip     – reverse triangle winding
   */
  function gridGeometry(nu, nv, write, opts = {}) {
    const cols = nv + 1;
    const count = (nu + 1) * cols;
    const position = new Float32Array(count * 3);
    const uv = new Float32Array(count * 2);
    const p = new THREE.Vector3();
    for (let i = 0; i <= nu; i++) {
      for (let j = 0; j <= nv; j++) {
        const k = i * cols + j;
        write(i, j, p);
        position[k * 3] = p.x;
        position[k * 3 + 1] = p.y;
        position[k * 3 + 2] = p.z;
        uv[k * 2] = j / nv;
        uv[k * 2 + 1] = i / nu;
      }
    }
    const index = [];
    for (let i = 0; i < nu; i++) {
      for (let j = 0; j < nv; j++) {
        const a = i * cols + j, b = a + cols, c = b + 1, d = a + 1;
        if (opts.flip) index.push(a, d, b, b, d, c);
        else index.push(a, b, d, b, c, d);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(position, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geo.setIndex(index);
    geo.computeVertexNormals();
    repairGridNormals(geo, nu, nv, opts);
    geo.userData.grid = { nu, nv, write, opts };
    return geo;
  }

  function repairGridNormals(geo, nu, nv, opts) {
    const cols = nv + 1;
    const nrm = geo.attributes.normal.array;
    const t = new THREE.Vector3();
    if (opts.closedV) {
      for (let i = 0; i <= nu; i++) {
        const a = i * cols * 3, b = (i * cols + nv) * 3;
        t.set(nrm[a] + nrm[b], nrm[a + 1] + nrm[b + 1], nrm[a + 2] + nrm[b + 2]).normalize();
        nrm[a] = nrm[b] = t.x;
        nrm[a + 1] = nrm[b + 1] = t.y;
        nrm[a + 2] = nrm[b + 2] = t.z;
      }
    }
    if (opts.poleRows) {
      for (const i of opts.poleRows) {
        t.set(0, 0, 0);
        for (let j = 0; j <= nv; j++) {
          const k = (i * cols + j) * 3;
          t.x += nrm[k]; t.y += nrm[k + 1]; t.z += nrm[k + 2];
        }
        t.normalize();
        for (let j = 0; j <= nv; j++) {
          const k = (i * cols + j) * 3;
          nrm[k] = t.x; nrm[k + 1] = t.y; nrm[k + 2] = t.z;
        }
      }
    }
    geo.attributes.normal.needsUpdate = true;
  }

  // Re-run the writer of a grid geometry (for surfaces that deform every frame).
  function refreshGrid(geo) {
    const { nu, nv, write, opts } = geo.userData.grid;
    const cols = nv + 1;
    const pos = geo.attributes.position.array;
    const p = new THREE.Vector3();
    for (let i = 0; i <= nu; i++) {
      for (let j = 0; j <= nv; j++) {
        const k = (i * cols + j) * 3;
        write(i, j, p);
        pos[k] = p.x; pos[k + 1] = p.y; pos[k + 2] = p.z;
      }
    }
    geo.attributes.position.needsUpdate = true;
    geo.computeVertexNormals();
    repairGridNormals(geo, nu, nv, opts);
    geo.computeBoundingSphere();
  }

  /*
   * Tube along a curve with a radius profile. `curve` is any THREE.Curve;
   * radius(t) gives the radius (or [rx, ry] for an elliptical section).
   * Frames come from a stable reference "up" so tubes lying in a plane do not twist.
   */
  function taperedTube(curve, radius, segs, radial, opts = {}) {
    const up = opts.up ? opts.up.clone() : new THREE.Vector3(0, 0, 1);
    const frames = [];
    for (let i = 0; i <= segs; i++) {
      const t = i / segs;
      const P = curve.getPointAt ? curve.getPointAt(t) : curve.getPoint(t);
      const T = (curve.getTangentAt ? curve.getTangentAt(t) : curve.getTangent(t)).normalize();
      let B = up.clone().sub(T.clone().multiplyScalar(up.dot(T)));
      if (B.lengthSq() < 1e-8) B = new THREE.Vector3(1, 0, 0).sub(T.clone().multiplyScalar(T.x));
      B.normalize();
      const N = new THREE.Vector3().crossVectors(B, T).normalize();
      frames.push({ P, T, N, B, t });
    }
    const capped = opts.caps !== false;
    const nu = segs + (capped ? 2 : 0);
    const geo = gridGeometry(
      nu,
      radial,
      (i, j, out) => {
        let fi = capped ? i - 1 : i;
        let r = 1;
        if (capped && i === 0) { fi = 0; r = 0; }
        if (capped && i === nu) { fi = segs; r = 0; }
        const f = frames[fi];
        let rad = radius(f.t);
        const rx = Array.isArray(rad) ? rad[0] : rad;
        const ry = Array.isArray(rad) ? rad[1] : rad;
        const a = (j / radial) * TAU;
        out.copy(f.P)
          .addScaledVector(f.N, Math.cos(a) * rx * r)
          .addScaledVector(f.B, Math.sin(a) * ry * r);
      },
      // Rings run N -> B around the tangent, so the default winding faces inward; flip it.
      { closedV: true, poleRows: capped ? [0, nu] : [], flip: !opts.flip }
    );
    return geo;
  }

  /* ------------------------------------------------------------------ */
  /* Small helpers for placing things                                    */
  /* ------------------------------------------------------------------ */

  const _Y = new THREE.Vector3(0, 1, 0);
  const _dir = new THREE.Vector3();
  const _m = new THREE.Matrix4();

  // Cylinder geometry spanning a -> b (Vector3s), radius ra at a and rb at b.
  function cylinderBetween(a, b, ra, rb, radial = 12, openEnded = false) {
    _dir.subVectors(b, a);
    const len = _dir.length();
    const geo = new THREE.CylinderGeometry(rb, ra, len, radial, 1, openEnded);
    const q = new THREE.Quaternion().setFromUnitVectors(_Y, _dir.clone().normalize());
    _m.compose(a.clone().add(b).multiplyScalar(0.5), q, new THREE.Vector3(1, 1, 1));
    geo.applyMatrix4(_m);
    return geo;
  }

  // Orient an object so its local +Y points along `dir` with local +Z close to `hint`.
  function basisFromYZ(obj, dir, hint) {
    const y = dir.clone().normalize();
    const x = new THREE.Vector3().crossVectors(y, hint);
    if (x.lengthSq() < 1e-10) x.set(1, 0, 0);
    x.normalize();
    const z = new THREE.Vector3().crossVectors(x, y).normalize();
    _m.makeBasis(x, y, z);
    obj.quaternion.setFromRotationMatrix(_m);
  }

  // Orient an object so its local +X points along `dir` with local +Y close to `hint`.
  function basisFromXY(obj, dir, hint) {
    const x = dir.clone().normalize();
    const z = new THREE.Vector3().crossVectors(x, hint);
    if (z.lengthSq() < 1e-10) z.set(0, 0, 1);
    z.normalize();
    const y = new THREE.Vector3().crossVectors(z, x).normalize();
    _m.makeBasis(x, y, z);
    obj.quaternion.setFromRotationMatrix(_m);
  }

  // Concatenate indexed or non-indexed geometries that share attribute names.
  function mergeGeometries(list) {
    const geos = list;
    const names = Object.keys(geos[0].attributes).filter((n) => geos.every((g) => g.attributes[n]));
    const out = new THREE.BufferGeometry();
    let total = 0;
    for (const g of geos) total += g.attributes.position.count;
    for (const name of names) {
      const size = geos[0].attributes[name].itemSize;
      const arr = new Float32Array(total * size);
      let off = 0;
      for (const g of geos) {
        const a = g.attributes[name];
        for (let i = 0; i < a.count; i++) {
          for (let c = 0; c < size; c++) arr[(off + i) * size + c] = a.getComponent(i, c);
        }
        off += a.count;
      }
      out.setAttribute(name, new THREE.BufferAttribute(arr, size));
    }
    const index = [];
    let base = 0;
    for (const g of geos) {
      const n = g.attributes.position.count;
      if (g.index) {
        for (let i = 0; i < g.index.count; i++) index.push(g.index.getX(i) + base);
      } else {
        for (let i = 0; i < n; i++) index.push(i + base);
      }
      base += n;
    }
    out.setIndex(total > 65535 ? new THREE.Uint32BufferAttribute(index, 1) : new THREE.Uint16BufferAttribute(index, 1));
    out.computeBoundingSphere();
    return out;
  }

  // Paint a whole geometry one vertex colour (so it can be merged with multi-coloured parts).
  function paint(geo, color) {
    const c = new THREE.Color(color);
    const n = geo.attributes.position.count;
    const arr = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      arr[i * 3] = c.r; arr[i * 3 + 1] = c.g; arr[i * 3 + 2] = c.b;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(arr, 3));
    return geo;
  }

  /*
   * Two-bone inverse kinematics. Finds the middle joint for a chain root -> joint -> end
   * with lengths l1, l2 reaching toward target, bending toward `pole` (a point).
   * Writes the joint into outJoint and the reachable end into outEnd.
   */
  const _ik = { d: new THREE.Vector3(), p: new THREE.Vector3() };
  function solveTwoBone(root, target, l1, l2, pole, outJoint, outEnd) {
    const d = _ik.d.subVectors(target, root);
    let dist = d.length();
    const maxR = (l1 + l2) * 0.9995;
    const minR = Math.abs(l1 - l2) + 1e-4;
    dist = clamp(dist, minR, maxR);
    d.normalize();
    const cosA = clamp((l1 * l1 + dist * dist - l2 * l2) / (2 * l1 * dist), -1, 1);
    const sinA = Math.sqrt(1 - cosA * cosA);
    const p = _ik.p.subVectors(pole, root);
    p.addScaledVector(d, -p.dot(d));
    if (p.lengthSq() < 1e-10) p.set(0, 1, 0).addScaledVector(d, -d.y);
    p.normalize();
    outJoint.copy(root).addScaledVector(d, l1 * cosA).addScaledVector(p, l1 * sinA);
    if (outEnd) outEnd.copy(root).addScaledVector(d, dist);
    return outJoint;
  }

  /* ------------------------------------------------------------------ */
  /* Canvas textures                                                     */
  /* ------------------------------------------------------------------ */

  function canvasTexture(w, h, draw, opts = {}) {
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    draw(ctx, w, h);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = opts.linear ? THREE.NoColorSpace : THREE.SRGBColorSpace;
    tex.wrapS = tex.wrapT = opts.clamp ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
    tex.anisotropy = opts.anisotropy || 8;
    if (opts.repeat) tex.repeat.set(opts.repeat[0], opts.repeat[1]);
    tex.needsUpdate = true;
    return tex;
  }

  // Convert a grey height field (Float32Array, w x h, tileable) into a tangent-space normal map.
  function normalMapFromHeight(height, w, h, strength) {
    return canvasTexture(
      w,
      h,
      (ctx) => {
        const img = ctx.createImageData(w, h);
        for (let y = 0; y < h; y++) {
          for (let x = 0; x < w; x++) {
            const l = height[y * w + ((x - 1 + w) % w)];
            const r = height[y * w + ((x + 1) % w)];
            const u = height[((y - 1 + h) % h) * w + x];
            const d = height[((y + 1) % h) * w + x];
            let nx = (l - r) * strength, ny = (d - u) * strength, nz = 1;
            const len = Math.sqrt(nx * nx + ny * ny + nz * nz);
            nx /= len; ny /= len; nz /= len;
            const k = (y * w + x) * 4;
            img.data[k] = (nx * 0.5 + 0.5) * 255;
            img.data[k + 1] = (ny * 0.5 + 0.5) * 255;
            img.data[k + 2] = (nz * 0.5 + 0.5) * 255;
            img.data[k + 3] = 255;
          }
        }
        ctx.putImageData(img, 0, 0);
      },
      { linear: true }
    );
  }

  return {
    TAU, clamp, lerp, smoothstep, damp, deg,
    rng, makeNoise2, fbm,
    smin, smax, sdEllipsoid, sdRoundCone, sdfModel, surfaceNets,
    gridGeometry, refreshGrid, taperedTube,
    cylinderBetween, basisFromYZ, basisFromXY, mergeGeometries, paint,
    solveTwoBone,
    canvasTexture, normalMapFromHeight,
  };
});
