import * as THREE from 'three';
import { paint, tf, merge, mulberry32, noise2 } from './util.js';
import { G } from './sky.js';

const col = (c) => (c instanceof THREE.Color ? c : new THREE.Color(c));

function gradY(geo, c0, c1, y0, y1) {
  const a = col(c0), b = col(c1);
  const pos = geo.attributes.position;
  const arr = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const t = Math.min(1, Math.max(0, (pos.getY(i) - y0) / (y1 - y0)));
    arr[i * 3] = a.r + (b.r - a.r) * t;
    arr[i * 3 + 1] = a.g + (b.g - a.g) * t;
    arr[i * 3 + 2] = a.b + (b.b - a.b) * t;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  return geo;
}

/* ---------- 树 ---------- */
export function pineGeo({ h = 6, snow = false, tint = 0x2f6b4f, trunk = 0x5a4030 } = {}) {
  const parts = [];
  const tr = new THREE.CylinderGeometry(h * 0.035, h * 0.05, h * 0.32, 6);
  tf(tr, { p: [0, h * 0.16, 0] });
  parts.push(paint(tr, trunk));
  const tiers = 4;
  for (let i = 0; i < tiers; i++) {
    const t = i / tiers;
    const r = h * 0.27 * (1 - t * 0.7), hh = h * 0.34 * (1 - t * 0.22);
    const y = h * 0.2 + i * h * 0.19;
    const cone = new THREE.ConeGeometry(r, hh, 8);
    tf(cone, { p: [0, y + hh / 2, 0], r: [0, i * 0.5, 0] });
    parts.push(paint(cone, new THREE.Color(tint).multiplyScalar(i % 2 ? 0.86 : 1.0)));
    if (snow) {
      const cap = new THREE.ConeGeometry(r * 0.7, hh * 0.5, 8);
      tf(cap, { p: [0, y + hh * 0.78, 0], r: [0, i * 0.5, 0] });
      parts.push(paint(cap, 0xffffff));
    }
  }
  return merge(parts);
}

export function roundTreeGeo({ h = 5, leaf = 0x5fae5a, leaf2 = 0x7fc96a, trunk = 0x6b4a35, rng = mulberry32(7) } = {}) {
  const parts = [];
  const tr = new THREE.CylinderGeometry(h * 0.035, h * 0.06, h * 0.5, 6);
  tf(tr, { p: [0, h * 0.25, 0] });
  parts.push(paint(tr, trunk));
  const blobs = [
    [0, h * 0.72, 0, h * 0.34],
    [h * 0.2, h * 0.6, h * 0.08, h * 0.24],
    [-h * 0.18, h * 0.62, -h * 0.1, h * 0.25],
    [h * 0.02, h * 0.58, -h * 0.2, h * 0.22],
    [-h * 0.05, h * 0.9, h * 0.1, h * 0.2],
  ];
  blobs.forEach((b, i) => {
    const g = new THREE.IcosahedronGeometry(b[3], 1);
    tf(g, { p: [b[0], b[1], b[2]], r: [rng() * 3, rng() * 3, 0], s: [1, 0.88, 1] });
    parts.push(paint(g, i % 2 ? leaf2 : leaf));
  });
  return merge(parts);
}

