import * as THREE from 'three';
import { G, makeSky, makeClouds, makeCloudSea, makePlanet, makeRainbow, fadeable, windSway, getBlob } from './sky.js';
import { BASE, edgeDist, addLights, makeTerrain, makeWater, scatter, instanced, stdMat, glowMat, selfGlowMat } from './env.js';
import { fbm, noise2, ridged, smoothstep, clamp, mulberry32, tf, paint } from './util.js';
import * as P from './props.js';
import { createClassroomEnvironment, createSchoolBuildingShell } from '../classroom-map/classroom.js';

/* ---------- 小工具 ---------- */
function terrainColor(low, high, rock, rockSlope = 0.6, span = 12) {
  const c = new THREE.Color();
  const a = new THREE.Color(low), b = new THREE.Color(high), r = new THREE.Color(rock);
  return (x, z, h, ny) => {
    const t = clamp((h - BASE) / span + (fbm(x * 0.08, z * 0.08, 3, 5) - 0.5) * 0.9, 0, 1);
    c.copy(a).lerp(b, t);
    c.lerp(r, smoothstep(rockSlope, rockSlope - 0.22, ny));
    return c;
  };
}

function addMesh(ctx, geo, mat, x, y, z, ry = 0, cast = true) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.rotation.y = ry;
  m.castShadow = cast;
  m.receiveShadow = true;
  ctx.add(m);
  return m;
}

function makeButterflies(ctx, rng, heightAt, count = 16) {
  const g = new THREE.Group();
  const wing = P.wingGeo();
  const cols = [0xffffff, 0xffd24a, 0xff9ac8, 0x9ad0ff, 0xffb36b];
  const list = [];
  for (let i = 0; i < count; i++) {
    const b = new THREE.Group();
    const m = new THREE.MeshBasicMaterial({ color: cols[i % cols.length], side: THREE.DoubleSide });
    const l = new THREE.Mesh(wing, m), r = new THREE.Mesh(wing, m);
    r.scale.x = -1;
    b.add(l, r);
    b.scale.setScalar(0.32 + rng() * 0.25);
    const a = rng() * 6.28, rad = 5 + rng() * 38;
    const hx = Math.cos(a) * rad, hz = Math.sin(a) * rad;
    b.userData = { l, r, hx, hy: Math.max(heightAt(hx, hz), BASE) + 1 + rng() * 1.6, hz, ph: rng() * 6.28, sp: 0.4 + rng() * 0.5, rad: 1.5 + rng() * 2.5, flap: 14 + rng() * 8 };
    b.position.set(hx, b.userData.hy, hz);
    g.add(b);
    list.push(b);
  }
  ctx.add(g);
  ctx.upd.push((dt, t) => {
    for (const b of list) {
      const u = b.userData;
      const a = t * u.sp + u.ph;
      const x = u.hx + Math.cos(a) * u.rad, z = u.hz + Math.sin(a * 1.3) * u.rad;
      const y = u.hy + Math.sin(t * 1.7 + u.ph) * 0.5;
      const dx = x - b.position.x, dz = z - b.position.z;
      b.position.set(x, y, z);
      if (dx * dx + dz * dz > 1e-7) b.rotation.y = Math.atan2(dx, dz);
      const f = Math.sin(t * u.flap + u.ph) * 0.9;
      u.l.rotation.z = f;
      u.r.rotation.z = -f;
    }
  });
}

function cityGroundTexture() {
  const S = 512;
  const mk = () => {
    const c = document.createElement('canvas');
    c.width = c.height = S;
    return [c, c.getContext('2d')];
  };
  const [c, g] = mk();
  g.fillStyle = '#0f0f22';
  g.fillRect(0, 0, S, S);
  g.fillStyle = '#181833';
  g.fillRect(30, 30, S - 60, S - 60);
  g.strokeStyle = 'rgba(140,150,220,0.22)';
  g.lineWidth = 5;
  g.strokeRect(32, 32, S - 64, S - 64);
  const [gc, gg] = mk();
  gg.fillStyle = '#000';
  gg.fillRect(0, 0, S, S);
  gg.strokeStyle = '#ffb46a';
  gg.shadowColor = '#ffb46a';
  gg.shadowBlur = 8;
  gg.lineWidth = 3;
  gg.setLineDash([22, 26]);
  for (const p of [0, S]) {
    gg.beginPath();
    gg.moveTo(p, 0);
    gg.lineTo(p, S);
    gg.moveTo(0, p);
    gg.lineTo(S, p);
    gg.stroke();
  }
  const map = new THREE.CanvasTexture(c);
  const em = new THREE.CanvasTexture(gc);
  for (const t of [map, em]) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
  }
  return { map, em };
}

/* =========================================================
 *  1. 异世界 · 深空星域（外太空）
 * ========================================================= */
function spaceDeckTexture() {
  const S = 1024;
  const mk = () => {
    const c = document.createElement('canvas');
    c.width = c.height = S;
    return [c, c.getContext('2d')];
  };
  const rng = mulberry32(17);
  const [c, g] = mk();
  g.fillStyle = '#1e2542';
  g.fillRect(0, 0, S, S);
  for (let i = 0; i < 1100; i++) {
    const x = rng() * S, y = rng() * S, w = 26 + rng() * 90, h = 26 + rng() * 90;
    g.fillStyle = rng() < 0.5 ? `rgba(255,255,255,${rng() * 0.04})` : `rgba(0,0,0,${rng() * 0.14})`;
    g.fillRect(x, y, w, h);
    g.strokeStyle = 'rgba(0,0,0,0.3)';
    g.lineWidth = 2;
    g.strokeRect(x, y, w, h);
  }
  const [ec, eg] = mk();
  eg.fillStyle = '#000';
  eg.fillRect(0, 0, S, S);
  eg.strokeStyle = '#3b6ad0';
  eg.shadowColor = '#3b6ad0';
  eg.shadowBlur = 8;
  eg.lineWidth = 2.5;
  for (const r of [0.34, 0.62, 0.96]) {
    eg.beginPath();
    eg.arc(S / 2, S / 2, (r * S) / 2, 0, Math.PI * 2);
    eg.stroke();
  }
  eg.lineWidth = 1.5;
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    eg.beginPath();
    eg.moveTo(S / 2 + Math.cos(a) * S * 0.17, S / 2 + Math.sin(a) * S * 0.17);
    eg.lineTo(S / 2 + Math.cos(a) * S * 0.31, S / 2 + Math.sin(a) * S * 0.31);
    eg.stroke();
  }
  const map = new THREE.CanvasTexture(c), em = new THREE.CanvasTexture(ec);
  for (const t of [map, em]) {
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
  }
  return { map, em };
}

