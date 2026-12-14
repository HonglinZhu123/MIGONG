// 教室主题 · 独立地图组件
// 只依赖 three。不会修改或引用正式游戏的 src/。
// createClassroomMap() 返回 { group, update, obstacles, size, stats }。

import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

function rng32(seed) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const std = (color, roughness = 0.75, metalness = 0, extra = {}) =>
  new THREE.MeshStandardMaterial({ color, roughness, metalness, ...extra });

function canvasTexture(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d');
  draw(g, w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

function floorTexture(rng) {
  const t = canvasTexture(1024, 1024, (g, w, h) => {
    g.fillStyle = '#b88b62';
    g.fillRect(0, 0, w, h);
    const rows = 8;
    for (let r = 0; r < rows; r++) {
      const y = (r * h) / rows;
      const bh = h / rows;
      const offset = (r % 2) * 170;
      for (let x = -offset; x < w; x += 340) {
        const light = 44 + Math.floor(rng() * 12);
        g.fillStyle = `hsl(28 34% ${light}%)`;
        g.fillRect(x + 2, y + 2, 336, bh - 4);
        g.strokeStyle = 'rgba(72,42,24,.26)';
        g.lineWidth = 2;
        g.strokeRect(x + 2, y + 2, 336, bh - 4);
        for (let k = 0; k < 16; k++) {
          const yy = y + 8 + rng() * (bh - 16);
          g.strokeStyle = `rgba(83,48,25,${0.035 + rng() * 0.055})`;
          g.lineWidth = 1 + rng();
          g.beginPath();
          g.moveTo(x + 10, yy);
          g.bezierCurveTo(x + 90, yy + rng() * 9 - 4, x + 220, yy + rng() * 9 - 4, x + 330, yy);
          g.stroke();
        }
      }
    }
    // 使用痕迹：淡淡的划痕，而不是噪声铺满
    for (let i = 0; i < 65; i++) {
      g.strokeStyle = `rgba(255,241,214,${rng() * 0.08})`;
      g.beginPath();
      const x = rng() * w, y = rng() * h;
      g.moveTo(x, y);
      g.lineTo(x + 12 + rng() * 50, y + rng() * 4);
      g.stroke();
    }
  });
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(2.8, 2.1);
  return t;
}

function blackboardTexture(rng) {
  // 贴图按 2 倍分辨率绘制（4096×1280），坐标仍按 2048×640 书写
  return canvasTexture(4096, 1280, (g, w, h) => {
    g.scale(2, 2);
    w = 2048;
    h = 640;
    const grad = g.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, '#244c45');
    grad.addColorStop(1, '#173b37');
    g.fillStyle = grad;
    g.fillRect(0, 0, w, h);
    for (let i = 0; i < 140; i++) {
      g.fillStyle = `rgba(207,225,203,${rng() * 0.022})`;
      g.fillRect(rng() * w, rng() * h, 80 + rng() * 260, 8 + rng() * 36);
    }
    g.textBaseline = 'middle';
    g.fillStyle = 'rgba(246,244,218,.94)';
    g.font = '700 96px "Microsoft YaHei", sans-serif';
    g.fillText('高 三 （ 2 ） 班', 88, 92);
    g.fillStyle = 'rgba(246,244,218,.6)';
    g.font = '38px "Microsoft YaHei", sans-serif';
    g.fillText('离高考还有 168 天  ·  今日值日：第三小组', 94, 170);
    g.strokeStyle = 'rgba(242,239,206,.45)';
    g.lineWidth = 3;
    g.beginPath();
    g.moveTo(90, 212);
    g.lineTo(1220, 212);
    g.stroke();

    const chalk = 'rgba(242,239,214,.88)';
    const chalkSoft = 'rgba(242,239,214,.76)';
    // 左栏：三角函数（48px，行距 62）
    g.font = '600 48px "Cambria Math", "Times New Roman", "Microsoft YaHei", serif';
    g.fillStyle = chalk;
    g.fillText('sin²α + cos²α = 1', 106, 262);
    g.fillText('tan α = sin α / cos α', 106, 324);
    g.fillText('sin(α ± β) = sin α cos β ± cos α sin β', 106, 386);
    g.fillText('S = (1/2)ab·sin C', 106, 448);

    // 右栏：数列与导数
    g.fillStyle = chalkSoft;
    g.fillText('aₙ = a₁ + (n − 1)d', 900, 262);
    g.fillText('Sₙ = n(a₁ + aₙ)/2', 900, 324);
    g.fillText('(xⁿ)′ = n·xⁿ⁻¹', 900, 386);

    g.font = '34px "Microsoft YaHei", sans-serif';
    g.fillStyle = 'rgba(242,239,214,.68)';
    g.fillText('作业：课本 P57  1、3、5、7  ·  明早交', 106, 514);

    // 代理班长：粉笔框，放在斜写标题上方的空白处
    g.font = '700 58px "Microsoft YaHei", sans-serif';
    g.fillStyle = chalk;
    g.fillText('代理班长：游乐王子', 1256, 462);
    g.strokeStyle = 'rgba(245,231,173,.7)';
    g.lineWidth = 4;
    g.setLineDash([14, 10]);
    g.strokeRect(1236, 422, 560, 80);
    g.setLineDash([]);

    // 惊恐表情包
    const scaredFace = (x, y, r, tilt = 0) => {
      g.save();
      g.translate(x, y);
      g.rotate(tilt);
      g.strokeStyle = chalk;
      g.fillStyle = chalk;
      g.lineWidth = 5;
      g.lineCap = 'round';
      g.beginPath();
      g.arc(0, 0, r, 0, Math.PI * 2);
      g.stroke();
      // 瞪大的眼睛
      for (const sx of [-1, 1]) {
        g.beginPath();
        g.arc(sx * r * 0.38, -r * 0.22, r * 0.2, 0, Math.PI * 2);
        g.stroke();
        g.beginPath();
        g.arc(sx * r * 0.38, -r * 0.22, r * 0.07, 0, Math.PI * 2);
        g.fill();
      }
      // 张大的嘴
      g.beginPath();
      g.ellipse(0, r * 0.42, r * 0.26, r * 0.3, 0, 0, Math.PI * 2);
      g.fill();
      // 汗滴
      g.beginPath();
      g.moveTo(r * 0.86, -r * 0.78);
      g.quadraticCurveTo(r * 1.08, -r * 0.36, r * 0.86, -r * 0.3);
      g.quadraticCurveTo(r * 0.64, -r * 0.36, r * 0.86, -r * 0.78);
      g.fill();
      // 竖起的头发
      for (let i = -1; i <= 1; i++) {
        g.beginPath();
        g.moveTo(i * r * 0.32, -r * 0.92);
        g.lineTo(i * r * 0.4, -r * 1.28);
        g.stroke();
      }
      g.restore();
    };

    // 「代处救我！」：歪歪扭扭的求救
    g.save();
    g.translate(600, 596);
    g.rotate(-0.06);
    g.font = 'italic 700 58px "Microsoft YaHei", sans-serif';
    g.fillStyle = 'rgba(245,207,120,.92)';
    g.fillText('代处救我！', 0, 0);
    g.restore();
    scaredFace(470, 590, 36, -0.25);
    scaredFace(900, 590, 42, 0.2);
    scaredFace(1120, 588, 38, -0.35);
    // 几道表示发抖的短线
    g.strokeStyle = 'rgba(245,207,120,.55)';
    g.lineWidth = 3;
    for (let i = 0; i < 3; i++) {
      g.beginPath();
      g.moveTo(960 + i * 18, 552);
      g.lineTo(974 + i * 18, 526);
      g.stroke();
    }

    // 右侧：斜写的粉笔字
    g.save();
    g.translate(1650, 240);
    g.rotate(-0.32);
    g.textAlign = 'center';
    g.font = 'italic 700 100px "Segoe Script", "Comic Sans MS", "Microsoft YaHei", cursive';
    g.lineWidth = 10;
    g.strokeStyle = 'rgba(245,231,173,.28)';
    g.strokeText('xuang的迷失', 0, 0);
    g.fillStyle = 'rgba(245,231,173,.9)';
    g.fillText('xuang的迷失', 0, 0);
    g.restore();
  });
}

function windowTexture(rng) {
  return canvasTexture(640, 768, (g, w, h) => {
    const sky = g.createLinearGradient(0, 0, 0, h);
    sky.addColorStop(0, '#82bedd');
    sky.addColorStop(0.62, '#d5e9e9');
    sky.addColorStop(1, '#f6deb2');
    g.fillStyle = sky;
    g.fillRect(0, 0, w, h);
    g.fillStyle = 'rgba(255,250,222,.85)';
    g.beginPath();
    g.arc(w * 0.72, h * 0.24, 55, 0, Math.PI * 2);
    g.fill();
    for (let i = 0; i < 9; i++) {
      const x = rng() * w, y = 80 + rng() * 280;
      g.fillStyle = `rgba(255,255,255,${0.25 + rng() * 0.35})`;
      for (let k = 0; k < 4; k++) {
        g.beginPath();
        g.ellipse(x + k * 34, y + (k % 2) * 10, 55, 22, 0, 0, Math.PI * 2);
        g.fill();
      }
    }
    // 远处树冠和教学楼轮廓
    g.fillStyle = '#9db6aa';
    g.fillRect(0, h * 0.79, w, h * 0.21);
    g.fillStyle = '#b7b7a5';
    g.fillRect(w * 0.08, h * 0.66, w * 0.42, h * 0.2);
    g.fillStyle = '#76939a';
    for (let y = 0; y < 3; y++) for (let x = 0; x < 5; x++) g.fillRect(w * 0.12 + x * 42, h * 0.69 + y * 38, 21, 22);
    for (let i = 0; i < 12; i++) {
      const x = rng() * w, y = h * (0.76 + rng() * 0.13), r = 45 + rng() * 45;
      g.fillStyle = i % 2 ? '#6d9880' : '#80a488';
      g.beginPath();
      g.arc(x, y, r, 0, Math.PI * 2);
      g.fill();
    }
  });
}

function posterTexture() {
  return canvasTexture(1200, 360, (g, w, h) => {
    g.fillStyle = '#efe4c9';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#2e625c';
    g.fillRect(0, 0, 24, h);
    g.font = '700 82px "Microsoft YaHei", sans-serif';
    g.fillText('图书角', 76, 128);
    g.font = '30px Georgia, serif';
    g.fillStyle = '#9a7145';
    g.fillText('READ  ·  THINK  ·  CREATE', 82, 210);
    g.fillStyle = '#d49a62';
    for (let i = 0; i < 5; i++) g.fillRect(790 + i * 55, 85 + (i % 2) * 25, 34, 160 - (i % 2) * 25);
    g.strokeStyle = '#bfae8d';
    g.lineWidth = 3;
    g.strokeRect(40, 34, w - 80, h - 68);
  });
}

function exitTexture() {
  return canvasTexture(512, 180, (g, w, h) => {
    g.fillStyle = '#28745c';
    g.fillRect(0, 0, w, h);
    g.strokeStyle = '#bde8c9';
    g.lineWidth = 8;
    g.strokeRect(10, 10, w - 20, h - 20);
    g.fillStyle = '#e4f7df';
    g.font = '700 76px "Microsoft YaHei", sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('EXIT  出口', w / 2, h / 2);
  });
}

function plaqueTexture() {
  return canvasTexture(1200, 180, (g, w, h) => {
    g.fillStyle = '#254c4b';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#e8d8b6';
    g.font = '600 55px "Microsoft YaHei", sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('CLASSROOM  /  午后自习室', w / 2, h / 2);
  });
}

function clockTexture() {
  return canvasTexture(512, 512, (g, w, h) => {
    g.fillStyle = '#f8f2e4';
    g.fillRect(0, 0, w, h);
    g.translate(w / 2, h / 2);
    g.strokeStyle = '#344545';
    for (let i = 0; i < 60; i++) {
      g.save();
      g.rotate((i / 60) * Math.PI * 2);
      g.lineWidth = i % 5 === 0 ? 8 : 3;
      g.beginPath();
      g.moveTo(0, -210);
      g.lineTo(0, i % 5 === 0 ? -184 : -198);
      g.stroke();
      g.restore();
    }
    g.fillStyle = '#344545';
    g.font = '600 46px Georgia, serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('12', 0, -140);
    g.fillText('3', 145, 0);
    g.fillText('6', 0, 145);
    g.fillText('9', -145, 0);
  });
}

function laptopTexture() {
  return canvasTexture(640, 420, (g, w, h) => {
    g.fillStyle = '#203a46';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#9fd8cc';
    g.font = '600 30px monospace';
    g.fillText('LUMEN / CLASSROOM', 38, 58);
    g.strokeStyle = '#e7c777';
    g.lineWidth = 5;
    const s = 44, x0 = 100, y0 = 110;
    for (let i = 0; i < 6; i++) {
      g.beginPath();
      g.moveTo(x0 + i * s, y0);
      g.lineTo(x0 + i * s, y0 + 5 * s);
      g.moveTo(x0, y0 + i * s);
      g.lineTo(x0 + 5 * s, y0 + i * s);
      g.stroke();
    }
    g.fillStyle = '#f0d88c';
    g.beginPath();
    g.arc(x0 + 2.5 * s, y0 + 2.5 * s, 15, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#8eb8b2';
    g.font = '22px monospace';
    g.fillText('map component / preview', 350, 180);
    g.fillText('status: standalone', 350, 220);
  });
}

function addMesh(parent, geo, material, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(geo, material);
  m.position.set(x, y, z);
  m.castShadow = true;
  m.receiveShadow = true;
  parent.add(m);
  return m;
}

function box(parent, material, w, h, d, x, y, z, radius = 0.025) {
  const r = Math.max(0, Math.min(radius, w * 0.45, h * 0.45, d * 0.45));
  return addMesh(parent, r > 0 ? new RoundedBoxGeometry(w, h, d, 2, r) : new THREE.BoxGeometry(w, h, d), material, x, y, z);
}

function cyl(parent, material, rt, rb, h, x, y, z, seg = 12) {
  return addMesh(parent, new THREE.CylinderGeometry(rt, rb, h, seg), material, x, y, z);
}

function texturedPlane(parent, texture, w, h, x, y, z, basic = true) {
  const m = basic
    ? new THREE.MeshBasicMaterial({ map: texture })
    : new THREE.MeshStandardMaterial({ map: texture, roughness: 0.85 });
  const p = addMesh(parent, new THREE.PlaneGeometry(w, h), m, x, y, z);
  p.castShadow = false;
  return p;
}

function makeBook(parent, M, x, y, z, color, rng, scale = 1) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  g.rotation.y = (rng() - 0.5) * 0.35;
  parent.add(g);
  const cover = std(color, 0.65);
  box(g, cover, 0.72 * scale, 0.055 * scale, 0.5 * scale, 0, 0, 0, 0.012);
  box(g, M.paper, 0.67 * scale, 0.06 * scale, 0.46 * scale, 0, 0.048 * scale, 0, 0.008);
  box(g, cover, 0.72 * scale, 0.035 * scale, 0.5 * scale, 0, 0.095 * scale, 0, 0.008);
  return g;
}

function makePlant(parent, M, x, z, scale, rng) {
  const g = new THREE.Group();
  g.position.set(x, 0.12, z);
  g.scale.setScalar(scale);
  parent.add(g);
  cyl(g, M.terracotta, 0.36, 0.27, 0.55, 0, 0.28, 0, 18);
  cyl(g, M.soil, 0.32, 0.32, 0.035, 0, 0.56, 0, 18);
  for (let i = 0; i < 11; i++) {
    const a = (i / 11) * Math.PI * 2 + rng() * 0.35;
    const len = 0.65 + rng() * 0.7;
    const stem = cyl(g, M.stem, 0.016, 0.024, len, Math.cos(a) * 0.08, 0.58 + len / 2, Math.sin(a) * 0.08, 6);
    stem.rotation.z = Math.cos(a) * (0.15 + rng() * 0.25);
    stem.rotation.x = Math.sin(a) * (0.15 + rng() * 0.25);
    const leaf = addMesh(g, new THREE.SphereGeometry(0.26, 10, 7), i % 3 ? M.leaf : M.leafLight,
      Math.cos(a) * (0.22 + len * 0.16), 0.65 + len, Math.sin(a) * (0.22 + len * 0.16));
    leaf.scale.set(0.62, 1.45, 0.28);
    leaf.rotation.set(Math.sin(a) * 0.65, a, Math.cos(a) * 0.65);
  }
  return g;
}

function makeChair(parent, M, x, z, color, pulled = 0) {
  const g = new THREE.Group();
  g.position.set(x, 0, z + pulled);
  parent.add(g);
  const plastic = std(color, 0.42);
  box(g, plastic, 1.08, 0.15, 1.0, 0, 0.64, 0, 0.1);
  const back = box(g, plastic, 1.08, 0.82, 0.13, 0, 1.18, 0.43, 0.08);
  back.rotation.x = -0.08;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const leg = cyl(g, M.metal, 0.035, 0.045, 0.62, sx * 0.39, 0.32, sz * 0.34, 8);
    leg.rotation.z = -sx * 0.06;
    cyl(g, M.rubber, 0.055, 0.055, 0.05, sx * 0.41, 0.035, sz * 0.34, 8);
  }
  for (const sx of [-1, 1]) cyl(g, M.metal, 0.028, 0.028, 0.62, sx * 0.4, 0.93, 0.38, 8);
  return g;
}