export function palmGeo({ h = 6, rng = mulberry32(11), leaf = 0x4f9a4a, trunk = 0x8a6a4a } = {}) {
  const parts = [];
  const segs = 6;
  const bend = h * 0.28;
  let px = 0, py = 0;
  for (let i = 0; i < segs; i++) {
    const t = i / segs;
    const len = h / segs;
    const r0 = 0.24 - t * 0.1, r1 = 0.24 - (t + 1 / segs) * 0.1;
    const ang = -Math.atan((2 * bend * t) / h);
    const g = new THREE.CylinderGeometry(r1, r0, len * 1.06, 7);
    tf(g, { r: [0, 0, ang] });
    tf(g, { p: [px + Math.sin(-ang) * len * 0.5, py + Math.cos(ang) * len * 0.5, 0] });
    parts.push(paint(g, i % 2 ? trunk : new THREE.Color(trunk).multiplyScalar(0.85)));
    px += Math.sin(-ang) * len;
    py += Math.cos(ang) * len;
  }
  const L = h * 0.55;
  const n = 8;
  for (let i = 0; i < n; i++) {
    const droop = 0.25 + rng() * 0.5;
    const leafG = new THREE.ConeGeometry(h * 0.085, L, 4, 1);
    tf(leafG, { s: [1, 1, 0.26] });
    tf(leafG, { r: [0, 0, -Math.PI / 2 - droop] });
    tf(leafG, { p: [(L / 2) * Math.cos(droop), -(L / 2) * Math.sin(droop), 0] });
    tf(leafG, { r: [0, (i / n) * Math.PI * 2 + rng() * 0.3, 0] });
    tf(leafG, { p: [px, py, 0] });
    parts.push(paint(leafG, i % 2 ? leaf : new THREE.Color(leaf).multiplyScalar(0.82)));
  }
  for (let i = 0; i < 3; i++) {
    const c = new THREE.IcosahedronGeometry(0.2, 0);
    tf(c, { p: [px + Math.cos(i * 2.1) * 0.25, py - 0.25, Math.sin(i * 2.1) * 0.25] });
    parts.push(paint(c, 0x5a3f2a));
  }
  return merge(parts);
}

/* ---------- 石 / 晶 / 蘑菇 ---------- */
export function rockGeo() {
  const g = new THREE.DodecahedronGeometry(1, 0);
  tf(g, { s: [1, 0.72, 0.9] });
  return paint(g, 0xffffff);
}

export function crystalGeo() {
  const parts = [];
  const defs = [
    [0, 0, 0, 0.42, 2.6, 0, 0],
    [0.5, 0, 0.2, 0.3, 1.7, 0, -0.45],
    [-0.42, 0, -0.25, 0.26, 1.4, 0.3, 0.5],
    [0.1, 0, -0.5, 0.2, 1.0, -0.5, 0.1],
  ];
  for (const d of defs) {
    const g = new THREE.OctahedronGeometry(1, 0);
    tf(g, { s: [d[3], d[4] / 2, d[3]] });
    tf(g, { p: [0, d[4] / 2, 0] });
    tf(g, { r: [d[5], 0, d[6]] });
    tf(g, { p: [d[0], 0, d[2]] });
    parts.push(paint(g, 0xffffff));
  }
  return merge(parts);
}

export function mushroomGeo(stem = 0xd9d0ff, cap = 0x35d6c8) {
  const parts = [];
  const st = new THREE.CylinderGeometry(0.2, 0.36, 2.2, 10);
  tf(st, { p: [0, 1.1, 0] });
  parts.push(paint(st, stem));
  const ring = new THREE.TorusGeometry(0.3, 0.06, 6, 14);
  tf(ring, { r: [Math.PI / 2, 0, 0], p: [0, 1.5, 0] });
  parts.push(paint(ring, cap));
  const cp = new THREE.SphereGeometry(1.35, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2);
  tf(cp, { s: [1, 0.62, 1], p: [0, 2.1, 0] });
  parts.push(paint(cp, cap));
  return merge(parts);
}

export function mushroomGlowGeo() {
  const parts = [];
  const disc = new THREE.CircleGeometry(1.28, 18);
  tf(disc, { r: [Math.PI / 2, 0, 0], p: [0, 2.12, 0] });
  parts.push(disc);
  const rng = mulberry32(5);
  for (let i = 0; i < 9; i++) {
    const a = rng() * Math.PI * 2, rr = 0.25 + rng() * 0.85;
    const s = new THREE.IcosahedronGeometry(0.09 + rng() * 0.09, 0);
    const y = 2.1 + 0.62 * Math.sqrt(Math.max(0, 1 - (rr / 1.35) ** 2)) * 1.35;
    tf(s, { p: [Math.cos(a) * rr, Math.min(y, 2.9), Math.sin(a) * rr], s: [1, 0.5, 1] });
    parts.push(s);
  }
  return merge(parts);
}