const otherworld = {
  id: 'otherworld',
  name: '异世界',
  sub: '深空星域',
  desc: '群星之间，一座沉默的星港在漂流',
  css: 'linear-gradient(160deg,#04050d 0%,#121a3c 52%,#2a3166 100%)',
  accent: '#8fb8ff',
  glyph: 'M12 8 m-4.5 0 a4.5 4.5 0 1 0 9 0 a4.5 4.5 0 1 0 -9 0 M3 11.5 C7 15 17 15 21 9.5 M12 2 L12 3.4 M19 3.4 L18 4.6 M5 3.4 L6 4.6',
  horizon: [0x10163a, 0x05060f],
  fog: { density: 0.0052 },
  exposure: 1.0,
  bloom: { strength: 0.4, radius: 0.7, threshold: 0.9 },
  grade: { vig: 0.44, sat: 1.04, tint: 0xffffff, lift: 0x02030a },
  hero: 0x8fb8ff,
  monster: { kind: 'space', name: '星核兽' },
  audio: { root: 110, scale: [0, 3, 5, 7, 10], chords: [[0, 7, 15], [-4, 3, 12], [-2, 5, 14], [-5, 2, 10]], wave: 'sine', bright: 820, wind: 0.035, windFreq: 300, pluck: 0.55 },
  particles: [{ count: 220, color: 0xbcd0ff, size: 0.4, fall: -0.05, drift: 0.22, twinkle: 1, opacity: 0.6, additive: true }],
  wall: {
    body: 0x36406c, rough: 0.5, metal: 0.3, bodyEmissive: 0x0c1436, bodyEmissiveI: 0.6,
    cap: 0x4a568c, capH: 0.14, strip: 0x6fa8ff, stripGlow: 1.0,
    post: 0x404b7a, lantern: 0x9cc4ff, lanternP: 0.09, lanternGlow: 1.2,
    slab: 0x171c36,
    floor: 'stone', floorC: { base: '#191e38', vary: 0.05, grout: 'rgba(4,5,14,0.7)', glow: '#3565c0' }, floorRough: 0.4, floorMetal: 0.35, floorGlow: 0.55,
  },
  build(ctx) {
    const { maze, rng } = ctx;
    const dir = [0.5, 0.42, -0.75];
    ctx.setSky(makeSky({ top: 0x02030a, mid: 0x070b20, bot: 0x11173a, sunDir: dir, sunColor: 0xdfe8ff, sunSize: 0.5, glow: 0.45, stars: 1.5, nebula: 1, nebA: 0x274a9c, nebB: 0x5a3a8c, cloudAmt: 0 }));
    addLights(ctx, { dir, sun: 0xc4d2ff, sunI: 1.85, hemiSky: 0x6478c0, hemiGround: 0x141a36, hemi: 1.4, fill: 0x5a6ac8, fillI: 0.3 });

    // 星港平台
    const R = Math.hypot(maze.hw, maze.hh) + 16;
    const tex = spaceDeckTexture();
    const deck = new THREE.Mesh(
      new THREE.CircleGeometry(R, 96),
      new THREE.MeshStandardMaterial({ map: tex.map, emissiveMap: tex.em, emissive: 0xffffff, emissiveIntensity: 0.7, roughness: 0.55, metalness: 0.4 })
    );
    deck.rotation.x = -Math.PI / 2;
    deck.position.y = BASE - 0.72;
    deck.receiveShadow = true;
    ctx.add(deck);

    // 平台边缘与底部船体
    const hullMat = new THREE.MeshStandardMaterial({ color: 0x232a4a, roughness: 0.5, metalness: 0.5, flatShading: true });
    const rim = new THREE.Mesh(new THREE.CylinderGeometry(R + 0.6, R + 0.2, 1.5, 96, 1, true), hullMat);
    rim.position.y = BASE - 1.45;
    ctx.add(rim);
    const rimLight = new THREE.Mesh(new THREE.TorusGeometry(R + 0.7, 0.07, 6, 120), glowMat(0x6fa8ff, 1.1));
    rimLight.rotation.x = Math.PI / 2;
    rimLight.position.y = BASE - 0.8;
    ctx.add(rimLight);
    const H = R * 0.95;
    const cone = new THREE.ConeGeometry(R + 0.2, H, 48, 6).toNonIndexed();
    tf(cone, { r: [Math.PI, 0, 0] });
    const cp = cone.attributes.position;
    for (let i = 0; i < cp.count; i++) {
      const x = cp.getX(i), y = cp.getY(i), z = cp.getZ(i);
      if (y > H / 2 - 0.05) continue;
      const n = noise2(x * 0.06 + 3.1, z * 0.06 - 7.7, 12);
      const k = 0.82 + n * 0.3;
      cp.setXYZ(i, x * k, y + (n - 0.5) * H * 0.1, z * k);
    }
    cone.computeVertexNormals();
    const hull = new THREE.Mesh(cone, hullMat);
    hull.position.y = BASE - 2.2 - H / 2;
    ctx.add(hull);
    // 引擎的柔光（常亮，不闪）
    const eng = new THREE.Sprite(new THREE.SpriteMaterial({ map: getBlob(), color: 0x5f8fe8, transparent: true, opacity: 0.32, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
    eng.scale.setScalar(R * 0.9);
    eng.position.y = BASE - 2.2 - H;
    ctx.add(eng);
    ctx.heightAt = () => BASE;

    // 缓慢自转的环形船坞
    const dock = new THREE.Group();
    const torus = new THREE.Mesh(new THREE.TorusGeometry(R + 24, 1.1, 8, 96), hullMat);
    torus.rotation.x = Math.PI / 2;
    dock.add(torus);
    const lamps = [];
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2;
      lamps.push({ x: Math.cos(a) * (R + 24), y: 1.3, z: Math.sin(a) * (R + 24), color: i % 3 === 0 ? 0xffd9a0 : 0x8fb8ff });
    }
    instanced({ add: (o) => dock.add(o) }, new THREE.SphereGeometry(0.28, 8, 6), glowMat(0xffffff, 1.2), lamps, { cast: false, receive: false });
    dock.position.y = BASE - 6;
    dock.rotation.z = 0.08;
    ctx.add(dock);
    ctx.upd.push((dt) => { dock.rotation.y += dt * 0.03; });

    // 小行星带
    const belt = new THREE.Group();
    const rocks = [];
    for (let i = 0; i < 90; i++) {
      const a = rng() * 6.283, r = R + 55 + Math.pow(rng(), 1.4) * 230;
      const s = 1.5 + rng() * rng() * 9;
      rocks.push({
        x: Math.cos(a) * r, y: -50 + rng() * 110, z: Math.sin(a) * r,
        rx: rng() * 6, ry: rng() * 6,
        sx: s * (0.7 + rng() * 0.7), sy: s * (0.6 + rng() * 0.6), sz: s * (0.7 + rng() * 0.7),
        color: rng() < 0.5 ? 0x3a4160 : 0x4a4f6a,
      });
    }
    instanced({ add: (o) => belt.add(o) }, P.rockGeo(), stdMat({ roughness: 0.95 }), rocks, { cast: false, receive: false });
    ctx.add(belt);
    ctx.upd.push((dt) => { belt.rotation.y += dt * 0.006; });

    const planet = makePlanet({ dir: [-0.6, 0.36, -0.72], dist: 640, radius: 82, color: 0x3f5fa8, ring: 0x7f9ad8, ringOpacity: 0.26, emissive: 0.05 });
    ctx.add(planet);
    ctx.upd.push((dt) => planet.userData.update(dt));

    const moon = new THREE.Mesh(new THREE.SphereGeometry(26, 28, 20), new THREE.MeshStandardMaterial({ color: 0x8a90a8, roughness: 1, fog: false, emissive: 0x1a1c28 }));
    moon.position.set(360, 150, 240);
    ctx.add(moon);
    ctx.upd.push((dt) => { moon.rotation.y += dt * 0.03; });
  },
};

/* =========================================================
 *  2. 雪山 · 凛冬晨曦
 * ========================================================= */
const snow = {
  id: 'snow',
  name: '雪山',
  sub: '凛冬晨曦',
  desc: '第一缕阳光落在雪松与冰晶上',
  css: 'linear-gradient(160deg,#2f63ad 0%,#8fbde8 50%,#f7e0d6 100%)',
  accent: '#ffb37a',
  glyph: 'M2 20 L9 8 L13 14 L16 10 L22 20 Z M9 8 L11 11.5 L9.5 12.5 L8 11 Z',
  horizon: [0xffd9c0, 0xbcd8f5],
  fog: { density: 0.005 },
  exposure: 0.92,
  bloom: { strength: 0.45, radius: 0.7, threshold: 0.92 },
  grade: { vig: 0.26, sat: 1.06, tint: 0xffffff, lift: 0x02060c },
  hero: 0xff9a6b,
  monster: { kind: 'snow', name: '雪怪' },
  audio: { root: 130.81, scale: [0, 2, 4, 7, 9], chords: [[0, 7, 16], [-3, 4, 12], [5, 12, 19], [7, 14, 23]], wave: 'sine', bright: 1400, wind: 0.16, windFreq: 520, pluck: 0.4 },
  particles: [{ count: 1100, color: 0xffffff, size: 0.42, fall: 1.6, drift: 0.7, twinkle: 0.2, opacity: 0.95, additive: false }],
  wall: {
    body: 0xa8d2f2, rough: 0.25, metal: 0.05,
    cap: 0xffffff, capH: 0.3, capRough: 1,
    post: 0xcfe4f7, lantern: 0xffb866, lanternP: 0.3, lanternGlow: 2.6,
    slab: 0x8fb4d8,
    floor: 'snow', floorC: { base: '#eef5ff' }, floorRough: 0.6,
  },
  build(ctx) {
    const { maze, rng } = ctx;
    const dir = [-0.6, 0.24, -0.75];
    ctx.setSky(makeSky({ top: 0x4a86d6, mid: 0xbcd8f5, bot: 0xffd9c0, sunDir: dir, sunColor: 0xffd7a8, sunSize: 1.2, glow: 1.3, cloudAmt: 0.3, cloudColor: 0xffffff }));
    addLights(ctx, { dir, sun: 0xffe0c2, sunI: 2.6, hemiSky: 0xcfe4ff, hemiGround: 0x8ea6cc, hemi: 1.2 });
    const t = makeTerrain({
      half: 330, seg: 160,
      height: (x, z) => {
        const d = edgeDist(maze, x, z);
        const hills = smoothstep(5, 32, d) * (fbm(x * 0.03, z * 0.03, 4, 11) * 12 - 4);
        const peaks = smoothstep(70, 210, d) * ridged(x * 0.012, z * 0.012, 4, 23) * 100;
        return BASE + hills + peaks;
      },
      color: (x, z, h, ny) => {
        const c = new THREE.Color(0xf3f7ff).lerp(new THREE.Color(0xd3e3f7), clamp(0.5 - (h - BASE) / 40, 0, 1) * 0.6);
        c.lerp(new THREE.Color(0x5d6b8a), smoothstep(0.66, 0.42, ny));
        return c;
      },
    });
    ctx.add(t.mesh);
    ctx.heightAt = t.heightAt;

    // 雪松
    const pts = scatter(ctx, { count: 90, r0: 6, r1: 120, minDist: 4.5 });
    const geoA = P.pineGeo({ h: 7, snow: true, tint: 0x2f6b55 });
    const geoB = P.pineGeo({ h: 9, snow: true, tint: 0x2a5d58 });
    const mat = fadeable(stdMat({ roughness: 0.95 }));
    instanced(ctx, geoA, mat, pts.filter((_, i) => i % 2 === 0).map((p) => ({ x: p.x, y: t.heightAt(p.x, p.z) - 0.2, z: p.z, ry: rng() * 6, s: 0.7 + rng() * 0.9 })));
    instanced(ctx, geoB, mat, pts.filter((_, i) => i % 2 === 1).map((p) => ({ x: p.x, y: t.heightAt(p.x, p.z) - 0.2, z: p.z, ry: rng() * 6, s: 0.7 + rng() * 0.9 })));

    // 岩石
    const rs = scatter(ctx, { count: 40, r0: 5, r1: 80, minDist: 3 });
    instanced(ctx, P.rockGeo(), stdMat({ roughness: 0.9 }), rs.map((p) => ({ x: p.x, y: t.heightAt(p.x, p.z) + 0.1, z: p.z, ry: rng() * 6, sx: 0.6 + rng() * 1.6, sy: 0.6 + rng() * 1.2, sz: 0.6 + rng() * 1.6, color: rng() < 0.5 ? 0x6b7a99 : 0x8294b3 })));

    // 小木屋
    const cab = P.cabinGeo({ wall: 0x8a5f42, roof: 0xffffff });
    const cabMat = stdMat({ roughness: 0.9 });
    const winMat = glowMat(0xffc070, 2.6);
    scatter(ctx, { count: 2, r0: 12, r1: 28, minDist: 20 }).forEach((p) => {
      const y = t.heightAt(p.x, p.z) - 0.1;
      const ry = Math.atan2(-p.x, -p.z);
      addMesh(ctx, cab.body, cabMat, p.x, y, p.z, ry);
      addMesh(ctx, cab.glow, winMat, p.x, y, p.z, ry, false);
    });

    // 冰湖
    const pp = scatter(ctx, { count: 1, r0: 9, r1: 14 })[0];
    if (pp) {
      const pond = new THREE.Mesh(new THREE.CircleGeometry(3.6, 32), new THREE.MeshStandardMaterial({ color: 0xbfe3f7, roughness: 0.08, metalness: 0.4 }));
      pond.rotation.x = -Math.PI / 2;
      pond.position.set(pp.x, Math.max(t.heightAt(pp.x, pp.z), BASE) + 0.06, pp.z);
      pond.receiveShadow = true;
      ctx.add(pond);
    }

    const clouds = makeClouds({ rng, count: 12, r0: 170, r1: 360, y0: 50, y1: 120, s0: 34, s1: 80, color: 0xffffff, shade: 0xd6e4f7, opacity: 0.85 });
    ctx.add(clouds);
    ctx.upd.push((dt) => clouds.userData.update(dt));
  },
};

/* =========================================================
 *  3. 湖泊 · 晨雾镜湖
 * ========================================================= */
const lake = {
  id: 'lake',
  name: '湖泊',
  sub: '晨雾镜湖',
  desc: '水天一色，睡莲与萤火未醒',
  css: 'linear-gradient(160deg,#5f9cc9 0%,#f2c4bd 55%,#ffe6c4 100%)',
  accent: '#ff9fc0',
  glyph: 'M2 9 Q6 5 10 9 T18 9 T22 9 M2 15 Q6 11 10 15 T18 15 T22 15 M12 2 L12 5 M9 3 L15 3',
  horizon: [0xffe2c0, 0xf0aeb4],
  fog: { density: 0.0048 },
  exposure: 1.0,
  bloom: { strength: 0.6, radius: 0.8, threshold: 0.86 },
  grade: { vig: 0.3, sat: 1.1, tint: 0xffffff, lift: 0x0a0604 },
  hero: 0xff8fb8,
  monster: { kind: 'lake', name: '水怪' },
  audio: { root: 146.83, scale: [0, 2, 5, 7, 9], chords: [[0, 7, 14], [-5, 2, 10], [-3, 4, 12], [5, 12, 17]], wave: 'sine', bright: 1100, wind: 0.06, windFreq: 380, pluck: 0.6 },
  particles: [{ count: 260, color: 0xf4ff9a, size: 0.55, fall: -0.12, drift: 0.45, twinkle: 1, opacity: 0.9, additive: true }],
  wall: {
    body: 0xd9d0c2, rough: 0.9,
    cap: 0x6fae9a, capH: 0.2, strip: 0xff9fc0, stripGlow: 1.5,
    post: 0xbfb6a6, lantern: 0xffc98a, lanternP: 0.34, lanternGlow: 2.4,
    slab: 0x8c8474,
    floor: 'planks', floorC: { base: '#b08a62' }, floorRough: 0.8,
  },
  build(ctx) {
    const { maze, rng } = ctx;
    const dir = [0.7, 0.17, -0.6];
    ctx.setSky(makeSky({ top: 0x4a8cc8, mid: 0xf0aeb4, bot: 0xffe2c0, sunDir: dir, sunColor: 0xffe9b8, sunSize: 1.5, glow: 1.6, cloudAmt: 0.6, cloudColor: 0xfff0e6 }));
    addLights(ctx, { dir, sun: 0xffdcb4, sunI: 2.3, hemiSky: 0xbfdcf5, hemiGround: 0x6f8f7a, hemi: 1.05 });
    const t = makeTerrain({
      half: 340, seg: 160,
      height: (x, z) => {
        const d = edgeDist(maze, x, z);
        const isl = 1 - smoothstep(5, 17, d);
        const far = smoothstep(120, 260, d);
        return BASE * isl - 1.6 * (1 - isl) + far * (ridged(x * 0.012, z * 0.012, 4, 31) * 85 + fbm(x * 0.03, z * 0.03, 3, 7) * 6);
      },
      color: (x, z, h, ny) => {
        const c = new THREE.Color(0x86b07a).lerp(new THREE.Color(0xa9cc8e), fbm(x * 0.1, z * 0.1, 3, 2));
        if (h < 0.05) c.copy(new THREE.Color(0x4f827e)).lerp(new THREE.Color(0x2f5f66), clamp(-h / 1.6, 0, 1));
        else if (h > 1.2) c.copy(new THREE.Color(0x7a94b8)).lerp(new THREE.Color(0xf2f6ff), smoothstep(34, 62, h));
        c.lerp(new THREE.Color(0x5d6b8a), smoothstep(0.6, 0.38, ny) * (h > 1.2 ? 1 : 0));
        return c;
      },
    });
    ctx.add(t.mesh);
    ctx.heightAt = t.heightAt;
    ctx.add(makeWater({ y: 0, shallow: 0x4fc0c0, deep: 0x246a94, sky: 0xffb8b0, sunDir: dir, sunColor: 0xffe9b8, opacity: 0.88, fogColor: ctx.fogColor, fogDensity: 0.003 }));

    // 岸边的树
    const treeGeo = P.roundTreeGeo({ h: 5.2, leaf: 0x8fbf7a, leaf2: 0xb4d89a, rng: mulberry32(21) });
    const tp = scatter(ctx, { count: 12, r0: 3.6, r1: 8.5, minDist: 5 });
    instanced(ctx, treeGeo, fadeable(stdMat({ roughness: 0.95 })), tp.map((p) => ({ x: p.x, y: t.heightAt(p.x, p.z) - 0.15, z: p.z, ry: rng() * 6, s: 0.75 + rng() * 0.6 })));

    // 芦苇
    const rp = scatter(ctx, { count: 260, r0: 11, r1: 26, minDist: 0.8, accept: (x, z) => t.heightAt(x, z) < 0.05 && t.heightAt(x, z) > -1.2 });
    instanced(ctx, P.reedGeo(), windSway(stdMat({ roughness: 1 }), 0.05), rp.map((p) => ({ x: p.x, y: Math.max(t.heightAt(p.x, p.z), -0.3) - 0.1, z: p.z, ry: rng() * 6, s: 0.9 + rng() * 0.8 })), { cast: false });

    // 睡莲
    const lp = scatter(ctx, { count: 90, r0: 18, r1: 80, minDist: 2.2 });
    const padMat = stdMat({ roughness: 0.6 });
    instanced(ctx, P.lotusPadGeo(), padMat, lp.map((p) => ({ x: p.x, y: 0.02, z: p.z, ry: rng() * 6, s: 0.8 + rng() * 1.0 })), { cast: false });
    instanced(ctx, P.lotusFlowerGeo(), stdMat({ roughness: 0.6, emissive: 0xff8fb8, emissiveIntensity: 0.25 }), lp.filter((_, i) => i % 4 === 0).map((p) => ({ x: p.x + 0.6, y: 0.04, z: p.z + 0.4, ry: rng() * 6, s: 1 + rng() * 0.6 })), { cast: false });

    // 木栈桥
    const px = -maze.hw * 0.45, z0 = maze.hh + 5, len = 26;
    const wood = stdMat({ color: 0x9a7654, vertexColors: false, flatShading: false, roughness: 0.85 });
    const deck = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.16, len), wood);
    deck.position.set(px, 0.62, z0 + len / 2);
    deck.castShadow = true;
    deck.receiveShadow = true;
    ctx.add(deck);
    const posts = [];
    for (let k = 0; k <= 6; k++) {
      for (const sx of [-1, 1]) posts.push({ x: px + sx * 1.1, y: -1.2, z: z0 + (k / 6) * len, s: 1 });
    }
    const pgeo = new THREE.CylinderGeometry(0.11, 0.11, 4, 6);
    pgeo.translate(0, 2, 0);
    instanced(ctx, pgeo, wood, posts);
    const lampGeo = new THREE.OctahedronGeometry(0.2, 0);
    const lamps = [0, 6].flatMap((k) => [-1, 1].map((sx) => ({ x: px + sx * 1.1, y: 3.15, z: z0 + (k / 6) * len })));
    const stickGeo = new THREE.CylinderGeometry(0.03, 0.03, 1.5, 5);
    instanced(ctx, stickGeo, wood, lamps.map((l) => ({ ...l, y: 2.2 })));
    instanced(ctx, lampGeo, glowMat(0xffc98a, 2.4), lamps, { cast: false, receive: false });

    // 晨雾
    const mist = makeClouds({ rng, count: 20, r0: 14, r1: 90, y0: 0.8, y1: 3.2, s0: 20, s1: 46, color: 0xfff1e6, shade: 0xfff1e6, opacity: 0.14, drift: 0.45, flat: 0.1, sy: 0.22 });
    ctx.add(mist);
    ctx.upd.push((dt) => mist.userData.update(dt));

    const clouds = makeClouds({ rng, count: 12, r0: 180, r1: 380, y0: 60, y1: 130, s0: 36, s1: 80, color: 0xfff6ee, shade: 0xf2c9c0, opacity: 0.8 });
    ctx.add(clouds);
    ctx.upd.push((dt) => clouds.userData.update(dt));
  },
};

