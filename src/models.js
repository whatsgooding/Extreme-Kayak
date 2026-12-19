import * as THREE from 'three';

const mat = (color, extra = {}) => new THREE.MeshLambertMaterial({ color, flatShading: true, ...extra });

// The player craft: a kayak with a paddler whose wings unfold for glider mode.
// Nose points toward local -z.
export function makeCraft({ ghost = false } = {}) {
  const extra = ghost ? { transparent: true, opacity: 0.35, depthWrite: false } : {};
  const root = new THREE.Group();
  const body = new THREE.Group(); // gets pitch/roll
  root.add(body);

  const hull = new THREE.Mesh(new THREE.OctahedronGeometry(1, 0), mat(ghost ? 0x88ccff : 0xff5a1f, extra));
  hull.scale.set(0.75, 0.38, 2.6);
  body.add(hull);
  const deck = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.5, 0.2, 8), mat(0x222222, extra));
  deck.position.y = 0.3;
  body.add(deck);

  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.36, 0.9, 6), mat(ghost ? 0x88ccff : 0xffd23f, extra));
  torso.position.y = 0.75;
  body.add(torso);
  const head = new THREE.Mesh(new THREE.IcosahedronGeometry(0.3, 0), mat(ghost ? 0x88ccff : 0xe63946, extra));
  head.position.y = 1.4;
  body.add(head);

  const paddle = new THREE.Group();
  paddle.position.y = 0.95;
  const shaft = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.08, 0.08), mat(0x333333, extra));
  paddle.add(shaft);
  for (const side of [-1, 1]) {
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.06, 0.3), mat(0x1d3557, extra));
    blade.position.x = side * 1.6;
    paddle.add(blade);
  }
  body.add(paddle);

  // Wings (glider mode) – scaled from 0 to 1 when transforming
  const wings = new THREE.Group();
  wings.position.y = 0.55;
  const wingShape = new THREE.Shape();
  wingShape.moveTo(0, -0.6);
  wingShape.lineTo(4.2, 0.9);
  wingShape.lineTo(4.2, 1.5);
  wingShape.lineTo(0, 1.2);
  wingShape.lineTo(0, -0.6);
  const wingGeo = new THREE.ExtrudeGeometry(wingShape, { depth: 0.08, bevelEnabled: false });
  wingGeo.rotateX(Math.PI / 2);
  const wingMat = mat(ghost ? 0x88ccff : 0x2ec4b6, { side: THREE.DoubleSide, ...extra });
  const wingR = new THREE.Mesh(wingGeo, wingMat);
  const wingL = new THREE.Mesh(wingGeo, wingMat);
  wingL.scale.x = -1;
  wings.add(wingR, wingL);
  const tail = new THREE.Mesh(new THREE.ConeGeometry(0.9, 0.1, 3), wingMat);
  tail.position.set(0, 0.1, 2.4);
  wings.add(tail);
  const fin = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.9, 0.9), wingMat);
  fin.position.set(0, 0.5, 2.3);
  wings.add(fin);
  wings.scale.set(0.001, 0.001, 0.001);
  body.add(wings);

  // Skis (snow mode)
  const skis = new THREE.Group();
  const skiMat = mat(ghost ? 0x88ccff : 0x4361ee, extra);
  for (const side of [-1, 1]) {
    const ski = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.1, 5.6), skiMat);
    ski.position.set(side * 0.55, -0.42, 0);
    const tip = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.1, 0.7), skiMat);
    tip.position.set(0, 0.15, -2.95);
    tip.rotation.x = 0.5;
    ski.add(tip);
    skis.add(ski);
  }
  skis.scale.set(0.001, 0.001, 0.001);
  body.add(skis);

  // Inline rollerblade (road mode): one row of wheels under the keel
  const wheels = new THREE.Group();
  const frame = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.32, 4.6), mat(ghost ? 0x88ccff : 0x222222, extra));
  frame.position.y = -0.38;
  wheels.add(frame);
  const wheelGeo = new THREE.CylinderGeometry(0.34, 0.34, 0.18, 12);
  wheelGeo.rotateZ(Math.PI / 2);
  const hubGeo = new THREE.CylinderGeometry(0.14, 0.14, 0.22, 6);
  hubGeo.rotateZ(Math.PI / 2);
  const wheelMat = mat(ghost ? 0x88ccff : 0x39ff14, extra);
  const hubMat = mat(0xeeeeee, extra);
  const spin = [];
  for (let i = 0; i < 6; i++) {
    const w = new THREE.Group();
    w.add(new THREE.Mesh(wheelGeo, wheelMat), new THREE.Mesh(hubGeo, hubMat));
    w.position.set(0, -0.62, -1.9 + i * 0.76);
    wheels.add(w);
    spin.push(w);
  }
  wheels.scale.set(0.001, 0.001, 0.001);
  body.add(wheels);

  // Bobsled: steel runners and a pointed nose cowl
  const sled = new THREE.Group();
  const runMat = mat(ghost ? 0x88ccff : 0xd0d4da, extra);
  for (const side of [-1, 1]) {
    const run = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.12, 4.8), runMat);
    run.position.set(side * 0.62, -0.42, 0);
    const curl = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.12, 0.6), runMat);
    curl.position.set(0, 0.18, -2.5);
    curl.rotation.x = 0.7;
    run.add(curl);
    sled.add(run);
    const strut = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.35, 0.1), runMat);
    strut.position.set(side * 0.62, -0.25, 0);
    sled.add(strut);
  }
  const cowl = new THREE.Mesh(new THREE.SphereGeometry(0.85, 8, 6, 0, Math.PI * 2, 0, Math.PI / 2), mat(ghost ? 0x88ccff : 0xd00000, extra));
  cowl.scale.set(1, 0.7, 1.9);
  cowl.position.set(0, 0.05, -1.3);
  sled.add(cowl);
  const bar = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.1, 0.1), runMat);
  bar.position.set(0, 0.4, 2.2);
  sled.add(bar);
  sled.scale.set(0.001, 0.001, 0.001);
  body.add(sled);

  // Surfboard (ocean mode)
  const board = new THREE.Group();
  const deckGeo = new THREE.SphereGeometry(1, 12, 6);
  const deckMesh = new THREE.Mesh(deckGeo, mat(ghost ? 0x88ccff : 0xfff1d0, extra));
  deckMesh.scale.set(0.95, 0.12, 3.4);
  deckMesh.position.y = -0.4;
  const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.05, 6), mat(ghost ? 0x88ccff : 0xff006e, extra));
  stripe.position.y = -0.27;
  const boardFin = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.5, 0.5), mat(0x222222, extra));
  boardFin.position.set(0, -0.7, 2.6);
  board.add(deckMesh, stripe, boardFin);
  board.scale.set(0.001, 0.001, 0.001);
  body.add(board);

  root.userData = { body, paddle, wings, hull, skis, wheels, sled, board, wheelSpin: spin };
  return root;
}

