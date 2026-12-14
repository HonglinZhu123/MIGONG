import * as THREE from 'three';
import { G } from './sky.js';
import { THEMES } from './themes.js';
import { BASE } from './env.js';
import { CELL, generateMaze, ensureMultiPath, buildMazeMeshes, cellX, cellZ, posToCell, bfs, pathCells, pickOrbs, neighbors } from './maze.js';
import { Hero } from './player.js';
import { Hero as StageHero } from '../hero-replacement/hero-boy.js';
import { Monster } from './monsters.js';
import { createStandbyStage } from './standby.js';
import { TALENTS, HeroTalents } from '../hero-replacement/talents/talents.js';
import { PATROLS, createPatrolModel } from '../monster-replacement/patrol.js';
import { PatrolSkills } from '../monster-replacement/skills/skills.js';
import { createSkillEffects } from '../monster-replacement/skills/effects.js';
import { makeOrb as makeMP3Orb, updateOrb as updateMP3Orb } from '../beam-replacement/orb-mp3.js';
import { makePost, makeParticles } from './fx.js';
import { Ambience } from './audio.js';
import { makeOrb, updateOrb, makeExit, updateExit, makeHintPath } from './objects.js';
import { mulberry32, damp, clamp, fmtTime, lerp, smoothstep } from './util.js';

const $ = (id) => document.getElementById(id);
const SIZES = {
  easy: { n: 7, orbs: 5, name: '微光', desc: '7 × 7' },
  normal: { n: 10, orbs: 8, name: '流光', desc: '10 × 10' },
  hard: { n: 14, orbs: 11, name: '星辉', desc: '14 × 14' },
};
const SPEED = 5.6;
const MODES = {
  calm: { name: '寻光', desc: '静心漫步' },
  monster: { name: '惊梦', desc: '怪兽巡逻' },
};
const MAX_HP = 3;
const HIT_R = 1.12;
/* 构建脚本内嵌的资源：五中专属 BGM、天赋图标、巡逻角色头像 */
const ASSETS = window.__LUMEN_ASSETS || { tracks: {}, talents: {}, patrols: {} };
const isClassroom = () => THEMES[themeIdx].id === 'classroom';
/* 五中地图里把“怪物 / 怪兽”统一说成“老师”（只影响界面文字，不改玩法） */
const teach = (s) => String(s ?? '').replace(/怪物|怪兽/g, '老师');

/* ======================= 渲染器 ======================= */
const canvas = $('scene');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
const maxPR = Math.min(window.devicePixelRatio || 1, 1.5);
let curPR = maxPR;
renderer.setPixelRatio(curPR);
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.1, 2600);
const post = makePost(renderer, scene, camera);
post.resize(window.innerWidth, window.innerHeight, curPR);

/* 主角有两套模型：其他主题用披风角色，五中（教室）用新角色 xuang。
 * 五中里待机界面和局内都是同一个新角色，所以 `hero` 会随主题切换。 */
const robeHero = new Hero();
const stageHero = new StageHero();
let hero = robeHero;
scene.add(robeHero.group, robeHero.trail, stageHero.group, stageHero.trail);
stageHero.group.visible = stageHero.trail.visible = false;
const hintPath = makeHintPath();
scene.add(hintPath.mesh);
const audio = new Ambience();

let world = null;
let burst = null;
let state = 'title';
let themeIdx = 0;
let sizeKey = 'normal';
let mode = 'calm';
let monsterCount = 3;
let invuln = 0;
const cam = { yaw: 0.6, pitch: 0.62, dist: 16, titleYaw: 0.8, pos: new THREE.Vector3(0, 30, 60), look: new THREE.Vector3(0, 4, 0) };
const vel = { x: 0, z: 0 };
let speedNorm = 0;
let hintT = 0, hintCd = 0, exitToastCd = 0, wonT = 0, lastSec = -1, lastCell = -1, mapT = 0;
const keys = new Set();
const joy = { x: 0, y: 0, active: false };

/* ======================= 世界构建 ======================= */
function disposeGroup(g) {
  g.traverse((o) => {
    if (o.geometry) o.geometry.dispose();
    if (o.material) {
      const ms = Array.isArray(o.material) ? o.material : [o.material];
      for (const m of ms) {
        if (m.map && m.map.isCanvasTexture) m.map.dispose();
        if (m.emissiveMap && m.emissiveMap.isCanvasTexture) m.emissiveMap.dispose();
        m.dispose();
      }
    }
  });
}

/* 怪兽出生点：离起点保持安全距离，且在迷宫各区域均匀分布 */
function pickMonsterCells(m, start, exit, dist, count, rng) {
  const buildCand = (minD) => {
    const arr = [];
    for (let j = 0; j < m.H; j++) {
      for (let i = 0; i < m.W; i++) {
        const d = dist[j * m.W + i];
        if (d < minD || (i === exit[0] && j === exit[1])) continue;
        arr.push({ i, j, jitter: rng() * 0.75 });
      }
    }
    return arr;
  };
  let cand = buildCand(4);
  if (cand.length < count) cand = buildCand(3);
  if (cand.length < count) cand = buildCand(2);
  const out = [];
  while (out.length < count && cand.length) {
    let bestIdx = 0, bestScore = -1;
    for (let k = 0; k < cand.length; k++) {
      const c = cand[k];
      let minD = Math.hypot(c.i - start[0], c.j - start[1]) * 0.85;
      for (const p of out) {
        const d = Math.hypot(c.i - p[0], c.j - p[1]);
        if (d < minD) minD = d;
      }
      const score = minD + c.jitter;
      if (score > bestScore) {
        bestScore = score;
        bestIdx = k;
      }
    }
    const chosen = cand.splice(bestIdx, 1)[0];
    out.push([chosen.i, chosen.j]);
  }
  return out;
}

function resetHeroAtStart() {
  const { maze: m, start } = world;
  hero.group.position.set(cellX(m, start[0]), BASE + 0.02, cellZ(m, start[1]));
  const nb0 = neighbors(m, start[0], start[1]);
  if (nb0.length) hero.group.rotation.y = Math.atan2(cellX(m, nb0[0][0]) - cellX(m, start[0]), cellZ(m, nb0[0][1]) - cellZ(m, start[1]));
  hero.clearTrail();
  vel.x = vel.z = 0;
}