function makeDesk(parent, M, x, z, rng, index, obstacles) {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  g.rotation.y = (rng() - 0.5) * 0.035;
  parent.add(g);
  box(g, M.deskEdge, 2.55, 0.16, 1.32, 0, 1.12, 0, 0.06);
  box(g, M.deskWood, 2.48, 0.075, 1.25, 0, 1.215, 0, 0.035);
  box(g, M.deskInner, 2.12, 0.09, 1.02, 0, 0.87, 0, 0.015);
  box(g, M.deskInner, 2.12, 0.3, 0.055, 0, 0.99, -0.5, 0.01);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    cyl(g, M.metal, 0.038, 0.048, 1.04, sx * 1.02, 0.55, sz * 0.46, 8);
    cyl(g, M.rubber, 0.06, 0.06, 0.06, sx * 1.02, 0.045, sz * 0.46, 8);
  }
  for (const sx of [-1, 1]) box(g, M.metal, 0.055, 0.055, 0.94, sx * 1.02, 0.32, 0, 0.012);
  const chairColors = [0x3f7775, 0x41677d, 0xb48955, 0x527b69];
  const pulled = index % 5 === 1 ? 0.28 : index % 7 === 2 ? -0.08 : 0;
  makeChair(parent, M, x, z + 1.2, chairColors[index % chairColors.length], pulled);

  if (index % 3 !== 1) makeBook(g, M, -0.45 + rng() * 0.4, 1.285, -0.05, [0xc4755f, 0x517e86, 0xd1a85e, 0x6c7ba1][index % 4], rng, 0.9 + rng() * 0.2);
  if (index % 4 === 0) {
    const notebook = box(g, M.paper, 0.7, 0.025, 0.48, 0.46, 1.27, 0.12, 0.01);
    notebook.rotation.y = -0.12;
    const pencil = cyl(g, M.pencil, 0.018, 0.018, 0.58, 0.42, 1.305, 0.34, 8);
    pencil.rotation.z = Math.PI / 2;
    pencil.rotation.y = 0.22;
  }
  if (index === 2 || index === 6 || index === 10) {
    const bag = new THREE.Group();
    bag.position.set(0.55, 0.98, 1.72 + pulled);
    bag.rotation.z = 0.08;
    parent.add(bag);
    const bagMat = std(index === 6 ? 0xb77756 : 0x49677c, 0.85);
    box(bag, bagMat, 0.68, 0.82, 0.3, 0, 0, 0, 0.12);
    box(bag, M.deskInner, 0.5, 0.32, 0.08, 0, -0.18, 0.18, 0.06);
    const handle = addMesh(bag, new THREE.TorusGeometry(0.18, 0.025, 6, 16, Math.PI), M.deskInner, 0, 0.43, 0);
    handle.rotation.z = 0;
  }
  obstacles.push({ type: 'desk', x, z, hx: 1.33, hz: 0.72 });
  obstacles.push({ type: 'chair', x, z: z + 1.2 + pulled, hx: 0.58, hz: 0.58 });
}