/* =========================================================
 *  4. 草原 · 风吹草浪
 * ========================================================= */
const meadow = {
  id: 'meadow',
  name: '草原',
  sub: '风吹草浪',
  desc: '风从草浪那头跑来',
  css: 'linear-gradient(160deg,#3f86d6 0%,#9fd4f2 50%,#bfe89a 100%)',
  accent: '#ffd24a',
  glyph: 'M12 21 V9 M12 13 C8 13 6 10 6 6 C10 6 12 9 12 13 Z M12 17 C16 17 18 14 18 10 C14 10 12 13 12 17 Z',
  horizon: [0xfff1c2, 0x9fd4f2],
  fog: { density: 0.0045 },
  exposure: 1.0,
  bloom: { strength: 0.5, radius: 0.7, threshold: 0.88 },
  grade: { vig: 0.25, sat: 1.12, tint: 0xffffff, lift: 0x040602 },
  hero: 0xffd24a,
  monster: { kind: 'meadow', name: '花妖' },
  audio: { root: 174.61, scale: [0, 2, 4, 7, 9], chords: [[0, 7, 16], [5, 12, 21], [9, 16, 25], [7, 14, 23]], wave: 'triangle', bright: 2000, wind: 0.08, windFreq: 600, pluck: 0.8 },
  particles: [{ count: 320, color: 0xffe6f0, size: 0.5, fall: 0.35, drift: 1.3, twinkle: 0.2, opacity: 0.9, additive: false }],
  wall: {
    body: 0x4f9a4a, rough: 1,
    cap: 0x86cc62, capH: 0.22, capRough: 1,
    post: 0xb08a5c, ball: 0x86cc62, lantern: 0xfff0a0, lanternP: 0.18, lanternGlow: 2.2,
    extra: 'flowers', slab: 0x8a6a48,
    floor: 'grass', floorC: { base: '#6fbf5c', strokes: ['#8fd96a', '#5aa84a', '#a6e07a', '#4f9a45'], dots: ['#ffffff', '#ffe680', '#ffb3d0'] }, floorRough: 1,
  },
  build(ctx) {
    const { maze, rng } = ctx;
    const dir = [0.4, 0.55, -0.7];
    ctx.setSky(makeSky({ top: 0x3f86d6, mid: 0x9fd4f2, bot: 0xfff1c2, sunDir: dir, sunColor: 0xfff4d6, sunSize: 1.1, glow: 1.0, cloudAmt: 0.75, cloudColor: 0xffffff }));
    addLights(ctx, { dir, sun: 0xfff0d0, sunI: 2.8, hemiSky: 0xbfe0ff, hemiGround: 0x7fae5a, hemi: 1.05 });
    const t = makeTerrain({
      half: 340, seg: 160,
      height: (x, z) => {
        const d = edgeDist(maze, x, z);
        return BASE + smoothstep(4, 28, d) * (fbm(x * 0.022, z * 0.022, 4, 13) * 11 - 3.5) + smoothstep(90, 230, d) * fbm(x * 0.01, z * 0.01, 3, 17) * 36;
      },
      color: (x, z, h, ny) => {
        const c = new THREE.Color(0x7ecb68).lerp(new THREE.Color(0xaee070), fbm(x * 0.06, z * 0.06, 3, 3));
        c.lerp(new THREE.Color(0x8fbfa0), smoothstep(120, 300, Math.hypot(x, z)) * 0.7);
        c.lerp(new THREE.Color(0xb9a26a), smoothstep(0.7, 0.45, ny) * 0.5);
        return c;
      },
    });
    ctx.add(t.mesh);
    ctx.heightAt = t.heightAt;

    // 草
    const gp = scatter(ctx, { count: 7000, r0: 0.8, r1: 58 });
    const gcols = [0x8fd96a, 0x7ccf62, 0xa6e07a, 0x6fc05a];
    instanced(ctx, P.grassTuftGeo(), windSway(stdMat({ roughness: 1, flatShading: false, side: THREE.DoubleSide }), 0.24),
      gp.map((p) => ({ x: p.x, y: t.heightAt(p.x, p.z) - 0.03, z: p.z, ry: rng() * 6, s: 0.8 + rng() * 1.3, color: gcols[Math.floor(rng() * gcols.length)] })), { cast: false });

    // 野花
    const fp = scatter(ctx, { count: 900, r0: 1.6, r1: 48 });
    const fcols = [0xffffff, 0xffe680, 0xffb3d0, 0xd7c2ff, 0xff9a7a];
    instanced(ctx, P.flowerStemGeo(), stdMat({ flatShading: false }), fp.map((p) => ({ x: p.x, y: t.heightAt(p.x, p.z), z: p.z, s: 0.9 + rng() * 0.8 })), { cast: false });
    instanced(ctx, P.flowerHeadGeo(), stdMat({ flatShading: false, roughness: 0.6, emissive: 0xffffff, emissiveIntensity: 0.1 }),
      fp.map((p) => ({ x: p.x, y: t.heightAt(p.x, p.z), z: p.z, s: 0.9 + rng() * 0.8, color: fcols[Math.floor(rng() * fcols.length)] })), { cast: false });

    // 树
    const tp = scatter(ctx, { count: 38, r0: 8, r1: 110, minDist: 5 });
    const ta = P.roundTreeGeo({ h: 5.4, leaf: 0x5fae5a, leaf2: 0x86cf6c, rng: mulberry32(31) });
    const tb = P.roundTreeGeo({ h: 6.4, leaf: 0x6fb85a, leaf2: 0x9bd672, rng: mulberry32(41) });
    const tm = fadeable(stdMat({ roughness: 0.95 }));
    instanced(ctx, ta, tm, tp.filter((_, i) => i % 2 === 0).map((p) => ({ x: p.x, y: t.heightAt(p.x, p.z) - 0.15, z: p.z, ry: rng() * 6, s: 0.8 + rng() * 0.9 })));
    instanced(ctx, tb, tm, tp.filter((_, i) => i % 2 === 1).map((p) => ({ x: p.x, y: t.heightAt(p.x, p.z) - 0.15, z: p.z, ry: rng() * 6, s: 0.8 + rng() * 0.9 })));

    // 风车
    const wp = scatter(ctx, { count: 1, r0: 15, r1: 21 })[0];
    if (wp) {
      const wm = P.windmillGeo();
      const y = t.heightAt(wp.x, wp.z) - 0.1;
      const ry = Math.atan2(-wp.x, -wp.z);
      const mat = stdMat({ roughness: 0.85 });
      addMesh(ctx, wm.tower, mat, wp.x, y, wp.z, ry);
      const blades = addMesh(ctx, wm.blades, mat, wp.x + Math.sin(ry) * 1.25, y + 6.4, wp.z + Math.cos(ry) * 1.25, ry);
      ctx.upd.push((dt) => { blades.rotation.z += dt * 0.55; });
    }

    makeButterflies(ctx, rng, t.heightAt, 18);

    const clouds = makeClouds({ rng, count: 18, r0: 150, r1: 380, y0: 45, y1: 120, s0: 34, s1: 84, color: 0xffffff, shade: 0xdfeaf7, opacity: 0.92 });
    ctx.add(clouds);
    ctx.upd.push((dt) => clouds.userData.update(dt));
  },
};