function buildWorld() {
  if (world) {
    if (world.skillFX) { world.skillFX.dispose(); world.skills?.reset(); }
    scene.remove(world.group);
    disposeGroup(world.group);
  }
  if (burst) {
    scene.remove(burst.points);
    burst.points.geometry.dispose();
    burst.mat.dispose();
    burst = null;
  }
  const theme = THEMES[themeIdx];
  hero = theme.id === 'classroom' ? stageHero : robeHero; // 五中地图局内也用新角色
  const S = SIZES[sizeKey];
  const seed = (Math.random() * 1e9) | 0;
  const rng = mulberry32(seed);
  const braid = mode === 'monster' ? (sizeKey === 'easy' ? 0.28 : 0.34) : (sizeKey === 'easy' ? 0.05 : 0.1);
  const m = generateMaze(S.n, S.n, rng, braid);
  // 起点固定左下角，出口固定在起点对角（右上角），并确保至少存在多条通路
  const start = [0, m.H - 1];
  const exit = [m.W - 1, 0];
  ensureMultiPath(m, start, exit, rng);
  const group = new THREE.Group();
  const interiorGroup = new THREE.Group(); // 迷宫、星光、出口、怪兽
  const stageGroup = new THREE.Group(); // 主题外围场景（教室），待机时单独显示
  group.add(interiorGroup, stageGroup);
  scene.add(group);
  world = { group, interiorGroup, stageGroup, stageInfo: null, stage: null, standbyShell: null, theme, maze: m, upd: [], sky: null, parts: [], orbs: [], time: 0, collected: 0 };
  const fogColor = new THREE.Color(theme.horizon[0]).lerp(new THREE.Color(theme.horizon[1]), 0.35);
  const ctx = {
    group, rng, seed, maze: m, upd: world.upd, fogColor,
    add: (o) => group.add(o),
    addInterior: (o) => stageGroup.add(o),
    setStageInfo: (info) => { world.stageInfo = info; },
    setStandbyShell: (s) => { world.standbyShell = s; group.add(s); },
    setSky: (s) => { world.sky = s; group.add(s); },
    heightAt: () => BASE,
  };
  theme.build(ctx);
  if (world.stageInfo) {
    world.stage = createStandbyStage(world.stageInfo);
    stageGroup.add(world.stage.group);
  }
  world.boxes = buildMazeMeshes(theme, m, { ...ctx, add: (o) => interiorGroup.add(o) }).boxes;

  scene.fog = new THREE.FogExp2(fogColor, theme.fog.density);
  renderer.toneMappingExposure = theme.exposure;
  post.apply(theme);

  world.parts = theme.particles.map((p, i) => {
    const ps = makeParticles({ ...p, seed: seed + i * 13, fogDensity: theme.fog.density });
    group.add(ps.points);
    return ps;
  });

  // 起点 / 出口 / 星光
  const dist = bfs(m, start[0], start[1]);
  const cells = pickOrbs(m, dist, start, exit, S.orbs, rng);
  const useMP3 = theme.id === 'classroom';
  world.orbUpdate = useMP3 ? updateMP3Orb : updateOrb;
  world.orbs = cells.map(([i, j]) => {
    const o = useMP3 ? makeMP3Orb({ accent: theme.hero }) : makeOrb();
    o.position.set(cellX(m, i), BASE + 1.25, cellZ(m, j));
    o.userData.y0 = BASE + 1.25;
    o.userData.cell = [i, j];
    interiorGroup.add(o);
    return o;
  });
  const ex = makeExit(theme, theme.accent);
  ex.position.set(cellX(m, exit[0]), BASE + 0.02, cellZ(m, exit[1]));
  const nb = neighbors(m, exit[0], exit[1]);
  if (nb.length) {
    const [ni, nj] = nb[0];
    ex.rotation.y = ni !== exit[0] ? Math.PI / 2 : 0;
  }
  interiorGroup.add(ex);
  world.exit = ex;
  world.exitCell = exit;
  world.start = start;
  world.total = cells.length;
  world.explored = new Uint8Array(m.W * m.H);

  // 怪兽模式：巡逻的怪兽
  world.monsters = [];
  world.hp = MAX_HP;
  world.dist = dist;
  world.seed = seed;
  world.talents = null;
  world.skills = null;
  world.skillFX = null;
  invuln = 0;
  // 五中惊梦的怪兽等待机界面选完再生成（见 spawnPatrols），其余主题照旧
  if (mode === 'monster' && theme.id !== 'classroom') {
    pickMonsterCells(m, start, exit, dist, monsterCount, rng).forEach((c, i) => {
      const mo = new Monster(theme.monster, m, c, seed + 911 + i * 37);
      interiorGroup.add(mo.group);
      world.monsters.push(mo);
    });
  }

  hero.setAccent(theme.hero);
  hero.root.visible = true;
  resetHeroAtStart();

  cam.dist = 12.5 + S.n * 0.42;
  cam.pitch = 0.46;
  cam.yaw = hero.group.rotation.y + Math.PI + 0.35;
  lastCell = -1;
  lastSec = -1;
  hintT = 0;
  hintPath.setOpacity(0);
  audio.setTheme(theme.audio);
  syncStandbyShell();
  updateHud();
  drawMap();
}

/* 三种状态各自能看到什么：
 *   标题页（有教学楼外壳的主题）→ 只显示外壳
 *   待机（standby）            → 只显示教室外围和讲台上的新角色，迷宫隐藏
 *   其余                        → 迷宫与外围全部显示 */
function syncStandbyShell() {
  if (!world) return;
  const showShell = state === 'title' && !!world.standbyShell;
  const standby = state === 'standby' && !!world.stage;
  const other = hero === stageHero ? robeHero : stageHero;
  if (world.standbyShell) world.standbyShell.visible = showShell;
  if (world.stageGroup) world.stageGroup.visible = !showShell;
  if (world.interiorGroup) world.interiorGroup.visible = !showShell && !standby;
  hero.group.visible = hero.trail.visible = !showShell && !standby;
  other.group.visible = other.trail.visible = false;
  if (standby) {
    stageHero.group.visible = stageHero.trail.visible = true;
    stageHero.group.position.copy(world.stage.heroPos);
    stageHero.group.rotation.y = world.stage.heroYaw;
    stageHero.setAccent(world.theme.hero);
    stageHero.clearTrail();
  }
}

/* ======================= 玩法 ======================= */
function collide(p, r) {
  for (const b of world.boxes) {
    const dx = p.x - b.x, dz = p.z - b.z;
    if (Math.abs(dx) > b.hx + r || Math.abs(dz) > b.hz + r) continue;
    const cx = clamp(p.x, b.x - b.hx, b.x + b.hx), cz = clamp(p.z, b.z - b.hz, b.z + b.hz);
    const ox = p.x - cx, oz = p.z - cz;
    const d2 = ox * ox + oz * oz;
    if (d2 >= r * r) continue;
    if (d2 > 1e-8) {
      const d = Math.sqrt(d2), push = r - d;
      p.x += (ox / d) * push;
      p.z += (oz / d) * push;
    } else {
      const px = b.hx - Math.abs(dx), pz = b.hz - Math.abs(dz);
      if (px < pz) p.x += (dx > 0 ? 1 : -1) * (px + r);
      else p.z += (dz > 0 ? 1 : -1) * (pz + r);
    }
  }
}

function playerCell() {
  const p = hero.group.position;
  return posToCell(world.maze, p.x, p.z);
}

function reveal() {
  const m = world.maze;
  const [i, j] = playerCell();
  const id = j * m.W + i;
  if (id === lastCell) return;
  lastCell = id;
  world.explored[id] = 1;
  for (const [ni, nj] of neighbors(m, i, j)) world.explored[nj * m.W + ni] = 1;
  drawMap();
}