/* ---------- 草 / 花 / 芦苇 / 睡莲 ---------- */
export function grassTuftGeo() {
  const parts = [];
  const rng = mulberry32(3);
  for (let i = 0; i < 4; i++) {
    const hh = 0.4 + rng() * 0.4;
    const g = new THREE.ConeGeometry(0.055, hh, 3, 1);
    tf(g, { p: [0, hh / 2, 0], r: [0, rng() * 3, (rng() - 0.5) * 0.5] });
    tf(g, { p: [(rng() - 0.5) * 0.35, 0, (rng() - 0.5) * 0.35] });
    parts.push(gradY(g, 0x4f9a45, 0xffffff, 0, hh));
  }
  const m = merge(parts);
  // 草叶法线统一朝上：像地面一样受光，不会出现杂乱的暗面
  const n = m.attributes.normal;
  for (let i = 0; i < n.count; i++) n.setXYZ(i, 0, 1, 0);
  return m;
}

export function flowerStemGeo() {
  const g = new THREE.CylinderGeometry(0.014, 0.02, 0.42, 4);
  tf(g, { p: [0, 0.21, 0] });
  return paint(g, 0x4f9a4a);
}
export function flowerHeadGeo() {
  const g = new THREE.IcosahedronGeometry(0.09, 0);
  tf(g, { p: [0, 0.45, 0], s: [1, 0.7, 1] });
  return paint(g, 0xffffff);
}

export function reedGeo() {
  const parts = [];
  const rng = mulberry32(9);
  for (let i = 0; i < 3; i++) {
    const hh = 1.4 + rng() * 0.9;
    const st = new THREE.CylinderGeometry(0.015, 0.03, hh, 4);
    tf(st, { p: [0, hh / 2, 0], r: [(rng() - 0.5) * 0.25, 0, (rng() - 0.5) * 0.25] });
    tf(st, { p: [(rng() - 0.5) * 0.4, 0, (rng() - 0.5) * 0.4] });
    parts.push(paint(st, 0x8fae62));
    const top = new THREE.CylinderGeometry(0.055, 0.055, 0.36, 5);
    tf(top, { p: [0, hh + 0.1, 0] });
    tf(top, { p: [(rng() - 0.5) * 0.4, 0, (rng() - 0.5) * 0.4] });
    parts.push(paint(top, 0x7a5a3a));
  }
  return merge(parts);
}

export function lotusPadGeo() {
  const g = new THREE.CylinderGeometry(0.75, 0.75, 0.04, 14, 1, false, 0.35, Math.PI * 2 - 0.7);
  tf(g, { p: [0, 0.02, 0] });
  return paint(g, 0x5fa66a);
}

export function lotusFlowerGeo(petal = 0xffa8c8) {
  const parts = [];
  for (let ring = 0; ring < 2; ring++) {
    const n = 7;
    for (let i = 0; i < n; i++) {
      const g = new THREE.ConeGeometry(0.13, 0.5 - ring * 0.1, 4, 1);
      tf(g, { s: [1, 1, 0.4], p: [0, 0.25 - ring * 0.05, 0] });
      tf(g, { r: [0, 0, -(0.55 + ring * 0.4)] });
      tf(g, { r: [0, (i / n) * Math.PI * 2 + ring * 0.4, 0] });
      parts.push(paint(g, ring ? 0xfff0f6 : petal));
    }
  }
  const c = new THREE.IcosahedronGeometry(0.09, 0);
  tf(c, { p: [0, 0.14, 0] });
  parts.push(paint(c, 0xffd866));
  return merge(parts);
}

/* ---------- 都市 ---------- */
export function buildingGeo(w, h, d) {
  const g = new THREE.BoxGeometry(w, h, d);
  tf(g, { p: [0, h / 2, 0] });
  const uv = g.attributes.uv;
  const tile = 7.5;
  for (let i = 0; i < uv.count; i++) {
    const face = Math.floor(i / 4);
    if (face === 2 || face === 3) {
      uv.setXY(i, 0.001, 0.001);
    } else {
      const fw = face < 2 ? d : w;
      uv.setXY(i, (uv.getX(i) * fw) / tile, (uv.getY(i) * h) / tile);
    }
  }
  return g;
}