/* =========================================================
 *  5. 都市 · 霓虹夜色
 * ========================================================= */
const city = {
  id: 'city',
  name: '都市',
  sub: '霓虹夜色',
  desc: '万家灯火，都是地上的星星',
  css: 'linear-gradient(160deg,#070b26 0%,#3a1f6e 50%,#e2607a 100%)',
  accent: '#ff5fc0',
  glyph: 'M3 21 V10 H8 V21 M10 21 V4 H16 V21 M18 21 V13 H22 V21 M12 8 H14 M12 12 H14 M12 16 H14 M5 14 H6 M5 17 H6',
  horizon: [0x3a2a6e, 0x2a1c58],
  fog: { density: 0.0085 },
  exposure: 1.2,
  bloom: { strength: 0.7, radius: 0.8, threshold: 0.84 },
  grade: { vig: 0.5, sat: 1.2, tint: 0xffffff, lift: 0x06041a },
  hero: 0xff4fb0,
  monster: { kind: 'city', name: '霓虹机偶' },
  audio: { root: 98, scale: [0, 3, 5, 7, 10], chords: [[0, 7, 15], [3, 10, 19], [-2, 5, 14], [5, 12, 22]], wave: 'sawtooth', bright: 650, wind: 0.03, windFreq: 300, pluck: 0.5 },
  particles: [
    { count: 200, color: 0xff7ad0, size: 0.85, fall: -0.2, drift: 0.3, twinkle: 0.8, opacity: 0.45, additive: true },
    { count: 160, color: 0x6fe8ff, size: 0.7, fall: -0.14, drift: 0.35, twinkle: 0.8, opacity: 0.4, additive: true },
  ],
  wall: {
    body: 0x1b2044, rough: 0.2, metal: 0.6,
    cap: 0x2a3060, capH: 0.12, strip: 0x3df5ff, stripGlow: 1.4,
    post: 0x232850, lantern: 0xff3d9a, lanternP: 0.3, lanternGlow: 2.6,
    slab: 0x101228,
    floor: 'city', floorC: { base: '#17172c', vary: 0.06, grout: 'rgba(0,0,0,0.5)', glow: '#ff4fb0' }, floorRough: 0.3, floorMetal: 0.5, floorGlow: 1.3,
  },
  build(ctx) {
    const { maze, rng } = ctx;
    const dir = [-0.45, 0.55, 0.5];
    ctx.setSky(makeSky({ top: 0x070b26, mid: 0x2a1c58, bot: 0xb8507a, sunDir: dir, sunColor: 0xcfd8ff, sunSize: 0.75, glow: 0.45, stars: 0.8, cloudAmt: 0.35, cloudColor: 0x5a3f8a }));
    addLights(ctx, { dir, sun: 0x9fb0ff, sunI: 1.4, hemiSky: 0x6a55b8, hemiGround: 0x1a1430, hemi: 1.15, fill: 0xff5fc0, fillI: 0.3 });

    const tex = cityGroundTexture();
    const SIZE = 900, TILE = 16;
    tex.map.repeat.set(SIZE / TILE, SIZE / TILE);
    tex.em.repeat.set(SIZE / TILE, SIZE / TILE);
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(SIZE, SIZE),
      new THREE.MeshStandardMaterial({ map: tex.map, emissiveMap: tex.em, emissive: 0xffffff, emissiveIntensity: 0.9, roughness: 0.4, metalness: 0.35 })
    );
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = BASE;
    ground.receiveShadow = true;
    ctx.add(ground);
    ctx.heightAt = () => BASE;

    // 楼群
    const hs = [12, 20, 30, 44, 16];
    const variants = [P.buildingGeo(8, 12, 8), P.buildingGeo(9, 20, 7), P.buildingGeo(8, 30, 9), P.buildingGeo(10, 44, 10), P.buildingGeo(7, 16, 7)];
    const lists = variants.map(() => []);
    const signs = [[], [], []];
    for (let gx = -13; gx < 13; gx++) {
      for (let gz = -13; gz < 13; gz++) {
        const cx = gx * TILE + 8, cz = gz * TILE + 8;
        const d = edgeDist(maze, cx, cz);
        if (d < 18 || rng() > (d < 40 ? 0.6 : 0.82)) continue;
        const near = smoothstep(18, 110, d);
        const want = (11 + near * 38) * (0.55 + rng() * 0.9);
        let vi = 0;
        hs.forEach((h, i) => { if (Math.abs(h - want) < Math.abs(hs[vi] - want)) vi = i; });
        const s = 0.85 + rng() * 0.3;
        const b = { x: cx + (rng() - 0.5) * 2, y: BASE, z: cz + (rng() - 0.5) * 2, ry: Math.floor(rng() * 4) * (Math.PI / 2), s, tint: 0.75 + rng() * 0.5 };
        lists[vi].push(b);
        if (d < 70 && rng() < 0.6) {
          const len = Math.hypot(cx, cz) || 1;
          const ox = (cx / len) * 4.4 * s, oz = (cz / len) * 4.4 * s;
          signs[Math.floor(rng() * 3)].push({ x: cx + ox, y: BASE + 3 + rng() * Math.min(6, hs[vi] * s - 4), z: cz + oz, ry: Math.atan2(cx, cz), sy: 0.7 + rng() * 1.2 });
        }
      }
    }
    // 远景天际线
    for (let i = 0; i < 54; i++) {
      const a = (i / 54) * Math.PI * 2 + rng() * 0.08;
      const r = 200 + rng() * 70;
      const h = 70 + rng() * 90;
      lists[3].push({ x: Math.cos(a) * r, y: BASE, z: Math.sin(a) * r, ry: rng() * 3, sx: 2.0 + rng() * 1.2, sy: h / 44, sz: 2.0 + rng() * 1.2, tint: 0.6 + rng() * 0.3 });
    }
    const winTex = P.windowTexture(mulberry32(5));
    const bmat = fadeable(new THREE.MeshStandardMaterial({ color: 0x1c1c36, roughness: 0.35, metalness: 0.5, emissive: 0xffffff, emissiveMap: winTex, emissiveIntensity: 0.85 }), 3.2);
    variants.forEach((g, i) => instanced(ctx, g, bmat, lists[i], { receive: false }));

    const signGeo = new THREE.BoxGeometry(2.2, 1.3, 0.12);
    [0xff3d9a, 0x3df5ff, 0xffb347].forEach((c, i) => instanced(ctx, signGeo, fadeable(glowMat(c, 2.4)), signs[i], { cast: false, receive: false }));

    // 探照光柱
    const beamGeo = new THREE.CylinderGeometry(1.0, 5.5, 260, 14, 1, true);
    beamGeo.translate(0, 130, 0);
    const beams = [];
    for (let i = 0; i < 4; i++) {
      const a = rng() * 6.28, r = 120 + rng() * 80;
      const m = new THREE.Mesh(beamGeo, new THREE.MeshBasicMaterial({ color: i % 2 ? 0x8f7bff : 0x6fe8ff, transparent: true, opacity: 0.06, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false }));
      m.position.set(Math.cos(a) * r, BASE, Math.sin(a) * r);
      m.userData = { ph: rng() * 6.28, sp: 0.12 + rng() * 0.15 };
      ctx.add(m);
      beams.push(m);
    }
    ctx.upd.push((dt, t) => {
      for (const b of beams) {
        b.rotation.z = Math.sin(t * b.userData.sp + b.userData.ph) * 0.35;
        b.rotation.x = Math.cos(t * b.userData.sp * 0.8 + b.userData.ph) * 0.35;
      }
    });

    const clouds = makeClouds({ rng, count: 10, r0: 170, r1: 340, y0: 60, y1: 130, s0: 34, s1: 80, color: 0x6a4f9a, shade: 0x3a2a66, opacity: 0.55 });
    ctx.add(clouds);
    ctx.upd.push((dt) => clouds.userData.update(dt));
  },
};

/* =========================================================
 *  6. 海滩 · 落日海岸
 * ========================================================= */