function updatePlayer(dt) {
  let ix = 0, iz = 0;
  if (keys.has('KeyW') || keys.has('ArrowUp')) iz += 1;
  if (keys.has('KeyS') || keys.has('ArrowDown')) iz -= 1;
  if (keys.has('KeyA') || keys.has('ArrowLeft')) ix -= 1;
  if (keys.has('KeyD') || keys.has('ArrowRight')) ix += 1;
  ix += joy.x;
  iz += joy.y;
  const l = Math.hypot(ix, iz);
  if (l > 1) { ix /= l; iz /= l; }
  const fx = -Math.sin(cam.yaw), fz = -Math.cos(cam.yaw);
  const rx = Math.cos(cam.yaw), rz = -Math.sin(cam.yaw);
  const mul = (world.talents?.speedFactor ?? 1) * (invuln > 0 ? 1 : (world.skills?.speedFactor ?? 1));
  vel.x = damp(vel.x, (fx * iz + rx * ix) * SPEED * mul, 14, dt);
  vel.z = damp(vel.z, (fz * iz + rz * ix) * SPEED * mul, 14, dt);
  const p = hero.group.position;
  p.x += vel.x * dt;
  p.z += vel.z * dt;
  collide(p, 0.42);
  world.talents?.step(dt, p);
  const sp = Math.hypot(vel.x, vel.z);
  speedNorm = clamp(sp / SPEED, 0, 1);
  if (sp > 0.4) {
    let d = Math.atan2(vel.x, vel.z) - hero.group.rotation.y;
    d = Math.atan2(Math.sin(d), Math.cos(d));
    hero.group.rotation.y += d * Math.min(1, dt * 12);
  }
  reveal();

  // 星光
  for (const o of world.orbs) {
    if (o.userData.taken) continue;
    if (Math.hypot(o.position.x - p.x, o.position.z - p.z) < 1.15) {
      o.userData.taken = true;
      world.collected++;
      audio.chime(world.collected - 1);
      updateHud();
      drawMap();
      if (world.collected >= world.total) {
        world.exit.userData.target = 1;
        toast('光门已苏醒，去往光的尽头');
      }
    }
  }
  // 出口
  exitToastCd -= dt;
  const e = world.exit.position;
  if (Math.hypot(e.x - p.x, e.z - p.z) < 1.0) {
    if (world.collected >= world.total) win();
    else if (exitToastCd <= 0) {
      exitToastCd = 3;
      toast(`还有 ${world.total - world.collected} 颗星光在等你`);
    }
  }
}

function showHint() {
  if (state !== 'play' || hintCd > 0) return;
  const m = world.maze;
  const pc = playerCell();
  let target = world.exitCell, best = 1e9;
  const left = world.orbs.filter((o) => !o.userData.taken);
  if (left.length) {
    for (const o of left) {
      const d = Math.abs(o.userData.cell[0] - pc[0]) + Math.abs(o.userData.cell[1] - pc[1]);
      if (d < best) { best = d; target = o.userData.cell; }
    }
  }
  const path = pathCells(m, pc, target);
  const pts = path.map(([i, j]) => new THREE.Vector3(cellX(m, i), BASE + 3.5, cellZ(m, j)));
  hintPath.set(pts);
  hintT = 5.5;
  hintCd = 9;
  audio.hint();
  toast(left.length ? '星光在为你引路' : '光门在等你');
}

function win() {
  state = 'won';
  wonT = 0;
  audio.win();
  const ex = world.exit.position;
  burst = makeParticles({ count: 220, color: world.theme.accent, size: 0.9, fall: -1.8, drift: 0.5, twinkle: 1, opacity: 1, additive: true, box: [3.2, 4.5, 3.2], seed: 7, fogDensity: 0 });
  burst.mat.uniforms.uCenter.value.set(ex.x, ex.y + 4, ex.z);
  scene.add(burst.points);
  keys.clear();
  const key = `lumen-maze:best:${world.theme.id}:${sizeKey}:${mode}`;
  let best = parseFloat(localStorage.getItem(key) || '0');
  const isNew = !best || world.time < best;
  if (isNew) {
    best = world.time;
    try { localStorage.setItem(key, String(best)); } catch (e) { /* 忽略 */ }
  }
  const n = SIZES[sizeKey].n, par = n * n * 1.5;
  const stars = world.time < par * 0.75 ? 3 : world.time < par * 1.25 ? 2 : 1;
  $('winTime').textContent = fmtTime(world.time);
  $('winBest').textContent = isNew ? '新的最佳纪录' : `最佳 ${fmtTime(best)}`;
  $('winStars').innerHTML = [0, 1, 2].map((i) => `<span class="${i < stars ? 'on' : ''}">✦</span>`).join('');
  $('winTitle').textContent = world.theme.name + ' · ' + world.theme.sub;
  setTimeout(() => {
    if (state === 'won') $('win').classList.add('show');
  }, 1500);
}

/* ======================= 怪兽与受伤 ======================= */
function flashHurt() {
  const el = $('flash');
  el.classList.remove('on');
  void el.offsetWidth;
  el.classList.add('on');
}

function hurt(mo) {
  if (invuln > 0 || state !== 'play') return;
  world.hp--;
  invuln = 1.8;
  if (mo.onHitPlayer) mo.onHitPlayer();
  const p = hero.group.position;
  let dx = p.x - mo.pos.x, dz = p.z - mo.pos.z;
  const l = Math.hypot(dx, dz) || 1;
  vel.x = (dx / l) * 9;
  vel.z = (dz / l) * 9;
  audio.hurt();
  audio.bump(0.42); // 音乐暂时更急促，随后自己回落
  flashHurt();
  updateHud();
  drawMap();
  if (world.hp <= 0) lose(mo);
  else toast(`被${mo.name}撞到了，小心！`);
}

function lose(mo) {
  state = 'lost';
  keys.clear();
  invuln = 0;
  hero.root.visible = true;
  audio.lose();
  audio.setBase(0.12);
  $('loseTitle').textContent = `被${mo.name}抓住了`;
  $('loseInfo').textContent = `已收集 ${world.collected} / ${world.total} 颗星光`;
  setTimeout(() => {
    if (state === 'lost') $('lose').classList.add('show');
  }, 900);
}