export function makeRock(r) {
  const m = new THREE.Mesh(new THREE.DodecahedronGeometry(r, 0), mat(0x6c6f7a));
  m.scale.y = 0.8;
  m.rotation.set(Math.random() * 3, Math.random() * 3, 0);
  return m;
}

export function makeTree(scale = 1) {
  const g = new THREE.Group();
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.4, 2, 5), mat(0x6b4226));
  trunk.position.y = 1;
  g.add(trunk);
  const leaves = new THREE.Mesh(new THREE.ConeGeometry(2, 5.5, 6), mat(0x1f5f46));
  leaves.position.y = 4.5;
  g.add(leaves);
  const snow = new THREE.Mesh(new THREE.ConeGeometry(1, 2, 6), mat(0xffffff));
  snow.position.y = 6.4;
  g.add(snow);
  g.scale.setScalar(scale);
  return g;
}

export function makeCone() {
  const g = new THREE.Group();
  const c = new THREE.Mesh(new THREE.ConeGeometry(0.5, 1.3, 8), mat(0xff7b00));
  c.position.y = 0.65;
  const band = new THREE.Mesh(new THREE.CylinderGeometry(0.29, 0.38, 0.2, 8), mat(0xffffff));
  band.position.y = 0.7;
  const base = new THREE.Mesh(new THREE.BoxGeometry(1, 0.1, 1), mat(0xff7b00));
  g.add(c, band, base);
  return g;
}

export function makeFlag(color) {
  const g = new THREE.Group();
  const p = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 3.6), mat(color));
  p.position.y = 1.8;
  g.add(p);
  const flag = new THREE.Mesh(new THREE.BoxGeometry(0.05, 1, 1.3), mat(color));
  flag.position.set(0, 2.9, 0.65);
  g.add(flag);
  return g;
}

export function makeBuoy(color) {
  const g = new THREE.Group();
  const b = new THREE.Mesh(new THREE.ConeGeometry(0.6, 1.6, 6), mat(color));
  b.position.y = 0.6;
  g.add(b);
  const p = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 4), mat(0xffffff));
  p.position.y = 2.4;
  g.add(p);
  const flag = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.6, 0.9), mat(color));
  flag.position.set(0, 4, 0.45);
  g.add(flag);
  return g;
}

export function makeRamp(color = 0x8d5a2b, len = 5, height = 1.6, width = 4) {
  const shape = new THREE.Shape();
  shape.moveTo(0, 0);
  shape.lineTo(len, 0);
  shape.lineTo(len, height);
  shape.lineTo(0, 0);
  const geo = new THREE.ExtrudeGeometry(shape, { depth: width, bevelEnabled: false });
  geo.translate(-len, 0, -width / 2);
  geo.rotateY(Math.PI / 2);
  return new THREE.Mesh(geo, mat(color));
}

export function makeRing(radius) {
  const m = new THREE.Mesh(
    new THREE.TorusGeometry(radius, 0.45, 6, 18),
    mat(0xffd60a, { emissive: 0x664400 }),
  );
  return m;
}
