// 逐光迷境 · 星芒夹克。+Z 为正面，脚底为原点，接口与 src/player.js 的 Hero 一致。
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const { PI, sin, cos } = Math;
const { clamp, damp } = THREE.MathUtils;
const V = THREE.Vector3;
const ink = 0x27283c, seam = 0x191a2a, skin = 0xffb387, sand = 0xffdc9e;

// 按刚性部位合并几何体，头发、手指和鞋底不单独发起绘制。
function paint(geo, hex) {
  const c = new THREE.Color(hex);
  const a = new THREE.BufferAttribute(new Float32Array(geo.attributes.position.count * 3), 3);
  for (let i = 0; i < a.count; i++) a.setXYZ(i, c.r, c.g, c.b);
  geo.setAttribute('color', a);
  return geo;
}

function part(parent, geo, material) {
  const mesh = new THREE.Mesh(Array.isArray(geo) ? mergeGeometries(geo) : geo, material);
  mesh.castShadow = true;
  parent.add(mesh);
  return mesh;
}

function joint(parent, x, y, z = 0) {
  const pivot = new THREE.Group();
  pivot.position.set(x, y, z);
  parent.add(pivot);
  return pivot;
}

function oval(hex, x, y, z, rx, ry, rz) {
  return paint(new THREE.SphereGeometry(1, 16, 12).scale(rx, ry, rz).translate(x, y, z), hex);
}