/* ======================= 界面 ======================= */
let toastTimer = null;
function toast(msg) {
  const el = $('toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 2600);
}

function updateHud() {
  if (!world) return;
  $('hudTheme').textContent = world.theme.name + ' · ' + world.theme.sub;
  $('btnHint').classList.toggle('cool', hintCd > 0);
  $('hearts').textContent = '♥'.repeat(Math.max(0, world.hp)) + '♡'.repeat(Math.max(0, MAX_HP - world.hp));
  $('monInfo').textContent = world.monsters.length ? `${isClassroom() ? '老师' : world.theme.monster.name} × ${world.monsters.length}` : '';
  updateTalentHud();
}

function drawMap() {
  const cv = $('minimap');
  const g = cv.getContext('2d');
  const S = 180;
  g.setTransform(2, 0, 0, 2, 0, 0);
  g.clearRect(0, 0, S, S);
  if (!world) return;
  const m = world.maze, ex = world.explored;
  const pad = 12;
  const cs = (S - pad * 2) / Math.max(m.W, m.H);
  const ox = (S - m.W * cs) / 2, oz = (S - m.H * cs) / 2;
  const seen = (i, j) => i >= 0 && j >= 0 && i < m.W && j < m.H && ex[j * m.W + i];
  for (let j = 0; j < m.H; j++) {
    for (let i = 0; i < m.W; i++) {
      if (!seen(i, j)) continue;
      g.fillStyle = 'rgba(255,255,255,0.20)';
      g.fillRect(ox + i * cs, oz + j * cs, cs + 0.5, cs + 0.5);
    }
  }
  g.strokeStyle = 'rgba(255,255,255,0.9)';
  g.lineWidth = 1.6;
  g.beginPath();
  for (let j = 0; j < m.H; j++) {
    for (let i = 0; i < m.W; i++) {
      if (!seen(i, j)) continue;
      const x = ox + i * cs, z = oz + j * cs;
      if (m.hW[j][i] && (j === 0 || seen(i, j - 1))) { g.moveTo(x, z); g.lineTo(x + cs, z); }
      if (m.hW[j + 1][i] && (j === m.H - 1 || seen(i, j + 1))) { g.moveTo(x, z + cs); g.lineTo(x + cs, z + cs); }
      if (m.vW[j][i] && (i === 0 || seen(i - 1, j))) { g.moveTo(x, z); g.lineTo(x, z + cs); }
      if (m.vW[j][i + 1] && (i === m.W - 1 || seen(i + 1, j))) { g.moveTo(x + cs, z); g.lineTo(x + cs, z + cs); }
    }
  }
  g.stroke();
  for (const o of world.orbs) {
    const [i, j] = o.userData.cell;
    if (o.userData.taken || !seen(i, j)) continue;
    g.fillStyle = '#ffe08a';
    g.beginPath();
    g.arc(ox + (i + 0.5) * cs, oz + (j + 0.5) * cs, Math.max(2, cs * 0.2), 0, Math.PI * 2);
    g.fill();
  }
  for (const mo of world.monsters) {
    const [mi, mj] = mo.cell;
    if (!seen(mi, mj)) continue;
    g.fillStyle = '#ff6b81';
    g.beginPath();
    g.arc(ox + (mi + 0.5) * cs, oz + (mj + 0.5) * cs, Math.max(2.2, cs * 0.24), 0, Math.PI * 2);
    g.fill();
  }
  const [ei, ej] = world.exitCell;  if (seen(ei, ej)) {
    g.strokeStyle = world.theme.accent;
    g.lineWidth = 2;
    g.beginPath();
    g.arc(ox + (ei + 0.5) * cs, oz + (ej + 0.5) * cs, cs * 0.32, 0, Math.PI * 2);
    g.stroke();
  }
  const [pi, pj] = playerCell();
  const px = ox + (pi + 0.5) * cs, pz = oz + (pj + 0.5) * cs;
  g.save();
  g.translate(px, pz);
  g.rotate(-hero.group.rotation.y + Math.PI);
  g.fillStyle = world.theme.accent;
  g.beginPath();
  g.moveTo(0, -cs * 0.36);
  g.lineTo(cs * 0.26, cs * 0.26);
  g.lineTo(0, cs * 0.1);
  g.lineTo(-cs * 0.26, cs * 0.26);
  g.closePath();
  g.fill();
  g.restore();
}

/* ---- 背景快速渐变：先把当前画面截下来盖在上面，重建世界后再淡出 ---- */
const ghost = $('ghost');
function switchWorld(rebuild) {
  try {
    post.composer.render(0);
    ghost.width = canvas.width;
    ghost.height = canvas.height;
    ghost.getContext('2d').drawImage(canvas, 0, 0);
    ghost.style.transition = 'none';
    ghost.style.opacity = '1';
  } catch (e) { /* 忽略 */ }
  rebuild();
  requestAnimationFrame(() => requestAnimationFrame(() => {
    ghost.style.transition = 'opacity .5s ease';
    ghost.style.opacity = '0';
  }));
}

/* ---- 胶囊切换：两个胶囊之间拉出一团液态变形的过渡，两端同时挤压回弹 ---- */
function morphCapsule(from, to) {
  if (!from || !to || from === to) return;
  const a = from.getBoundingClientRect(), b = to.getBoundingClientRect();
  const g = document.createElement('div');
  g.className = 'morph';
  const bg = (el) => el.style.getPropertyValue('--bg') || 'rgba(255,255,255,.32)';
  g.innerHTML = `<span style="background:${bg(from)}"></span><span style="background:${bg(to)};opacity:0"></span>`;
  g.style.left = a.left + 'px';
  g.style.top = a.top + 'px';
  g.style.width = a.width + 'px';
  g.style.height = a.height + 'px';
  $('morphLayer').appendChild(g);
  const cx = (a.left + a.width / 2 + b.left + b.width / 2) / 2, cy = (a.top + b.top) / 2;
  const span = Math.max(a.width, b.width) + Math.abs(a.left + a.width / 2 - (b.left + b.width / 2)) * 0.4;
  const thin = Math.min(a.height, b.height) * 0.62;
  g.animate(
    [
      { left: a.left + 'px', top: a.top + 'px', width: a.width + 'px', height: a.height + 'px', opacity: 0.85 },
      { left: cx - span / 2 + 'px', top: cy - thin / 2 + 'px', width: span + 'px', height: thin + 'px', opacity: 0.7, offset: 0.5 },
      { left: b.left + 'px', top: b.top + 'px', width: b.width + 'px', height: b.height + 'px', opacity: 0 },
    ],
    { duration: 560, easing: 'cubic-bezier(.35,.05,.25,1)' }
  ).onfinish = () => g.remove();
  g.children[1].animate([{ opacity: 0 }, { opacity: 1 }], { duration: 560, easing: 'ease-in' });
  const rest = (el) => (el.classList.contains('card') && el.classList.contains('on') ? 'translateY(-4px) scale(1)' : 'scale(1)');
  from.animate(
    [{ transform: rest(from) }, { transform: 'translateY(-1px) scale(.88, 1.14)' }, { transform: 'translateY(0) scale(1)' }],
    { duration: 460, easing: 'ease-out' }
  );
  to.animate(
    [{ transform: 'scale(1.14, .8)' }, { transform: 'scale(.94, 1.1)' }, { transform: rest(to) }],
    { duration: 620, easing: 'cubic-bezier(.2,.9,.3,1.25)' }
  );
}

/* ---- 点击胶囊：吃到光束的音效 + 一道扫光 ---- */
function clickFx(el) {
  audio.init();
  audio.resume();
  audio.pick();
  if (el) {
    el.classList.remove('sweep');
    void el.offsetWidth;
    el.classList.add('sweep');
  }
}

const monMax = () => clamp(Math.floor((SIZES[sizeKey].n * SIZES[sizeKey].n) / 8), 2, 12);
function setMonsterCount(n) {
  monsterCount = clamp(n, 1, monMax());
  $('monCount').textContent = String(monsterCount);
}

/* 怪兽数量步进器只在其他主题的惊梦模式显示；五中的老师组合改在待机界面里选 */
function syncMonWrap() {
  $('monWrap').classList.toggle('hide', mode !== 'monster' || THEMES[themeIdx].id === 'classroom');
}

/* 标题页文案：五中地图里把“怪兽”说成“老师” */
function syncModeLabels() {
  const cls = isClassroom();
  const desc = document.querySelector('#modes .mode:nth-child(2) i');
  if (desc) desc.textContent = cls ? '老师巡逻' : MODES.monster.desc;
  const lab = document.querySelector('#monWrap .lab');
  if (lab) lab.textContent = cls ? '老师' : '怪兽';
  $('monMinus').title = cls ? '减少老师' : '减少怪兽';
  $('monPlus').title = cls ? '增加老师' : '增加怪兽';
}

function selectTheme(i, rebuild = true) {
  themeIdx = i;
  syncTrack();
  document.querySelectorAll('.card').forEach((c, k) => c.classList.toggle('on', k === i));
  const th = THEMES[i];
  document.documentElement.style.setProperty('--accent', th.accent);
  $('themeDesc').textContent = th.desc;
  syncMonWrap();
  syncModeLabels();
  if (rebuild && state === 'title') switchWorld(buildWorld);
}

/* 五中 + 惊梦：先进入待机界面（选天赋和怪物），其余组合直接开局 */
const needsStandby = () => state === 'title' && mode === 'monster' && !!world?.stage;

function leaveStandby() {
  document.body.classList.remove('standby');
  $('standby').classList.remove('show');
}

/* 待机界面的两步选择：先选天赋（一局只能选一个），再选怪物（自由组合，上限 8 只）。
 * 数据来自 hero-replacement/talents 与 monster-replacement/patrol；图标 / 头像由构建脚本内嵌。 */
const SB_MON_MAX = 8;
const SB_TALENTS = Object.entries(TALENTS).map(([id, t]) => ({
  id,
  name: teach(t.name),
  key: id === 'sprint' ? 'Q' : id === 'jump' ? 'E' : '被动',
  flavor: teach(t.flavor),
  detail: teach(t.detail),
  icon: ASSETS.talents[id] || t.icon,
}));
const SB_MONSTERS = PATROLS.map((d) => ({
  id: d.kind,
  name: teach(d.name),
  tag: teach(d.skillName),
  quote: teach(d.quote),
  detail: teach(d.detail),
  icon: ASSETS.patrols[d.kind] || d.avatar,
}));
const sb = { step: 0, talent: null, monsters: {}, focus: null };
SB_MONSTERS.forEach((m) => { sb.monsters[m.id] = 0; });
const sbTotal = () => SB_MONSTERS.reduce((n, m) => n + sb.monsters[m.id], 0);
const sbIcon = (t, fallback) => (t.icon ? `<img src="${t.icon}" alt="">` : fallback);

function sbBuild() {
  const tw = $('sbTalents');
  SB_TALENTS.forEach((t) => {
    const el = document.createElement('button');
    el.className = 'sb-card';
    el.dataset.id = t.id;
    el.innerHTML = `<span class="sb-ico">${sbIcon(t, '✦')}</span><span class="sb-txt"><b>${t.name}</b><span>${t.flavor}</span></span><span class="sb-tag">${t.key}</span><span class="sb-check">✓</span>`;
    el.addEventListener('click', () => { clickFx(el); sb.talent = t.id; sb.focus = t.id; sbSync(); });
    tw.appendChild(el);
  });
  const mw = $('sbMonsters');
  SB_MONSTERS.forEach((m) => {
    const el = document.createElement('div');
    el.className = 'sb-card';
    el.dataset.id = m.id;
    el.innerHTML = `<span class="sb-ico">${sbIcon(m, '◆')}</span><span class="sb-txt"><b>${m.name}</b><span>${m.quote}</span></span>`
      + `<span class="sb-count"><button class="sb-dec" aria-label="减少">−</button><b>0</b><button class="sb-inc" aria-label="增加">+</button></span>`;
    const set = (d) => {
      const cur = sb.monsters[m.id];
      const n = clamp(cur + d, 0, Math.max(0, SB_MON_MAX - sbTotal() + cur));
      sb.focus = m.id;
      if (n === cur) { sbSync(); return false; }
      sb.monsters[m.id] = n;
      sbSync();
      return true;
    };
    el.addEventListener('click', () => { if (set(sb.monsters[m.id] ? -1 : 1)) clickFx(el); });
    el.querySelector('.sb-dec').addEventListener('click', (e) => { e.stopPropagation(); if (set(-1)) clickFx(null); });
    el.querySelector('.sb-inc').addEventListener('click', (e) => { e.stopPropagation(); if (set(1)) clickFx(null); });
    mw.appendChild(el);
  });
}

function sbSync() {
  const st = $('standby');
  const total = sbTotal();
  st.dataset.step = String(sb.step);
  st.querySelectorAll('.sb-step').forEach((el) => {
    const k = +el.dataset.step;
    el.classList.toggle('on', k === sb.step);
    el.classList.toggle('done', k < sb.step);
  });
  st.querySelectorAll('.sb-page').forEach((el) => el.classList.toggle('show', +el.dataset.page === sb.step));
  st.querySelectorAll('#sbTalents .sb-card').forEach((el) => el.classList.toggle('on', sb.talent === el.dataset.id));
  st.querySelectorAll('#sbMonsters .sb-card').forEach((el) => {
    const n = sb.monsters[el.dataset.id];
    el.classList.toggle('on', n > 0);
    el.querySelector('.sb-count b').textContent = String(n);
    el.querySelector('.sb-dec').disabled = n <= 0;
    el.querySelector('.sb-inc').disabled = total >= SB_MON_MAX;
  });
  $('sbSum').innerHTML = `<span>已选 <b>${total}</b> 位</span><span>上限 ${SB_MON_MAX} 位</span>`;
  const det = $('sbDetail');
  if (sb.step === 0) {
    const t = SB_TALENTS.find((x) => x.id === (sb.talent || sb.focus));
    det.innerHTML = t ? `<b>${t.name}</b><i>${t.flavor}</i><span>${t.detail}</span>` : '<span>点选一张天赋卡查看详情</span>';
  } else {
    const m = SB_MONSTERS.find((x) => x.id === sb.focus) || SB_MONSTERS.find((x) => sb.monsters[x.id] > 0);
    det.innerHTML = m ? `<b>${m.name} · ${m.tag}</b><i>${m.quote}</i><span>${m.detail}</span>` : '<span>点选一张老师卡查看详情</span>';
  }
  $('sbHint').textContent = sb.step === 0
    ? (sb.talent ? `已选：${SB_TALENTS.find((x) => x.id === sb.talent).name}（点其他卡可更换）` : '一局只能选 1 项天赋')
    : (total ? `已选 ${total} 位，最多 ${SB_MON_MAX} 位` : `至少选 1 位老师，最多 ${SB_MON_MAX} 位`);
  $('sbNext').disabled = !sb.talent;
  $('sbGo').disabled = total <= 0;
}

/* 按待机界面的选择生成巡逻队，并启用巡逻技能控制器。
 * 没有选择时（直接开局 / 调试用）默认四名角色各一只。 */
function spawnPatrols() {
  const m = world.maze;
  for (const mo of world.monsters) mo.group.removeFromParent();
  world.monsters.length = 0;
  if (world.skillFX) { world.skillFX.dispose(); world.skillFX = null; }
  if (world.skills) { world.skills.reset(); world.skills = null; }
  const list = [];
  for (const d of PATROLS) for (let k = 0; k < (sb.monsters[d.kind] || 0); k++) list.push(d);
  if (!list.length) PATROLS.forEach((d) => list.push(d));
  const rng = mulberry32((world.seed + 911) | 0);
  pickMonsterCells(m, world.start, world.exitCell, world.dist, list.length, rng).forEach((c, i) => {
    const def = list[i % list.length];
    const mo = new Monster({ ...def, makeModel: () => createPatrolModel(def.kind) }, m, c, world.seed + 911 + i * 37);
    world.interiorGroup.add(mo.group);
    world.monsters.push(mo);
  });
  world.skills = new PatrolSkills({ maze: m, monsters: world.monsters, seed: world.seed, config: { playerSpeed: SPEED, throwRange: 2 } });
  world.skillFX = createSkillEffects(world.interiorGroup, world.skills);
}

/* 五中主题播放专属 BGM，其余主题回到程序化音乐 */
function syncTrack() {
  audio.setTrack(isClassroom() ? (ASSETS.tracks.classroom || null) : null);
}

/* HUD 上的天赋状态：按键、名称、冷却 / 剩余次数 / 隐身进度 */
let talentHudTxt = '';
function updateTalentHud() {
  const pill = $('talentPill');
  const t = world?.talents;
  if (!t || state !== 'play') {
    if (pill.style.display !== 'none') pill.style.display = 'none';
    talentHudTxt = '';
    return;
  }
  const id = [...t.enabled][0];
  let key = '被动', txt = '';
  if (id === 'sprint') {
    key = 'Q';
    txt = t.sprintLeft > 0 ? `加速中 ${t.sprintLeft.toFixed(1)}s` : (t.sprintCooldown > 0 ? `冷却 ${Math.ceil(t.sprintCooldown)}s` : '就绪');
  } else if (id === 'jump') {
    key = 'E';
    txt = t.jumpsLeft <= 0 ? '已用完' : (t.jumpCooldown > 0 ? `冷却 ${Math.ceil(t.jumpCooldown)}s · 剩 ${t.jumpsLeft} 次` : `就绪 · 剩 ${t.jumpsLeft} 次`);
  } else {
    txt = t.hidden ? '隐身中' : `静止 ${Math.min(TALENTS.disguise.delay, t.still).toFixed(1)} / ${TALENTS.disguise.delay}s`;
  }
  const full = `${key}|${TALENTS[id].name}|${txt}`;
  if (full === talentHudTxt) return;
  talentHudTxt = full;
  pill.style.display = 'flex';
  $('talentKey').textContent = key;
  $('talentName').textContent = TALENTS[id].name;
  $('talentState').textContent = txt;
}

function sbSetStep(k) {
  if (k === sb.step || k < 0 || k > 1) return;
  if (k > sb.step && !sb.talent) return; // 先选天赋才能进入怪物页
  const page = $('standby').querySelector(`.sb-page[data-page="${k}"]`);
  page.classList.toggle('back', k < sb.step);
  sb.step = k;
  sbSync();
}

function enterStandby() {
  if (!world?.stage) { beginPlay(); return; }
  const enter = () => {
    audio.init();
    audio.resume();
    audio.setTheme(world.theme.audio);
    audio.setBase(0.14);
    audio.urge = 0;
    audio.setOn(audio.on);
    state = 'standby';
    keys.clear();
    invuln = 0;
    syncStandbyShell();
    standbyCam(_dp, _dl);
    cam.pos.copy(_dp);
    cam.look.copy(_dl);
    sb.step = 0;
    sb.focus = sb.talent;
    sbSync();
    document.body.classList.add('standby');
    $('standby').classList.add('show');
  };
  if (state === 'title' && world.standbyShell) switchWorld(enter);
  else enter();
}

function startGame() {
  if (needsStandby()) enterStandby();
  else beginPlay();
}

function beginPlay() {
  const enter = () => {
    audio.init();
    audio.resume();
    audio.setTheme(world.theme.audio);
    audio.setBase(mode === 'monster' ? 0.32 : 0);
    audio.urge = 0;
    audio.setOn(audio.on);
    // 五中讲台与局内共用同一角色，初始化天赋前先恢复迷宫起点。
    const fromStage = state === 'standby' && hero === stageHero;
    if (fromStage) resetHeroAtStart();
    if (isClassroom() && mode === 'monster') {
      spawnPatrols();
      world.talents = new HeroTalents({ maze: world.maze, position: hero.group.position, enabled: [sb.talent || SB_TALENTS[0].id] });
      updateHud();
      drawMap();
    }
    state = 'play';
    invuln = 0;
    hero.root.visible = true;
    leaveStandby();
    syncStandbyShell();
    if (fromStage) updateCamera(10);
    document.body.classList.add('playing');
    $('win').classList.remove('show');
    $('lose').classList.remove('show');
    world.time = 0;
    toast(mode === 'monster' ? (isClassroom() ? '躲开巡逻的老师，收集全部星光' : '躲开巡逻的怪兽，收集全部星光') : '收集全部星光，唤醒光门');
  };
  if ((state === 'title' && world?.standbyShell) || state === 'standby') switchWorld(enter);
  else enter();
}

function toTitle() {
  state = 'title';
  audio.setBase(0);
  leaveStandby();
  document.body.classList.remove('playing');
  $('win').classList.remove('show');
  $('lose').classList.remove('show');
  buildWorld();
}

function buildUI() {
  const wrap = $('themes');
  THEMES.forEach((th, i) => {
    const el = document.createElement('button');
    el.className = 'card';
    el.style.setProperty('--bg', th.css);
    el.style.setProperty('--acc', th.accent);
    el.innerHTML = `<svg viewBox="0 0 24 24"><path d="${th.glyph}"/></svg><b>${th.name}</b><i>${th.sub}</i>`;
    el.addEventListener('click', () => {
      const prev = wrap.querySelector('.card.on');
      clickFx(el);
      selectTheme(i);
      morphCapsule(prev, el);
    });
    wrap.appendChild(el);
  });
  const sw = $('sizes');
  Object.entries(SIZES).forEach(([k, s]) => {
    const el = document.createElement('button');
    el.className = 'size' + (k === sizeKey ? ' on' : '');
    el.innerHTML = `<b>${s.name}</b><i>${s.desc}</i>`;
    el.addEventListener('click', () => {
      if (sizeKey === k) { clickFx(el); return; }
      const prev = sw.querySelector('.size.on');
      sizeKey = k;
      sw.querySelectorAll('.size').forEach((b) => b.classList.toggle('on', b === el));
      setMonsterCount(monsterCount);
      clickFx(el);
      morphCapsule(prev, el);
      if (state === 'title') switchWorld(buildWorld);
    });
    sw.appendChild(el);
  });
  const mw = $('modes');
  Object.entries(MODES).forEach(([k, s]) => {
    const el = document.createElement('button');
    el.className = 'mode' + (k === mode ? ' on' : '');
    el.innerHTML = `<b>${s.name}</b><i>${s.desc}</i>`;
    el.addEventListener('click', () => {
      if (mode === k) { clickFx(el); return; }
      const prev = mw.querySelector('.mode.on');
      mode = k;
      mw.querySelectorAll('.mode').forEach((b) => b.classList.toggle('on', b === el));
      document.body.classList.toggle('monster', k === 'monster');
      syncMonWrap();
      clickFx(el);
      morphCapsule(prev, el);
      if (state === 'title') switchWorld(buildWorld);
    });
    mw.appendChild(el);
  });
  const step = (d) => {
    clickFx(null);
    setMonsterCount(monsterCount + d);
    if (state === 'title') switchWorld(buildWorld);
  };
  $('monMinus').addEventListener('click', () => step(-1));
  $('monPlus').addEventListener('click', () => step(1));
  $('startBtn').addEventListener('click', () => { clickFx($('startBtn')); startGame(); });
  $('btnBack').addEventListener('click', toTitle);
  $('btnHint').addEventListener('click', showHint);
  $('btnMap').addEventListener('click', () => $('mapWrap').classList.toggle('off'));
  const toggleMusic = () => {
    audio.init();
    audio.resume();
    audio.setOn(!audio.on);
    document.body.classList.toggle('muted', !audio.on);
  };
  $('btnMusic').addEventListener('click', toggleMusic);
  $('btnMusic2').addEventListener('click', toggleMusic);
  $('btnAgain').addEventListener('click', () => { buildWorld(); startGame(); });
  $('btnNext').addEventListener('click', () => {
    clickFx(null);
    selectTheme((themeIdx + 1) % THEMES.length, false);
    buildWorld();
    startGame();
  });
  $('btnHome').addEventListener('click', toTitle);
  $('btnRetry').addEventListener('click', () => { buildWorld(); startGame(); });
  $('btnLoseHome').addEventListener('click', toTitle);
  sbBuild();
  sbSync();
  $('sbNext').addEventListener('click', () => { if (!sb.talent) return; clickFx($('sbNext')); sbSetStep(1); });
  $('sbPrev').addEventListener('click', () => { clickFx($('sbPrev')); sbSetStep(0); });
  $('sbGo').addEventListener('click', () => { if (sbTotal() <= 0) return; clickFx($('sbGo')); beginPlay(); });
  $('sbBack').addEventListener('click', () => { clickFx(null); toTitle(); });
  $('standby').querySelectorAll('.sb-step').forEach((el) => el.addEventListener('click', () => { clickFx(null); sbSetStep(+el.dataset.step); }));
}

/* ======================= 输入 ======================= */
function bindInput() {
  window.addEventListener('keydown', (e) => {
    if (e.repeat) return;
    keys.add(e.code);
    if (state === 'play') {
      if (e.code === 'KeyH') showHint();
      if (e.code === 'KeyM') $('mapWrap').classList.toggle('off');
      if (e.code === 'KeyQ' && world.talents?.sprint()) { audio.pick(); toast('泡面吃涨了，脚下生风！'); }
      if (e.code === 'KeyE' && world.talents) {
        const sp = Math.hypot(vel.x, vel.z);
        let dx = sp > 0.5 ? vel.x : Math.sin(hero.group.rotation.y);
        let dz = sp > 0.5 ? vel.z : Math.cos(hero.group.rotation.y);
        if (Math.abs(dx) >= Math.abs(dz)) { dx = Math.sign(dx); dz = 0; } else { dz = Math.sign(dz); dx = 0; }
        if (world.talents.jump(hero.group.position, dx, dz)) { audio.pick(); hero.clearTrail(); toast('羽球达人，越过一面墙！'); }
      }
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
    }
    if (e.code === 'Enter') {
      if (state === 'title') startGame();
      else if (state === 'standby') {
        if (sb.step === 0) { if (sb.talent) { clickFx(null); sbSetStep(1); } }
        else if (sbTotal() > 0) beginPlay();
      }
    }
    if (e.code === 'Escape' && state === 'standby') toTitle();
  });
  window.addEventListener('keyup', (e) => keys.delete(e.code));
  window.addEventListener('blur', () => keys.clear());

  let drag = null;
  canvas.addEventListener('pointerdown', (e) => {
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY };
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!drag || drag.id !== e.pointerId) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    drag.x = e.clientX;
    drag.y = e.clientY;
    cam.yaw -= dx * 0.006;
    cam.pitch = clamp(cam.pitch + dy * 0.005, 0.3, 1.42);
  });
  const end = (e) => { if (drag && drag.id === e.pointerId) drag = null; };
  canvas.addEventListener('pointerup', end);
  canvas.addEventListener('pointercancel', end);
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    cam.dist = clamp(cam.dist + e.deltaY * 0.012, 6, 34);
  }, { passive: false });

  // 触屏摇杆
  const j = $('joy'), knob = $('knob');
  let jid = null, jc = { x: 0, y: 0 };
  const setKnob = () => { knob.style.transform = `translate(${joy.x * 26}px, ${-joy.y * 26}px)`; };
  j.addEventListener('pointerdown', (e) => {
    jid = e.pointerId;
    const r = j.getBoundingClientRect();
    jc = { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    j.setPointerCapture(e.pointerId);
    joy.active = true;
  });
  j.addEventListener('pointermove', (e) => {
    if (e.pointerId !== jid) return;
    const R = 46;
    let dx = (e.clientX - jc.x) / R, dy = (e.clientY - jc.y) / R;
    const l = Math.hypot(dx, dy);
    if (l > 1) { dx /= l; dy /= l; }
    joy.x = dx;
    joy.y = -dy;
    setKnob();
  });
  const jend = (e) => {
    if (e.pointerId !== jid) return;
    jid = null;
    joy.x = joy.y = 0;
    joy.active = false;
    setKnob();
  };
  j.addEventListener('pointerup', jend);
  j.addEventListener('pointercancel', jend);

  window.addEventListener('resize', applySize);
}

