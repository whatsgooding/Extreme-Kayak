import * as THREE from 'three';
import {
  cx, cxSlope, waterY, groundH, rng, baseY, trackY, section, halfWidth, chuteProfile, oceanY,
  RIVER_END, RIVER_HALF, LIP_Y, VALLEY_Y, POOL, FINISH_S, COURSE_END,
  SNOW_START, SNOW_HALF, ROAD_START, ROAD_END, ROAD_HALF, BOB_START, BOB_HALF,
  OCEAN_START, OCEAN_END, OCEAN_Y, OCEAN_HALF, SWITCH_LINES,
} from './course.js';
import { makeRock, makeBuoy, makeRamp, makeRing, makeTree, makeCone, makeFlag } from './models.js';

const yawAt = (s) => Math.atan2(-cxSlope(s), 1);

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
  const rock = new THREE.Color(0x8a8f9c), snow = new THREE.Color(0xf4f8ff), sand = new THREE.Color(0xd9c38a), gravel = new THREE.Color(0x9c8f7a);
  for (let r = 0; r < rows; r++) {
    for (let q = 0; q < cols; q++) {
      const x = x0 + q * STEP, z = z0 - r * STEP, s = -z;
      const h = groundH(x, z);
      const i = (r * cols + q) * 3;
      pos[i] = x; pos[i + 1] = h; pos[i + 2] = z;
      const slope = Math.abs(groundH(x + 2, z) - h) + Math.abs(groundH(x, z - 2) - h);
      const local = baseY(s);
      const d = Math.abs(x - cx(s));
      const sec = section(s);
      const snowy = sec === 'snow' || (s > SNOW_START - 60 && s < ROAD_START);
      if (snowy && d < SNOW_HALF + 2) c.copy(snow);
      else if (h > local + 70 + Math.sin(x * 0.1) * 8) c.copy(snow);
      else if (slope > 4.5) c.copy(rock);
      else if (snowy) c.copy(snow);
      else if (sec === 'road' && d < ROAD_HALF + 3) c.copy(gravel);
      else if ((s < RIVER_END && d < RIVER_HALF + 3) || (s > FINISH_S && d < OCEAN_HALF + 20)) c.copy(sand);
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
    m.position.set(cx(s) + side * (320 + R() * 220), baseY(s) + 40 + h / 2, -s);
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
  const N = 2400;
  const trunks = new THREE.InstancedMesh(trunkGeo, lambert({ color: 0x6b4226 }), N);
  const leaves = new THREE.InstancedMesh(leafGeo, lambert({ color: 0x2d6a4f }), N);
  const m4 = new THREE.Matrix4(), q4 = new THREE.Quaternion(), sc = new THREE.Vector3(), p3 = new THREE.Vector3();
  let n = 0;
  for (let tries = 0; tries < 40000 && n < N; tries++) {
    const s = -40 + R() * (COURSE_END - 40);
    const x = cx(s) + (R() * 2 - 1) * 180;
    const h = groundH(x, -s);
    const d = Math.abs(x - cx(s));
    if (s < RIVER_END && d < RIVER_HALF + 4) continue;
    if (section(s) && d < halfWidth(s) + 5) continue;
    if (s > OCEAN_START - 20 && s < FINISH_S + 60 && d < OCEAN_HALF + 12) continue;
    if (s > BOB_START - 10 && s < ROAD_START && d < BOB_HALF + 6) continue;
    if (Math.hypot(x - POOL.x, s - POOL.s) < POOL.r * 1.2) continue;
    if (h > baseY(s) + 60) continue;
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

  // Speed boosts: white chevrons on rapids, yellow arrows on road pads
  const chevMats = {
    rapids: new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.8 }),
    pad: new THREE.MeshBasicMaterial({ color: 0xffd60a, transparent: true, opacity: 0.9 }),
  };
  for (const bp of features.boosts) {
    const surfY = (s) => (bp.kind === 'rapids' ? waterY(s) + 0.35 : trackY(s) + 0.08);
    for (let j = 0; j < 4; j++) {
      const s = bp.s + j * (bp.len / 4);
      const g = new THREE.Shape();
      const w = bp.kind === 'pad' ? 1.8 : 2.5;
      g.moveTo(-w, 0); g.lineTo(0, -1.6); g.lineTo(w, 0); g.lineTo(w, 0.7); g.lineTo(0, -0.9); g.lineTo(-w, 0.7);
      const m = new THREE.Mesh(new THREE.ShapeGeometry(g), chevMats[bp.kind]);
      m.rotation.x = -Math.PI / 2;
      m.rotation.z = yawAt(s);
      m.position.set(cx(s) + bp.off, surfY(s), -s);
      scene.add(m);
    }
  }
  animated.push((t) => {
    chevMats.rapids.opacity = 0.55 + 0.35 * Math.sin(t * 8);
    chevMats.pad.opacity = 0.6 + 0.4 * Math.sin(t * 10);
  });

  // Obstacles, gates, ramps
  for (const ob of features.obstacles) {
    const m = ob.kind === 'rock' ? makeRock(ob.r) : ob.kind === 'tree' ? makeTree(0.9) : makeCone();
    const y = ob.kind === 'rock' ? waterY(ob.s) + 0.2 : trackY(ob.s);
    m.position.set(cx(ob.s) + ob.off, y, -ob.s);
    scene.add(m);
  }
  for (const g of features.gates) {
    const flag = g.kind === 'flag';
    const a = flag ? makeFlag(0xe63946) : makeBuoy(0xe63946);
    const b = flag ? makeFlag(0x4361ee) : makeBuoy(0x06d6a0);
    const y = flag ? trackY(g.s) : waterY(g.s);
    a.position.set(cx(g.s) + g.off - g.w, y, -g.s);
    b.position.set(cx(g.s) + g.off + g.w, y, -g.s);
    scene.add(a, b);
  }
  const rampLook = { log: [0x8d5a2b, 5, 1.6, 4], kicker: [0xe8f4ff, 7, 2.4, 7] };
  for (const rp of features.ramps) {
    const m = makeRamp(...rampLook[rp.kind]);
    const y = rp.kind === 'log' ? waterY(rp.s) - 0.3 : trackY(rp.s) - 0.1;
    m.position.set(cx(rp.s) + rp.off, y, -rp.s);
    m.rotation.order = 'YXZ';
    m.rotation.y = yawAt(rp.s);
    m.rotation.x = Math.atan(rp.kind === 'log' ? 0.15 : 0.3);
    scene.add(m);
  }

  // Road: asphalt ribbon with centre dashes and guard-rail posts
  {
    const RS = 2;
    const rows = Math.ceil((ROAD_END - ROAD_START) / RS) + 1;
    const p = new Float32Array(rows * 2 * 3);
    const ix = [];
    for (let r = 0; r < rows; r++) {
      const s = Math.min(ROAD_END, ROAD_START + r * RS);
      const yaw = yawAt(s);
      const nx = Math.cos(yaw), nz = -Math.sin(yaw); // road's right-hand direction
      for (let k = 0; k < 2; k++) {
        const side = k ? 1 : -1;
        const i = (r * 2 + k) * 3;
        p[i] = cx(s) + nx * side * ROAD_HALF; p[i + 1] = trackY(s) + 0.02; p[i + 2] = -s + nz * side * ROAD_HALF;
      }
      if (r < rows - 1) { const a = r * 2; ix.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    }
    const rg = new THREE.BufferGeometry();
    rg.setAttribute('position', new THREE.BufferAttribute(p, 3));
    rg.setIndex(ix);
    rg.computeVertexNormals();
    scene.add(new THREE.Mesh(rg, lambert({ color: 0x3d3d46, side: THREE.DoubleSide })));
    const dashGeo = new THREE.BoxGeometry(0.25, 0.05, 3);
    const n = Math.floor((ROAD_END - ROAD_START) / 8);
    const dashes = new THREE.InstancedMesh(dashGeo, new THREE.MeshBasicMaterial({ color: 0xffd60a }), n);
    const postGeo = new THREE.BoxGeometry(0.25, 1.1, 0.25);
    const posts = new THREE.InstancedMesh(postGeo, lambert({ color: 0xdddddd }), n * 4);
    const railGeo = new THREE.BoxGeometry(0.12, 0.3, 4.2);
    const rails = new THREE.InstancedMesh(railGeo, lambert({ color: 0xc8ccd2 }), n * 4);
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), one = new THREE.Vector3(1, 1, 1), v = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
    let pi = 0;
    for (let i = 0; i < n; i++) {
      const s = ROAD_START + i * 8 + 2;
      const yaw = yawAt(s);
      q.setFromAxisAngle(up, yaw);
      m4.compose(v.set(cx(s), trackY(s) + 0.05, -s), q, one);
      dashes.setMatrixAt(i, m4);
      for (const ds of [0, 4]) {
        const ss = s + ds;
        const yw = yawAt(ss);
        q.setFromAxisAngle(up, yw);
        for (const side of [-1, 1]) {
          const ox = Math.cos(yw) * side * (ROAD_HALF + 0.4), oz = -Math.sin(yw) * side * (ROAD_HALF + 0.4);
          m4.compose(v.set(cx(ss) + ox, trackY(ss) + 0.55, -ss + oz), q, one);
          posts.setMatrixAt(pi, m4);
          m4.compose(v.set(cx(ss) + ox, trackY(ss) + 0.95, -ss + oz), q, one);
          rails.setMatrixAt(pi, m4);
          pi++;
        }
      }
    }
    posts.count = rails.count = pi;
    scene.add(dashes, posts, rails);
    // Road-end launch ramp
    const ramp = makeRamp(0x6c757d, 10, 3, ROAD_HALF * 2);
    ramp.position.set(cx(ROAD_END), trackY(ROAD_END - 0.01) - 0.05, -ROAD_END);
    ramp.rotation.order = 'YXZ';
    ramp.rotation.y = yawAt(ROAD_END - 1);
    ramp.rotation.x = Math.atan(0.08);
    scene.add(ramp);
  }
  // Signs at the lines where you switch modes on the ground
  for (const line of SWITCH_LINES) {
    for (const side of [-1, 1]) {
      const sign = new THREE.Group();
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 5), lambert({ color: 0x666666 }));
      pole.position.y = 2.5;
      const board = new THREE.Mesh(new THREE.BoxGeometry(3, 1.6, 0.2), lambert({ color: 0xffd60a }));
      board.position.y = 5;
      sign.add(pole, board);
      const w = line === ROAD_START ? ROAD_HALF + 3 : BOB_HALF + 3;
      sign.position.set(cx(line) + side * w, trackY(line) + (line === BOB_START ? 0 : 0), -line);
      scene.add(sign);
    }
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

  // Plunge pool under the waterfall
  const waterMat = lambert({ color: 0x1e88d8, transparent: true, opacity: 0.9 });
  const pool = new THREE.Mesh(new THREE.CircleGeometry(POOL.r, 20), waterMat);
  pool.rotation.x = -Math.PI / 2;
  pool.position.set(POOL.x, VALLEY_Y, -POOL.s);
  scene.add(pool);

  // Bobsled ice chute: a U-shaped ribbon with white lips
  {
    const RS = 2, C = 20;
    const rows = Math.ceil((ROAD_START - BOB_START) / RS) + 1;
    const p = new Float32Array(rows * (C + 1) * 3);
    const ix = [];
    for (let r = 0; r < rows; r++) {
      const s = Math.min(ROAD_START, BOB_START + r * RS);
      for (let k = 0; k <= C; k++) {
        const off = (k / C * 2 - 1) * BOB_HALF;
        const i = (r * (C + 1) + k) * 3;
        p[i] = cx(s) + off; p[i + 1] = trackY(s) + chuteProfile(off) + 0.02; p[i + 2] = -s;
      }
      if (r < rows - 1) for (let k = 0; k < C; k++) {
        const a = r * (C + 1) + k, b = a + 1, d = a + C + 1, e = d + 1;
        ix.push(a, b, d, b, e, d);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(p, 3));
    g.setIndex(ix);
    g.computeVertexNormals();
    scene.add(new THREE.Mesh(g, lambert({ color: 0xbfe9ff, side: THREE.DoubleSide })));
    const lipGeo = new THREE.BoxGeometry(0.5, 0.5, RS * 1.05);
    const lips = new THREE.InstancedMesh(lipGeo, lambert({ color: 0xffffff }), rows * 2);
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), one = new THREE.Vector3(1, 1, 1), v = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
    let n = 0;
    for (let r = 0; r < rows; r++) {
      const s = BOB_START + r * RS;
      q.setFromAxisAngle(up, yawAt(s));
      for (const side of [-1, 1]) {
        m4.compose(v.set(cx(s) + side * BOB_HALF, trackY(s) + chuteProfile(BOB_HALF) + 0.2, -s), q, one);
        lips.setMatrixAt(n++, m4);
      }
    }
    lips.count = n;
    scene.add(lips);
  }

  // Ocean: an animated grid of rolling waves
  {
    const W = 48, STEP = 4;
    const rows = Math.ceil((OCEAN_END + 40 - (OCEAN_START - 30)) / STEP) + 1;
    const p = new Float32Array(rows * (W + 1) * 3);
    const ix = [];
    const x0s = [];
    for (let r = 0; r < rows; r++) {
      const s = OCEAN_START - 30 + r * STEP;
      x0s.push(s);
      for (let k = 0; k <= W; k++) {
        const i = (r * (W + 1) + k) * 3;
        p[i] = cx(Math.min(s, OCEAN_END)) + (k / W * 2 - 1) * (OCEAN_HALF + 40);
        p[i + 1] = OCEAN_Y; p[i + 2] = -s;
      }
      if (r < rows - 1) for (let k = 0; k < W; k++) {
        const a = r * (W + 1) + k, b = a + 1, d = a + W + 1, e = d + 1;
        ix.push(a, b, d, b, e, d);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(p, 3));
    g.setIndex(ix);
    const col = new Float32Array(p.length);
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const ocean = new THREE.Mesh(g, lambert({ vertexColors: true, transparent: true, opacity: 0.93 }));
    scene.add(ocean);
    const deep = new THREE.Color(0x0077b6), foam = new THREE.Color(0xe0fbfc), tmp = new THREE.Color();
    let acc = 0;
    animated.push((t, cam, dt, gt) => {
      // Only animate when the camera is near the ocean
      if (-cam.position.z < OCEAN_START - 400) return;
      acc += dt;
      if (acc < 1 / 40) return;
      acc = 0;
      for (let r = 0; r < rows; r++) {
        const s = x0s[r];
        for (let k = 0; k <= W; k++) {
          const i = (r * (W + 1) + k) * 3;
          const y = oceanY(p[i], Math.max(OCEAN_START, Math.min(s, OCEAN_END - 1)), gt);
          p[i + 1] = y;
          const f = Math.max(0, Math.min(1, (y - OCEAN_Y - 2.6) / 2));
          tmp.copy(deep).lerp(foam, f);
          col[i] = tmp.r; col[i + 1] = tmp.g; col[i + 2] = tmp.b;
        }
      }
      g.attributes.position.needsUpdate = true;
      g.attributes.color.needsUpdate = true;
      g.computeVertexNormals();
    });
  }

  // Palm trees on the beach
  for (let i = 0; i < 26; i++) {
    const s = FINISH_S + 40 + R() * 90;
    const x = cx(s) + (R() * 2 - 1) * 110;
    const h = groundH(x, -s);
    if (h < OCEAN_Y + 0.5) continue;
    const palm = new THREE.Group();
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.45, 8, 5), lambert({ color: 0x9c6b3c }));
    trunk.position.y = 4;
    trunk.rotation.z = 0.15;
    palm.add(trunk);
    for (let j = 0; j < 5; j++) {
      const leaf = new THREE.Mesh(new THREE.BoxGeometry(4, 0.1, 0.9), lambert({ color: 0x2a9d3f }));
      leaf.position.set(0.6, 8, 0);
      leaf.rotation.set(0, (j / 5) * Math.PI * 2, -0.35);
      leaf.geometry.translate(2, 0, 0);
      palm.add(leaf);
    }
    palm.position.set(x, h, -s);
    scene.add(palm);
  }

  // Finish arch over the surf
  const fin = new THREE.Group();
  const poleMat = lambert({ color: 0xffffff });
  for (const sd of [-1, 1]) {
    const p = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.9, 30, 6), poleMat);
    p.position.set(sd * 45, 13, 0);
    fin.add(p);
  }
  const cc = document.createElement('canvas');
  cc.width = 256; cc.height = 32;
  const g3 = cc.getContext('2d');
  for (let i = 0; i < 32; i++) for (let j = 0; j < 4; j++) {
    g3.fillStyle = (i + j) % 2 ? '#111' : '#fff';
    g3.fillRect(i * 8, j * 8, 8, 8);
  }
  const banner = new THREE.Mesh(new THREE.BoxGeometry(92, 4, 0.5), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(cc) }));
  banner.position.y = 26;
  fin.add(banner);
  fin.position.set(cx(FINISH_S), OCEAN_Y - 2, -FINISH_S);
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
  for (let i = 0; i < 44; i++) {
    const g = new THREE.Group();
    for (let j = 0; j < 4; j++) {
      const b = new THREE.Mesh(new THREE.IcosahedronGeometry(8 + R() * 8, 0), cloudMat);
      b.position.set(j * 10 - 15, R() * 4, R() * 8);
      g.add(b);
    }
    const s = R() * COURSE_END;
    g.position.set(cx(s) + (R() * 2 - 1) * 250, baseY(s) + 90 + R() * 80, -s);
    scene.add(g);
  }

  return {
    update(t, cam, dt, gameTime = t) { for (const f of animated) f(t, cam, dt, gameTime); },
  };
}

