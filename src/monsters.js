import * as THREE from 'three';
import { BASE, glowMat } from './env.js';
import { getBlob } from './sky.js';
import { CELL, cellX, cellZ, neighbors, posToCell, hasLineOfSight, pathCells } from './maze.js';
import { damp, clamp, mulberry32 } from './util.js';

/* 怪兽：每个主题一种形象。全部用基础几何体拼装，低多边形风格。 */
const std = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.8, flatShading: true, ...o });
const eyeDark = () => new THREE.MeshBasicMaterial({ color: 0x1c1620 });

function put(parent, geo, mat, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.castShadow = true;
  parent.add(m);
  return m;
}

/* 脚下的影子 + 一圈危险提示环（不随身体起伏） */
function base() {
  const root = new THREE.Group();
  const shadow = new THREE.Mesh(
    new THREE.CircleGeometry(1.0, 24),
    new THREE.MeshBasicMaterial({ map: getBlob(), color: 0x000000, transparent: true, opacity: 0.32, depthWrite: false })
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.03;
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(0.8, 0.92, 40),
    new THREE.MeshBasicMaterial({ color: 0xff5a72, transparent: true, opacity: 0.3, depthWrite: false, side: THREE.DoubleSide, fog: false })
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.045;
  root.add(shadow, ring);
  const g = new THREE.Group();
  root.add(g);
  return { root, g, ring };
}

/* 雪山：雪怪 */
function yeti() {
  const { root, g, ring } = base();
  const fur = std(0xf6f9ff, { roughness: 0.95 }), skin = std(0x9cc3ea, { roughness: 0.5 }), horn = std(0xdde8f6, { roughness: 0.4 });
  const body = put(g, new THREE.SphereGeometry(0.82, 12, 10), fur, 0, 0.92, 0);
  body.scale.set(1, 1.12, 0.92);
  put(g, new THREE.SphereGeometry(0.46, 12, 10), fur, 0, 1.9, 0.06);
  const face = put(g, new THREE.SphereGeometry(0.3, 10, 8), skin, 0, 1.86, 0.3);
  face.scale.set(1, 0.82, 0.55);
  const em = eyeDark();
  put(g, new THREE.SphereGeometry(0.055, 8, 6), em, -0.12, 1.9, 0.47);
  put(g, new THREE.SphereGeometry(0.055, 8, 6), em, 0.12, 1.9, 0.47);
  const arms = [];
  for (const s of [-1, 1]) {
    const h = put(g, new THREE.ConeGeometry(0.09, 0.42, 6), horn, s * 0.3, 2.28, 0.02);
    h.rotation.z = -s * 0.5;
    const arm = put(g, new THREE.CapsuleGeometry(0.19, 0.55, 3, 8), fur, s * 0.92, 1.2, 0.05);
    arm.rotation.z = s * 0.25;
    arms.push(arm);
    const foot = put(g, new THREE.SphereGeometry(0.24, 8, 6), std(0xcfe0f2), s * 0.36, 0.14, 0.12);
    foot.scale.set(1, 0.55, 1.4);
  }
  return {
    root,
    ring,
    animate(dt, t, mv, alert) {
      const sw = Math.sin(t * (3 + mv * 5));
      g.position.y = Math.abs(sw) * 0.1 * (0.25 + mv);
      g.rotation.z = sw * 0.06 * (0.3 + mv);
      arms[0].rotation.x = sw * 0.6 * (0.3 + mv) - alert * 0.9;
      arms[1].rotation.x = -sw * 0.6 * (0.3 + mv) - alert * 0.9;
    },
  };
}

/* 湖泊：水怪（拖着长身子的湖蛇） */
function serpent() {
  const { root, g, ring } = base();
  const col = std(0x2f9a8f, { roughness: 0.4 }), col2 = std(0x3fb3a4, { roughness: 0.4 });
  const segs = [];
  for (let i = 0; i < 6; i++) {
    const r = 0.5 - i * 0.05;
    const s = put(g, new THREE.SphereGeometry(r, 10, 8), i % 2 ? col : col2, 0, r * 0.85, 0);
    s.scale.y = 0.82;
    segs.push(s);
  }
  const head = new THREE.Group();
  const neck = put(head, new THREE.CylinderGeometry(0.2, 0.3, 0.9, 8), col, 0, -0.35, -0.1);
  neck.rotation.x = 0.25;
  const skull = put(head, new THREE.SphereGeometry(0.33, 10, 8), col, 0, 0.12, 0.1);
  skull.scale.set(0.92, 0.72, 1.35);
  const fin = put(head, new THREE.ConeGeometry(0.12, 0.4, 5), col2, 0, 0.42, -0.05);
  fin.rotation.x = -0.4;
  const ey = new THREE.MeshBasicMaterial({ color: 0xfff2a0 });
  put(head, new THREE.SphereGeometry(0.07, 8, 6), ey, -0.17, 0.22, 0.38);
  put(head, new THREE.SphereGeometry(0.07, 8, 6), ey, 0.17, 0.22, 0.38);
  g.add(head);
  const trail = [];
  for (let i = 0; i < 6; i++) trail.push(new THREE.Vector3());
  let init = false;
  return {
    root,
    ring,
    noTurn: true,
    animate(dt, t, mv, alert, pos, heading) {
      if (!init) {
        for (let i = 0; i < 6; i++) trail[i].set(pos.x - Math.sin(heading) * 0.62 * i, 0, pos.z - Math.cos(heading) * 0.62 * i);
        init = true;
      }
      head.position.set(0, 1.25 + Math.sin(t * 2.2) * 0.1, 0);
      head.rotation.y = heading;
      head.rotation.x = -0.1 - alert * 0.25;
      trail[0].set(pos.x, 0, pos.z);
      for (let i = 1; i < 6; i++) {
        const a = trail[i - 1], b = trail[i];
        const dx = b.x - a.x, dz = b.z - a.z;
        const len = Math.hypot(dx, dz) || 1e-5;
        if (len > 0.62) {
          b.x = a.x + (dx / len) * 0.62;
          b.z = a.z + (dz / len) * 0.62;
        }
        segs[i].position.set(b.x - pos.x, segs[i].geometry.parameters.radius * 0.85 + Math.sin(t * 3 + i * 0.9) * 0.05, b.z - pos.z);
      }
      segs[0].position.set(0, segs[0].geometry.parameters.radius * 0.85, 0);
    },
  };
}

/* 异世界：星核兽 */
function starcore() {
  const { root, g, ring } = base();
  const core = put(g, new THREE.IcosahedronGeometry(0.6, 0), std(0x2c3a70, { roughness: 0.3, metalness: 0.5, emissive: 0x16245e, emissiveIntensity: 0.7 }), 0, 1.3, 0);
  const halo = new THREE.Mesh(new THREE.TorusGeometry(0.92, 0.045, 6, 32), glowMat(0x8fb8ff, 1.4));
  halo.position.y = 1.3;
  halo.rotation.x = Math.PI / 2;
  g.add(halo);
  const eye = put(g, new THREE.SphereGeometry(0.17, 10, 8), glowMat(0xfff0c0, 2.0), 0, 1.36, 0.5);
  eye.castShadow = false;
  const shards = [];
  for (let i = 0; i < 3; i++) shards.push(put(g, new THREE.OctahedronGeometry(0.16, 0), glowMat(0xcfe0ff, 1.3), 0, 1.3, 0));
  return {
    root,
    ring,
    animate(dt, t, mv, alert) {
      core.rotation.y += dt * (0.8 + mv * 2.4);
      core.rotation.x += dt * 0.4;
      halo.rotation.z += dt * (0.6 + alert * 2);
      g.position.y = 0.22 + Math.sin(t * 1.8) * 0.12;
      shards.forEach((s, i) => {
        const a = t * (1.2 + mv) + (i * Math.PI * 2) / 3;
        s.position.set(Math.cos(a) * 1.05, 1.3 + Math.sin(t * 2 + i) * 0.2, Math.sin(a) * 1.05);
        s.rotation.y = a;
      });
    },
  };
}

/* 草原：花妖 */
function bloom() {
  const { root, g, ring } = base();
  const leaf = std(0x5fae5a, { roughness: 0.9 }), leaf2 = std(0x86cf6c, { roughness: 0.9 });
  const petal = std(0xff9ac8, { roughness: 0.6 }), gold = std(0xffd24a, { roughness: 0.5 });
  const body = put(g, new THREE.SphereGeometry(0.68, 12, 10), leaf, 0, 0.72, 0);
  body.scale.set(1, 1.05, 1);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * 6.283;
    const l = put(g, new THREE.ConeGeometry(0.2, 0.5, 4), leaf2, Math.cos(a) * 0.55, 0.28, Math.sin(a) * 0.55);
    l.rotation.set(Math.sin(a) * 1.1, 0, -Math.cos(a) * 1.1);
  }
  const em = eyeDark();
  put(g, new THREE.SphereGeometry(0.06, 8, 6), em, -0.2, 0.85, 0.6);
  put(g, new THREE.SphereGeometry(0.06, 8, 6), em, 0.2, 0.85, 0.6);
  const cheek = new THREE.MeshBasicMaterial({ color: 0xff9ab0 });
  put(g, new THREE.SphereGeometry(0.07, 8, 6), cheek, -0.36, 0.72, 0.52);
  put(g, new THREE.SphereGeometry(0.07, 8, 6), cheek, 0.36, 0.72, 0.52);
  put(g, new THREE.CylinderGeometry(0.05, 0.07, 0.5, 6), leaf2, 0, 1.55, 0);
  const flower = new THREE.Group();
  flower.position.y = 1.85;
  g.add(flower);
  put(flower, new THREE.SphereGeometry(0.2, 10, 8), gold);
  const petals = [];
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * 6.283;
    const p = put(flower, new THREE.SphereGeometry(0.2, 8, 6), petal, Math.cos(a) * 0.3, 0.02, Math.sin(a) * 0.3);
    p.scale.set(1, 0.35, 1);
    p.rotation.y = -a;
    petals.push(p);
  }
  for (const s of [-1, 1]) {
    const f = put(g, new THREE.SphereGeometry(0.16, 8, 6), std(0x8a5f42), s * 0.28, 0.1, 0.1);
    f.scale.set(1, 0.6, 1.4);
  }
  return {
    root,
    ring,
    animate(dt, t, mv, alert) {
      const sw = Math.sin(t * (4 + mv * 5));
      g.position.y = Math.abs(sw) * 0.16 * (0.2 + mv);
      g.rotation.z = sw * 0.08 * (0.3 + mv);
      flower.rotation.y += dt * (0.6 + alert * 3);
      petals.forEach((p, i) => { p.rotation.x = Math.sin(t * 3 + i) * 0.25 + alert * 0.4; });
    },
  };
}