/* ======================= 主循环 ======================= */
const _dp = new THREE.Vector3(), _dl = new THREE.Vector3();
let swayT = 0;

/* 待机界面的固定机位。
 * 宽屏：角色在画面左侧三分之一处，右侧留给面板；窗口太窄时沿视线把镜头拉远。
 * 窄屏（与 CSS 断点一致，面板移到底部）：镜头拉远并下压，让黑板和角色都落在面板上方。 */
const _probe = new THREE.PerspectiveCamera();
const _pv = new THREE.Vector3();
/* 待机界面的固定机位：窄屏时面板在底部，镜头拉远并整体下移，让角色始终落在面板上方 */
function standbyCam(pos, look) {
  const st = world.stage;
  const narrow = window.innerWidth <= 820;
  const k = narrow ? 1.65 : Math.max(1, 1.6 / camera.aspect);
  pos.copy(st.camPos).sub(st.look).multiplyScalar(k).add(st.look);
  look.copy(st.look);
  if (!narrow) return;
  const panel = document.querySelector('#standby .sb-panel');
  const vh = window.innerHeight;
  const top = panel ? panel.getBoundingClientRect().top : vh;
  _probe.fov = camera.fov;
  _probe.aspect = camera.aspect;
  _probe.near = camera.near;
  _probe.far = camera.far;
  _probe.position.copy(pos);
  _probe.lookAt(look);
  _probe.updateProjectionMatrix();
  _probe.updateMatrixWorld();
  const feet = stageHero.group.position;
  _pv.copy(feet).project(_probe);
  const feetPx = (1 - _pv.y) / 2 * vh;
  const wantPx = top - vh * 0.07;
  if (feetPx > wantPx) {
    const dist = pos.distanceTo(feet);
    const worldPerPx = (2 * dist * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2)) / vh;
    const drop = (feetPx - wantPx) * worldPerPx;
    pos.y -= drop;
    look.y -= drop;
  }
}

