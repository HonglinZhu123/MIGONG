import * as THREE from 'three';
import { fadeable } from './sky.js';
import { BASE, glowMat, selfGlowMat } from './env.js';
import { mulberry32, clamp } from './util.js';
import { crystalGeo, flowerHeadGeo, starfishGeo } from './props.js';

export const CELL = 4;
export const WALL_H = 2.6;
export const WALL_T = 0.7;

/* ======================= 迷宫生成 ======================= */
export function generateMaze(W, H, rng, braid = 0.08) {
  const hW = Array.from({ length: H + 1 }, () => new Uint8Array(W).fill(1));
  const vW = Array.from({ length: H }, () => new Uint8Array(W + 1).fill(1));
  const seen = Array.from({ length: H }, () => new Uint8Array(W));
  const stack = [[0, H - 1]];
  seen[H - 1][0] = 1;
  while (stack.length) {
    const [cx, cy] = stack[stack.length - 1];
    const opts = [];
    if (cy > 0 && !seen[cy - 1][cx]) opts.push([cx, cy - 1, 0]);
    if (cx < W - 1 && !seen[cy][cx + 1]) opts.push([cx + 1, cy, 1]);
    if (cy < H - 1 && !seen[cy + 1][cx]) opts.push([cx, cy + 1, 2]);
    if (cx > 0 && !seen[cy][cx - 1]) opts.push([cx - 1, cy, 3]);
    if (!opts.length) {
      stack.pop();
      continue;
    }
    const [nx, ny, d] = opts[Math.floor(rng() * opts.length)];
    if (d === 0) hW[cy][cx] = 0;
    if (d === 1) vW[cy][cx + 1] = 0;
    if (d === 2) hW[cy + 1][cx] = 0;
    if (d === 3) vW[cy][cx] = 0;
    seen[ny][nx] = 1;
    stack.push([nx, ny]);
  }
  // 适度打通死胡同，让大迷宫不至于太折磨
  const open = (i, j, d) => (d === 0 ? !hW[j][i] : d === 1 ? !vW[j][i + 1] : d === 2 ? !hW[j + 1][i] : !vW[j][i]);
  for (let j = 0; j < H; j++) {
    for (let i = 0; i < W; i++) {
      let cnt = 0;
      for (let d = 0; d < 4; d++) if (open(i, j, d)) cnt++;
      if (cnt !== 1 || rng() > braid) continue;
      const cand = [];
      if (j > 0 && hW[j][i]) cand.push([0]);
      if (i < W - 1 && vW[j][i + 1]) cand.push([1]);
      if (j < H - 1 && hW[j + 1][i]) cand.push([2]);
      if (i > 0 && vW[j][i]) cand.push([3]);
      if (!cand.length) continue;
      const d = cand[Math.floor(rng() * cand.length)][0];
      if (d === 0) hW[j][i] = 0;
      if (d === 1) vW[j][i + 1] = 0;
      if (d === 2) hW[j + 1][i] = 0;
      if (d === 3) vW[j][i] = 0;
    }
  }
  return { W, H, hW, vW, hw: (W * CELL) / 2, hh: (H * CELL) / 2 };
}

export const cellX = (m, i) => (i - m.W / 2 + 0.5) * CELL;
export const cellZ = (m, j) => (j - m.H / 2 + 0.5) * CELL;

export function posToCell(m, x, z) {
  return [
    clamp(Math.floor((x + (m.W * CELL) / 2) / CELL), 0, m.W - 1),
    clamp(Math.floor((z + (m.H * CELL) / 2) / CELL), 0, m.H - 1),
  ];
}

export function hasLineOfSight(m, a, b, maxDist = 5) {
  const [ai, aj] = a, [bi, bj] = b;
  if (ai === bi && aj === bj) return true;
  if (aj === bj) {
    const d = Math.abs(bi - ai);
    if (d > maxDist) return false;
    const lo = Math.min(ai, bi), hi = Math.max(ai, bi);
    for (let i = lo; i < hi; i++) if (m.vW[aj][i + 1]) return false;
    return true;
  }
  if (ai === bi) {
    const d = Math.abs(bj - aj);
    if (d > maxDist) return false;
    const lo = Math.min(aj, bj), hi = Math.max(aj, bj);
    for (let j = lo; j < hi; j++) if (m.hW[j + 1][ai]) return false;
    return true;
  }
  return false;
}