const beach = {
  id: 'beach',
  name: '海滩',
  sub: '落日海岸',
  desc: '潮水一遍遍擦去你的脚印',
  css: 'linear-gradient(160deg,#2f4f9e 0%,#e9806a 55%,#ffc97a 100%)',
  accent: '#ff9a6a',
  glyph: 'M12 4 m-4 0 a4 4 0 1 0 8 0 a4 4 0 1 0 -8 0 M2 16 Q6 12 10 16 T18 16 T22 16 M2 20 Q6 16 10 20 T18 20 T22 20',
  horizon: [0xffc97a, 0xe9806a],
  fog: { density: 0.0045 },
  exposure: 1.0,
  bloom: { strength: 0.65, radius: 0.8, threshold: 0.86 },
  grade: { vig: 0.3, sat: 1.15, tint: 0xffffff, lift: 0x0a0402 },
  hero: 0xff7a5c,
  monster: { kind: 'beach', name: '巨蟹' },
  audio: { root: 130.81, scale: [0, 2, 4, 7, 9], chords: [[0, 7, 16], [4, 11, 19], [5, 12, 21], [7, 14, 23]], wave: 'sine', bright: 1500, wind: 0.2, windFreq: 340, pluck: 0.6 },
  particles: [{ count: 240, color: 0xffc890, size: 0.5, fall: -0.1, drift: 0.5, twinkle: 1, opacity: 0.7, additive: true }],
  wall: {
    body: 0xead0a8, rough: 0.95,
    cap: 0xfff3df, capH: 0.2, capRough: 1,
    post: 0xd9b98c, lantern: 0xffd27a, lanternP: 0.25, lanternGlow: 2.2,
    extra: 'starfish', slab: 0xcfae82,
    floor: 'sand', floorC: { base: '#f0dcb2' }, floorRough: 1,
  },
  build(ctx) {
    const { maze, rng } = ctx;
    const shoreZ = -(maze.hh + 9);
    const sunDir = [0.0, 0.085, -1.0];
    ctx.setSky(makeSky({ top: 0x2f4f9e, mid: 0xe9806a, bot: 0xffc97a, sunDir, sunColor: 0xffb45e, sunSize: 2.3, glow: 1.9, cloudAmt: 0.65, cloudColor: 0xffc0a0 }));
    addLights(ctx, { dir: [0.12, 0.34, -1], sun: 0xffd0a0, sunI: 2.4, hemiSky: 0xffd2bd, hemiGround: 0xd9b48a, hemi: 1.2 });
    const t = makeTerrain({
      half: 340, seg: 160,
      height: (x, z) => {
        const sea = shoreZ - z;
        const d = edgeDist(maze, x, z);
        const land = sea < 0 ? smoothstep(4, 34, d) : 0;
        return BASE - clamp(sea, 0, 90) * 0.085 - smoothstep(0, 3.2, sea) * 0.28 + land * (fbm(x * 0.04, z * 0.04, 3, 5) * 4.5 - 0.3);
      },
      color: (x, z, h) => {
        const sea = shoreZ - z;
        const c = new THREE.Color(0xf7e6c0).lerp(new THREE.Color(0xeed6a6), fbm(x * 0.09, z * 0.09, 3, 4));
        c.lerp(new THREE.Color(0xb9926a), smoothstep(-1.5, 1.2, sea) * 0.85);
        c.lerp(new THREE.Color(0x86a89a), smoothstep(3, 16, sea));
        return c;
      },
    });
    ctx.add(t.mesh);
    ctx.heightAt = t.heightAt;
    ctx.add(makeWater({ y: 0, shallow: 0x58c0cc, deep: 0x2a5f9f, sky: 0xffa888, sunDir, sunColor: 0xffb45e, opacity: 0.9, shoreZ: shoreZ - 2.4, foam: 0xfff0e0, fogColor: ctx.fogColor, fogDensity: 0.0045 }));

    // 棕榈
    const palms = [P.palmGeo({ h: 6.5, rng: mulberry32(3) }), P.palmGeo({ h: 8, rng: mulberry32(8), leaf: 0x5aa64e })];
    const pp = scatter(ctx, { count: 26, r0: 6, r1: 80, minDist: 6, accept: (x, z) => z > shoreZ + 4 });
    const pm = fadeable(stdMat({ roughness: 0.9 }));
    palms.forEach((g, i) => instanced(ctx, g, pm, pp.filter((_, k) => k % 2 === i).map((p) => ({ x: p.x, y: t.heightAt(p.x, p.z) - 0.15, z: p.z, ry: rng() * 6, s: 0.8 + rng() * 0.7 }))));

    // 礁石
    const rs = scatter(ctx, { count: 34, r0: 5, r1: 70, minDist: 3, accept: (x, z) => t.heightAt(x, z) > -1.6 });
    instanced(ctx, P.rockGeo(), stdMat({ roughness: 0.9 }), rs.map((p) => ({ x: p.x, y: t.heightAt(p.x, p.z) + 0.1, z: p.z, ry: rng() * 6, sx: 0.6 + rng() * 1.8, sy: 0.6 + rng() * 1.3, sz: 0.6 + rng() * 1.8, color: rng() < 0.5 ? 0x8a7a6a : 0xa08e7a })));

    // 遮阳伞
    const par = [P.parasolGeo({ a: 0xff7a6a, b: 0xfff4e6 }), P.parasolGeo({ a: 0x4fa8d8, b: 0xfff4e6 })];
    const sp = scatter(ctx, { count: 7, r0: 5, r1: 30, minDist: 9, accept: (x, z) => z > shoreZ + 6 && edgeDist(maze, x, z) > 4 });
    par.forEach((g, i) => instanced(ctx, g, stdMat({ roughness: 0.85, side: THREE.DoubleSide }), sp.filter((_, k) => k % 2 === i).map((p) => ({ x: p.x, y: t.heightAt(p.x, p.z), z: p.z, ry: rng() * 6 }))));

    // 帆船
    const boats = [];
    const boatGeo = P.sailboatGeo();
    const boatMat = stdMat({ roughness: 0.8 });
    for (let i = 0; i < 3; i++) {
      const b = addMesh(ctx, boatGeo, boatMat, (rng() - 0.5) * 170, 0, shoreZ - 60 - rng() * 110, rng() * 6, false);
      b.scale.setScalar(1.5 + rng() * 1.2);
      b.userData = { ph: rng() * 6.28, x0: b.position.x, sp: 0.5 + rng() * 0.6 };
      boats.push(b);
    }
    ctx.upd.push((dt, tt) => {
      for (const b of boats) {
        b.position.y = Math.sin(tt * 0.8 + b.userData.ph) * 0.18;
        b.rotation.z = Math.sin(tt * 0.6 + b.userData.ph) * 0.05;
        b.position.x += b.userData.sp * dt;
        if (b.position.x > 110) b.position.x = -110;
      }
    });

    const gulls = P.makeBirds({ rng, count: 7, cx: 0, cz: shoreZ - 20, r0: 18, r1: 60, y0: 10, y1: 26, color: 0xffffff, speed: 0.22 });
    ctx.add(gulls);
    ctx.upd.push((dt, tt) => gulls.userData.update(dt, tt));

    const clouds = makeClouds({ rng, count: 14, r0: 170, r1: 380, y0: 50, y1: 130, s0: 36, s1: 86, color: 0xffd0b0, shade: 0xd98a8a, opacity: 0.85 });
    ctx.add(clouds);
    ctx.upd.push((dt) => clouds.userData.update(dt));
  },
};

/* =========================================================
 *  7. 空中浮岛 · 云海之上
 * ========================================================= */