function updateCamera(dt) {
  const m = world.maze;
  if (state === 'title') {
    cam.titleYaw += dt * 0.06;
    const R = Math.hypot(m.hw, m.hh);
    const hasShell = !!world.standbyShell;
    const rad = hasShell ? R * 1.62 + 36 : R * 1.4 + 30;
    const h = hasShell ? rad * 0.34 : rad * 0.3;
    _dp.set(Math.sin(cam.titleYaw) * rad, h, Math.cos(cam.titleYaw) * rad);
    _dl.set(0, hasShell ? 4.2 : 0.5, 0);
  } else if (state === 'standby' && world.stage) {
    standbyCam(_dp, _dl);
    swayT += dt;
    _dp.x += Math.sin(swayT * 0.45) * 0.14;
    _dp.y += Math.sin(swayT * 0.6) * 0.05;
  } else if (state === 'won') {
    cam.yaw += dt * 0.25;
    const p = hero.group.position;
    const cp = Math.cos(0.38), sp = Math.sin(0.38), d = 9;
    _dp.set(p.x + Math.sin(cam.yaw) * cp * d, p.y + 1 + sp * d, p.z + Math.cos(cam.yaw) * cp * d);
    _dl.set(p.x, p.y + 0.5, p.z);
  } else {
    const p = hero.group.position;
    const cp = Math.cos(cam.pitch), sp = Math.sin(cam.pitch);
    _dp.set(p.x + Math.sin(cam.yaw) * cp * cam.dist, p.y + 1.2 + sp * cam.dist, p.z + Math.cos(cam.yaw) * cp * cam.dist);
    const k = clamp((cam.pitch - 0.3) / 1.0, 0, 1);
    _dl.set(p.x, p.y + lerp(4.2, 1.2, k), p.z);
  }
  const lam = state === 'play' ? 14 : state === 'standby' ? 3.2 : 1.8;
  const a = 1 - Math.exp(-lam * dt);
  cam.pos.lerp(_dp, a);
  cam.look.lerp(_dl, state === 'play' ? 1 - Math.exp(-16 * dt) : a);
  camera.position.copy(cam.pos);
  camera.lookAt(cam.look);
}