function makeOrientedDesk(parent, M, x, z, rng, index, obstacles, ry = 0, y = 0) {
  const area = new THREE.Group();
  area.position.set(x, y, z);
  area.rotation.y = ry;
  parent.add(area);
  makeDesk(area, M, 0, 0, rng, index, []);
  obstacles.push({ type: 'desk', x, z, hx: 1.6, hz: 1.6 });
}

function makeTeacherDesk(parent, M, obstacles, x = -1.5, z = -6.25, y = 0) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  parent.add(g);
  box(g, M.deskEdge, 4.1, 0.18, 1.55, 0, 1.26, 0, 0.055);
  box(g, M.deskWood, 4.0, 0.07, 1.48, 0, 1.38, 0, 0.03);
  box(g, M.teacher, 3.65, 0.86, 0.12, 0, 0.77, 0.5, 0.025);
  for (const sx of [-1, 1]) {
    box(g, M.teacher, 0.75, 1.1, 1.25, sx * 1.55, 0.65, 0, 0.035);
    for (let i = 0; i < 3; i++) {
      box(g, M.deskInner, 0.64, 0.27, 0.055, sx * 1.55, 0.35 + i * 0.33, 0.655, 0.015);
      box(g, M.metal, 0.22, 0.025, 0.04, sx * 1.55, 0.35 + i * 0.33, 0.7, 0.008);
    }
  }
  // 笔记本电脑
  box(g, M.laptop, 1.05, 0.055, 0.72, 0.35, 1.46, -0.02, 0.025);
  const screen = box(g, M.laptop, 1.05, 0.7, 0.055, 0.35, 1.82, -0.36, 0.025);
  screen.rotation.x = -0.12;
  texturedPlane(g, laptopTexture(), 0.94, 0.59, 0.35, 1.83, -0.325);
  // 书、杯子
  makeBook(g, M, -1.25, 1.47, 0, 0x597d73, rng32(4), 1.05);
  makeBook(g, M, -1.22, 1.59, 0.02, 0xc17d5e, rng32(5), 0.96);
  cyl(g, M.mug, 0.14, 0.13, 0.3, 1.45, 1.57, 0.18, 18);
  const handle = addMesh(g, new THREE.TorusGeometry(0.1, 0.025, 7, 16), M.mug, 1.6, 1.58, 0.18);
  handle.rotation.y = Math.PI / 2;
  const teacherChair = makeChair(parent, M, x, z - 1.2, 0x4e625f, 0);
  teacherChair.position.y = y;
  obstacles.push({ type: 'teacher-desk', x, z, hx: 2.1, hz: 0.85 });
}

function makeBookshelf(parent, M, rng, obstacles, x = 8.25, z = -8.42, y = 0.12) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  parent.add(g);
  box(g, M.shelfBack, 4.75, 3.55, 0.12, 0, 1.78, -0.24, 0.02);
  for (const sx of [-1, 1]) box(g, M.shelfWood, 0.14, 3.62, 0.68, sx * 2.32, 1.81, 0, 0.025);
  for (let i = 0; i < 5; i++) box(g, M.shelfWood, 4.75, 0.12, 0.68, 0, 0.08 + i * 0.85, 0, 0.02);
  const colors = [0x537b78, 0xc17b5d, 0xc3a05e, 0x4e657d, 0x758b68, 0x966d66, 0xd1c39a];
  for (let shelf = 0; shelf < 4; shelf++) {
    let x = -2.12;
    while (x < 2.05) {
      const w = 0.13 + rng() * 0.16;
      const h = 0.48 + rng() * 0.25;
      const m = std(colors[Math.floor(rng() * colors.length)], 0.78);
      const b = box(g, m, w, h, 0.45, x + w / 2, 0.18 + shelf * 0.85 + h / 2, 0.07, 0.008);
      if (rng() < 0.08) b.rotation.z = 0.1;
      if (rng() < 0.65) box(g, M.bookGold, w * 0.72, 0.018, 0.012, x + w / 2, 0.26 + shelf * 0.85, 0.302, 0);
      x += w + 0.025;
    }
  }
  box(g, M.storage, 1.05, 0.48, 0.5, -1.25, 3.83, 0, 0.04);
  box(g, M.storage2, 1.05, 0.48, 0.5, 0.05, 3.83, 0, 0.04);
  obstacles.push({ type: 'bookshelf', x, z, hx: 2.45, hz: 0.5 });
}