/* 都市：霓虹机偶 */
function drone() {
  const { root, g, ring } = base();
  const shell = std(0x232a56, { roughness: 0.35, metalness: 0.6 }), shell2 = std(0x2f3870, { roughness: 0.35, metalness: 0.6 });
  put(g, new THREE.BoxGeometry(0.95, 0.7, 0.8), shell, 0, 1.05, 0);
  const head = put(g, new THREE.SphereGeometry(0.4, 12, 10), shell2, 0, 1.72, 0);
  head.scale.set(1, 0.85, 1);
  const visor = put(g, new THREE.BoxGeometry(0.6, 0.13, 0.08), glowMat(0xff3d9a, 2.0), 0, 1.74, 0.36);
  visor.castShadow = false;
  put(g, new THREE.CylinderGeometry(0.02, 0.02, 0.4, 5), shell2, 0, 2.2, 0);
  const tip = put(g, new THREE.SphereGeometry(0.07, 8, 6), glowMat(0x3df5ff, 2.0), 0, 2.42, 0);
  tip.castShadow = false;
  const thr = [];
  for (const s of [-1, 1]) {
    put(g, new THREE.CylinderGeometry(0.16, 0.2, 0.3, 8), shell2, s * 0.32, 0.6, 0);
    const x = put(g, new THREE.TorusGeometry(0.17, 0.035, 6, 16), glowMat(0x3df5ff, 1.6), s * 0.32, 0.42, 0);
    x.rotation.x = Math.PI / 2;
    x.castShadow = false;
    thr.push(x);
    put(g, new THREE.BoxGeometry(0.14, 0.4, 0.3), shell, s * 0.6, 1.05, 0);
  }
  return {
    root,
    ring,
    animate(dt, t, mv, alert) {
      g.position.y = 0.2 + Math.sin(t * 2.4) * 0.08;
      g.rotation.z = Math.sin(t * 1.7) * 0.05;
      visor.scale.y = 1 + alert * 1.2 + Math.sin(t * 6) * 0.15;
      thr.forEach((x) => { x.rotation.z += dt * (2 + mv * 6); });
    },
  };
}