export function windowTexture(rng, palette = ['#ffd9a0', '#ffe9c8', '#8fe9ff', '#ff9ad0', '#b8a8ff']) {
  const S = 256, n = 8;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d');
  g.fillStyle = '#000';
  g.fillRect(0, 0, S, S);
  const cell = S / n;
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      if (rng() < 0.42) {
        g.fillStyle = palette[Math.floor(rng() * palette.length)];
        g.globalAlpha = 0.55 + rng() * 0.45;
        g.fillRect(x * cell + cell * 0.22, y * cell + cell * 0.2, cell * 0.56, cell * 0.6);
      }
    }
  }
  g.globalAlpha = 1;
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/* ---------- 小屋 / 风车 ---------- */
export function cabinGeo({ wall = 0x8a5f42, roof = 0xffffff } = {}) {
  const parts = [];
  const body = new THREE.BoxGeometry(4.2, 2.4, 3.4);
  tf(body, { p: [0, 1.2, 0] });
  parts.push(paint(body, wall));
  const rf = new THREE.ConeGeometry(3.4, 1.9, 4);
  tf(rf, { r: [0, Math.PI / 4, 0], s: [1, 1, 0.86], p: [0, 3.3, 0] });
  parts.push(paint(rf, roof));
  const ch = new THREE.BoxGeometry(0.5, 1.3, 0.5);
  tf(ch, { p: [1.1, 3.5, -0.6] });
  parts.push(paint(ch, 0x6a6f7a));
  const door = new THREE.BoxGeometry(0.8, 1.5, 0.1);
  tf(door, { p: [-0.9, 0.75, 1.72] });
  parts.push(paint(door, 0x4a3224));
  const glow = [];
  const w1 = new THREE.PlaneGeometry(0.8, 0.7);
  tf(w1, { p: [0.7, 1.4, 1.72] });
  glow.push(w1);
  const w2 = new THREE.PlaneGeometry(0.8, 0.7);
  tf(w2, { r: [0, Math.PI / 2, 0], p: [2.12, 1.4, 0] });
  glow.push(w2);
  return { body: merge(parts), glow: merge(glow) };
}

export function windmillGeo({ tower = 0xf6efe2, roof = 0xb5553f, blade = 0xfff8ec } = {}) {
  const parts = [];
  const t = new THREE.CylinderGeometry(0.95, 1.7, 7.2, 8);
  tf(t, { p: [0, 3.6, 0] });
  parts.push(paint(t, tower));
  const rf = new THREE.ConeGeometry(1.3, 1.5, 8);
  tf(rf, { p: [0, 7.95, 0] });
  parts.push(paint(rf, roof));
  const door = new THREE.BoxGeometry(0.8, 1.5, 0.2);
  tf(door, { p: [0, 0.75, 1.62] });
  parts.push(paint(door, 0x7a5236));
  const blades = [];
  for (let i = 0; i < 4; i++) {
    const b = new THREE.BoxGeometry(0.55, 4.4, 0.08);
    tf(b, { p: [0, 2.5, 0] });
    tf(b, { r: [0, 0, (i * Math.PI) / 2] });
    blades.push(paint(b, blade));
    const arm = new THREE.BoxGeometry(0.12, 4.6, 0.12);
    tf(arm, { p: [0, 2.3, 0] });
    tf(arm, { r: [0, 0, (i * Math.PI) / 2] });
    blades.push(paint(arm, 0x8a6a4a));
  }
  const hub = new THREE.IcosahedronGeometry(0.28, 0);
  blades.push(paint(hub, 0x8a6a4a));
  return { tower: merge(parts), blades: merge(blades) };
}

/* ---------- 拱门 ---------- */
export function archGeo(stone = 0xf2ece0) {
  const parts = [];
  for (const sx of [-1, 1]) {
    const p = new THREE.CylinderGeometry(0.2, 0.26, 2.6, 10);
    tf(p, { p: [sx * 1.05, 1.3, 0] });
    parts.push(paint(p, stone));
    const b = new THREE.BoxGeometry(0.75, 0.25, 0.75);
    tf(b, { p: [sx * 1.05, 0.12, 0] });
    parts.push(paint(b, stone));
  }
  const top = new THREE.TorusGeometry(1.05, 0.2, 8, 22, Math.PI);
  tf(top, { p: [0, 2.6, 0] });
  parts.push(paint(top, stone));
  const glow = [];
  const ring = new THREE.TorusGeometry(0.84, 0.045, 6, 32);
  tf(ring, { p: [0, 1.75, 0], s: [1, 1.45, 1] });
  glow.push(ring);
  const gem = new THREE.OctahedronGeometry(0.2, 0);
  tf(gem, { p: [0, 3.95, 0], s: [1, 1.5, 1] });
  glow.push(gem);
  return { stone: merge(parts), glow: merge(glow) };
}