const floating = {
  id: 'floating',
  name: '空中浮岛',
  sub: '云海之上',
  desc: '世界在这里学会了漂浮',
  css: 'linear-gradient(160deg,#2a6bd0 0%,#86c6f7 55%,#f4fbff 100%)',
  accent: '#ffd36a',
  glyph: 'M4 10 H20 L14 17 L12 21 L10 17 Z M9 10 V6 M9 6 L6.5 7.5 M9 6 L11.5 7.5 M15 10 V4 M15 4 L12.5 5.5 M15 4 L17.5 5.5',
  horizon: [0xeaf7ff, 0x86c6f7],
  fog: { density: 0.003 },
  exposure: 0.92,
  bloom: { strength: 0.5, radius: 0.75, threshold: 0.9 },
  grade: { vig: 0.25, sat: 1.1, tint: 0xffffff, lift: 0x02050a },
  hero: 0x6fc8ff,
  monster: { kind: 'floating', name: '云怪' },
  audio: { root: 164.81, scale: [0, 2, 4, 7, 9], chords: [[0, 7, 16], [-3, 4, 12], [5, 12, 19], [-5, 2, 11]], wave: 'sine', bright: 1800, wind: 0.1, windFreq: 480, pluck: 0.7 },
  particles: [{ count: 300, color: 0xffffff, size: 0.6, fall: -0.25, drift: 0.8, twinkle: 0.3, opacity: 0.7, additive: true }],
  wall: {
    body: 0xe6dfd2, rough: 0.5,
    cap: 0xffffff, capH: 0.16, strip: 0xffd36a, stripGlow: 1.9,
    post: 0xe9e2d6, lantern: 0xfff2b0, lanternP: 0.2, lanternGlow: 2.2,
    extra: 'diamond', slab: 0xcdb89a,
    floor: 'marble', floorC: { base: '#f4f0ea', vary: 0.05, grout: 'rgba(160,150,130,0.35)', glow: '#ffcf70' }, floorRough: 0.4, floorGlow: 0.9,
  },
  build(ctx) {
    const { maze, rng } = ctx;
    const dir = [-0.5, 0.6, -0.6];
    ctx.setSky(makeSky({ top: 0x2a6bd0, mid: 0x86c6f7, bot: 0xeaf7ff, sunDir: dir, sunColor: 0xfff6dc, sunSize: 1.2, glow: 1.0, cloudAmt: 0.55, cloudColor: 0xffffff }));
    addLights(ctx, { dir, sun: 0xfff2d8, sunI: 2.9, hemiSky: 0xcfe8ff, hemiGround: 0x9fb8d8, hemi: 1.15 });
    const R = Math.hypot(maze.hw, maze.hh) + 15;
    const topH = (x, z) => {
      const r = Math.hypot(x, z);
      return r <= R ? BASE + smoothstep(R - 9, R - 2, r) * (fbm(x * 0.12, z * 0.12, 3, 4) * 1.6 - 0.5) : BASE - (r - R) * 7.5;
    };
    const geo = new THREE.RingGeometry(0.01, R + 1.3, 120, 32);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) pos.setY(i, topH(pos.getX(i), pos.getZ(i)));
    geo.computeVertexNormals();
    const nrm = geo.attributes.normal;
    const cols = new Float32Array(pos.count * 3);
    const c = new THREE.Color();
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), z = pos.getZ(i), r = Math.hypot(x, z);
      c.copy(new THREE.Color(0x8fd46e)).lerp(new THREE.Color(0xb4e07a), fbm(x * 0.07, z * 0.07, 3, 6));
      c.lerp(new THREE.Color(0xcdb89a), Math.max(smoothstep(R - 1.2, R + 0.3, r), smoothstep(0.75, 0.4, nrm.getY(i))));
      c.lerp(new THREE.Color(0x8f7a66), smoothstep(R + 0.2, R + 1.3, r) * 0.6);
      cols[i * 3] = c.r; cols[i * 3 + 1] = c.g; cols[i * 3 + 2] = c.b;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(cols, 3));
    const top = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 }));
    top.receiveShadow = true;
    ctx.add(top);
    ctx.heightAt = (x, z) => (Math.hypot(x, z) <= R ? topH(x, z) : -999);

    // 岛底岩体
    const H = R * 1.1;
    const cone = new THREE.ConeGeometry(R * 1.0, H, 56, 8).toNonIndexed();
    tf(cone, { r: [Math.PI, 0, 0] });
    const cp = cone.attributes.position;
    for (let i = 0; i < cp.count; i++) {
      const x = cp.getX(i), y = cp.getY(i), z = cp.getZ(i);
      if (y > H / 2 - 0.05) continue;
      const n = noise2(x * 0.15 + 3.1, z * 0.15 - 7.7, 12);
      const k = 0.78 + n * 0.5;
      cp.setXYZ(i, x * k, y + (n - 0.5) * H * 0.16, z * k);
    }
    cone.computeVertexNormals();
    const cc = new Float32Array(cp.count * 3);
    for (let i = 0; i < cp.count; i++) {
      const t = clamp((H / 2 - cp.getY(i)) / H, 0, 1);
      c.copy(new THREE.Color(0xc9b294)).lerp(new THREE.Color(0x6f5d52), t);
      cc[i * 3] = c.r; cc[i * 3 + 1] = c.g; cc[i * 3 + 2] = c.b;
    }
    cone.setAttribute('color', new THREE.BufferAttribute(cc, 3));
    const under = new THREE.Mesh(cone, stdMat({ roughness: 1 }));
    under.position.y = BASE - 0.7 - H / 2;
    ctx.add(under);

    // 云海
    ctx.add(makeCloudSea({ y: -48, top: 0xffffff, shadow: 0xb9d3f2, fogColor: ctx.fogColor, fogDensity: 0.003 }));

    // 草与花
    const gp = scatter(ctx, { count: 3800, r0: 0.8, r1: R, accept: (x, z) => Math.hypot(x, z) < R - 2.5 });
    const gcols = [0x9be07a, 0x86d46a, 0xb4e884, 0x7cc862];
    instanced(ctx, P.grassTuftGeo(), windSway(stdMat({ roughness: 1, flatShading: false, side: THREE.DoubleSide }), 0.24),
      gp.map((p) => ({ x: p.x, y: topH(p.x, p.z) - 0.03, z: p.z, ry: rng() * 6, s: 0.8 + rng() * 1.3, color: gcols[Math.floor(rng() * gcols.length)] })), { cast: false });
    const fp = scatter(ctx, { count: 520, r0: 1.6, r1: R, accept: (x, z) => Math.hypot(x, z) < R - 3 });
    const fcols = [0xffffff, 0xffe680, 0xffb3d0, 0xd7c2ff];
    instanced(ctx, P.flowerStemGeo(), stdMat({ flatShading: false }), fp.map((p) => ({ x: p.x, y: topH(p.x, p.z), z: p.z, s: 0.9 + rng() * 0.8 })), { cast: false });
    instanced(ctx, P.flowerHeadGeo(), stdMat({ flatShading: false, roughness: 0.6, emissive: 0xffffff, emissiveIntensity: 0.1 }),
      fp.map((p) => ({ x: p.x, y: topH(p.x, p.z), z: p.z, s: 0.9 + rng() * 0.8, color: fcols[Math.floor(rng() * fcols.length)] })), { cast: false });

    // 树
    const treeA = P.roundTreeGeo({ h: 5.4, leaf: 0x6fbf5a, leaf2: 0x9ad872, rng: mulberry32(51) });
    const treeB = P.pineGeo({ h: 7, tint: 0x3f8f6a });
    const tm = fadeable(stdMat({ roughness: 0.95 }));
    const tlA = [], tlB = [];
    scatter(ctx, { count: 24, r0: 6, r1: R, minDist: 4.5, accept: (x, z) => Math.hypot(x, z) < R - 5 }).forEach((p, i) => {
      (i % 3 === 0 ? tlB : tlA).push({ x: p.x, y: topH(p.x, p.z) - 0.15, z: p.z, ry: rng() * 6, s: 0.8 + rng() * 0.8 });
    });

    instanced(ctx, treeA, tm, tlA);
    instanced(ctx, treeB, tm, tlB);

    // 周围的小浮岛 + 瀑布
    const islets = [];
    const itm = stdMat({ roughness: 1 });
    const n = 9;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + rng() * 0.5;
      const dist = R + 34 + rng() * 105;
      const r = 5 + rng() * 8;
      const y = -16 + rng() * 40;
      const x = Math.cos(a) * dist, z = Math.sin(a) * dist;
      addMesh(ctx, P.isletGeo(r, { seed: i + 1 }), itm, x, y, z, rng() * 6, false);
      for (let k = 0; k < 3; k++) {
        const ta = rng() * 6.28, tr = rng() * r * 0.55;
        const tx = x + Math.cos(ta) * tr, tz = z + Math.sin(ta) * tr;
        const ty = y + 0.22 * r * Math.sqrt(Math.max(0, 1 - (tr / r) ** 2));
        (k === 0 ? tlB : tlA).push({ x: tx, y: ty - 0.2, z: tz, ry: rng() * 6, s: 0.7 + rng() * 0.6 });
      }
      if (i % 2 === 0) {
        const fall = P.makeWaterfall(1.2 + r * 0.12, y + 50);
        fall.position.set(x + Math.cos(a) * (r * 0.96), y - (y + 50) / 2 + 0.3, z + Math.sin(a) * (r * 0.96));
        fall.rotation.y = Math.atan2(Math.cos(a), Math.sin(a));
        ctx.add(fall);
      }
      islets.push({ x, y, z, r, ph: rng() * 6.28 });
    }
    // 主岛瀑布
    {
      const a = -Math.PI * 0.62;
      const fall = P.makeWaterfall(2.4, 50);
      fall.position.set(Math.cos(a) * (R + 0.9), BASE - 24.6, Math.sin(a) * (R + 0.9));
      fall.rotation.y = Math.atan2(Math.cos(a), Math.sin(a));
      ctx.add(fall);
    }
    void islets;

    const rainbow = makeRainbow({ radius: 240, tube: 3.0, opacity: 0.3 });
    rainbow.position.set(-150, -70, -300);
    rainbow.rotation.y = 0.45;
    ctx.add(rainbow);

    const birds = P.makeBirds({ rng, count: 6, cx: 0, cz: 0, r0: R + 10, r1: R + 60, y0: 16, y1: 40, color: 0xffffff, speed: 0.14 });
    ctx.add(birds);
    ctx.upd.push((dt, tt) => birds.userData.update(dt, tt));

    const clouds = makeClouds({ rng, count: 26, r0: 150, r1: 460, y0: -30, y1: 110, s0: 40, s1: 100, color: 0xffffff, shade: 0xd5e6fa, opacity: 0.9 });
    ctx.add(clouds);
    ctx.upd.push((dt) => clouds.userData.update(dt));
  },
};

/* =========================================================
 *  8. 教室 · 五中校园与午后自习
 * ========================================================= */
function campusGroundTexture(span, hw, hd) {
  const S = 2048;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d');
  const px = (x) => ((x + span / 2) / span) * S;
  const pz = (z) => ((z + span / 2) / span) * S;
  const sc = (v) => (v / span) * S;

  // 草坪基底 + 自然深浅斑驳
  g.fillStyle = '#6da35f';
  g.fillRect(0, 0, S, S);
  const rng = mulberry32(2026);
  for (let i = 0; i < 240; i++) {
    const x = rng() * S, y = rng() * S, r = 30 + rng() * 110;
    const gr = g.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, rng() < 0.5 ? 'rgba(154,196,112,0.18)' : 'rgba(68,112,62,0.16)');
    gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr;
    g.fillRect(x - r, y - r, r * 2, r * 2);
  }

  const fillRectW = (x0, z0, w, d, col) => {
    g.fillStyle = col;
    g.fillRect(px(x0), pz(z0), sc(w), sc(d));
  };
  const strokeRectW = (x0, z0, w, d, col, lw = 2) => {
    g.strokeStyle = col;
    g.lineWidth = lw;
    g.strokeRect(px(x0), pz(z0), sc(w), sc(d));
  };

  // 校门外柏油马路与斑马线（+Z 侧）
  const gateZ = hd + 35;
  fillRectW(-span / 2, gateZ + 1.4, span, 11.5, '#4c5257');
  fillRectW(-span / 2, gateZ + 0.2, span, 1.4, '#cfc7b6');
  fillRectW(-span / 2, gateZ + 12.7, span, 1.3, '#cfc7b6');
  g.strokeStyle = 'rgba(248,238,210,0.65)';
  g.lineWidth = 3;
  g.setLineDash([18, 16]);
  g.beginPath();
  g.moveTo(0, pz(gateZ + 7.1));
  g.lineTo(S, pz(gateZ + 7.1));
  g.stroke();
  g.setLineDash([]);
  // 校门口斑马线
  for (let i = -4; i <= 4; i++) {
    fillRectW(i * 1.35 - 0.42, gateZ + 2.4, 0.84, 3.6, 'rgba(245,242,232,0.72)');
  }

  // 校园主广场与环形步道
  const pad = 8.5;
  fillRectW(-hw - pad, -hd - pad, (hw + pad) * 2, (hd + pad) * 2, '#d6ccb8');
  // 前主轴升旗广场大道
  fillRectW(-13.5, hd + pad - 0.5, 27, gateZ - (hd + pad) + 1.2, '#dcd2be');
  strokeRectW(-12.2, hd + pad + 1.2, 24.4, gateZ - (hd + pad) - 2.6, 'rgba(155,112,86,0.45)', 3);
  // 东西北连接步道
  fillRectW(hw + pad - 0.5, -9, 10, 18, '#d4cab6');
  fillRectW(-hw - pad - 11, -18, 11.5, 38, '#d4cab6');
  fillRectW(-14, -hd - pad - 10, 28, 10.5, '#d4cab6');

  // 广场地砖暗纹
  g.strokeStyle = 'rgba(120,105,86,0.16)';
  g.lineWidth = 1.2;
  const tileStep = sc(2.5);
  for (let u = px(-hw - pad); u <= px(hw + pad); u += tileStep) {
    g.beginPath(); g.moveTo(u, pz(-hd - pad)); g.lineTo(u, pz(gateZ)); g.stroke();
  }
  for (let v = pz(-hd - pad); v <= pz(gateZ); v += tileStep) {
    g.beginPath(); g.moveTo(px(-hw - pad), v); g.lineTo(px(hw + pad), v); g.stroke();
  }

  // 东侧（+X）：标准塑胶跑道 + 绿茵足球场
  const tx = hw + 35, tz = -1;
  const straight = 24, rOut = 18.2, rIn = 11.6;
  const drawStadium = (r, fill, stroke, lw = 2) => {
    g.beginPath();
    g.arc(px(tx), pz(tz - straight / 2), sc(r), Math.PI, 0, false);
    g.arc(px(tx), pz(tz + straight / 2), sc(r), 0, Math.PI, false);
    g.closePath();
    if (fill) { g.fillStyle = fill; g.fill(); }
    if (stroke) { g.strokeStyle = stroke; g.lineWidth = lw; g.stroke(); }
  };
  drawStadium(rOut + 1.4, '#cfc7b6', null);
  drawStadium(rOut, '#c45b47', 'rgba(255,248,240,0.85)', 2.4);
  for (let lane = 1; lane <= 4; lane++) {
    drawStadium(rIn + (rOut - rIn) * (lane / 5), null, 'rgba(255,248,240,0.52)', 1.5);
  }
  drawStadium(rIn, '#5da359', 'rgba(255,255,255,0.85)', 2.4);

  // 足球场深浅草皮条纹与白线
  const fw = rIn * 1.52, fd = straight + rIn * 1.05;
  g.save();
  g.beginPath();
  g.rect(px(tx - fw / 2), pz(tz - fd / 2), sc(fw), sc(fd));
  g.clip();
  for (let k = 0; k < 10; k++) {
    fillRectW(tx - fw / 2, tz - fd / 2 + (k * fd) / 10, fw, fd / 10, k % 2 ? '#67ad61' : '#589b54');
  }
  g.restore();
  strokeRectW(tx - fw / 2, tz - fd / 2, fw, fd, 'rgba(255,255,255,0.86)', 2.2);
  g.strokeStyle = 'rgba(255,255,255,0.86)';
  g.lineWidth = 2.2;
  g.beginPath();
  g.moveTo(px(tx - fw / 2), pz(tz));
  g.lineTo(px(tx + fw / 2), pz(tz));
  g.stroke();
  g.beginPath();
  g.arc(px(tx), pz(tz), sc(3.4), 0, Math.PI * 2);
  g.stroke();
  strokeRectW(tx - fw * 0.28, tz - fd / 2, fw * 0.56, 3.8, 'rgba(255,255,255,0.82)', 2);
  strokeRectW(tx - fw * 0.28, tz + fd / 2 - 3.8, fw * 0.56, 3.8, 'rgba(255,255,255,0.82)', 2);

  // 西南侧（-X, +Z）：双片室外篮球场
  const bx = -(hw + 27), bz = 13.5;
  fillRectW(bx - 16.5, bz - 11.5, 33, 23, '#cfc7b6');
  for (const dx of [-8, 8]) {
    const cx = bx + dx;
    fillRectW(cx - 6.8, bz - 10.2, 13.6, 20.4, '#4e7e73');
    strokeRectW(cx - 6.2, bz - 9.4, 12.4, 18.8, 'rgba(255,255,255,0.85)', 2);
    fillRectW(cx - 2.1, bz - 9.4, 4.2, 4.4, '#bd624d');
    fillRectW(cx - 2.1, bz + 5.0, 4.2, 4.4, '#bd624d');
    strokeRectW(cx - 2.1, bz - 9.4, 4.2, 4.4, 'rgba(255,255,255,0.85)', 1.8);
    strokeRectW(cx - 2.1, bz + 5.0, 4.2, 4.4, 'rgba(255,255,255,0.85)', 1.8);
    g.beginPath();
    g.moveTo(px(cx - 6.2), pz(bz));
    g.lineTo(px(cx + 6.2), pz(bz));
    g.stroke();
    g.beginPath();
    g.arc(px(cx), pz(bz), sc(1.7), 0, Math.PI * 2);
    g.stroke();
  }

  // 西北侧实验楼与北侧图书楼散水铺装
  fillRectW(-(hw + 27) - 11, -24, 22, 14, '#cfc7b6');
  fillRectW(-17, -(hd + 24) - 6.5, 34, 13, '#cfc7b6');

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