// 每行由下至上，每圈由背缝开始。共享首尾法线，旋转到背面时不会出现亮线。
function surface(cols, rows, sample) {
  const points = [], uv = [], idx = [], stride = cols + 1;
  for (let j = 0; j <= rows; j++) for (let i = 0; i <= cols; i++) {
    const u = i / cols, v = j / rows, k = j * stride + i;
    const [x, y, z, texV = v] = sample((2 * u - 1) * PI, v, j);
    points.push(x, y, z);
    uv.push(u, texV);
    if (i < cols && j < rows) idx.push(k, k+1, k+stride, k+1, k+stride+1, k+stride);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  const n = g.attributes.normal;
  for (let k = 0; k < n.count; k += stride) {
    const mid = new V().fromBufferAttribute(n, k).add(new V().fromBufferAttribute(n, k+cols)).normalize();
    n.setXYZ(k, mid.x, mid.y, mid.z);
    n.setXYZ(k+cols, mid.x, mid.y, mid.z);
  }
  return g;
}

// 轮廓点为 [高度、横半径、纵半径、中心 X、中心 Z]。
function form(profile, hex, cols = 20) {
  const g = surface(cols, profile.length - 1, (a, v, j) => {
    const [y, w, d = w, x = 0, z = 0] = profile[j];
    return [x + w*sin(a), y, z + d*cos(a), (y-profile[0][0])/(profile[profile.length-1][0]-profile[0][0])];
  });
  return hex == null ? g : paint(g, hex);
}

// 在表面 UV 上画五官和衣片，斜看时眉眼、嘴角、口袋都紧贴曲面。
function texture(draw) {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 512;
  const g = c.getContext('2d');
  g.translate(512, 0);
  g.lineCap = g.lineJoin = 'round';
  function ellipse(x, y, w, h, color) {
    g.fillStyle = color;
    g.beginPath();
    g.ellipse(x, y, w, h, 0, 0, 2*PI);
    g.fill();
  }
  function path(color, d, width) {
    const p = new Path2D(d);
    if (width) {
      g.strokeStyle = color; g.lineWidth = width; g.stroke(p);
    } else {
      g.fillStyle = color; g.fill(p);
    }
  }
  draw(g, ellipse, path);
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  return map;
}

function face(closed) {
  return texture((g, dot, path) => {
    const base = g.createLinearGradient(0, 90, 0, 490);
    base.addColorStop(0, '#ec926a');
    base.addColorStop(0.32, '#ffcd9d');
    base.addColorStop(0.74, '#ffbd90');
    base.addColorStop(1, '#e78c69');
    g.fillStyle = base;
    g.fillRect(-512, 0, 1024, 512);
    for (const s of [-1, 1]) {
      g.save();
      g.scale(s, 1);
      const glow = g.createRadialGradient(96, 323, 0, 96, 323, 53);
      glow.addColorStop(0, '#ff6b69bc');
      glow.addColorStop(1, '#ff6b6900');
      dot(96, 323, 54, 51, glow);
      path('#61312a', 'M36 221 Q52 210 72 220', 9);
      if (closed) {
        path('#512729', 'M38 278 Q54 292 71 276', 6);
      } else {
        dot(54, 274, 21, 26, '#fff1dd');
        dot(52, 273, 17, 25, '#371d24');
        dot(52, 284, 13, 12, '#904531');
        dot(52, 270, 13.5, 18, '#281623');
        dot(52-6*s, 261, 5.3, 6.5, '#ffffff');
        dot(52+7*s, 286, 2.2, 3, '#ffd68a');
        path('#44212a', 'M35 263 Q51 234 73 262', 4);
      }
      g.restore();
    }
    path('#9b4038', 'M-20 347 Q0 363 20 346', 5);
  });
}

function jacket() {
  return texture((g, dot, path) => {
    g.fillStyle = '#292b42';
    g.fillRect(-512, 0, 1024, 512);
    g.fillStyle = '#1e2034';
    g.fillRect(-512, 459, 1024, 53);
    for (const s of [-1, 1]) {
      g.save();
      g.scale(s, 1);
      path('#fff1db', 'M-2 0 H126 Q211 163 218 512 H-2Z');
      path('#e9bd7d', 'M89 25 Q155 125 171 270 L213 255 Q200 133 135 21Z');
      path('#fff8ee', 'M167 252 L211 238 L212 245 L169 260Z');
      path('#dbccbf', 'M132 319 L166 410', 11);
      path('#fffcf5', 'M128 321 L160 408', 7);
      path('#2b2a3b', 'M0 0 H190 Q123 67 86 91 Q42 101 0 195Z');
      path('#e1d7ca', 'M0 0 H110 L0 192Z');
      path('#ffffff', 'M0 58 L78 18 L54 115Z');
      g.restore();
    }
    path('#242234', 'M-23 68 H23 L12 97 L22 161 L0 195 L-22 161 L-12 97Z');
    path('#d4c6ba', 'M0 192 V512', 6);
    path('#fdfbf4', 'M-4 196 V512', 3);
    path('#9a8e89', 'M0 197 V222', 13);
    dot(0, 218, 3, 4, '#fff7db');
    path('#e0d3c2', 'M-216 458 H216', 3);
  });
}

// 曲线横截面沿头皮滑动，根部埋进发帽，发梢自然收尖。
function lock(points, width, depth, hex, free = false) {
  const curve = new THREE.QuadraticBezierCurve3(...points.map(p => new V(...p)));
  const frames = Array.from({length: 13}, (_, j) => {
    const t = j / 12, c = curve.getPoint(t), tangent = curve.getTangent(t);
    const n = free ? new V(0, 0, 1) : c.clone().normalize();
    const across = n.clone().cross(tangent).normalize();
    n.crossVectors(tangent, across).normalize();
    const f = Math.pow(Math.max(0.0001, sin(PI*t)), 0.66) * (1.18-0.42*t);
    if (!free) c.setLength(0.347 + 0.029*f).multiply(new V(1.02, 1.015, 0.97));
    return { c, across, n, f };
  });
  return paint(surface(10, 12, (a, t, j) => {
    const {c, across, n, f} = frames[j];
    const x = sin(a)*width*f;
    return c.clone().addScaledVector(across, -x).addScaledVector(n, cos(a)*depth*f - (free ? 0 : x*x*1.3)).toArray();
  }), hex);
}

function hair() {
  const pieces = [paint(surface(48, 16, (a, v) => {
    const line = -0.17 + 0.70*cos(a) + 0.045*cos(9*a) + 0.12*Math.exp(-15*(a-0.28)**2);
    const p = line + (PI/2 - 0.001 - line)*v;
    return [0.366*cos(p)*sin(a), 0.36*sin(p)+0.01, 0.352*cos(p)*cos(a)-0.012];
  }), 0x42252a)];
  const parting = [0.28, 0.86, 0.42];
  // 偏分的大刘海与两鬓，保留额头的负空间。
  const bangs = [
    [[-0.67,0.86,0.68],[-0.94,0.10,0.42],0.115,0x55302a],
    [[-0.36,0.71,0.95],[-0.75,0.18,0.68],0.135,0x60362d],
    [[0.14,0.64,1.02],[-0.48,0.31,0.94],0.115,0x693d32],
    [[0.67,0.64,0.67],[0.87,0.06,0.53],0.123,0x57312a],
    [[0.81,0.71,0.34],[1.0,0.03,0.22],0.094,0x4d2928],
  ];
  for (const [ctrl, tip, w, col] of bangs) pieces.push(lock([parting, ctrl, tip], w, 0.052, col));
  for (const s of [-1,1]) {
    pieces.push(lock([[s*0.69,0.68,0.27],[s*0.98,0.32,0.37],[s*0.95,-0.14,0.33]],0.078,0.035,0x492325));
  }
  // 后脑与头顶在俯视镜头下也有层次。
  for (let k = -3; k <= 3; k++) {
    const a = k*0.535;
    pieces.push(lock([[0.21,1,0.32],[sin(a+0.23),0.71,-cos(a+0.23)],
      [sin(a), -0.34 + 0.12*cos(k*2.8) + 0.09*Math.abs(k), -cos(a)]],
      0.133, 0.046, [0x4f2927,0x57302a,0x613529][(k+3)%3]));
  }
  pieces.push(lock([[0.028,0.316,0.018],[0.09,0.53,-0.068],[0.225,0.44,-0.142]],0.046,0.034,0x613028,true));
  pieces.push(lock([[0.064,0.337,0.014],[-0.023,0.49,0.11],[-0.095,0.429,0.095]],0.032,0.024,0x502626,true));
  return pieces;
}
function mulberry32(a) {
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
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


// 用少量固有色和边缘光保留夜景里的轮廓，同时限制贴身光源造成的过曝。
function cloth(params) {
  const m = new THREE.MeshLambertMaterial(params);
  m.onBeforeCompile = shader => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', `
      float rim = pow(1.0 - max(0.0, dot(normal, normalize(vViewPosition))), 3.0);
      outgoingLight = min(outgoingLight, 1.3 * diffuseColor.rgb) + 0.22 * diffuseColor.rgb;
      outgoingLight += vec3(0.135, 0.145, 0.21) * rim;
      #include <opaque_fragment>`);
  };
  return m;
}

function makeHead(parent, solid) {
  const head = joint(parent, 0, 1.535, 0.015);
  const skull = surface(56, 32, (a, t) => {
    const p = (t-0.5)*PI, w = cos(p) * (1-0.09*sin(p));
    return [sin(a)*w*0.353, sin(p)*0.321, cos(a)*w*0.338];
  });
  const eyes = [face(false), face(true)];
  const portrait = part(head, skull, cloth({map: eyes[0]}));
  const details = hair();
  details.push(oval(0xff9d78, 0,-0.069,0.34, 0.032,0.022,0.017));
  for (const s of [-1,1]) {
    details.push(oval(skin, s*0.345,-0.055,0.003, 0.065,0.078,0.056));
    details.push(oval(0xf28865, s*0.365,-0.055,0.041, 0.033,0.044,0.018));
  }
  part(head, details, solid);
  return {head, eyes, portrait};
}

function makeBody(parent, solid, accent) {
  const body = joint(parent, 0, 0.53);
  part(body, form([
    [-0.026,0.015,0.012],[-0.025,0.308,0.235],[-0.01,0.34,0.249],[0.048,0.346,0.254],
    [0.057,0.356,0.26],[0.085,0.373,0.273],[0.19,0.387,0.29],[0.315,0.386,0.288],
    [0.435,0.367,0.271],[0.534,0.345,0.244],[0.596,0.302,0.206],
    [0.651,0.235,0.166],[0.686,0.152,0.14],[0.693,0.01,0.01]
  ], null, 48), cloth({map: jacket()}));
  part(body, [
    form([[0.614,0.194,0.163],[0.675,0.216,0.177],[0.709,0.203,0.162],[0.713,0.125,0.12]],ink),
    oval(skin,0,0.712,0,0.126,0.112,0.12),
  ],solid);
  // 贴在背部的四角星，远景保留亮点，近景能看到两颗伴星。
  const star = new THREE.Shape();
  star.moveTo(0,0.13);
  star.quadraticCurveTo(0.019,0.018,0.094,0);
  star.quadraticCurveTo(0.019,-0.018,0,-0.13);
  star.quadraticCurveTo(-0.019,-0.018,-0.094,0);
  star.quadraticCurveTo(-0.019,0.018,0,0.13);
  const sparks = [[0,0.355,1],[-0.10,0.433,0.30],[0.104,0.292,0.22]].map(([x,y,s]) => {
    const g = new THREE.ShapeGeometry(star, 5).scale(s,s,s).translate(x,y,0);
    const p = g.attributes.position;
    for (let i=0;i<p.count;i++) p.setZ(i, -0.302 + 1.0*p.getX(i)**2 + 0.76*(p.getY(i)-0.252)**2);
    return g;
  });
  const emblem = new THREE.MeshBasicMaterial({color: accent, side: THREE.DoubleSide});
  const badge = part(body, sparks, emblem);
  badge.castShadow = false;
  return {body,emblem};
}

function makeArm(body, s, solid) {
  const arm = joint(body, s*0.302, 0.541);
  // 整条袖子的中心线从肩向外弯。斜条与袖子共用边界，摆臂时不会分离。
  const rings = [
    [-0.493,0.084,0.135],[-0.442,0.097,0.14],[-0.429,0.116,0.143],[-0.396,0.127,0.142],
    [-0.33,0.13,0.132],[-0.255,0.128,0.115],[-0.184,0.135,0.094],[-0.105,0.145,0.065],
    [-0.042,0.151,0.034],[0.017,0.145,0.004],[0.062,0.119,-0.022],[0.096,0.084,-0.056],[0.125,0.012,-0.112],
  ];
  function sleeve(lo,hi,color) {
    return paint(surface(20, hi-lo, (a,t,j) => {
      const i = lo+j, [y,r,x] = rings[i];
      const tilt = Math.max(0, 1-Math.abs(i-7.5)/3.5);
      return [s*x+r*sin(a), y-tilt*0.055*s*sin(a), r*1.12*cos(a) + 0.045*Math.max(0,-y-0.22)*4];
    }),color);
  }
  part(arm, [
    sleeve(0,1,seam),sleeve(1,7,ink),sleeve(7,8,sand),sleeve(8,12,ink),
    oval(skin,0.128*s,-0.529,0.065,0.074,0.094,0.082),
    oval(skin,0.09*s,-0.528,0.123,0.038,0.058,0.04),
  ], solid);
  return arm;
}

function makeLeg(root, s, solid) {
  const hip = joint(root, s*0.151, 0.545);
  part(hip, [
    form([[-0.323,0.092,0.118],[-0.263,0.138,0.142],[-0.16,0.151,0.156],
      [-0.055,0.167,0.171],[0.048,0.153,0.153],[0.092,0.08,0.089]],0x282738),
  ],solid);
  const knee = joint(hip,0,-0.238);
  part(knee, [
    form([[-0.204,0.111,0.12],[-0.18,0.132,0.135],[-0.15,0.125,0.13],[-0.124,0.134,0.139],
      [-0.057,0.139,0.142],[0.007,0.136,0.141],[0.055,0.113,0.127]],0x282738),
  ],solid);
  const ankle = joint(knee,0,-0.165);
  part(ankle, [
    form([[-0.142,0.001,0.001,0,0.048],[-0.142,0.112,0.185,0,0.048],
      [-0.137,0.141,0.2,0,0.047],[-0.105,0.144,0.203,0,0.047]],0x554454),
    form([[-0.105,0.144,0.203,0,0.047],[-0.072,0.145,0.202,0,0.045],[-0.027,0.135,0.181,0,0.038],
      [0.011,0.121,0.127],[0.014,0.06,0.07]],0x201c2c),
    oval(sand, 0,-0.062,-0.153,0.046,0.012,0.006)
  ],solid);
  return {hip,knee,ankle};
}

export class Hero {
  constructor(accent = 0xffc56b) {
    this.name = 'xuang';
    this.group = new THREE.Group();
    this.group.name = this.name;
    this.root = joint(this.group,0,0);
    this.uSpeed = {value:0};
    this.t = this.walk = 0;
    const solid = cloth({vertexColors:true});
    Object.assign(this,makeBody(this.root,solid,accent),makeHead(this.root,solid));
    this.arms = [-1,1].map(s => makeArm(this.body,s,solid));
    this.legs = [-1,1].map(s => makeLeg(this.root,s,solid));

    this.light = new THREE.PointLight(0xffe2b8, 5, 12, 1);
    this.light.position.set(0, 1.5, 0);
    this.group.add(this.light);

    const halo = new THREE.Mesh(
      new THREE.CircleGeometry(1.0, 28),
      new THREE.MeshBasicMaterial({ map: blobTexture(), color: accent, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false })
    );
    halo.rotation.x = -Math.PI / 2;
    halo.position.y = 0.04;
    this.halo = halo;
    this.group.add(halo);

    const N = 48;
    this.trailN = N;
    this.trailPos = new Float32Array(N * 3);
    this.trailLife = new Float32Array(N);
    this.trailSize = new Float32Array(N);
    this.trailVel = new Float32Array(N * 3);
    const tg = new THREE.BufferGeometry();
    tg.setAttribute('position', new THREE.BufferAttribute(this.trailPos, 3));
    tg.setAttribute('aLife', new THREE.BufferAttribute(this.trailLife, 1));
    tg.setAttribute('aSize', new THREE.BufferAttribute(this.trailSize, 1));
    const tm = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: { uColor: { value: new THREE.Color(accent).multiplyScalar(1.6) }, uPR: { value: Math.min(window.devicePixelRatio || 1, 2) } },
      vertexShader: `attribute float aLife; attribute float aSize; uniform float uPR; varying float vL;
        void main(){ vL = aLife; vec4 mv = modelViewMatrix * vec4(position,1.0); gl_Position = projectionMatrix * mv; gl_PointSize = aSize * uPR * (170.0 / max(1.0, -mv.z)); }`,
      fragmentShader: `uniform vec3 uColor; varying float vL;
        void main(){ float d = length(gl_PointCoord - 0.5); float a = smoothstep(0.5, 0.0, d); gl_FragColor = vec4(uColor, a * vL); }`,
    });
    this.trailMat = tm;
    this.trail = new THREE.Points(tg, tm);
    this.trail.frustumCulled = false;
    this.trailIdx = 0;
    this.emitT = 0;
    this.rng = mulberry32(99);
    this.setAccent(accent);
  }

  setAccent(hex) {
    this.halo.material.color.set(hex);
    this.trailMat.uniforms.uColor.value.set(hex).multiplyScalar(1.6);
    this.light.color.set(hex).lerp(new THREE.Color(0xffffff), 0.55);
    this.emblem.color.set(hex).lerp(new THREE.Color(0xfff4ca),0.23).multiplyScalar(2);
  }

  update(dt, speedNorm) {
    this.t += dt;
    const s = this.uSpeed.value = damp(this.uSpeed.value, clamp(speedNorm,0,1), 10, dt);
    this.walk += dt*(5+8*s);
    const sw = sin(this.walk)*s, idle = sin(this.t*2.4)*(1-s);
    const breath = idle*0.009;
    // 支撑腿的鞋底保持水平，按两段腿长补偿髋部高度。
    this.root.position.y = -0.403*(1-cos(0.55*sw)) + 0.028*s*sw*sw;
    this.body.position.y = 0.53+breath;
    this.body.rotation.set(0.105*s, -0.085*sw, 0.043*sw);
    this.head.position.set(-0.021*sw,1.535+breath,0.015+0.076*s);
    this.head.rotation.set(-0.043+0.018*idle, -0.035*sw, -0.035*sw+0.023*idle);
    this.portrait.material.map = this.eyes[this.t%4.2>4.06 ? 1 : 0];
    for (let i=0; i<2; i++) {
      const phase = this.walk + i*PI;
      const swing = sin(phase)*s;
      const bend = Math.max(0,-cos(phase))*s;
      const {hip,knee,ankle} = this.legs[i];
      hip.rotation.x = 0.55*swing-0.56*bend;
      knee.rotation.x = 1.34*bend;
      ankle.rotation.x = -hip.rotation.x-knee.rotation.x+0.12*bend*bend;
      this.arms[i].rotation.x = -0.62*swing-0.07*s;
      this.arms[i].rotation.z = (2*i-1)*(0.035+0.025*idle+0.075*s);
    }

    const pulse = 0.85 + 0.15 * Math.sin(this.t * 2.4);
    this.light.intensity = 5 * pulse;
    this.halo.material.opacity = 0.42 + 0.14 * pulse;

    // 尾迹粒子
    this.emitT += dt;
    if (s > 0.15 && this.emitT > 0.045) {
      this.emitT = 0;
      const i = this.trailIdx;
      this.trailIdx = (i + 1) % this.trailN;
      const r = this.rng;
      this.trailPos[i * 3] = this.group.position.x + (r() - 0.5) * 0.5;
      this.trailPos[i * 3 + 1] = this.group.position.y + 0.25 + r() * 0.9;
      this.trailPos[i * 3 + 2] = this.group.position.z + (r() - 0.5) * 0.5;
      this.trailVel[i * 3] = (r() - 0.5) * 0.4;
      this.trailVel[i * 3 + 1] = 0.35 + r() * 0.5;
      this.trailVel[i * 3 + 2] = (r() - 0.5) * 0.4;
      this.trailLife[i] = 1;
      this.trailSize[i] = 0.5 + r() * 0.9;
    }
    for (let i = 0; i < this.trailN; i++) {
      if (this.trailLife[i] <= 0) continue;
      this.trailLife[i] -= dt * 1.1;
      this.trailPos[i * 3] += this.trailVel[i * 3] * dt;
      this.trailPos[i * 3 + 1] += this.trailVel[i * 3 + 1] * dt;
      this.trailPos[i * 3 + 2] += this.trailVel[i * 3 + 2] * dt;
    }
    const g = this.trail.geometry;
    g.attributes.position.needsUpdate = true;
    g.attributes.aLife.needsUpdate = true;
    g.attributes.aSize.needsUpdate = true;
  }

  clearTrail() {
    this.trailLife.fill(0);
    this.trail.geometry.attributes.aLife.needsUpdate = true;
  }
}