/* ---------- 海滩 ---------- */
export function sailboatGeo({ hull = 0xf6efe2, sail = 0xffffff } = {}) {
  const parts = [];
  const h = new THREE.CylinderGeometry(1.0, 0.55, 0.7, 6);
  tf(h, { s: [2.0, 1, 0.7], p: [0, 0.2, 0] });
  parts.push(paint(h, hull));
  const m = new THREE.CylinderGeometry(0.04, 0.05, 4.4, 5);
  tf(m, { p: [0, 2.6, 0] });
  parts.push(paint(m, 0x6a4a35));
  const s = new THREE.ConeGeometry(1.3, 3.6, 3);
  tf(s, { s: [1, 1, 0.06], p: [0.1, 2.8, 0] });
  parts.push(paint(s, sail));
  return merge(parts);
}

export function starfishGeo(color = 0xff8a5c) {
  const parts = [];
  for (let i = 0; i < 5; i++) {
    const g = new THREE.ConeGeometry(0.085, 0.36, 4);
    tf(g, { s: [1, 1, 0.55], p: [0, 0.18, 0] });
    tf(g, { r: [0, 0, -Math.PI / 2] });
    tf(g, { r: [0, (i / 5) * Math.PI * 2, 0] });
    parts.push(paint(g, color));
  }
  const c = new THREE.IcosahedronGeometry(0.1, 0);
  tf(c, { s: [1, 0.5, 1], p: [0, 0.03, 0] });
  parts.push(paint(c, color));
  return merge(parts);
}

export function parasolGeo({ a = 0xff7a6a, b = 0xfff4e6 } = {}) {
  const parts = [];
  const pole = new THREE.CylinderGeometry(0.04, 0.04, 2.4, 6);
  tf(pole, { r: [0, 0, 0.12], p: [-0.14, 1.2, 0] });
  parts.push(paint(pole, 0xf2ece0));
  const can = new THREE.ConeGeometry(1.7, 0.75, 10, 1, true).toNonIndexed();
  const pos = can.attributes.position;
  const arr = new Float32Array(pos.count * 3);
  const ca = col(a), cb = col(b);
  for (let i = 0; i < pos.count; i += 3) {
    const cx = (pos.getX(i) + pos.getX(i + 1) + pos.getX(i + 2)) / 3;
    const cz = (pos.getZ(i) + pos.getZ(i + 1) + pos.getZ(i + 2)) / 3;
    const seg = Math.floor(((Math.atan2(cz, cx) + Math.PI) / (Math.PI * 2)) * 10 + 0.001);
    const c = seg % 2 ? ca : cb;
    for (let k = 0; k < 3; k++) {
      arr[(i + k) * 3] = c.r; arr[(i + k) * 3 + 1] = c.g; arr[(i + k) * 3 + 2] = c.b;
    }
  }
  can.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  tf(can, { r: [0, 0, 0.12], p: [-0.28, 2.55, 0] });
  parts.push(can);
  const towel = new THREE.BoxGeometry(0.9, 0.04, 1.9);
  tf(towel, { p: [1.1, 0.03, 0.2], r: [0, 0.3, 0] });
  parts.push(paint(towel, b));
  const towel2 = new THREE.BoxGeometry(0.9, 0.045, 0.5);
  tf(towel2, { p: [1.1, 0.035, 0.2], r: [0, 0.3, 0] });
  parts.push(paint(towel2, a));
  return merge(parts);
}

/* ---------- 飞鸟 ---------- */
export function wingGeo() {
  const g = new THREE.BufferGeometry();
  const v = new Float32Array([0, 0, 0.12, 0.7, 0, 0.0, 0, 0, -0.16]);
  g.setAttribute('position', new THREE.BufferAttribute(v, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array([0, 1, 0, 0, 1, 0, 0, 1, 0]), 3));
  g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array([0, 0, 1, 0, 0, 1]), 2));
  g.setAttribute('color', new THREE.BufferAttribute(new Float32Array([1, 1, 1, 1, 1, 1, 1, 1, 1]), 3));
  return g;
}

