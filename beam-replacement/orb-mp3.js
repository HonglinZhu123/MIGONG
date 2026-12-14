// 光束替换 · MP3 星光
// 用一只小 MP3 播放器替换游戏里传统的星光（发光二十面体 + 光柱）。
//
// 接口与 src/objects.js 的 makeOrb / updateOrb 完全一致：
//   makeOrb(opt)      -> THREE.Group，userData 字段保持不变（taken / k / ph / y0 / cell 由外部写入）
//   updateOrb(o,dt,t) -> 悬浮自转；userData.taken 置 true 后播放收集动画并隐藏
// 因此 main.js 只需要换导入来源，不用改任何调用逻辑。
//
// 只依赖 three，不依赖 env.js / sky.js / util.js，可以整份拷贝到任何 Three.js 项目里用。

import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

/* 机身原始尺寸 1.2 × 1.5 × 0.3，乘以 SCALE 后约 0.74 × 0.93，
   接近原星光的视觉体量（环半径 0.46），主角身高约 2 个单位。 */
const SCALE = 0.62;
const BEAM_H = 7;

/* ---------- 小工具 ---------- */

/* 圆角矩形轮廓（屏幕面板用） */
function roundedRect(w, h, r) {
  const s = new THREE.Shape();
  const x = -w / 2, y = -h / 2;
  s.moveTo(x + r, y);
  s.lineTo(x + w - r, y);
  s.absarc(x + w - r, y + r, r, -Math.PI / 2, 0, false);
  s.lineTo(x + w, y + h - r);
  s.absarc(x + w - r, y + h - r, r, 0, Math.PI / 2, false);
  s.lineTo(x + r, y + h);
  s.absarc(x + r, y + h - r, r, Math.PI / 2, Math.PI, false);
  s.lineTo(x, y + r);
  s.absarc(x + r, y + r, r, Math.PI, Math.PI * 1.5, false);
  return s;
}

/* 屏幕贴图：Canvas 现画的音乐播放界面（无外部资源） */
function screenTexture() {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 352;
  const g = c.getContext('2d');
  const grad = g.createLinearGradient(0, 0, 512, 352);
  grad.addColorStop(0, '#35cfc4');
  grad.addColorStop(0.55, '#5b8def');
  grad.addColorStop(1, '#c56be0');
  g.fillStyle = grad;
  g.fillRect(0, 0, 512, 352);

  g.fillStyle = '#ffffff';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = 'bold 130px sans-serif';
  g.fillText('♪', 256, 112);

  // 进度条
  g.globalAlpha = 0.35;
  g.fillRect(70, 214, 372, 12);
  g.globalAlpha = 1;
  g.fillRect(70, 214, 226, 12);
  g.beginPath();
  g.arc(296, 220, 14, 0, Math.PI * 2);
  g.fill();

  // 上一首 / 播放 / 下一首
  const tri = (x, dir) => {
    g.beginPath();
    g.moveTo(x, 258);
    g.lineTo(x + 28 * dir, 282);
    g.lineTo(x, 306);
    g.closePath();
    g.fill();
  };
  tri(206, -1);
  tri(306, 1);
  g.beginPath();
  g.moveTo(240, 256);
  g.lineTo(240, 308);
  g.lineTo(286, 282);
  g.closePath();
  g.fill();

  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/* 柔光圆斑贴图（代替 sky.js 的 getBlob，保持模块独立） */
function blobTexture(size = 128) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  grd.addColorStop(0, 'rgba(255,255,255,1)');
  grd.addColorStop(0.35, 'rgba(255,255,255,0.45)');
  grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, size, size);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/* 自发光材质：颜色乘以亮度系数，配合游戏的 Bloom 后期 */
const glow = (hex, k = 1.6) => new THREE.MeshBasicMaterial({ color: new THREE.Color(hex).multiplyScalar(k) });

let _screenTex = null;
let _blobTex = null;
const shared = () => {
  if (!_screenTex) _screenTex = screenTexture();
  if (!_blobTex) _blobTex = blobTexture();
  return { screen: _screenTex, blob: _blobTex };
};

/* ---------- 模型 ---------- */

