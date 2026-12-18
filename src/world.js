import * as THREE from 'three';
import {
  cx, waterY, groundH, rng, inLake, lakeDist,
  RIVER_END, RIVER_HALF, LIP_Y, VALLEY_Y, LAKE, POOL, FINISH_S, COURSE_END,
} from './course.js';
import { makeRock, makeBuoy, makeRamp, makeRing } from './models.js';

const lambert = (opts) => new THREE.MeshLambertMaterial({ flatShading: true, ...opts });

export function buildWorld(scene, features) {
  const animated = [];

  // Sky dome with a vertical gradient
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(1800, 24, 12),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: { top: { value: new THREE.Color(0x3a8ee6) }, bottom: { value: new THREE.Color(0xd6f0ff) } },
      vertexShader: 'varying float h; void main(){ h = normalize(position).y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: 'uniform vec3 top; uniform vec3 bottom; varying float h; void main(){ gl_FragColor = vec4(mix(bottom, top, clamp(h*1.6+0.1,0.0,1.0)),1.0); }',
    }),
  );
  sky.renderOrder = -1;
  scene.add(sky);
  animated.push((t, cam) => sky.position.copy(cam.position));

  // Terrain
  const STEP = 4;
  const x0 = -260, x1 = 260, z0 = 60, z1 = -(COURSE_END + 20);
  const cols = Math.round((x1 - x0) / STEP) + 1;
  const rows = Math.round((z0 - z1) / STEP) + 1;
  const pos = new Float32Array(cols * rows * 3);
  const col = new Float32Array(cols * rows * 3);
  const c = new THREE.Color();
  const grass = [new THREE.Color(0x6cc24a), new THREE.Color(0x4fa83d), new THREE.Color(0x8bd15a)];
  const rock = new THREE.Color(0x8a8f9c), snow = new THREE.Color(0xf4f8ff), sand = new THREE.Color(0xd9c38a);
  for (let r = 0; r < rows; r++) {
    for (let q = 0; q < cols; q++) {
      const x = x0 + q * STEP, z = z0 - r * STEP, s = -z;
      const h = groundH(x, z);
      const i = (r * cols + q) * 3;
      pos[i] = x; pos[i + 1] = h; pos[i + 2] = z;
      const slope = Math.abs(groundH(x + 2, z) - h) + Math.abs(groundH(x, z - 2) - h);
      const local = s < RIVER_END ? waterY(s) : VALLEY_Y;
      const d = Math.abs(x - cx(s));
      if (h > local + 70 + Math.sin(x * 0.1) * 8) c.copy(snow);
      else if (slope > 4.5) c.copy(rock);
      else if ((s < RIVER_END && d < RIVER_HALF + 3) || lakeDist(x, s) < 1.08) c.copy(sand);
      else c.copy(grass[(q * 7 + r * 13) % 3]);
      col[i] = c.r; col[i + 1] = c.g; col[i + 2] = c.b;
    }
  }
  const idx = [];
  for (let r = 0; r < rows - 1; r++) {
    for (let q = 0; q < cols - 1; q++) {
      const a = r * cols + q, b = a + 1, d = a + cols, e = d + 1;
      idx.push(a, b, d, b, e, d);
    }
  }
  const tg = new THREE.BufferGeometry();
  tg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  tg.setAttribute('color', new THREE.BufferAttribute(col, 3));
  tg.setIndex(idx);
  tg.computeVertexNormals();
  scene.add(new THREE.Mesh(tg, lambert({ vertexColors: true })));

  // Distant mountains for the horizon
  const R = rng(42);
  const mtnMat = lambert({ color: 0x7d8597 });
  const capMat = lambert({ color: 0xffffff });
  for (let i = 0; i < 40; i++) {
    const side = i % 2 ? 1 : -1;
    const h = 160 + R() * 220;
    const rad = 110 + R() * 80;
    const m = new THREE.Mesh(new THREE.ConeGeometry(rad, h, 6), mtnMat);
    const s = -100 + R() * (COURSE_END + 300);
    m.position.set(side * (320 + R() * 220), VALLEY_Y + (s < RIVER_END ? 120 : 20) + h / 2, -s);
    m.rotation.y = R() * 3;
    scene.add(m);
    const cap = new THREE.Mesh(new THREE.ConeGeometry(rad * 0.25 + 1, h * 0.25, 6), capMat);
    cap.position.copy(m.position);
    cap.position.y += h / 2 - h * 0.125 + 0.2;
    cap.rotation.y = m.rotation.y;
    scene.add(cap);
  }

  // Trees
  const trunkGeo = new THREE.CylinderGeometry(0.3, 0.4, 2, 5);
  const leafGeo = new THREE.ConeGeometry(2.2, 6, 6);
  const N = 1400;
  const trunks = new THREE.InstancedMesh(trunkGeo, lambert({ color: 0x6b4226 }), N);
  const leaves = new THREE.InstancedMesh(leafGeo, lambert({ color: 0x2d6a4f }), N);
  const m4 = new THREE.Matrix4(), q4 = new THREE.Quaternion(), sc = new THREE.Vector3(), p3 = new THREE.Vector3();
  let n = 0;
  for (let tries = 0; tries < 20000 && n < N; tries++) {
    const s = -40 + R() * (COURSE_END - 40);
    const x = cx(s) + (R() * 2 - 1) * 180;
    const h = groundH(x, -s);
    const d = Math.abs(x - cx(s));
    if (s < RIVER_END && d < RIVER_HALF + 4) continue;
    if (lakeDist(x, s) < 1.15) continue;
    if (Math.hypot(x - POOL.x, s - POOL.s) < POOL.r * 1.2) continue;
    const local = s < RIVER_END ? waterY(s) : VALLEY_Y;
    if (h > local + 60) continue;
    if (Math.abs(groundH(x + 2, -s) - h) > 3) continue;
    const k = 0.7 + R() * 0.8;
    sc.set(k, k, k);
    q4.setFromAxisAngle(p3.set(0, 1, 0), R() * 6);
    m4.compose(p3.set(x, h + 1 * k, -s), q4, sc);
    trunks.setMatrixAt(n, m4);
    m4.compose(p3.set(x, h + 4.5 * k, -s), q4, sc);
    leaves.setMatrixAt(n, m4);
    n++;
  }
  trunks.count = leaves.count = n;
  scene.add(trunks, leaves);

  // River surface (animated low-poly ribbon)
  const RS = 3, W = 10;
  const sStart = -40;
  const rRows = Math.ceil((RIVER_END - sStart) / RS) + 1;
  const rPos = new Float32Array(rRows * (W + 1) * 3);
  const rBase = new Float32Array(rRows * (W + 1));
  const rIdx = [];
  for (let r = 0; r < rRows; r++) {
    const s = Math.min(RIVER_END, sStart + r * RS);
    for (let k = 0; k <= W; k++) {
      const off = (k / W * 2 - 1) * (RIVER_HALF + 3);
      const i = r * (W + 1) + k;
      rPos[i * 3] = cx(s) + off;
      rPos[i * 3 + 1] = rBase[i] = waterY(s) - (s < -20 ? 0 : 0);
      rPos[i * 3 + 2] = -s;
    }
  }
  for (let r = 0; r < rRows - 1; r++) {
    for (let k = 0; k < W; k++) {
      const a = r * (W + 1) + k, b = a + 1, d = a + W + 1, e = d + 1;
      rIdx.push(a, b, d, b, e, d);
    }
  }
  const rg = new THREE.BufferGeometry();
  rg.setAttribute('position', new THREE.BufferAttribute(rPos, 3));
  rg.setIndex(rIdx);
  const river = new THREE.Mesh(rg, lambert({ color: 0x1e88d8, transparent: true, opacity: 0.88 }));
  scene.add(river);
  animated.push((t) => {
    for (let r = 0; r < rRows; r++) {
      for (let k = 0; k <= W; k++) {
        const i = r * (W + 1) + k;
        rPos[i * 3 + 1] = rBase[i] + Math.sin(t * 3 + r * 0.9 + k * 1.7) * 0.22;
      }
    }
    rg.attributes.position.needsUpdate = true;
    rg.computeVertexNormals();
  });

  // Rapids: white chevrons on the water
  const chevMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.8 });
  for (const rp of features.rapids) {
    for (let j = 0; j < 4; j++) {
      const s = rp.s + j * (rp.len / 4);
      const g = new THREE.Shape();
      g.moveTo(-2.5, 0); g.lineTo(0, -1.6); g.lineTo(2.5, 0); g.lineTo(2.5, 0.7); g.lineTo(0, -0.9); g.lineTo(-2.5, 0.7);
      const m = new THREE.Mesh(new THREE.ShapeGeometry(g), chevMat);
      m.rotation.x = -Math.PI / 2;
      m.position.set(cx(s) + rp.off, waterY(s) + 0.35, -s);
      scene.add(m);
      animated.push((t) => { m.material.opacity = 0.55 + 0.35 * Math.sin(t * 8 - j); });
    }
  }

  // Rocks, gates, ramps
  for (const rk of features.rocks) {
    const m = makeRock(rk.r);
    m.position.set(cx(rk.s) + rk.off, waterY(rk.s) + 0.2, -rk.s);
    scene.add(m);
  }
  for (const g of features.gates) {
    const a = makeBuoy(0xe63946), b = makeBuoy(0x06d6a0);
    a.position.set(cx(g.s) + g.off - g.w, waterY(g.s), -g.s);
    b.position.set(cx(g.s) + g.off + g.w, waterY(g.s), -g.s);
    scene.add(a, b);
  }
  for (const rp of features.ramps) {
    const m = makeRamp();
    m.position.set(cx(rp.s) + rp.off, waterY(rp.s) - 0.3, -rp.s);
    m.rotation.y = Math.atan2(-((cx(rp.s + 1) - cx(rp.s - 1)) / 2), 1);
    m.rotation.x = Math.atan(0.15);
    scene.add(m);
  }

  // Waterfall: a scrolling striped sheet falling off the lip
  const cvs = document.createElement('canvas');
  cvs.width = 64; cvs.height = 256;
  const g2 = cvs.getContext('2d');
  g2.fillStyle = '#7cc8f5'; g2.fillRect(0, 0, 64, 256);
  for (let i = 0; i < 60; i++) {
    g2.fillStyle = `rgba(255,255,255,${0.3 + Math.random() * 0.6})`;
    g2.fillRect(Math.random() * 64, Math.random() * 256, 2 + Math.random() * 4, 20 + Math.random() * 60);
  }
  const wtex = new THREE.CanvasTexture(cvs);
  wtex.wrapS = wtex.wrapT = THREE.RepeatWrapping;
  wtex.repeat.set(3, 2);
  const fallH = LIP_Y - VALLEY_Y + 6;
  const fall = new THREE.Mesh(
    new THREE.PlaneGeometry(RIVER_HALF * 2 + 4, fallH, 4, 8),
    new THREE.MeshBasicMaterial({ map: wtex, transparent: true, opacity: 0.92, side: THREE.DoubleSide }),
  );
  const fp = fall.geometry.attributes.position;
  for (let i = 0; i < fp.count; i++) {
    const y = fp.getY(i); // +fallH/2 top .. -fallH/2 bottom
    const t = (fallH / 2 - y) / fallH;
    fp.setZ(i, -Math.sqrt(t) * 14);
  }
  fall.geometry.computeVertexNormals();
  fall.position.set(cx(RIVER_END), LIP_Y - fallH / 2 + 0.5, -RIVER_END - 0.5);
  scene.add(fall);
  animated.push((t) => { wtex.offset.y = t * 1.6; });

  // Plunge pool + lake
  const waterMat = lambert({ color: 0x1e88d8, transparent: true, opacity: 0.9 });
  const pool = new THREE.Mesh(new THREE.CircleGeometry(POOL.r, 20), waterMat);
  pool.rotation.x = -Math.PI / 2;
  pool.position.set(POOL.x, VALLEY_Y, -POOL.s);
  scene.add(pool);
  const lake = new THREE.Mesh(new THREE.CircleGeometry(1, 40), waterMat);
  lake.rotation.x = -Math.PI / 2;
  lake.scale.set(LAKE.rx * 1.08, LAKE.rs * 1.08, 1);
  lake.position.set(LAKE.x, LAKE.y, -LAKE.s);
  scene.add(lake);

  // Finish arch on the lake
  const fin = new THREE.Group();
  const poleMat = lambert({ color: 0xffffff });
  for (const sd of [-1, 1]) {
    const p = new THREE.Mesh(new THREE.CylinderGeometry(0.8, 0.8, 26, 6), poleMat);
    p.position.set(sd * 30, 13, 0);
    fin.add(p);
  }
  const cc = document.createElement('canvas');
  cc.width = 256; cc.height = 32;
  const g3 = cc.getContext('2d');
  for (let i = 0; i < 32; i++) for (let j = 0; j < 4; j++) {
    g3.fillStyle = (i + j) % 2 ? '#111' : '#fff';
    g3.fillRect(i * 8, j * 8, 8, 8);
  }
  const banner = new THREE.Mesh(new THREE.BoxGeometry(62, 4, 0.5), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(cc) }));
  banner.position.y = 24;
  fin.add(banner);
  fin.position.set(LAKE.x, LAKE.y, -FINISH_S);
  scene.add(fin);

  // Rings
  for (const r of features.rings) {
    const m = makeRing(r.radius);
    m.position.set(r.x, r.y, -r.s);
    m.rotation.y = Math.atan2(-((cx(r.s + 1) - cx(r.s - 1)) / 2), 1);
    r.mesh = m;
    scene.add(m);
    animated.push((t) => { if (!r.hit) m.rotation.z = t * 0.8; });
  }

  // Thermals: faint rising columns with swirling motes
  for (const th of features.thermals) {
    const h = 260;
    const colm = new THREE.Mesh(
      new THREE.CylinderGeometry(th.radius, th.radius * 1.3, h, 12, 1, true),
      new THREE.MeshBasicMaterial({ color: 0xffb703, transparent: true, opacity: 0.12, side: THREE.DoubleSide, depthWrite: false }),
    );
    const base = groundH(th.x, -th.s);
    colm.position.set(th.x, base + h / 2, -th.s);
    scene.add(colm);
    const motes = new THREE.Group();
    for (let i = 0; i < 30; i++) {
      const m = new THREE.Mesh(new THREE.TetrahedronGeometry(0.5), new THREE.MeshBasicMaterial({ color: 0xffe066 }));
      m.userData = { a: R() * 6.28, y: R() * h, r: R() * th.radius };
      motes.add(m);
    }
    motes.position.set(th.x, base, -th.s);
    scene.add(motes);
    animated.push((t, cam, dt) => {
      for (const m of motes.children) {
        const u = m.userData;
        u.a += dt * 1.5; u.y = (u.y + dt * 18) % h;
        m.position.set(Math.cos(u.a) * u.r, u.y, Math.sin(u.a) * u.r);
      }
    });
  }

  // Clouds
  const cloudMat = lambert({ color: 0xffffff, emissive: 0x9aa4b0, transparent: true, opacity: 0.95 });
  for (let i = 0; i < 26; i++) {
    const g = new THREE.Group();
    for (let j = 0; j < 4; j++) {
      const b = new THREE.Mesh(new THREE.IcosahedronGeometry(8 + R() * 8, 0), cloudMat);
      b.position.set(j * 10 - 15, R() * 4, R() * 8);
      g.add(b);
    }
    const s = R() * COURSE_END;
    g.position.set(cx(s) + (R() * 2 - 1) * 250, LIP_Y + 60 + R() * 80, -s);
    scene.add(g);
  }

  return {
    update(t, cam, dt) { for (const f of animated) f(t, cam, dt); },
  };
}

export { inLake };