function buildCampusWingBuilding(group, { x, y, z, w, d, floors = 3, ry = 0, rng }) {
  const b = new THREE.Group();
  b.position.set(x, y, z);
  b.rotation.y = ry;
  const fh = 3.2, H = floors * fh;
  const cream = new THREE.MeshStandardMaterial({ color: 0xECE2CE, roughness: 0.9 });
  const brick = new THREE.MeshStandardMaterial({ color: 0xB3624C, roughness: 0.86 });
  const trim = new THREE.MeshStandardMaterial({ color: 0xF5EFE2, roughness: 0.78 });
  const roof = new THREE.MeshStandardMaterial({ color: 0x994F3F, roughness: 0.8 });
  const winWarm = new THREE.MeshStandardMaterial({ color: 0xffdf9e, roughness: 0.3, emissive: 0xffc66d, emissiveIntensity: 0.95 });
  const winCool = new THREE.MeshStandardMaterial({ color: 0x7fa6ad, roughness: 0.25, metalness: 0.2, emissive: 0x416066, emissiveIntensity: 0.25 });

  const mk = (geo, mat, px, py, pz, cast = true) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(px, py, pz);
    m.castShadow = cast;
    m.receiveShadow = true;
    b.add(m);
    return m;
  };
  mk(new THREE.BoxGeometry(w + 0.3, 1.25, d + 0.3), brick, 0, 0.62, 0);
  mk(new THREE.BoxGeometry(w, H - 1.15, d), cream, 0, 1.2 + (H - 1.15) / 2, 0);
  for (let f = 1; f <= floors; f++) {
    mk(new THREE.BoxGeometry(w + 0.4, 0.2, d + 0.4), trim, 0, f * fh, 0);
  }
  mk(new THREE.BoxGeometry(w + 0.9, 0.7, d + 0.9), roof, 0, H + 0.45, 0);
  mk(new THREE.BoxGeometry(Math.max(2, w - 2.2), 0.55, Math.max(2, d - 2.2)), roof, 0, H + 0.98, 0);

  const cols = Math.max(3, Math.floor((w - 2.4) / 3.6));
  const step = (w - 3.2) / Math.max(1, cols - 1);
  for (let i = 0; i < cols; i++) {
    const wx = -(w - 3.2) / 2 + i * step;
    for (let f = 0; f < floors; f++) {
      const wy = f * fh + 1.85;
      for (const sz of [-1, 1]) {
        const mat = rng() < 0.42 ? winWarm : winCool;
        mk(new THREE.BoxGeometry(2.0, 1.4, 0.14), mat, wx, wy, sz * (d / 2 + 0.03), false);
      }
    }
  }
  group.add(b);
}