/* 纯模型：一个带屏幕的小方块播放器，原点在几何中心 */
export function makeMP3Model(accent = 0x4fd6cf) {
  const W = 1.2, H = 1.5, D = 0.3;
  const model = new THREE.Group();
  const tex = shared().screen;

  const bodyMat = new THREE.MeshStandardMaterial({ color: 0xf3f5fa, roughness: 0.5, metalness: 0.08 });
  const accentMat = new THREE.MeshStandardMaterial({ color: accent, roughness: 0.45, metalness: 0.15, emissive: accent, emissiveIntensity: 0.35 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x23283a, roughness: 0.6 });

  const body = new THREE.Mesh(new RoundedBoxGeometry(W, H, D, 3, 0.17), bodyMat);
  body.castShadow = true;
  model.add(body);

  // 发光描边：比机身略大一圈、藏在机身里的亮片，正面看是一圈细光边
  const rim = new THREE.Mesh(new RoundedBoxGeometry(W + 0.036, H + 0.036, D * 0.8, 3, 0.185), glow(accent, 1.15));
  model.add(rim);

  // 屏幕
  const bezel = new THREE.Mesh(new RoundedBoxGeometry(1.0, 0.74, 0.05, 2, 0.07), dark);
  bezel.position.set(0, 0.3, D / 2 - 0.005);
  model.add(bezel);

  // ShapeGeometry 的 UV 是原始坐标，必须归一化到 0..1，否则贴图会错位
  const screenGeo = new THREE.ShapeGeometry(roundedRect(0.9, 0.64, 0.05), 8);
  const uv = screenGeo.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / 0.9 + 0.5, uv.getY(i) / 0.64 + 0.5);
  uv.needsUpdate = true;
  const screen = new THREE.Mesh(screenGeo, new THREE.MeshBasicMaterial({ map: tex, color: new THREE.Color(1.2, 1.2, 1.2) }));
  screen.position.set(0, 0.3, D / 2 + 0.022);
  model.add(screen);

  // 圆形方向键 + 中心键
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.27, 0.05, 10, 40), accentMat);
  ring.position.set(0, -0.42, D / 2 + 0.01);
  ring.castShadow = true;
  model.add(ring);
  const center = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.06, 32), accentMat);
  center.rotation.x = Math.PI / 2;
  center.position.set(0, -0.42, D / 2 + 0.02);
  center.castShadow = true;
  model.add(center);

  // 侧边两个小按键
  for (const y of [0.36, 0.14]) {
    const b = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.14, 0.1), dark);
    b.position.set(W / 2 + 0.012, y, 0);
    model.add(b);
  }
  return model;
}

/* ---------- 与原星光一致的对外接口 ---------- */

/**
 * @param {object} [opt]
 * @param {number} [opt.accent=0xffd98a] 强调色（方向键 / 描边 / 光晕 / 光柱），传主题的 accent 或 hero 色
 * @param {boolean} [opt.beam=true] 是否保留 7 单位高的光柱；关掉后只剩悬浮的 MP3
 * @param {number} [opt.scale=0.62] 整体缩放
 * @param {number} [opt.spin=0.9] 自转角速度（弧度/秒）；设为 0 则屏幕始终朝 +Z 方向
 */
export function makeOrb(opt = {}) {
  const { accent = 0xffd98a, beam = true, scale = SCALE, spin = 0.9 } = opt;
  const g = new THREE.Group();
  const tex = shared();

  const model = makeMP3Model(accent);
  model.scale.setScalar(scale);
  g.add(model);

  const halo = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: tex.blob, color: accent, transparent: true, opacity: 0.7, blending: THREE.AdditiveBlending, depthWrite: false })
  );
  halo.scale.setScalar(2.4);
  g.add(halo);

  let beamMesh = null;
  if (beam) {
    beamMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.05, 0.24, BEAM_H, 8, 1, true),
      new THREE.MeshBasicMaterial({ color: accent, transparent: true, opacity: 0.2, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false })
    );
    beamMesh.position.y = BEAM_H / 2;
    g.add(beamMesh);
  }

  g.userData = { model, halo, beam: beamMesh, taken: false, k: 0, ph: Math.random() * 6.28, y0: 0, scale, spin };
  return g;
}

/* 悬浮自转；taken 后上升、放大再收缩，最后隐藏。行为与原 updateOrb 对齐。 */
export function updateOrb(o, dt, t) {
  const u = o.userData;
  if (!u.taken) {
    o.position.y = u.y0 + Math.sin(t * 1.8 + u.ph) * 0.16;
    u.model.rotation.y += dt * (u.spin ?? 0.9);
    u.model.rotation.z = Math.sin(t * 1.1 + u.ph) * 0.08;
    u.halo.material.opacity = 0.5 + 0.2 * Math.sin(t * 3 + u.ph);
  } else if (u.k < 1) {
    u.k = Math.min(1, u.k + dt * 1.7);
    const k = u.k;
    o.position.y = u.y0 + k * 2.2;
    const s = k < 0.35 ? 1 + k * 2.2 : 1.77 * (1 - (k - 0.35) / 0.65);
    u.model.scale.setScalar(Math.max(0.001, u.scale * s));
    u.model.rotation.y += dt * 9;
    u.halo.scale.setScalar(2.4 + k * 5);
    u.halo.material.opacity = 0.55 * (1 - k);
    if (u.beam) u.beam.material.opacity = 0.2 * (1 - k);
    if (k >= 1) o.visible = false;
  }
}