/* 确保起点到出口至少存在不止一条通路（打通形成替代回路的墙） */
export function ensureMultiPath(m, start, exit, rng) {
  const isBlockedEdge = (a, b, ba, bb) =>
    (a[0] === ba[0] && a[1] === ba[1] && b[0] === bb[0] && b[1] === bb[1]) ||
    (a[0] === bb[0] && a[1] === bb[1] && b[0] === ba[0] && b[1] === ba[1]);

  for (const frac of [0.33, 0.67, 0.5]) {
    const p = pathCells(m, start, exit);
    if (p.length < 2) break;
    const full = [start, ...p];
    const idx = clamp(Math.floor((full.length - 1) * frac), 0, full.length - 2);
    const ba = full[idx], bb = full[idx + 1];

    // 暂时封住这条边，检查起点能否经由另一条路抵达出口
    const comp = new Uint8Array(m.W * m.H);
    const q = [start];
    comp[start[1] * m.W + start[0]] = 1;
    let reached = false;
    for (let k = 0; k < q.length; k++) {
      const cur = q[k];
      if (cur[0] === exit[0] && cur[1] === exit[1]) { reached = true; break; }
      for (const n of neighbors(m, cur[0], cur[1])) {
        if (isBlockedEdge(cur, n, ba, bb)) continue;
        const id = n[1] * m.W + n[0];
        if (comp[id]) continue;
        comp[id] = 1;
        q.push(n);
      }
    }
    if (reached) continue;

    // 找出所有连接两侧连通分量的封闭墙（排除被封的边本身）
    const walls = [];
    for (let j = 0; j < m.H; j++) {
      for (let i = 0; i < m.W; i++) {
        const c1 = comp[j * m.W + i];
        if (i < m.W - 1 && m.vW[j][i + 1]) {
          const c2 = comp[j * m.W + (i + 1)];
          if (c1 !== c2 && !isBlockedEdge([i, j], [i + 1, j], ba, bb)) {
            const far = Math.abs(i - ba[0]) + Math.abs(j - ba[1]);
            walls.push({ type: 'v', i: i + 1, j, far });
          }
        }
        if (j < m.H - 1 && m.hW[j + 1][i]) {
          const c2 = comp[(j + 1) * m.W + i];
          if (c1 !== c2 && !isBlockedEdge([i, j], [i, j + 1], ba, bb)) {
            const far = Math.abs(i - ba[0]) + Math.abs(j - ba[1]);
            walls.push({ type: 'h', i, j: j + 1, far });
          }
        }
      }
    }
    if (!walls.length) continue;
    // 优先选离原瓶颈较远的墙，形成更宽敞的替代路线
    walls.sort((a, b) => b.far - a.far);
    const top = walls.slice(0, Math.max(1, Math.min(4, Math.ceil(walls.length * 0.35))));
    const w = top[Math.floor(rng() * top.length)];
    if (w.type === 'v') m.vW[w.j][w.i] = 0;
    else m.hW[w.j][w.i] = 0;
  }
}

export function neighbors(m, i, j) {
  const out = [];
  if (j > 0 && !m.hW[j][i]) out.push([i, j - 1]);
  if (i < m.W - 1 && !m.vW[j][i + 1]) out.push([i + 1, j]);
  if (j < m.H - 1 && !m.hW[j + 1][i]) out.push([i, j + 1]);
  if (i > 0 && !m.vW[j][i]) out.push([i - 1, j]);
  return out;
}

export function bfs(m, si, sj) {
  const dist = new Int16Array(m.W * m.H).fill(-1);
  const q = [[si, sj]];
  dist[sj * m.W + si] = 0;
  for (let k = 0; k < q.length; k++) {
    const [i, j] = q[k];
    for (const [ni, nj] of neighbors(m, i, j)) {
      const id = nj * m.W + ni;
      if (dist[id] !== -1) continue;
      dist[id] = dist[j * m.W + i] + 1;
      q.push([ni, nj]);
    }
  }
  return dist;
}