function makeFan(parent, M, x, z) {
  const g = new THREE.Group();
  g.position.set(x, 5.72, z);
  parent.add(g);
  cyl(g, M.metalLight, 0.035, 0.035, 0.75, 0, 0.5, 0, 10);
  addMesh(g, new THREE.SphereGeometry(0.18, 14, 10), M.fan, 0, 0, 0);
  for (let i = 0; i < 4; i++) {
    const arm = new THREE.Group();
    arm.rotation.y = (i * Math.PI) / 2;
    g.add(arm);
    box(arm, M.fan, 1.55, 0.055, 0.32, 0.9, 0, 0, 0.08);
  }
  return g;
}

function optimizeStatic(stat) {
  stat.updateMatrixWorld(true);
  const buckets = new Map();
  const keep = [];
  let source = 0;
  stat.traverse((m) => {
    if (!m.isMesh) return;
    source++;
    const mat = m.material;
    if (Array.isArray(mat) || mat.transparent) {
      const geo = m.geometry.clone().applyMatrix4(m.matrixWorld);
      const n = new THREE.Mesh(geo, mat);
      n.castShadow = m.castShadow;
      n.receiveShadow = m.receiveShadow;
      keep.push(n);
      return;
    }
    const key = `${mat.uuid}/${m.castShadow}/${m.receiveShadow}`;
    if (!buckets.has(key)) buckets.set(key, { mat, cast: m.castShadow, receive: m.receiveShadow, geos: [] });
    const geo = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
    geo.applyMatrix4(m.matrixWorld);
    buckets.get(key).geos.push(geo);
  });
  stat.clear();
  for (const n of keep) stat.add(n);
  let batches = keep.length;
  for (const b of buckets.values()) {
    const geo = mergeGeometries(b.geos, false);
    if (!geo) continue;
    const m = new THREE.Mesh(geo, b.mat);
    m.castShadow = b.cast;
    m.receiveShadow = b.receive;
    stat.add(m);
    batches++;
  }
  return { sourceMeshes: source, staticBatches: batches };
}

function classroomMaterials(rng) {
  return {
    wall: std(0xe9e2d2, 0.96),
    wallLower: std(0x8ca49b, 0.9),
    trim: std(0xf0eadc, 0.72),
    platform: std(0x5a6d6b, 0.85),
    floor: new THREE.MeshStandardMaterial({ map: floorTexture(rng), roughness: 0.66, metalness: 0.02 }),
    deskWood: std(0xc79a66, 0.55),
    deskEdge: std(0x8b6648, 0.65),
    deskInner: std(0x405b5b, 0.68),
    teacher: std(0x71887c, 0.72),
    metal: std(0x657577, 0.32, 0.65),
    metalLight: std(0xb8c2bd, 0.3, 0.72),
    rubber: std(0x303b3b, 0.9),
    paper: std(0xeee9d8, 0.94),
    pencil: std(0xd8a547, 0.65),
    boardFrame: std(0x9c8462, 0.5, 0.12),
    door: std(0x9b7555, 0.7),
    doorGlass: std(0x9fc5c6, 0.25, 0.15, { emissive: 0x6f9b9e, emissiveIntensity: 0.25 }),
    shelfWood: std(0xa78159, 0.68),
    shelfBack: std(0x796448, 0.82),
    bookGold: std(0xe0c893, 0.6),
    storage: std(0x78928a, 0.8),
    storage2: std(0xc39a6a, 0.8),
    terracotta: std(0xa66f51, 0.88),
    soil: std(0x3c332b, 1),
    stem: std(0x476b4c, 0.9),
    leaf: std(0x47785a, 0.8),
    leafLight: std(0x6e9363, 0.8),
    laptop: std(0x39494e, 0.3, 0.5),
    mug: std(0xd8d1bc, 0.38),
    fan: std(0xd7d8cb, 0.42, 0.18),
    light: std(0xf4f1da, 0.3, 0, { emissive: 0xffedbd, emissiveIntensity: 2.2 }),
  };
}