function applySize() {
  const w = window.innerWidth, h = window.innerHeight;
  renderer.setPixelRatio(curPR);
  renderer.setSize(w, h);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  post.resize(w, h, curPR);
}

/* 帧率不足时自动降低渲染分辨率，保证流畅 */
let accT = 0, accN = 0;
function adapt(rawDt) {
  if (navigator.webdriver || rawDt > 0.25) return;
  accT += rawDt;
  accN++;
  if (accN < 120) return;
  const avg = accT / accN;
  accT = 0;
  accN = 0;
  if (avg > 1 / 40 && curPR > 0.7) {
    curPR = Math.max(0.7, curPR * 0.85);
    applySize();
  }
}

let last = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  const rawDt = (now - last) / 1000;
  const dt = Math.min(0.05, rawDt);
  last = now;
  adapt(rawDt);
  if (!world) return;
  G.uTime.value += dt;
  const t = G.uTime.value;

  if (state === 'play') {
    updatePlayer(dt);
    updateTalentHud();
    world.time += dt;
    const sec = Math.floor(world.time);
    if (sec !== lastSec) {
      lastSec = sec;
      $('timer').textContent = fmtTime(world.time);
    }
    hintCd = Math.max(0, hintCd - dt);
    if (hintCd === 0) $('btnHint').classList.remove('cool');
  } else {
    speedNorm = 0;
    if (state === 'won') {
      wonT += dt;
      const p = hero.group.position;
      p.y = BASE + 0.02 + Math.min(3.2, wonT * 1.3);
      hero.group.rotation.y += dt * 1.4;
    }
  }
  if (state !== 'won' && state !== 'standby') hero.group.position.y = BASE + 0.02;
  hero.update(dt, speedNorm);
  if (state === 'standby' && stageHero !== hero) stageHero.update(dt, 0);

  if (world.monsters.length) {
    const pp = hero.group.position;
    let pc = state === 'play' ? playerCell() : null;
    if (state === 'play' && world.skills) {
      pc = world.skills.step(dt, pp, { invulnerable: invuln > 0, hidden: !!world.talents?.hidden });
      world.skillFX?.sync();
    }
    const mw = world.maze.W;
    for (const mo of world.monsters) {
      const occupied = new Set();
      for (const other of world.monsters) {
        if (other === mo) continue;
        occupied.add(other.cell[1] * mw + other.cell[0]);
        if (other.nextCell) occupied.add(other.nextCell[1] * mw + other.nextCell[0]);
      }
      const d = mo.update(dt, t, pc, pp, collide, occupied);
      if (state === 'play' && d < HIT_R) { world.talents?.onContact(); hurt(mo); }
    }
    mapT -= dt;
    if (mapT <= 0) { mapT = 0.3; drawMap(); }
  }
  if (invuln > 0) {
    invuln = Math.max(0, invuln - dt);
    hero.root.visible = invuln === 0 || Math.floor(invuln * 14) % 2 === 0;
  }

  for (const f of world.upd) f(dt, t);
  for (const o of world.orbs) world.orbUpdate(o, dt, t);
  updateExit(world.exit, dt, t);

  if (hintT > 0) {
    hintT -= dt;
    hintPath.setOpacity(smoothstep(0, 1.2, hintT) * (0.75 + 0.25 * Math.sin(t * 6)));
  } else hintPath.setOpacity(0);

  updateCamera(dt);
  G.uPlayer.value.set(hero.group.position.x, hero.group.position.y + 1.0, hero.group.position.z);
  if (state === 'title' || state === 'standby') G.uPlayer.value.set(0, -999, 0);
  if (world.sky) world.sky.position.copy(camera.position);
  const pcenter = state === 'title' ? _dl : state === 'standby' ? stageHero.group.position : hero.group.position;
  for (const p of world.parts) p.mat.uniforms.uCenter.value.copy(pcenter);
  post.composer.render(dt);
}