export function pathCells(m, from, to) {
  const prev = new Int32Array(m.W * m.H).fill(-1);
  const s = from[1] * m.W + from[0], t = to[1] * m.W + to[0];
  const q = [s];
  prev[s] = s;
  for (let k = 0; k < q.length; k++) {
    const id = q[k];
    if (id === t) break;
    const i = id % m.W, j = (id / m.W) | 0;
    for (const [ni, nj] of neighbors(m, i, j)) {
      const nid = nj * m.W + ni;
      if (prev[nid] !== -1) continue;
      prev[nid] = id;
      q.push(nid);
    }
  }
  const out = [];
  let id = t;
  if (prev[id] === -1) return out;
  while (id !== s) {
    out.push([id % m.W, (id / m.W) | 0]);
    id = prev[id];
  }
  out.reverse();
  return out;
}

export function pickOrbs(m, dist, start, exit, count, rng) {
  const cand = [];
  for (let j = 0; j < m.H; j++) {
    for (let i = 0; i < m.W; i++) {
      if ((i === start[0] && j === start[1]) || (i === exit[0] && j === exit[1])) continue;
      const d = dist[j * m.W + i];
      if (d < 2) continue;
      cand.push({ i, j, jitter: rng() * 0.65 });
    }
  }
  // 最远点采样（以起点与出口为初始参考），让星光均匀分布在迷宫各个区域
  const picked = [];
  const anchors = [start, exit];
  while (picked.length < count && cand.length) {
    let bestIdx = 0, bestScore = -1;
    for (let k = 0; k < cand.length; k++) {
      const c = cand[k];
      let minD = 1e9;
      for (const p of picked) {
        const d = Math.hypot(c.i - p[0], c.j - p[1]);
        if (d < minD) minD = d;
      }
      for (const a of anchors) {
        const d = Math.hypot(c.i - a[0], c.j - a[1]) * 0.9;
        if (d < minD) minD = d;
      }
      const score = minD + c.jitter;
      if (score > bestScore) {
        bestScore = score;
        bestIdx = k;
      }
    }
    const chosen = cand.splice(bestIdx, 1)[0];
    picked.push([chosen.i, chosen.j]);
  }
  return picked;
}

/* ======================= 地面贴图 ======================= */
function mkCanvas(size) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  return [c, c.getContext('2d')];
}

function speckle(g, S, rng, n, colors, minR = 0.5, maxR = 2, alpha = 0.5) {
  for (let i = 0; i < n; i++) {
    g.globalAlpha = alpha * (0.4 + rng() * 0.6);
    g.fillStyle = colors[Math.floor(rng() * colors.length)];
    const r = minR + rng() * (maxR - minR);
    g.beginPath();
    g.arc(rng() * S, rng() * S, r, 0, Math.PI * 2);
    g.fill();
  }
  g.globalAlpha = 1;
}

function blotches(g, S, rng, n, color, rMin, rMax, alpha) {
  for (let i = 0; i < n; i++) {
    const x = rng() * S, y = rng() * S, r = rMin + rng() * (rMax - rMin);
    for (const ox of [-S, 0, S]) {
      for (const oy of [-S, 0, S]) {
        const gr = g.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, r);
        gr.addColorStop(0, color.replace('A', String(alpha * (0.5 + rng() * 0.5))));
        gr.addColorStop(1, color.replace('A', '0'));
        g.fillStyle = gr;
        g.fillRect(x + ox - r, y + oy - r, r * 2, r * 2);
      }
    }
  }
}