/* 海滩：巨蟹 */
function crab() {
  const { root, g, ring } = base();
  const shell = std(0xf0684a, { roughness: 0.55 }), dark = std(0xd9503a, { roughness: 0.55 });
  const body = put(g, new THREE.SphereGeometry(0.7, 12, 10), shell, 0, 0.55, 0);
  body.scale.set(1.25, 0.55, 0.95);
  const white = new THREE.MeshBasicMaterial({ color: 0xffffff }), em = eyeDark();
  for (const s of [-1, 1]) {
    put(g, new THREE.CylinderGeometry(0.035, 0.035, 0.3, 5), dark, s * 0.26, 0.95, 0.4);
    put(g, new THREE.SphereGeometry(0.09, 8, 6), white, s * 0.26, 1.12, 0.4);
    put(g, new THREE.SphereGeometry(0.045, 6, 5), em, s * 0.26, 1.13, 0.48);
  }
  const claws = [], legs = [];
  for (const s of [-1, 1]) {
    const arm = put(g, new THREE.CapsuleGeometry(0.09, 0.45, 3, 6), dark, s * 0.95, 0.62, 0.35);
    arm.rotation.z = s * 1.2;
    const claw = new THREE.Group();
    claw.position.set(s * 1.15, 0.72, 0.62);
    const palm = put(claw, new THREE.SphereGeometry(0.26, 10, 8), shell);
    palm.scale.set(1, 0.75, 1.25);
    const p1 = put(claw, new THREE.ConeGeometry(0.09, 0.36, 5), dark, 0.06, 0.1, 0.36);
    p1.rotation.x = 1.4;
    const p2 = put(claw, new THREE.ConeGeometry(0.09, 0.36, 5), dark, -0.06, -0.1, 0.36);
    p2.rotation.x = 1.75;
    g.add(claw);
    claws.push(claw);
    for (let k = 0; k < 3; k++) {
      const leg = put(g, new THREE.CylinderGeometry(0.05, 0.035, 0.55, 5), dark, s * 0.8, 0.3, -0.25 + k * 0.25);
      leg.rotation.z = s * 0.9;
      leg.userData.k = k;
      legs.push(leg);
    }
  }
  return {
    root,
    ring,
    animate(dt, t, mv, alert) {
      const w = t * (5 + mv * 6);
      g.position.y = Math.abs(Math.sin(w)) * 0.06;
      g.rotation.z = Math.sin(w) * 0.07 * (0.4 + mv);
      claws.forEach((c, i) => {
        c.rotation.y = (i ? -1 : 1) * (0.2 + Math.sin(t * 2.2 + i) * 0.15 + alert * 0.4);
        c.position.y = 0.72 + alert * 0.25 + Math.sin(t * 2 + i) * 0.04;
      });
      legs.forEach((l) => { l.rotation.x = Math.sin(w + l.userData.k * 1.3) * 0.5 * (0.3 + mv); });
    },
  };
}