export function makeBirds({ rng, count = 6, cx = 0, cz = 0, r0 = 14, r1 = 40, y0 = 12, y1 = 26, color = 0xffffff, speed = 0.25 }) {
  const group = new THREE.Group();
  const wg = wingGeo();
  const mat = new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide, fog: true });
  const birds = [];
  for (let i = 0; i < count; i++) {
    const b = new THREE.Group();
    const l = new THREE.Mesh(wg, mat), r = new THREE.Mesh(wg, mat);
    r.scale.x = -1;
    b.add(l, r);
    const sc = 0.8 + rng() * 0.8;
    b.scale.setScalar(sc);
    b.userData = {
      l, r,
      rad: r0 + rng() * (r1 - r0),
      y: y0 + rng() * (y1 - y0),
      ph: rng() * Math.PI * 2,
      sp: speed * (0.6 + rng() * 0.8) * (rng() < 0.5 ? -1 : 1),
      flap: 5 + rng() * 3,
    };
    group.add(b);
    birds.push(b);
  }
  group.userData.update = (dt, t) => {
    for (const b of birds) {
      const u = b.userData;
      u.ph += u.sp * dt;
      b.position.set(cx + Math.cos(u.ph) * u.rad, u.y + Math.sin(t * 0.4 + u.ph * 3) * 1.5, cz + Math.sin(u.ph) * u.rad);
      b.rotation.y = -u.ph + (u.sp > 0 ? 0 : Math.PI);
      const a = Math.sin(t * u.flap + u.ph * 5) * 0.55;
      u.l.rotation.z = a;
      u.r.rotation.z = -a;
    }
  };
  return group;
}

/* ---------- 浮岛 ---------- */
export function isletGeo(r, { grass = 0x8fd46e, rock = 0xcdb89a, rock2 = 0x7f6c5c, seed = 1 } = {}) {
  const parts = [];
  const top = new THREE.SphereGeometry(r, 14, 6, 0, Math.PI * 2, 0, Math.PI / 2);
  tf(top, { s: [1, 0.22, 1] });
  parts.push(paint(top, grass));
  const under = new THREE.ConeGeometry(r * 0.97, r * 1.7, 10, 4).toNonIndexed();
  tf(under, { r: [Math.PI, 0, 0], p: [0, -r * 0.85, 0] });
  const pos = under.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    if (y < -r * 0.1) {
      const n = noise2(x * 0.9 + seed * 7.1, z * 0.9 - seed * 3.3, seed);
      const k = 0.72 + n * 0.55;
      pos.setXYZ(i, x * k, y + (n - 0.5) * r * 0.25, z * k);
    }
  }
  under.computeVertexNormals();
  parts.push(gradY(under, rock2, rock, -r * 1.7, -r * 0.05));
  return merge(parts);
}

export function makeWaterfall(w = 1.6, h = 30, color = 0xdff4ff) {
  const geo = new THREE.PlaneGeometry(w, h, 1, 1);
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: { uColor: { value: new THREE.Color(color) }, uTime: G.uTime },
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
    fragmentShader: `
      uniform vec3 uColor; uniform float uTime; varying vec2 vUv;
      float hash21(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }
      float vnoise(vec2 p){ vec2 i=floor(p), f=fract(p); vec2 u=f*f*(3.0-2.0*f);
        return mix(mix(hash21(i),hash21(i+vec2(1,0)),u.x), mix(hash21(i+vec2(0,1)),hash21(i+vec2(1,1)),u.x), u.y); }
      void main(){
        float n = vnoise(vec2(vUv.x*7.0, vUv.y*5.0 + uTime*2.2));
        float n2 = vnoise(vec2(vUv.x*16.0, vUv.y*11.0 + uTime*3.4));
        float edge = smoothstep(0.0,0.25,vUv.x) * smoothstep(1.0,0.75,vUv.x);
        float a = edge * (0.45 + 0.4*n + 0.25*n2) * smoothstep(1.0, 0.9, vUv.y) * smoothstep(0.0, 0.12, vUv.y);
        vec3 c = mix(uColor*0.8, vec3(1.0), n2*0.7);
        gl_FragColor = vec4(c, a*0.9);
      }`,
  });
  const m = new THREE.Mesh(geo, mat);
  m.renderOrder = 3;
  return m;
}