const classroom = {
  id: 'classroom',
  name: '五中',
  sub: '守卫MP3',
  desc: '在课桌与粉笔灰之间寻找星光',
  css: 'linear-gradient(160deg,#769c9a 0%,#e6d7b4 55%,#d6a875 100%)',
  accent: '#ffd28a',
  glyph: 'M3 5 Q7 3 12 6 V20 Q7 17 3 19 Z M21 5 Q17 3 12 6 V20 Q17 17 21 19 Z M12 6 V20',
  horizon: [0xf2dfb8, 0x9abcc4],
  fog: { density: 0.0016 },
  exposure: 1.02,
  bloom: { strength: 0.38, radius: 0.65, threshold: 0.9 },
  grade: { vig: 0.24, sat: 1.05, tint: 0xfff8eb, lift: 0x080604 },
  hero: 0xffc96a,
  monster: { kind: 'city', name: '巡查机器人' },
  audio: { root: 196.0, scale: [0, 2, 4, 7, 9], chords: [[0, 7, 16], [5, 12, 21], [9, 16, 25], [7, 14, 23]], wave: 'triangle', bright: 1600, wind: 0.025, windFreq: 520, pluck: 0.55 },
  particles: [{ count: 180, color: 0xffe2ae, size: 0.38, fall: 0.025, drift: 0.12, twinkle: 0.5, opacity: 0.36, additive: true }],
  wall: {
    body: 0xd8cfb7, rough: 0.88,
    cap: 0x789488, capH: 0.16, capRough: 0.62,
    strip: 0xffd68a, stripGlow: 0.55,
    post: 0x8b6f54, ball: 0xc5a36a, postRough: 0.65,
    slab: 0x6f6657,
    floor: 'planks', floorC: { base: '#b88b62' }, floorRough: 0.7,
  },
  build(ctx) {
    const { maze, seed, rng } = ctx;
    const dir = [-0.72, 0.56, 0.4];
    ctx.setSky(makeSky({ top: 0x5c8fb2, mid: 0xc8d9d5, bot: 0xf4dfb6, sunDir: dir, sunColor: 0xffe0a8, sunSize: 1.05, glow: 1.15, cloudAmt: 0.42, cloudColor: 0xfff6e8 }));
    addLights(ctx, { dir, sun: 0xffdfb0, sunI: 2.4, hemiSky: 0xe4eee7, hemiGround: 0x857860, hemi: 1.18, fill: 0.3 });

    const roomW = maze.hw * 2 + 12;
    const roomD = maze.hh * 2 + 12;
    const hw = roomW / 2;
    const hd = roomD / 2;
    const groundY = BASE - 0.35;

    // 1. 远山环抱地形（校园内部保持平整，外围渐起青山丘陵）
    const t = makeTerrain({
      half: 360,
      seg: 140,
      height: (x, z) => {
        const dx = Math.max(0, Math.abs(x) - (hw + 66));
        const dz = Math.max(0, Math.abs(z) - (hd + 54));
        const d = Math.hypot(dx, dz);
        return groundY - 0.04 + smoothstep(2, 55, d) * (fbm(x * 0.018, z * 0.018, 4, 19) * 16 + 2) + smoothstep(55, 190, d) * fbm(x * 0.009, z * 0.009, 3, 29) * 42;
      },
      color: (x, z, h, ny) => {
        const c = new THREE.Color(0x6fa45e).lerp(new THREE.Color(0x9ac06e), fbm(x * 0.05, z * 0.05, 3, 7));
        c.lerp(new THREE.Color(0xb89e6c), smoothstep(0.75, 0.46, ny) * 0.45);
        c.lerp(new THREE.Color(0x88a99e), smoothstep(130, 320, Math.hypot(x, z)) * 0.68);
        return c;
      },
    });
    ctx.add(t.mesh);
    ctx.heightAt = t.heightAt;

    // 2. 校园平面铺装（广场、林荫道、塑胶跑道足球场、双篮球场、校外街道）
    const span = Math.max(roomW, roomD) + 156;
    const campusPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(span, span),
      new THREE.MeshStandardMaterial({ map: campusGroundTexture(span, hw, hd), roughness: 0.92, metalness: 0.02 })
    );
    campusPlane.rotation.x = -Math.PI / 2;
    campusPlane.position.y = groundY;
    campusPlane.receiveShadow = true;
    ctx.add(campusPlane);

    // 3. 立体校园建筑与设施（升旗台、校门围墙、侧翼教学楼、球门看台、篮球架、路灯）
    const campusProps = new THREE.Group();
    ctx.add(campusProps);
    const whiteMat = new THREE.MeshStandardMaterial({ color: 0xf4efe4, roughness: 0.72 });
    const brickMat = new THREE.MeshStandardMaterial({ color: 0xb3624c, roughness: 0.85 });
    const metalMat = new THREE.MeshStandardMaterial({ color: 0xcbd3d6, roughness: 0.3, metalness: 0.75 });
    const darkMetal = new THREE.MeshStandardMaterial({ color: 0x3f4c52, roughness: 0.5, metalness: 0.5 });

    // 升旗台 + 飘扬红旗（+Z 广场中轴）
    const flagZ = hd + 15;
    for (let s = 0; s < 2; s++) {
      const p = new THREE.Mesh(new THREE.BoxGeometry(5.6 - s * 1.3, 0.24, 4.2 - s * 1.0), whiteMat);
      p.position.set(0, groundY + 0.12 + s * 0.24, flagZ);
      p.castShadow = p.receiveShadow = true;
      campusProps.add(p);
    }
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.11, 13.5, 10), metalMat);
    pole.position.set(0, groundY + 0.48 + 6.75, flagZ);
    pole.castShadow = true;
    campusProps.add(pole);
    const flagGeo = new THREE.PlaneGeometry(2.5, 1.6, 10, 4);
    const flagBase = flagGeo.attributes.position.array.slice();
    const flagMesh = new THREE.Mesh(flagGeo, new THREE.MeshStandardMaterial({ color: 0xd93b32, roughness: 0.65, side: THREE.DoubleSide }));
    flagMesh.position.set(1.3, groundY + 12.9, flagZ);
    flagMesh.castShadow = true;
    campusProps.add(flagMesh);
    ctx.upd.push((_, tt) => {
      const arr = flagGeo.attributes.position.array;
      for (let i = 0; i < arr.length; i += 3) {
        const u = (flagBase[i] + 1.25) / 2.5;
        arr[i + 2] = Math.sin(tt * 3.6 - u * 4.5) * 0.22 * u;
      }
      flagGeo.attributes.position.needsUpdate = true;
      flagGeo.computeVertexNormals();
    });

    // 校门与前排校园围墙（+Z）
    const gateZ = hd + 35;
    for (const sx of [-1, 1]) {
      const p1 = new THREE.Mesh(new THREE.BoxGeometry(1.5, 4.2, 1.5), brickMat);
      p1.position.set(sx * 6.8, groundY + 2.1, gateZ);
      const cap = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.3, 1.8), whiteMat);
      cap.position.set(sx * 6.8, groundY + 4.35, gateZ);
      p1.castShadow = cap.castShadow = true;
      campusProps.add(p1, cap);

      const wallLen = 38;
      const wx = sx * (7.6 + wallLen / 2 + 4.2);
      const low = new THREE.Mesh(new THREE.BoxGeometry(wallLen, 0.85, 0.45), brickMat);
      low.position.set(wx, groundY + 0.42, gateZ);
      const rail = new THREE.Mesh(new THREE.BoxGeometry(wallLen, 1.05, 0.12), darkMetal);
      rail.position.set(wx, groundY + 1.38, gateZ);
      campusProps.add(low, rail);
    }
    const gateBeam = new THREE.Mesh(new THREE.BoxGeometry(15.6, 0.65, 1.1), whiteMat);
    gateBeam.position.set(0, groundY + 4.2, gateZ);
    gateBeam.castShadow = true;
    campusProps.add(gateBeam);

    // 足球门与操场看台（+X 侧）
    const tx = hw + 35, tz = -1, fd = 24 + 11.6 * 1.05;
    for (const sz of [-1, 1]) {
      const gz = tz + sz * (fd / 2);
      const bar = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.12, 0.12), whiteMat);
      bar.position.set(tx, groundY + 1.85, gz);
      for (const sx of [-1, 1]) {
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 1.85, 8), whiteMat);
        post.position.set(tx + sx * 2.05, groundY + 0.92, gz);
        campusProps.add(post);
      }
      campusProps.add(bar);
    }
    // 操场看台
    for (let st = 0; st < 4; st++) {
      const stepM = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.45 * (st + 1), 22), whiteMat);
      stepM.position.set(tx + 21.2 + st * 1.05, groundY + 0.225 * (st + 1), tz);
      stepM.castShadow = stepM.receiveShadow = true;
      campusProps.add(stepM);
    }
    const canopy = new THREE.Mesh(new THREE.BoxGeometry(5.6, 0.22, 23.2), brickMat);
    canopy.position.set(tx + 22.8, groundY + 4.3, tz);
    canopy.castShadow = true;
    campusProps.add(canopy);

    // 篮球架（-X, +Z 双球场 4 副球架）
    const bx = -(hw + 27), bz = 13.5;
    for (const dx of [-8, 8]) {
      for (const sz of [-1, 1]) {
        const hz = bz + sz * 9.5;
        const poleB = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 3.05, 8), darkMetal);
        poleB.position.set(bx + dx, groundY + 1.52, hz);
        const board = new THREE.Mesh(new THREE.BoxGeometry(1.55, 1.0, 0.08), whiteMat);
        board.position.set(bx + dx, groundY + 2.85, hz - sz * 0.45);
        const rim = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.03, 6, 16), brickMat);
        rim.rotation.x = Math.PI / 2;
        rim.position.set(bx + dx, groundY + 2.55, hz - sz * 0.72);
        campusProps.add(poleB, board, rim);
      }
    }

    // 侧翼实验楼（西北）与图书行政楼（北侧）
    buildCampusWingBuilding(campusProps, { x: -(hw + 27), y: groundY, z: -17, w: 19, d: 9.5, floors: 3, ry: Math.PI / 2, rng });
    buildCampusWingBuilding(campusProps, { x: -2, y: groundY, z: -(hd + 24), w: 30, d: 9.8, floors: 2, ry: 0, rng });

    // 主道校园庭院路灯
    const lampGlow = glowMat(0xffe0a3, 1.8);
    for (const sx of [-1, 1]) {
      for (let z = hd + 10; z <= gateZ - 4; z += 8.5) {
        const lp = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.07, 3.3, 7), darkMetal);
        lp.position.set(sx * 13.2, groundY + 1.65, z);
        const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.24, 10, 8), lampGlow);
        bulb.position.set(sx * 13.2, groundY + 3.4, z);
        campusProps.add(lp, bulb);
      }
    }

    // 4. 校园树木（深绿香樟 + 金秋银杏 + 翠柏）与草丛
    const camphorGeo = P.roundTreeGeo({ h: 5.8, leaf: 0x4f8c54, leaf2: 0x74ad65, rng: mulberry32(31) });
    const ginkgoGeo = P.roundTreeGeo({ h: 5.6, leaf: 0xd9a243, leaf2: 0xefc468, rng: mulberry32(47) });
    const pineGeo = P.pineGeo({ h: 6.8, tint: 0x3b6e52 });
    const treeMat = fadeable(stdMat({ roughness: 0.92 }), 4.2);

    const camphors = [], ginkgos = [], pines = [];
    // 主大道两侧银杏与香樟行道树
    for (const sx of [-1, 1]) {
      for (let z = hd + 11; z <= gateZ - 3; z += 7.2) {
        ginkgos.push({ x: sx * 15.2, y: groundY - 0.1, z, ry: rng() * 6, s: 0.92 + rng() * 0.25 });
      }
    }
    // 教学楼四周广场外缘点缀树阵
    for (let z = -hd - 4; z <= hd + 4; z += 9.5) {
      camphors.push({ x: hw + 11.2, y: groundY - 0.1, z, ry: rng() * 6, s: 0.9 + rng() * 0.3 });
      if (Math.abs(z - 13.5) > 13 && Math.abs(z + 17) > 11) {
        camphors.push({ x: -hw - 11.5, y: groundY - 0.1, z, ry: rng() * 6, s: 0.9 + rng() * 0.3 });
      }
    }
    // 排除建筑、跑道、球场与主大道的外围自然林木
    const inForbidden = (x, z) => {
      if (Math.abs(x) < hw + 10.5 && Math.abs(z) < hd + 10.5) return true;   // 主教学楼及内广场
      if (Math.abs(x) < 17.5 && z > hd + 8 && z < gateZ + 15.5) return true; // 升旗大道
      if (z > gateZ - 2 && z < gateZ + 15.5) return true;                    // 校外马路
      if (x > hw + 8 && x < hw + 63 && z > -35.5 && z < 33.5) return true;   // 东侧步道、操场跑道与看台
      if (x > -(hw + 45) && x < -(hw + 8) && z > -31 && z < 27) return true; // 西侧步道、篮球场与实验楼
      if (Math.abs(x) < 22 && z > -(hd + 34) && z < -(hd + 8)) return true;  // 北侧连接步道与图书楼
      return false;
    };
    const outerTrees = scatter(ctx, { count: 72, r0: 14, r1: 145, minDist: 6.5, accept: (x, z) => !inForbidden(x, z) });
    outerTrees.forEach((p, i) => {
      const item = { x: p.x, y: t.heightAt(p.x, p.z) - 0.12, z: p.z, ry: rng() * 6, s: 0.85 + rng() * 0.75 };
      if (i % 5 === 0) ginkgos.push(item);
      else if (i % 4 === 1) pines.push(item);
      else camphors.push(item);
    });
    instanced(ctx, camphorGeo, treeMat, camphors);
    instanced(ctx, ginkgoGeo, treeMat, ginkgos);
    instanced(ctx, pineGeo, treeMat, pines);

    // 外围草坪与山坡风吹草丛
    const gp = scatter(ctx, { count: 2800, r0: 12, r1: 95, accept: (x, z) => !inForbidden(x, z) });
    const gcols = [0x82bf62, 0x6fae56, 0x9ad070, 0xc8b260];
    instanced(ctx, P.grassTuftGeo(), windSway(stdMat({ roughness: 1, flatShading: false, side: THREE.DoubleSide }), 0.2),
      gp.map((p) => ({ x: p.x, y: Math.max(groundY, t.heightAt(p.x, p.z)) - 0.03, z: p.z, ry: rng() * 6, s: 0.75 + rng() * 1.15, color: gcols[Math.floor(rng() * gcols.length)] })), { cast: false });

    // 5. 飞鸟与午后流云
    const birds = P.makeBirds({ rng, count: 7, cx: 0, cz: 0, r0: hw + 16, r1: hw + 72, y0: 18, y1: 36, color: 0xfff8eb, speed: 0.16 });
    ctx.add(birds);
    ctx.upd.push((dt, tt) => birds.userData.update(dt, tt));

    const clouds = makeClouds({ rng, count: 16, r0: 165, r1: 400, y0: 52, y1: 125, s0: 36, s1: 86, color: 0xfff7ea, shade: 0xd9cdb8, opacity: 0.86 });
    ctx.add(clouds);
    ctx.upd.push((dt) => clouds.userData.update(dt));

    // 6. 内部剖切教室（游戏中显示） + 封闭三层「五中」教学主楼（待机标题页显示）
    const room = createClassroomEnvironment({
      width: roomW,
      depth: roomD,
      mazeWidth: maze.hw * 2,
      mazeDepth: maze.hh * 2,
      base: BASE,
      seed: seed + 907,
    });
    const mats = new Set();
    room.group.traverse((obj) => {
      if (!obj.isMesh) return;
      const list = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const mat of list) if (mat && mat.isMeshStandardMaterial && !mat.transparent) mats.add(mat);
    });
    for (const mat of mats) fadeable(mat, 4.2);
    ctx.setStageInfo?.({ width: roomW, depth: roomD, base: BASE }); // 供待机界面摆放讲台和镜头
    ctx.addInterior(room.group);
    ctx.upd.push((dt) => room.update(dt));
    ctx.group.userData.classroom = room.stats;

    const shell = createSchoolBuildingShell({
      width: roomW,
      depth: roomD,
      base: BASE,
      seed: seed + 907,
    });
    ctx.setStandbyShell(shell.group);
  },
};

export const THEMES = [otherworld, snow, lake, meadow, city, beach, floating, classroom];
export { G, paint };