/* 空中浮岛：云怪 */
function cloudsprite() {
  const { root, g, ring } = base();
  const puff = std(0xffffff, { roughness: 1 }), puff2 = std(0xe6f1ff, { roughness: 1 });
  const main = put(g, new THREE.SphereGeometry(0.62, 12, 10), puff, 0, 1.25, 0);
  for (const [x, y, z, r] of [[0.5, 1.15, 0.1, 0.4], [-0.5, 1.15, 0.05, 0.42], [0.2, 1.6, -0.05, 0.38], [-0.22, 1.55, 0.05, 0.36], [0, 1.05, 0.35, 0.36]]) {
    put(g, new THREE.SphereGeometry(r, 10, 8), puff2, x, y, z);
  }
  const em = eyeDark();
  put(g, new THREE.SphereGeometry(0.06, 8, 6), em, -0.2, 1.32, 0.58);
  put(g, new THREE.SphereGeometry(0.06, 8, 6), em, 0.2, 1.32, 0.58);
  const wings = [];
  for (const s of [-1, 1]) {
    const w = put(g, new THREE.SphereGeometry(0.34, 10, 6), puff, s * 0.82, 1.3, -0.05);
    w.scale.set(1, 0.22, 0.6);
    wings.push(w);
  }
  const halo = put(g, new THREE.TorusGeometry(0.3, 0.035, 6, 20), glowMat(0xffd36a, 1.6), 0, 2.1, 0);
  halo.rotation.x = Math.PI / 2;
  halo.castShadow = false;
  return {
    root,
    ring,
    animate(dt, t, mv, alert) {
      g.position.y = 0.35 + Math.sin(t * 1.6) * 0.14;
      const f = Math.sin(t * (5 + mv * 6)) * 0.5;
      wings[0].rotation.z = f;
      wings[1].rotation.z = -f;
      main.scale.setScalar(1 + Math.sin(t * 2.2) * 0.04);
      halo.rotation.z += dt * (1 + alert * 4);
      halo.position.y = 2.1 + Math.sin(t * 2) * 0.05;
    },
  };
}