export function createClassroomMap({ seed = 20261215 } = {}) {
  const rng = rng32(seed);
  const group = new THREE.Group();
  group.name = 'ClassroomMap';
  const stat = new THREE.Group();
  const dynamic = new THREE.Group();
  group.add(stat, dynamic);
  const obstacles = [];
  const M = classroomMaterials(rng);

  // 地台与木地板
  box(stat, M.platform, 24.8, 0.52, 18.8, 0, -0.28, 0, 0.12);
  box(stat, M.deskEdge, 24.35, 0.14, 18.35, 0, 0.015, 0, 0.035);
  const floor = addMesh(stat, new THREE.PlaneGeometry(24.1, 18.1), M.floor, 0, 0.095, 0);
  floor.rotation.x = -Math.PI / 2;
  floor.castShadow = false;
  texturedPlane(stat, plaqueTexture(), 5.8, 0.52, 0, -0.12, 9.415);

  // 后墙、左侧带窗墙；右侧和前侧做剖切矮墙
  box(stat, M.wall, 24.35, 6.2, 0.34, 0, 3.1, -9.1, 0.025);
  box(stat, M.wallLower, 24.36, 1.25, 0.045, 0, 0.77, -8.905, 0);
  box(stat, M.trim, 24.4, 0.16, 0.13, 0, 0.18, -8.84, 0.015);
  box(stat, M.trim, 24.45, 0.12, 0.45, 0, 6.22, -9.1, 0.02);

  box(stat, M.wall, 0.34, 1.62, 18.2, -12.1, 0.81, 0, 0.02);
  box(stat, M.wallLower, 0.045, 1.25, 18.15, -11.905, 0.77, 0, 0);
  box(stat, M.wall, 0.34, 0.92, 18.2, -12.1, 5.75, 0, 0.02);
  box(stat, M.trim, 0.45, 0.12, 18.3, -12.1, 6.22, 0, 0.02);
  for (const z of [-8.85, -3, 3, 8.85]) box(stat, M.wall, 0.34, 3.75, z === -3 || z === 3 ? 1.4 : 0.7, -12.1, 3.43, z, 0.02);
  box(stat, M.trim, 0.14, 0.16, 18.25, -11.84, 0.18, 0, 0.015);

  const winTex = windowTexture(rng32(seed + 19));
  const glass = new THREE.MeshPhysicalMaterial({ color: 0xe5f4f5, transparent: true, opacity: 0.09, roughness: 0.05, metalness: 0, depthWrite: false });
  for (const z of [-6, 0, 6]) {
    const view = texturedPlane(stat, winTex, 4.62, 3.6, -12.04, 3.43, z);
    view.rotation.y = Math.PI / 2;
    const pane = addMesh(stat, new THREE.PlaneGeometry(4.58, 3.56), glass, -11.86, 3.43, z);
    pane.rotation.y = Math.PI / 2;
    pane.castShadow = false;
    for (const dz of [-2.34, 0, 2.34]) box(stat, M.trim, 0.18, 3.78, 0.1, -11.79, 3.43, z + dz, 0.015);
    for (const y of [1.58, 3.43, 5.28]) box(stat, M.trim, 0.18, 0.11, 4.8, -11.79, y, z, 0.015);
    box(stat, M.trim, 0.72, 0.12, 5.05, -11.7, 1.54, z, 0.025);
  }

  box(stat, M.wall, 0.34, 0.62, 18.25, 12.1, 0.31, 0, 0.025);
  box(stat, M.trim, 0.48, 0.1, 18.3, 12.1, 0.67, 0, 0.02);
  box(stat, M.wall, 24.35, 0.62, 0.34, 0, 0.31, 9.1, 0.025);
  box(stat, M.trim, 24.45, 0.1, 0.48, 0, 0.67, 9.1, 0.02);

  // 后门与出口灯牌
  box(stat, M.boardFrame, 2.85, 4.48, 0.18, -10, 2.24, -8.83, 0.025);
  box(stat, M.door, 2.5, 4.18, 0.16, -10, 2.09, -8.69, 0.035);
  box(stat, M.doorGlass, 0.62, 1.12, 0.04, -10, 3.15, -8.585, 0.02);
  addMesh(stat, new THREE.SphereGeometry(0.07, 12, 8), M.metalLight, -9.12, 2.02, -8.53);
  texturedPlane(stat, exitTexture(), 1.85, 0.64, -10, 4.88, -8.89);

  // 黑板与粉笔槽
  box(stat, M.boardFrame, 11.55, 3.48, 0.18, -1.75, 3.55, -8.82, 0.035);
  texturedPlane(stat, blackboardTexture(rng32(seed + 31)), 11.14, 3.08, -1.75, 3.55, -8.715, false);
  box(stat, M.boardFrame, 11.5, 0.12, 0.46, -1.75, 1.82, -8.58, 0.025);
  for (let i = 0; i < 4; i++) {
    const chalk = cyl(stat, i === 2 ? M.pencil : M.paper, 0.022, 0.022, 0.23, -4.4 + i * 0.36, 1.91, -8.43, 8);
    chalk.rotation.z = Math.PI / 2;
  }
  box(stat, M.deskInner, 0.48, 0.13, 0.22, -0.2, 1.94, -8.43, 0.025);

  // 圆形挂钟：10:10
  const clock = new THREE.Group();
  clock.position.set(4.9, 5.12, -8.77);
  stat.add(clock);
  addMesh(clock, new THREE.CircleGeometry(0.61, 48), new THREE.MeshBasicMaterial({ map: clockTexture() }), 0, 0, 0.025).castShadow = false;
  addMesh(clock, new THREE.TorusGeometry(0.63, 0.055, 10, 48), M.metal, 0, 0, 0.04);
  const hour = box(clock, M.deskInner, 0.055, 0.29, 0.035, -0.07, 0.105, 0.075, 0.01);
  hour.rotation.z = 0.75;
  const minute = box(clock, M.deskInner, 0.04, 0.41, 0.03, 0.13, 0.12, 0.08, 0.008);
  minute.rotation.z = -0.85;
  addMesh(clock, new THREE.SphereGeometry(0.055, 10, 8), M.deskInner, 0, 0, 0.1);

  texturedPlane(stat, posterTexture(), 4.35, 1.3, 8.25, 5.03, -8.9);

  makeTeacherDesk(stat, M, obstacles);
  makeBookshelf(stat, M, rng, obstacles);

  // 三列四排课桌，中间与两侧留出通道
  let index = 0;
  for (const z of [-3.25, 0.05, 3.35, 6.45]) {
    for (const x of [-6, 0, 6]) makeDesk(stat, M, x, z, rng, index++, obstacles);
  }

  makePlant(stat, M, -10.55, -6.9, 1.05, rng);
  makePlant(stat, M, 10.65, 6.9, 1.25, rng);
  makePlant(stat, M, 10.25, -7.65, 0.65, rng);

  // 吊扇与长条灯（无屋顶，便于剖切预览）
  const fans = [makeFan(dynamic, M, -3.8, 0.4), makeFan(dynamic, M, 4.4, 3.6)];
  for (const x of [-8.6, 8.6]) {
    box(stat, M.light, 0.48, 0.1, 4.2, x, 6.05, 0.5, 0.035);
    for (const z of [-1.1, 2.1]) cyl(stat, M.metalLight, 0.018, 0.018, 0.62, x, 6.38, z, 8);
    const lamp = new THREE.PointLight(0xffedc7, 10, 11, 2);
    lamp.position.set(x, 5.7, 0.5);
    dynamic.add(lamp);
  }

  // 窗光落在地板上的柔和光斑
  const patchTex = canvasTexture(256, 256, (g, w, h) => {
    const gr = g.createRadialGradient(w / 2, h / 2, 10, w / 2, h / 2, w / 2);
    gr.addColorStop(0, 'rgba(255,232,179,.8)');
    gr.addColorStop(0.65, 'rgba(255,232,179,.35)');
    gr.addColorStop(1, 'rgba(255,232,179,0)');
    g.fillStyle = gr;
    g.fillRect(0, 0, w, h);
  });
  const patchMat = new THREE.MeshBasicMaterial({ map: patchTex, transparent: true, opacity: 0.25, blending: THREE.AdditiveBlending, depthWrite: false });
  for (const z of [-5.5, 0.5, 6.2]) {
    const p = addMesh(stat, new THREE.PlaneGeometry(8.5, 3.3), patchMat, -5.8, 0.115, z);
    p.rotation.x = -Math.PI / 2;
    p.rotation.z = -0.18;
    p.castShadow = false;
  }

  // 很淡的窗光体积面，只负责气氛，不遮挡场景
  const shaftMat = new THREE.MeshBasicMaterial({ color: 0xffe2a9, transparent: true, opacity: 0.035, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending });
  for (const z of [-6, 0, 6]) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute([
      -11.65, 4.9, z - 1.8, -11.65, 4.9, z + 1.8, -1.8, 0.16, z + 2.5,
      -11.65, 4.9, z - 1.8, -1.8, 0.16, z + 2.5, -1.8, 0.16, z - 0.6,
    ], 3));
    geo.computeVertexNormals();
    const s = addMesh(stat, geo, shaftMat);
    s.castShadow = false;
    s.receiveShadow = false;
  }

  // 漂浮粉笔灰 / 尘埃
  const dustCount = 150;
  const dustBase = new Float32Array(dustCount * 3);
  const dustPos = new Float32Array(dustCount * 3);
  for (let i = 0; i < dustCount; i++) {
    dustBase[i * 3] = -10.5 + rng() * 12;
    dustBase[i * 3 + 1] = 0.5 + rng() * 4.7;
    dustBase[i * 3 + 2] = -7.5 + rng() * 15;
  }
  dustPos.set(dustBase);
  const dustGeo = new THREE.BufferGeometry();
  dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPos, 3));
  const dustTex = canvasTexture(64, 64, (g, w, h) => {
    const gr = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
    gr.addColorStop(0, '#ffffff');
    gr.addColorStop(0.25, 'rgba(255,255,255,.65)');
    gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr;
    g.fillRect(0, 0, w, h);
  });
  const dust = new THREE.Points(dustGeo, new THREE.PointsMaterial({ color: 0xffe8bd, size: 0.075, map: dustTex, transparent: true, opacity: 0.48, depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true }));
  dynamic.add(dust);

  const stats = optimizeStatic(stat);

  function update(dt, t) {
    for (let i = 0; i < fans.length; i++) fans[i].rotation.y += dt * (1.15 + i * 0.15);
    for (let i = 0; i < dustCount; i++) {
      dustPos[i * 3] = dustBase[i * 3] + Math.sin(t * 0.18 + i * 1.7) * 0.22;
      dustPos[i * 3 + 1] = dustBase[i * 3 + 1] + Math.sin(t * 0.27 + i * 0.9) * 0.16;
      dustPos[i * 3 + 2] = dustBase[i * 3 + 2] + Math.cos(t * 0.15 + i) * 0.12;
    }
    dustGeo.attributes.position.needsUpdate = true;
  }

  return {
    group,
    update,
    obstacles,
    size: { width: 24, depth: 18, height: 6.2 },
    stats: { ...stats, desks: 12, dust: dustCount, seed },
  };
}

/**
 * 正式游戏使用的可缩放教室外围。中央区域留给原迷宫系统，桌椅不进入可行走通道。
 * width/depth 为整间教室尺寸，mazeWidth/mazeDepth 为中央迷宫占地，base 为游戏地面高度。
 */