/* ======================= 启动 ======================= */
buildUI();
bindInput();
const qs = new URLSearchParams(location.search);
if (qs.has('theme')) themeIdx = clamp(parseInt(qs.get('theme'), 10) || 0, 0, THEMES.length - 1);
if (qs.has('size') && SIZES[qs.get('size')]) sizeKey = qs.get('size');
if (qs.get('mode') === 'monster') mode = 'monster';
selectTheme(themeIdx, false);
setMonsterCount(qs.has('mon') ? parseInt(qs.get('mon'), 10) || 3 : monsterCount);
document.body.classList.toggle('monster', mode === 'monster');
document.querySelectorAll('.mode').forEach((b, k) => b.classList.toggle('on', (k === 1) === (mode === 'monster')));
syncMonWrap();
buildWorld();
if (qs.get('play') === '1') beginPlay(); // 直接开局，保留给自动化测试
if (qs.get('standby') === '1') enterStandby();
requestAnimationFrame((n) => {
  last = n;
  frame(n);
  setTimeout(() => $('veil').classList.add('hide'), 120);
});

window.__lumen = {
  get world() { return world; },
  get state() { return state; },
  get mode() { return mode; },
  get hero() { return hero; },
  cam, G, camera, renderer, audio, standby: sb, stageHero, robeHero,
  selectTheme, startGame, beginPlay, enterStandby, toTitle, buildWorld, showHint, setMonsterCount, hurt, playerCell,
  teleport(i, j) {
    const m = world.maze;
    hero.group.position.set(cellX(m, i), BASE + 0.02, cellZ(m, j));
    lastCell = -1;
    reveal();
  },
  setCam(yaw, pitch, dist) { cam.yaw = yaw; cam.pitch = pitch; cam.dist = dist; },
  snapCam() { updateCamera(10); },
};