const MODELS = { space: starcore, snow: yeti, lake: serpent, meadow: bloom, city: drone, beach: crab, floating: cloudsprite };

export class Monster {
  constructor(def, maze, cell, seed) {
    this.name = def?.name || '怪兽';
    this.maze = maze;
    this.rng = mulberry32(seed);
    this.cell = cell.slice();
    this.prev = null;
    this.nextCell = null;
    this.pause = this.rng() * 1.2;
    this.stun = 0;
    this.chaseMem = 0;
    this.lastSeen = null;
    this.pos = new THREE.Vector3(cellX(maze, cell[0]), BASE, cellZ(maze, cell[1]));
    this.heading = this.rng() * 6.28;
    this.speed = 2.2; // 巡逻速度：明显慢于主角（5.6）
    this.chase = 3.5; // 发现主角后追得更快，但仍跑不过主角
    this.mv = 0;
    this.alert = 0;
    this.group = new THREE.Group();
    this.model = def?.makeModel?.() ?? (MODELS[def?.kind] || yeti)();
    this.group.add(this.model.root);
    this.group.position.copy(this.pos);
  }

  /* 撞击主角后短暂硬直，给玩家脱困空间 */
  onHitPlayer() {
    this.stun = 1.2;
    this.nextCell = null;
  }

  _syncCell() {
    const nc = posToCell(this.maze, this.pos.x, this.pos.z);
    if (nc[0] !== this.cell[0] || nc[1] !== this.cell[1]) {
      this.prev = this.cell.slice();
      this.cell = nc;
    }
  }

  _isDeadEndOrMouth(i, j) {
    const nb = neighbors(this.maze, i, j);
    if (nb.length <= 1) return true;
    for (const [ni, nj] of nb) {
      if (neighbors(this.maze, ni, nj).length <= 1) return true;
    }
    return false;
  }