export function createClassroomEnvironment({
  width = 40,
  depth = 40,
  mazeWidth = 28,
  mazeDepth = 28,
  base = 0.4,
  seed = 20261215,
} = {}) {
  const rng = rng32(seed);
  const M = classroomMaterials(rng);
  const group = new THREE.Group();
  group.name = 'ClassroomEnvironment';
  const stat = new THREE.Group();
  const dynamic = new THREE.Group();
  group.add(stat, dynamic);
  const obstacles = [];
  const backZ = -depth / 2;
  const leftX = -width / 2;
  const rightX = width / 2;
  const frontZ = depth / 2;
  const wallH = 6.2;

  // 整间教室地板位于中央迷宫地板下方，避免重叠闪烁。
  box(stat, M.platform, width + 0.8, 0.52, depth + 0.8, 0, base - 0.34, 0, 0.12);
  box(stat, M.deskEdge, width + 0.3, 0.12, depth + 0.3, 0, base - 0.07, 0, 0.035);
  const floor = addMesh(stat, new THREE.PlaneGeometry(width, depth), M.floor, 0, base - 0.002, 0);
  floor.rotation.x = -Math.PI / 2;
  floor.castShadow = false;

  // 后侧与左侧保留完整墙面，前侧与右侧剖切，保证游戏镜头能看清迷宫。
  box(stat, M.wall, width + 0.35, wallH, 0.3, 0, base + wallH / 2, backZ - 0.12, 0.025);
  box(stat, M.wallLower, width + 0.05, 1.18, 0.08, 0, base + 0.59, backZ + 0.055, 0.012);
  box(stat, M.trim, width + 0.12, 0.11, 0.14, 0, base + 1.2, backZ + 0.09, 0.018);
  box(stat, M.deskEdge, width + 0.1, 0.18, 0.12, 0, base + 0.09, backZ + 0.08, 0.018);
  box(stat, M.wall, 0.3, wallH, depth + 0.35, leftX - 0.12, base + wallH / 2, 0, 0.025);
  box(stat, M.wallLower, 0.08, 1.18, depth + 0.05, leftX + 0.055, base + 0.59, 0, 0.012);
  box(stat, M.trim, 0.14, 0.11, depth + 0.12, leftX + 0.09, base + 1.2, 0, 0.018);
  box(stat, M.deskEdge, 0.12, 0.18, depth + 0.1, leftX + 0.08, base + 0.09, 0, 0.018);
  box(stat, M.wallLower, width + 0.25, 0.78, 0.28, 0, base + 0.39, frontZ + 0.08, 0.025);
  box(stat, M.trim, width + 0.35, 0.12, 0.38, 0, base + 0.81, frontZ + 0.08, 0.025);
  box(stat, M.wallLower, 0.28, 0.78, depth + 0.25, rightX + 0.08, base + 0.39, 0, 0.025);
  box(stat, M.trim, 0.38, 0.12, depth + 0.35, rightX + 0.08, base + 0.81, 0, 0.025);
  box(stat, M.trim, width + 0.55, 0.22, 0.48, 0, base + wallH, backZ - 0.08, 0.025);
  box(stat, M.trim, 0.48, 0.22, depth + 0.55, leftX - 0.08, base + wallH, 0, 0.025);

  // 黑板与粉笔槽。
  const boardW = Math.min(15, width * 0.43);
  const boardX = -width * 0.04;
  const boardY = base + 4.72;
  box(stat, M.boardFrame, boardW + 0.3, 3.38, 0.18, boardX, boardY, backZ + 0.14, 0.035);
  texturedPlane(stat, blackboardTexture(rng32(seed + 31)), boardW, 3.08, boardX, boardY, backZ + 0.245);
  box(stat, M.boardFrame, boardW + 0.42, 0.12, 0.42, boardX, boardY - 1.7, backZ + 0.34, 0.025);
  for (let i = 0; i < 5; i++) {
    const chalk = cyl(stat, M.paper, 0.027, 0.027, 0.3, boardX - 1.4 + i * 0.28, boardY - 1.58, backZ + 0.38, 8);
    chalk.rotation.z = Math.PI / 2;
  }
  box(stat, M.rubber, 0.38, 0.1, 0.2, boardX + 1.7, boardY - 1.57, backZ + 0.34, 0.025);

  // 教室门、出口牌、时钟与图书角。
  const doorX = leftX + 3.15;
  box(stat, M.trim, 2.55, 4.55, 0.18, doorX, base + 2.27, backZ + 0.1, 0.03);
  box(stat, M.door, 2.28, 4.28, 0.15, doorX, base + 2.14, backZ + 0.22, 0.025);
  box(stat, M.doorGlass, 1.55, 1.05, 0.04, doorX, base + 3.25, backZ + 0.32, 0.025);
  const handle = cyl(stat, M.metalLight, 0.035, 0.035, 0.55, doorX + 0.78, base + 1.85, backZ + 0.36, 10);
  handle.rotation.x = 0;
  box(stat, M.rubber, 0.56, 0.38, 0.09, doorX, base + 4.96, backZ + 0.18, 0.035);
  texturedPlane(stat, exitTexture(), 0.5, 0.32, doorX, base + 4.96, backZ + 0.235);
  const clockX = leftX + 6.4;
  const clockRim = cyl(stat, M.boardFrame, 0.55, 0.55, 0.1, clockX, base + 5.08, backZ + 0.18, 40);
  clockRim.rotation.x = Math.PI / 2;
  texturedPlane(stat, clockTexture(), 0.94, 0.94, clockX, base + 5.08, backZ + 0.245);
  const shelfX = rightX - 3.35;
  makeBookshelf(stat, M, rng32(seed + 5), obstacles, shelfX, backZ + 0.52, base + 0.02);
  texturedPlane(stat, posterTexture(), 2.2, 0.55, shelfX, base + 4.55, backZ + 0.09);
  makeTeacherDesk(stat, M, obstacles, -1.5, backZ + 2.78, base + 0.02);

  // 左墙窗户：窗框、玻璃、远景、窗台与暖色光斑。
  const windowCount = Math.max(3, Math.min(6, Math.round(depth / 10)));
  const windowSpan = depth - 10;
  const windowStep = windowSpan / Math.max(1, windowCount - 1);
  const windowW = Math.min(5, windowStep * 0.8);
  const winTex = windowTexture(rng32(seed + 17));
  const sunPatch = new THREE.MeshBasicMaterial({ color: 0xffdf9e, transparent: true, opacity: 0.12, depthWrite: false, blending: THREE.AdditiveBlending });
  for (let i = 0; i < windowCount; i++) {
    const z = backZ + 5 + i * windowStep;
    box(stat, M.trim, 0.18, 3.25, windowW + 0.3, leftX + 0.04, base + 3.55, z, 0.025);
    box(stat, M.deskInner, 0.2, 2.95, windowW, leftX + 0.14, base + 3.55, z, 0.012);
    const windowView = texturedPlane(stat, winTex, windowW - 0.16, 2.79, leftX + 0.255, base + 3.55, z);
    windowView.rotation.y = Math.PI / 2;
    box(stat, M.trim, 0.28, 3.08, 0.12, leftX + 0.28, base + 3.55, z - windowW / 2, 0.012);
    box(stat, M.trim, 0.28, 3.08, 0.12, leftX + 0.28, base + 3.55, z + windowW / 2, 0.012);
    box(stat, M.trim, 0.28, 0.12, windowW, leftX + 0.28, base + 2.05, z, 0.012);
    box(stat, M.trim, 0.28, 0.12, windowW, leftX + 0.28, base + 5.05, z, 0.012);
    box(stat, M.trim, 0.3, 2.88, 0.085, leftX + 0.3, base + 3.55, z, 0.008);
    box(stat, M.trim, 0.3, 0.085, windowW - 0.12, leftX + 0.3, base + 3.55, z, 0.008);
    box(stat, M.trim, 0.62, 0.12, windowW + 0.48, leftX + 0.3, base + 1.98, z, 0.025);
    const patch = new THREE.Mesh(new THREE.PlaneGeometry(5.4, windowW * 0.78), sunPatch);
    patch.rotation.x = -Math.PI / 2;
    patch.rotation.z = -0.2;
    patch.position.set(leftX + 3.25, base + 0.018, z + 1.0);
    stat.add(patch);
    if (i % Math.max(1, Math.ceil(windowCount / 4)) === 0) {
      const light = new THREE.PointLight(0xffd29a, 8, 15, 2);
      light.position.set(leftX + 1.8, base + 3.2, z);
      group.add(light);
    }
  }

  // 课桌仅布置在迷宫外圈，学生朝向中央；中央通道没有额外碰撞物。
  const deskRng = rng32(seed + 41);
  const sideX = mazeWidth / 2 + 3.05;
  const sideFront = mazeDepth / 2 - 3.1;
  let deskCount = 0;
  let row = 0;
  for (let z = -mazeDepth / 2 + 4.4; z <= sideFront + 0.01; z += 5.35) {
    makeOrientedDesk(stat, M, -sideX, z, deskRng, deskCount, obstacles, -Math.PI / 2, base + 0.02);
    makeOrientedDesk(stat, M, sideX, z, deskRng, deskCount + 1, obstacles, Math.PI / 2, base + 0.02);
    deskCount += 2;
    row++;
  }
  let col = 0;
  const frontDeskZ = mazeDepth / 2 + 3.05;
  for (let x = -mazeWidth / 2 + 2.8; x <= mazeWidth / 2 - 2.7; x += 5.35) {
    makeOrientedDesk(stat, M, x, frontDeskZ, deskRng, deskCount, obstacles, 0, base + 0.02);
    deskCount++;
    col++;
  }

  const frontPlant = makePlant(stat, M, leftX + 1.25, frontZ - 1.3, 0.95, rng32(seed + 8));
  frontPlant.position.y = base + 0.02;
  const backPlant = makePlant(stat, M, rightX - 1.25, backZ + 1.4, 0.9, rng32(seed + 9));
  backPlant.position.y = base + 0.02;

  // 吊扇与日光灯位于迷宫上方，不形成碰撞。
  const fans = [];
  const fanX = Math.min(8, mazeWidth * 0.22);
  for (const x of [-fanX, fanX]) {
    const fan = makeFan(dynamic, M, x, 0);
    fan.position.y += base;
    fans.push(fan);
  }
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const x = sx * (mazeWidth / 2 + 2.5);
      const z = sz * mazeDepth * 0.22;
      box(stat, M.metalLight, 2.9, 0.12, 0.72, x, base + 5.92, z, 0.04);
      box(stat, M.light, 2.6, 0.055, 0.52, x, base + 5.83, z, 0.03);
      cyl(stat, M.metalLight, 0.025, 0.025, 0.35, x - 1.05, base + 6.12, z, 8);
      cyl(stat, M.metalLight, 0.025, 0.025, 0.35, x + 1.05, base + 6.12, z, 8);
    }
  }
  const roomLight = new THREE.PointLight(0xffedcf, 12, Math.max(width, depth) * 0.7, 2);
  roomLight.position.set(0, base + 5.5, 0);
  group.add(roomLight);

  const stats = optimizeStatic(stat);
  function update(dt) {
    for (let i = 0; i < fans.length; i++) fans[i].rotation.y += dt * (1.05 + i * 0.13);
  }
  return {
    group,
    update,
    obstacles,
    size: { width, depth, height: wallH },
    stats: { ...stats, desks: deskCount, windows: windowCount, seed },
  };
}