export function floorTextures(kind, C, seed) {
  const rng = mulberry32(seed);
  const S = 512;
  const [c, g] = mkCanvas(S);
  let glow = null;
  g.fillStyle = C.base;
  g.fillRect(0, 0, S, S);

  if (kind === 'planks') {
    const rows = 8, rh = S / rows;
    for (let r = 0; r < rows; r++) {
      let x = -rng() * 160;
      while (x < S) {
        const w = 150 + rng() * 130;
        for (const ox of [0, -S]) {
          g.fillStyle = rng() < 0.5 ? `rgba(255,255,255,${rng() * 0.09})` : `rgba(0,0,0,${rng() * 0.13})`;
          g.fillRect(x + ox, r * rh, w, rh);
          g.fillStyle = 'rgba(0,0,0,0.32)';
          g.fillRect(x + ox + w - 2, r * rh, 2, rh);
        }
        x += w;
      }
      g.fillStyle = 'rgba(0,0,0,0.38)';
      g.fillRect(0, r * rh, S, 3);
      g.fillStyle = 'rgba(255,255,255,0.10)';
      g.fillRect(0, r * rh + 3, S, 2);
      g.strokeStyle = 'rgba(0,0,0,0.06)';
      for (let k = 0; k < 10; k++) {
        const yy = r * rh + 6 + rng() * (rh - 10);
        g.beginPath();
        g.moveTo(0, yy);
        g.lineTo(S, yy + (rng() - 0.5) * 4);
        g.stroke();
      }
    }
  } else if (kind === 'tiles' || kind === 'city' || kind === 'marble' || kind === 'stone') {
    const n = kind === 'marble' ? 2 : 4, ts = S / n;
    for (let y = 0; y < n; y++) {
      for (let x = 0; x < n; x++) {
        g.fillStyle = rng() < 0.5 ? `rgba(255,255,255,${rng() * C.vary})` : `rgba(0,0,0,${rng() * C.vary})`;
        g.fillRect(x * ts, y * ts, ts, ts);
        g.strokeStyle = 'rgba(255,255,255,0.10)';
        g.lineWidth = 3;
        g.strokeRect(x * ts + 5, y * ts + 5, ts - 10, ts - 10);
      }
    }
    if (kind === 'marble') {
      g.strokeStyle = 'rgba(120,130,160,0.16)';
      g.lineWidth = 1.2;
      for (let k = 0; k < 16; k++) {
        g.beginPath();
        let x = rng() * S, y = rng() * S;
        g.moveTo(x, y);
        for (let q = 0; q < 6; q++) {
          x += (rng() - 0.5) * 90;
          y += (rng() - 0.5) * 90;
          g.lineTo(x, y);
        }
        g.stroke();
      }
    }
    if (kind === 'stone') {
      blotches(g, S, rng, 22, 'rgba(255,255,255,A)', 20, 70, 0.05);
      blotches(g, S, rng, 18, 'rgba(0,0,0,A)', 20, 80, 0.16);
    }
    g.fillStyle = C.grout || 'rgba(0,0,0,0.3)';
    for (let k = 0; k <= n; k++) {
      g.fillRect(k * ts - 2, 0, 4, S);
      g.fillRect(0, k * ts - 2, S, 4);
    }
    if (C.glow) {
      const [gc, gg] = mkCanvas(S);
      gg.fillStyle = '#000';
      gg.fillRect(0, 0, S, S);
      gg.strokeStyle = C.glow;
      gg.shadowColor = C.glow;
      gg.shadowBlur = 10;
      gg.lineWidth = 2.5;
      for (let k = 0; k <= n; k++) {
        gg.beginPath();
        gg.moveTo(k * ts, 0);
        gg.lineTo(k * ts, S);
        gg.moveTo(0, k * ts);
        gg.lineTo(S, k * ts);
        gg.stroke();
      }
      if (kind === 'stone') {
        // 星图纹样
        gg.lineWidth = 2;
        for (let k = 0; k < 3; k++) {
          const cx = (k + 0.5) * ts, cy = (Math.floor(rng() * n) + 0.5) * ts;
          gg.beginPath();
          gg.arc(cx, cy, ts * 0.3, 0, Math.PI * 2);
          gg.stroke();
          gg.beginPath();
          for (let q = 0; q < 5; q++) {
            const a = (q / 5) * Math.PI * 2 + rng();
            gg.moveTo(cx + Math.cos(a) * ts * 0.3, cy + Math.sin(a) * ts * 0.3);
            gg.lineTo(cx + Math.cos(a + 2.4) * ts * 0.3, cy + Math.sin(a + 2.4) * ts * 0.3);
          }
          gg.stroke();
        }
      }
      glow = gc;
    }
  } else if (kind === 'grass') {
    blotches(g, S, rng, 26, 'rgba(255,255,140,A)', 30, 90, 0.10);
    blotches(g, S, rng, 22, 'rgba(0,60,0,A)', 30, 90, 0.12);
    g.lineCap = 'round';
    for (let i = 0; i < 2600; i++) {
      const x = rng() * S, y = rng() * S, l = 4 + rng() * 8;
      g.strokeStyle = C.strokes[Math.floor(rng() * C.strokes.length)];
      g.globalAlpha = 0.25 + rng() * 0.45;
      g.lineWidth = 1 + rng() * 1.4;
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x + (rng() - 0.5) * 5, y - l);
      g.stroke();
    }
    g.globalAlpha = 1;
    speckle(g, S, rng, 60, C.dots || [], 1.5, 3.2, 0.9);
  } else if (kind === 'sand') {
    blotches(g, S, rng, 20, 'rgba(255,255,255,A)', 40, 110, 0.12);
    blotches(g, S, rng, 16, 'rgba(120,80,30,A)', 40, 110, 0.10);
    speckle(g, S, rng, 3800, ['rgba(255,255,255,0.5)', 'rgba(150,110,60,0.45)'], 0.5, 1.4, 0.55);
    g.strokeStyle = 'rgba(150,110,60,0.13)';
    g.lineWidth = 2;
    for (let k = 0; k < 9; k++) {
      const y0 = (k + 0.5) * (S / 9);
      g.beginPath();
      for (let x = 0; x <= S; x += 8) {
        const y = y0 + Math.sin((x / S) * Math.PI * 4 + k) * 7;
        x === 0 ? g.moveTo(x, y) : g.lineTo(x, y);
      }
      g.stroke();
    }
  } else if (kind === 'snow') {
    blotches(g, S, rng, 26, 'rgba(150,190,240,A)', 40, 120, 0.16);
    blotches(g, S, rng, 20, 'rgba(255,255,255,A)', 30, 100, 0.35);
    speckle(g, S, rng, 700, ['#ffffff', '#d9ecff'], 0.5, 1.6, 0.8);
  }
  const map = new THREE.CanvasTexture(c);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  let emissiveMap = null;
  if (glow) {
    emissiveMap = new THREE.CanvasTexture(glow);
    emissiveMap.wrapS = emissiveMap.wrapT = THREE.RepeatWrapping;
    emissiveMap.colorSpace = THREE.SRGBColorSpace;
    emissiveMap.anisotropy = 8;
  }
  return { map, emissiveMap };
}