  /* pc: 主角所在格；pp: 主角位置；collideFn: 墙体碰撞回调；occupied: 其他怪物占用格集合 */
  update(dt, t, pc, pp, collideFn = null, occupied = null) {
    const m = this.maze;
    this._syncCell();

    let moving = 0;
    let chasing = false;

    if (this.stun > 0) {
      this.stun = Math.max(0, this.stun - dt);
    } else {
      const same = !!pc && pc[0] === this.cell[0] && pc[1] === this.cell[1];
      const sees = !!pc && (same || hasLineOfSight(m, this.cell, pc, 5));
      if (sees) {
        this.chaseMem = 3.5;
        this.lastSeen = pc.slice();
        this.pause = 0;
      } else if (pc && this.chaseMem > 0) {
        this.chaseMem = Math.max(0, this.chaseMem - dt);
        if (this.chaseMem === 0) this.lastSeen = null;
      } else {
        this.chaseMem = 0;
        this.lastSeen = null;
      }
      chasing = !!pc && this.chaseMem > 0 && !!this.lastSeen;

      let tx, tz, sp, aligning = false;
      if (chasing && same) {
        // 同格直接追人，依靠墙体碰撞避免穿墙且通道口无空气墙
        this.nextCell = null;
        tx = pp.x;
        tz = pp.z;
        sp = this.chase;
      } else {
        if (chasing) {
          if (this.cell[0] === this.lastSeen[0] && this.cell[1] === this.lastSeen[1]) {
            this.chaseMem = 0;
            this.lastSeen = null;
            this.nextCell = null;
            chasing = false;
          } else {
            const path = pathCells(m, this.cell, this.lastSeen);
            this.nextCell = path.length ? path[0] : null;
          }
        }

        if (!chasing) {
          // 校验既有目标是否为当前格或其连通邻格，防止脱战残留导致穿墙
          if (this.nextCell) {
            const isSelf = this.nextCell[0] === this.cell[0] && this.nextCell[1] === this.cell[1];
            const isNb = !isSelf && neighbors(m, this.cell[0], this.cell[1]).some(
              (n) => n[0] === this.nextCell[0] && n[1] === this.nextCell[1]
            );
            if (!isSelf && !isNb) this.nextCell = null;
          }
          if (!this.nextCell) {
            if (this.pause > 0) {
              this.pause -= dt;
            } else {
              const all = neighbors(m, this.cell[0], this.cell[1]);
              const noBack = this.prev ? all.filter((n) => n[0] !== this.prev[0] || n[1] !== this.prev[1]) : all;
              const baseList = noBack.length ? noBack : all;
              const freeList = occupied ? baseList.filter((n) => !occupied.has(n[1] * m.W + n[0])) : baseList;
              const list = freeList.length ? freeList : baseList;
              if (list.length) this.nextCell = list[Math.floor(this.rng() * list.length)];
            }
          }
        }

        if (this.nextCell) {
          sp = chasing ? this.chase : this.speed;
          const cx = cellX(m, this.cell[0]), cz = cellZ(m, this.cell[1]);
          const nx = cellX(m, this.nextCell[0]), nz = cellZ(m, this.nextCell[1]);
          const isSelf = this.nextCell[0] === this.cell[0] && this.nextCell[1] === this.cell[1];
          if (isSelf) {
            tx = cx;
            tz = cz;
          } else if (this.nextCell[0] !== this.cell[0] && Math.abs(this.pos.z - cz) > 0.28) {
            // 先归中到走廊中线再拐弯，彻底避免斜向切角穿墙
            tx = cx;
            tz = cz;
            aligning = true;
          } else if (this.nextCell[1] !== this.cell[1] && Math.abs(this.pos.x - cx) > 0.28) {
            tx = cx;
            tz = cz;
            aligning = true;
          } else {
            tx = nx;
            tz = nz;
          }
        }
      }

      if (tx !== undefined) {
        const dx = tx - this.pos.x, dz = tz - this.pos.z;
        const d = Math.hypot(dx, dz);
        const step = sp * dt;
        if (d > 1e-4) {
          let dh = Math.atan2(dx, dz) - this.heading;
          dh = Math.atan2(Math.sin(dh), Math.cos(dh));
          this.heading += dh * Math.min(1, dt * 8);
        }
        if (d <= step) {
          this.pos.x = tx;
          this.pos.z = tz;
          if (collideFn) collideFn(this.pos, 0.52);
          this._syncCell();
          if (!same && this.nextCell && !aligning) {
            this.nextCell = null;
            if (!chasing && !this._isDeadEndOrMouth(this.cell[0], this.cell[1]) && this.rng() < 0.3) {
              this.pause = 0.5 + this.rng() * 1.2; // 仅在非死胡同口处偶尔停下张望
            }
          }
          moving = d > 1e-3 ? 1 : 0;
        } else {
          this.pos.x += (dx / d) * step;
          this.pos.z += (dz / d) * step;
          if (collideFn) collideFn(this.pos, 0.52);
          this._syncCell();
          moving = 1;
        }
      }
    }

    this.mv = damp(this.mv, moving, 8, dt);
    this.alert = damp(this.alert, chasing ? 1 : 0, 5, dt);
    this.group.position.set(this.pos.x, BASE, this.pos.z);
    if (!this.model.noTurn) this.group.rotation.y = this.heading;
    this.model.animate(dt, t, this.mv, this.alert, this.pos, this.heading);
    const ring = this.model.ring;
    ring.material.opacity = 0.26 + this.alert * 0.5 + Math.sin(t * 3) * 0.06;
    const rs = 1 + this.alert * 0.18;
    ring.scale.set(rs, rs, 1);
    return pp ? Math.hypot(pp.x - this.pos.x, pp.z - this.pos.z) : 1e9;
  }
}