function schoolSignTexture() {
  return canvasTexture(1024, 320, (g, w, h) => {
    g.fillStyle = '#6f2622';
    g.fillRect(0, 0, w, h);
    g.strokeStyle = '#f0cf8e';
    g.lineWidth = 14;
    g.strokeRect(18, 18, w - 36, h - 36);
    g.strokeStyle = 'rgba(240,207,142,.45)';
    g.lineWidth = 4;
    g.strokeRect(34, 34, w - 68, h - 68);
    g.fillStyle = '#ffe6ae';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = '700 132px "Microsoft YaHei", "SimHei", sans-serif';
    g.fillText('五   中', w / 2, h * 0.45);
    g.fillStyle = 'rgba(255,236,196,.82)';
    g.font = '600 34px "Microsoft YaHei", Georgia, sans-serif';
    g.fillText('NO.5 HIGH SCHOOL  ·  厚德博学', w / 2, h * 0.8);
  });
}

function makeCourtyardTree(parent, M, x, y, z, scale, rng) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  g.scale.setScalar(scale);
  parent.add(g);
  cyl(g, M.shelfBack, 0.22, 0.34, 2.6, 0, 1.3, 0, 8);
  const blobs = [
    [0, 3.2, 0, 1.65],
    [0.95, 2.75, 0.45, 1.18],
    [-0.9, 2.8, -0.4, 1.2],
    [0.3, 2.7, -0.95, 1.12],
    [-0.35, 2.75, 0.9, 1.1],
    [0, 4.15, 0.1, 1.15],
  ];
  blobs.forEach((b, i) => {
    const crown = addMesh(g, new THREE.IcosahedronGeometry(b[3], 1), i % 2 ? M.leafLight : M.leaf, b[0], b[1], b[2]);
    crown.scale.y = 0.84;
    crown.rotation.set(rng() * 2, rng() * 3, 0);
  });
  return g;
}

/**
 * 待机（标题页）展示的封闭三层合院式「五中」教学主楼外观。
 * 占地与内部教室环境匹配，进入游戏后可整体隐藏并切换为内部教室。
 */