/* ======================= 迷宫网格 ======================= */
export function buildMazeMeshes(theme, m, ctx) {
  const w = theme.wall;
  const rng = mulberry32(ctx.seed + 77);
  const group = new THREE.Group();
  ctx.add(group);

  const hItems = [], vItems = [];
  const boxes = [];
  for (let j = 0; j <= m.H; j++) {
    for (let i = 0; i < m.W; i++) {
      if (!m.hW[j][i]) continue;
      const x = cellX(m, i), z = (j - m.H / 2) * CELL;
      hItems.push({ x, z, ry: 0 });
      boxes.push({ x, z, hx: CELL / 2, hz: WALL_T / 2 });
    }
  }
  for (let j = 0; j < m.H; j++) {
    for (let i = 0; i <= m.W; i++) {
      if (!m.vW[j][i]) continue;
      const x = (i - m.W / 2) * CELL, z = cellZ(m, j);
      vItems.push({ x, z, ry: Math.PI / 2 });
      boxes.push({ x, z, hx: WALL_T / 2, hz: CELL / 2 });
    }
  }
  const items = hItems.concat(vItems);
  const posts = [];
  for (let j = 0; j <= m.H; j++) {
    for (let i = 0; i <= m.W; i++) {
      const has =
        (j > 0 && i < m.W && m.hW[j][i]) ||
        (j < m.H && i < m.W && m.hW[j + 1][i]) ||
        (j < m.H && i > 0 && m.vW[j][i]) ||
        (j < m.H && i < m.W && m.vW[j][i + 1]);
      if (has) posts.push({ x: (i - m.W / 2) * CELL, z: (j - m.H / 2) * CELL, r: rng() });
    }
  }

  for (const p of posts) boxes.push({ x: p.x, z: p.z, hx: 0.42, hz: 0.42 });

  const mk = (geo, mat, list, opt = {}) => {
    const im = new THREE.InstancedMesh(geo, mat, list.length);
    const o = new THREE.Object3D();
    const c = new THREE.Color();
    list.forEach((it, i) => {
      o.position.set(it.x, it.y || 0, it.z);
      o.rotation.set(it.rx || 0, it.ry || 0, it.rz || 0);
      o.scale.set(it.sx ?? it.s ?? 1, it.sy ?? it.s ?? 1, it.sz ?? it.s ?? 1);
      o.updateMatrix();
      im.setMatrixAt(i, o.matrix);
      if (it.tint !== undefined) {
        c.setScalar(it.tint);
        im.setColorAt(i, c);
      } else if (it.color !== undefined) {
        c.set(it.color);
        im.setColorAt(i, c);
      }
    });
    im.castShadow = opt.cast ?? true;
    im.receiveShadow = opt.receive ?? true;
    group.add(im);
    return im;
  };

  // 墙身
  const bodyGeo = new THREE.BoxGeometry(CELL, WALL_H, WALL_T);
  bodyGeo.translate(0, BASE + WALL_H / 2, 0);
  const bodyMat = fadeable(new THREE.MeshStandardMaterial({ color: w.body, roughness: w.rough ?? 0.85, metalness: w.metal ?? 0, emissive: w.bodyEmissive ?? 0x000000, emissiveIntensity: w.bodyEmissiveI ?? 1 }));
  items.forEach((it) => (it.tint = 0.9 + rng() * 0.14));
  mk(bodyGeo, bodyMat, items);

  // 墙帽
  const capH = w.capH ?? 0.18;
  const capGeo = new THREE.BoxGeometry(CELL + 0.06, capH, WALL_T + 0.24);
  capGeo.translate(0, BASE + WALL_H + capH / 2 - 0.01, 0);
  const capMat = fadeable(
    new THREE.MeshStandardMaterial({
      color: w.cap,
      roughness: w.capRough ?? 0.7,
      metalness: w.capMetal ?? 0,
      emissive: w.capGlow ? w.cap : 0x000000,
      emissiveIntensity: w.capGlow ?? 0,
    })
  );
  mk(capGeo, capMat, items);

  // 顶部光带
  if (w.strip) {
    const sGeo = new THREE.BoxGeometry(CELL - 0.9, 0.08, 0.16);
    sGeo.translate(0, BASE + WALL_H + capH + 0.03, 0);
    mk(sGeo, fadeable(glowMat(w.strip, w.stripGlow ?? 2.0)), items, { cast: false, receive: false });
  }

  // 立柱
  const postGeo = new THREE.CylinderGeometry(0.32, 0.38, WALL_H + 0.3, 10);
  postGeo.translate(0, BASE + (WALL_H + 0.3) / 2, 0);
  const postMat = fadeable(new THREE.MeshStandardMaterial({ color: w.post, roughness: w.postRough ?? 0.8, metalness: w.postMetal ?? 0 }));
  posts.forEach((p) => {
    p.y = 0;
    p.tint = 0.92 + rng() * 0.1;
  });
  mk(postGeo, postMat, posts);

  const postTop = BASE + WALL_H + 0.3;
  const ballGeo = new THREE.SphereGeometry(0.2, 12, 10);
  ballGeo.translate(0, postTop + 0.12, 0);
  const ballMat = fadeable(new THREE.MeshStandardMaterial({ color: w.ball ?? w.cap, roughness: 0.6, metalness: w.capMetal ?? 0 }));
  mk(ballGeo, ballMat, posts);

  // 灯
  if (w.lantern) {
    const lamps = posts.filter((p) => p.r < (w.lanternP ?? 0.3));
    const stickGeo = new THREE.CylinderGeometry(0.03, 0.03, 0.5, 5);
    stickGeo.translate(0, postTop + 0.5, 0);
    mk(stickGeo, fadeable(new THREE.MeshStandardMaterial({ color: w.post, roughness: 0.6, metalness: 0.4 })), lamps);
    const lGeo = new THREE.OctahedronGeometry(0.2, 0);
    lGeo.scale(1, 1.35, 1);
    lGeo.translate(0, postTop + 0.95, 0);
    mk(lGeo, fadeable(glowMat(w.lantern, w.lanternGlow ?? 2.4)), lamps, { cast: false, receive: false });
  }

  // 主题小装饰
  if (w.extra === 'crystal') {
    const list = [];
    items.forEach((it, i) => {
      if (rng() < 0.16) list.push({ x: it.x + (rng() - 0.5) * 2, y: BASE + WALL_H + capH, z: it.z + (rng() - 0.5) * 0.2, ry: rng() * 6, s: 0.22 + rng() * 0.28, color: [0x7ff6ff, 0xff8ae0, 0xa58bff][Math.floor(rng() * 3)] });
      void i;
    });
    const mat = fadeable(selfGlowMat(1.5, { transparent: true, opacity: 0.92 }));
    mk(crystalGeo(), mat, list);
  } else if (w.extra === 'flowers') {
    const list = [];
    const cols = [0xffffff, 0xffd1e6, 0xfff3a0, 0xd7c2ff, 0xffb3a0];
    items.forEach((it) => {
      const n = 2 + Math.floor(rng() * 4);
      for (let k = 0; k < n; k++) {
        const along = (rng() - 0.5) * (CELL - 0.6);
        const off = (rng() - 0.5) * (WALL_T + 0.1);
        const dx = it.ry ? off : along, dz = it.ry ? along : off;
        list.push({ x: it.x + dx, y: BASE + WALL_H + capH - 0.2, z: it.z + dz, s: 1.1 + rng() * 0.9, color: cols[Math.floor(rng() * cols.length)] });
      }
    });
    const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.6, emissive: 0xffffff, emissiveIntensity: 0.12 });
    mk(flowerHeadGeo(), fadeable(mat), list, { cast: false });
  } else if (w.extra === 'starfish') {
    const list = [];
    const cols = [0xff8a5c, 0xffb36b, 0xff7fa8, 0xfff0d8];
    items.forEach((it) => {
      if (rng() > 0.3) return;
      list.push({ x: it.x + (rng() - 0.5) * 2.4, y: BASE + WALL_H + capH, z: it.z + (rng() - 0.5) * 0.2, ry: rng() * 6, s: 0.9 + rng() * 0.7, color: cols[Math.floor(rng() * cols.length)] });
    });
    const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, flatShading: true, roughness: 0.7 });
    mk(starfishGeo(), fadeable(mat), list, { cast: false });
  } else if (w.extra === 'diamond') {
    const list = [];
    posts.forEach((p) => {
      if (p.r > 0.35) return;
      list.push({ x: p.x, y: postTop + 1.15, z: p.z, s: 0.9 + rng() * 0.5 });
    });
    const dg = new THREE.OctahedronGeometry(0.16, 0);
    dg.scale(1, 1.5, 1);
    mk(dg, fadeable(glowMat(w.strip ?? 0xffd36a, 2.2)), list, { cast: false, receive: false });
    group.userData.floaters = list;
  }

  // 底座与地面
  const fw = m.W * CELL + 1.0, fh = m.H * CELL + 1.0;
  const slab = new THREE.Mesh(
    new THREE.BoxGeometry(fw + 1.4, 0.7, fh + 1.4),
    new THREE.MeshStandardMaterial({ color: w.slab, roughness: 0.9, metalness: w.metal ?? 0 })
  );
  slab.position.y = BASE - 0.36;
  slab.receiveShadow = true;
  group.add(slab);

  const ft = floorTextures(w.floor, w.floorC, ctx.seed);
  const rep = [fw / 8, fh / 8];
  ft.map.repeat.set(rep[0], rep[1]);
  if (ft.emissiveMap) ft.emissiveMap.repeat.set(rep[0], rep[1]);
  const floorMat = new THREE.MeshStandardMaterial({
    map: ft.map,
    roughness: w.floorRough ?? 0.9,
    metalness: w.floorMetal ?? 0,
    emissive: ft.emissiveMap ? 0xffffff : 0x000000,
    emissiveMap: ft.emissiveMap,
    emissiveIntensity: w.floorGlow ?? 1.2,
  });
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(fw, fh), floorMat);
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = BASE + 0.012;
  floor.receiveShadow = true;
  group.add(floor);

  return { group, boxes, posts };
}
export { clamp };