export function createSchoolBuildingShell({
  width = 40,
  depth = 40,
  base = 0.4,
  seed = 20261215,
} = {}) {
  const rng = rng32(seed + 313);
  const M = classroomMaterials(rng);
  const brick = std(0xb4624b, 0.86);
  const cream = std(0xefe5d2, 0.9);
  const roofMat = std(0x9a4f3f, 0.78);
  const roofDark = std(0x7c3e32, 0.82);
  const stone = std(0xd8d0c0, 0.88);
  const frameMat = std(0x456762, 0.55);
  const glassCool = std(0x88aeb4, 0.22, 0.25, { emissive: 0x4b6e74, emissiveIntensity: 0.28 });
  const glassWarm = std(0xffdf9e, 0.25, 0.08, { emissive: 0xffc870, emissiveIntensity: 1.15 });
  const lawnMat = std(0x6da662, 0.95);

  const group = new THREE.Group();
  group.name = 'SchoolBuildingShell';
  const stat = new THREE.Group();
  group.add(stat);

  // 台基与散水石阶
  box(stat, M.platform, width + 2.4, 0.56, depth + 2.4, 0, base - 0.34, 0, 0.12);
  box(stat, stone, width + 1.1, 0.16, depth + 1.1, 0, base - 0.02, 0, 0.04);

  const wingT = Math.min(11.2, Math.max(8.6, width * 0.22));
  const floorH = 3.55;
  const floors = 3;
  const wallH = floorH * floors;
  const halfW = width / 2;
  const halfD = depth / 2;
  const innerW = Math.max(12, width - wingT * 2);
  const innerD = Math.max(12, depth - wingT * 2);

  // 四翼主体（前翼、后翼、左翼、右翼围成合院）
  const wings = [
    { x: 0, z: halfD - wingT / 2, w: width, d: wingT },
    { x: 0, z: -halfD + wingT / 2, w: width, d: wingT },
    { x: -halfW + wingT / 2, z: 0, w: wingT, d: depth - wingT * 2 + 0.4 },
    { x: halfW - wingT / 2, z: 0, w: wingT, d: depth - wingT * 2 + 0.4 },
  ];

  for (const wg of wings) {
    // 红砖勒脚 + 米白墙身 + 层间腰线 + 檐口
    box(stat, brick, wg.w + 0.16, 1.45, wg.d + 0.16, wg.x, base + 0.72, wg.z, 0.03);
    box(stat, cream, wg.w, wallH - 1.35, wg.d, wg.x, base + 1.4 + (wallH - 1.35) / 2, wg.z, 0.03);
    for (let f = 1; f <= floors; f++) {
      const y = base + f * floorH;
      box(stat, M.trim, wg.w + 0.36, 0.22, wg.d + 0.36, wg.x, y, wg.z, 0.02);
    }
    // 坡屋顶（双层叠涩四坡造型）
    box(stat, M.trim, wg.w + 0.9, 0.24, wg.d + 0.9, wg.x, base + wallH + 0.18, wg.z, 0.03);
    box(stat, roofMat, wg.w + 0.5, 0.75, wg.d + 0.5, wg.x, base + wallH + 0.66, wg.z, 0.12);
    box(stat, roofDark, Math.max(2, wg.w - 2.2), 0.62, Math.max(2, wg.d - 2.2), wg.x, base + wallH + 1.28, wg.z, 0.14);
  }

  // 外立面窗户阵列 + 红砖壁柱
  const addFacadeWindows = (len, fixedCoord, alongX, normalSign, skipCenter = 0) => {
    const step = 4.2;
    const count = Math.max(3, Math.floor((len - 3.6) / step));
    const span = (count - 1) * step;
    for (let i = 0; i < count; i++) {
      const u = -span / 2 + i * step;
      // 壁柱
      if (i < count - 1) {
        const pu = u + step / 2;
        if (Math.abs(pu) >= skipCenter * 0.5) {
          const px = alongX ? pu : fixedCoord + normalSign * 0.12;
          const pz = alongX ? fixedCoord + normalSign * 0.12 : pu;
          box(stat, brick, alongX ? 0.42 : 0.26, wallH - 0.2, alongX ? 0.26 : 0.42, px, base + wallH / 2, pz, 0.02);
        }
      }
      if (skipCenter > 0 && Math.abs(u) < skipCenter * 0.5) continue;
      for (let f = 0; f < floors; f++) {
        const wy = base + f * floorH + 2.0;
        const warm = rng() < 0.48;
        const gMat = warm ? glassWarm : glassCool;
        const wx = alongX ? u : fixedCoord + normalSign * 0.06;
        const wz = alongX ? fixedCoord + normalSign * 0.06 : u;
        const fw = alongX ? 2.45 : 0.18;
        const fd = alongX ? 0.18 : 2.45;
        box(stat, frameMat, fw, 1.82, fd, wx, wy, wz, 0.015);
        box(stat, gMat, alongX ? 2.18 : 0.22, 1.54, alongX ? 0.22 : 2.18, wx, wy, wz, 0.01);
        // 窗中竖梃与窗台
        box(stat, M.trim, alongX ? 0.1 : 0.25, 1.62, alongX ? 0.25 : 0.1, wx, wy, wz, 0.008);
        box(stat, M.trim, alongX ? 2.7 : 0.34, 0.12, alongX ? 0.34 : 2.7, wx, wy - 0.95, wz, 0.015);
      }
    }
  };

  const bayW = 10.6;
  addFacadeWindows(width, halfD, true, 1, bayW + 1.2); // 前立面（留出中央门厅钟楼）
  addFacadeWindows(width, -halfD, true, -1, 0);        // 后立面
  addFacadeWindows(depth, -halfW, false, -1, 0);       // 左立面
  addFacadeWindows(depth, halfW, false, 1, 0);         // 右立面

  // 内院四面走廊外廊与护栏、内窗
  const addInnerCorridor = (len, fixedCoord, alongX, normalSign) => {
    for (let f = 1; f < floors; f++) {
      const cy = base + f * floorH;
      const cx = alongX ? 0 : fixedCoord + normalSign * 0.85;
      const cz = alongX ? fixedCoord + normalSign * 0.85 : 0;
      box(stat, stone, alongX ? len + 0.4 : 1.7, 0.18, alongX ? 1.7 : len + 0.4, cx, cy, cz, 0.02);
      const rx = alongX ? 0 : fixedCoord + normalSign * 1.58;
      const rz = alongX ? fixedCoord + normalSign * 1.58 : 0;
      box(stat, cream, alongX ? len + 0.2 : 0.16, 0.95, alongX ? 0.16 : len + 0.2, rx, cy + 0.55, rz, 0.015);
      box(stat, brick, alongX ? len + 0.26 : 0.24, 0.12, alongX ? 0.24 : len + 0.26, rx, cy + 1.06, rz, 0.015);
    }
    addFacadeWindows(len, fixedCoord, alongX, normalSign, 0);
  };
  addInnerCorridor(innerW, halfD - wingT, true, -1);
  addInnerCorridor(innerW, -halfD + wingT, true, 1);
  addInnerCorridor(innerD, -halfW + wingT, false, 1);
  addInnerCorridor(innerD, halfW - wingT, false, -1);

  // 前立面中央门厅、钟楼山墙与「五中」校牌（朝向 +Z 升旗广场）
  const frontZ = halfD;
  const towerH = wallH + 3.6;
  box(stat, cream, bayW, towerH, 2.2, 0, base + towerH / 2, frontZ + 0.55, 0.04);
  box(stat, brick, bayW + 0.24, 1.55, 2.35, 0, base + 0.77, frontZ + 0.55, 0.03);
  for (const sx of [-1, 1]) {
    box(stat, brick, 1.15, towerH + 0.3, 2.45, sx * (bayW / 2 - 0.45), base + (towerH + 0.3) / 2, frontZ + 0.58, 0.03);
  }
  box(stat, M.trim, bayW + 1.0, 0.3, 2.8, 0, base + towerH + 0.15, frontZ + 0.55, 0.03);
  box(stat, roofMat, bayW - 1.4, 1.15, 2.5, 0, base + towerH + 0.85, frontZ + 0.55, 0.08);
  box(stat, M.trim, bayW - 1.0, 0.24, 2.7, 0, base + towerH + 1.48, frontZ + 0.55, 0.03);

  // 校牌「五中」与大钟
  box(stat, M.boardFrame, 6.5, 1.95, 0.22, 0, base + wallH - 0.55, frontZ + 1.72, 0.03);
  texturedPlane(stat, schoolSignTexture(), 6.15, 1.68, 0, base + wallH - 0.55, frontZ + 1.85);

  const clockY = base + wallH + 1.9;
  const clockRim = cyl(stat, M.boardFrame, 1.22, 1.22, 0.22, 0, clockY, frontZ + 1.72, 36);
  clockRim.rotation.x = Math.PI / 2;
  const clockFace = addMesh(stat, new THREE.CircleGeometry(1.08, 36), new THREE.MeshBasicMaterial({ map: clockTexture() }), 0, clockY, frontZ + 1.84);
  clockFace.castShadow = false;
  const hHand = box(stat, M.deskInner, 0.1, 0.54, 0.04, -0.14, clockY + 0.16, frontZ + 1.87, 0.01);
  hHand.rotation.z = 0.75;
  const mHand = box(stat, M.deskInner, 0.075, 0.76, 0.04, 0.22, clockY + 0.21, frontZ + 1.88, 0.01);
  mHand.rotation.z = -0.85;

  // 二楼门厅大窗
  for (const sx of [-1.85, 1.85]) {
    box(stat, frameMat, 2.4, 2.2, 0.2, sx, base + floorH + 2.05, frontZ + 1.68, 0.015);
    box(stat, glassWarm, 2.1, 1.9, 0.24, sx, base + floorH + 2.05, frontZ + 1.68, 0.01);
  }

  // 一楼大门、雨棚与台阶
  box(stat, frameMat, 5.4, 3.2, 0.24, 0, base + 1.65, frontZ + 1.68, 0.02);
  for (const sx of [-1.28, 1.28]) {
    box(stat, glassWarm, 2.15, 2.85, 0.28, sx, base + 1.58, frontZ + 1.68, 0.015);
  }
  // 门厅雨棚与立柱
  box(stat, M.trim, 8.6, 0.34, 3.4, 0, base + 3.65, frontZ + 3.0, 0.04);
  box(stat, brick, 8.3, 0.14, 3.15, 0, base + 3.86, frontZ + 3.0, 0.02);
  for (const sx of [-3.5, 3.5]) {
    box(stat, stone, 0.62, 3.65, 0.62, sx, base + 1.82, frontZ + 4.2, 0.03);
    box(stat, brick, 0.78, 0.55, 0.78, sx, base + 0.28, frontZ + 4.2, 0.02);
  }
  for (let s = 0; s < 3; s++) {
    box(stat, stone, 8.8 + s * 0.9, 0.16, 3.6 + s * 0.75, 0, base - 0.06 - s * 0.14, frontZ + 3.1 + s * 0.36, 0.02);
  }

  // 中庭天井花园：十字石板路、草坪花坛、中央香樟树与长椅
  const courtFloor = addMesh(stat, new THREE.PlaneGeometry(innerW + 0.4, innerD + 0.4), stone, 0, base + 0.02, 0);
  courtFloor.rotation.x = -Math.PI / 2;
  const padW = Math.max(3.2, (innerW - 5.2) / 2);
  const padD = Math.max(3.2, (innerD - 5.2) / 2);
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const gx = sx * (padW / 2 + 1.45);
      const gz = sz * (padD / 2 + 1.45);
      box(stat, M.trim, padW + 0.32, 0.24, padD + 0.32, gx, base + 0.12, gz, 0.03);
      box(stat, lawnMat, padW, 0.28, padD, gx, base + 0.14, gz, 0.02);
      makePlant(stat, M, gx, gz, 1.05, rng);
    }
  }
  cyl(stat, M.trim, 2.35, 2.45, 0.42, 0, base + 0.21, 0, 24);
  cyl(stat, M.soil, 2.05, 2.05, 0.46, 0, base + 0.22, 0, 24);
  makeCourtyardTree(stat, M, 0, base + 0.35, 0, 1.45, rng);

  const stats = optimizeStatic(stat);
  return { group, stats };
}
