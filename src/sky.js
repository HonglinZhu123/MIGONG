import * as THREE from 'three';
import { mulberry32, blobTexture } from './util.js';

/* 全局共享 uniform */
export const G = {
  uTime: { value: 0 },
  uPlayer: { value: new THREE.Vector3(0, -999, 0) },
  uFadeR: { value: 2.4 },
};

/* 让材质在"相机→主角"连线附近做抖动镂空，避免墙体挡住角色 */
export function fadeable(mat, radius = 3.0) {
  const prev = mat.onBeforeCompile;
  mat.onBeforeCompile = (sh, r) => {
    if (prev) prev(sh, r);
    sh.uniforms.uFadeCenter = G.uPlayer;
    sh.uniforms.uFadeR = { value: radius };
    sh.vertexShader =
      'varying vec3 vFadeW;\n' +
      sh.vertexShader.replace(
        '#include <project_vertex>',
        `#include <project_vertex>
        vec4 fwp = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          fwp = instanceMatrix * fwp;
        #endif
        vFadeW = (modelMatrix * fwp).xyz;`
      );
    sh.fragmentShader =
      'varying vec3 vFadeW;\nuniform vec3 uFadeCenter;\nuniform float uFadeR;\n' +
      sh.fragmentShader.replace(
        '#include <clipping_planes_fragment>',
        `#include <clipping_planes_fragment>
        {
          vec3 fab = uFadeCenter - cameraPosition;
          float ftt = clamp(dot(vFadeW - cameraPosition, fab) / dot(fab, fab), 0.0, 1.0);
          float fdd = length(vFadeW - (cameraPosition + fab * ftt));
          float ff = mix(1.0, smoothstep(uFadeR * 0.45, uFadeR, fdd), step(ftt, 0.985));
          float fn = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
          if (ff < 0.999 && ff < fn) discard;
        }`
      );
  };
  const prevKey = mat.customProgramCacheKey ? mat.customProgramCacheKey.bind(mat) : () => '';
  mat.customProgramCacheKey = () => prevKey() + '|fade' + radius;
  return mat;
}

/* 给标准材质加"随风摆动" */
export function windSway(mat, strength = 0.18) {
  const prev = mat.onBeforeCompile;
  mat.onBeforeCompile = (sh, r) => {
    if (prev) prev(sh, r);
    sh.uniforms.uTime = G.uTime;
    sh.vertexShader =
      'uniform float uTime;\n' +
      sh.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        {
          vec3 ip = vec3(0.0);
          #ifdef USE_INSTANCING
            ip = instanceMatrix[3].xyz;
          #endif
          float w = sin(uTime * 1.6 + ip.x * 0.35 + ip.z * 0.27) + 0.5 * sin(uTime * 2.7 + ip.x * 0.9);
          float k = max(0.0, position.y) * ${strength.toFixed(3)};
          transformed.x += w * k;
          transformed.z += cos(uTime * 1.3 + ip.z * 0.4) * k * 0.6;
        }`
      );
  };
  const prevKey = mat.customProgramCacheKey ? mat.customProgramCacheKey.bind(mat) : () => '';
  mat.customProgramCacheKey = () => prevKey() + '|wind' + strength;
  return mat;
}

const NOISE_GLSL = `
float hash21(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }
float vnoise(vec2 p){ vec2 i=floor(p), f=fract(p); vec2 u=f*f*(3.0-2.0*f);
  return mix(mix(hash21(i),hash21(i+vec2(1,0)),u.x), mix(hash21(i+vec2(0,1)),hash21(i+vec2(1,1)),u.x), u.y); }
float fbm(vec2 p){ float a=0.5, s=0.0; for(int i=0;i<4;i++){ s+=a*vnoise(p); p=p*2.02+vec2(13.1,7.7); a*=0.5; } return s; }
`;

/* ======================= 天空穹顶 ======================= */
export function makeSky(s) {
  const geo = new THREE.SphereGeometry(900, 48, 32);
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      uTop: { value: new THREE.Color(s.top) },
      uMid: { value: new THREE.Color(s.mid) },
      uBot: { value: new THREE.Color(s.bot) },
      uSunDir: { value: new THREE.Vector3(...s.sunDir).normalize() },
      uSunColor: { value: new THREE.Color(s.sunColor) },
      uSunSize: { value: s.sunSize ?? 1 },
      uGlow: { value: s.glow ?? 1 },
      uStars: { value: s.stars ?? 0 },
      uAurora: { value: s.aurora ?? 0 },
      uAuroraA: { value: new THREE.Color(s.auroraA ?? 0x35f0c0) },
      uAuroraB: { value: new THREE.Color(s.auroraB ?? 0x9a5cff) },
      uNebula: { value: s.nebula ?? 0 },
      uNebA: { value: new THREE.Color(s.nebA ?? 0x2b4a9a) },
      uNebB: { value: new THREE.Color(s.nebB ?? 0x6a3a8a) },
      uCloud: { value: s.cloudAmt ?? 0 },
      uCloudColor: { value: new THREE.Color(s.cloudColor ?? 0xffffff) },
      uTime: G.uTime,
    },
    vertexShader: `
      varying vec3 vDir;
      void main(){
        vDir = position;
        vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        gl_Position = p.xyww;
      }`,
    fragmentShader: `
      uniform vec3 uTop,uMid,uBot,uSunDir,uSunColor,uAuroraA,uAuroraB,uCloudColor,uNebA,uNebB;
      uniform float uSunSize,uGlow,uStars,uAurora,uCloud,uTime,uNebula;
      varying vec3 vDir;
      ${NOISE_GLSL}
      float hash31(vec3 p){ return fract(sin(dot(p, vec3(127.1,311.7,74.7))) * 43758.5453); }
      void main(){
        vec3 d = normalize(vDir);
        float h = d.y;
        vec3 col = mix(uBot, uMid, smoothstep(-0.06, 0.09, h));
        col = mix(col, uTop, smoothstep(0.04, 0.55, h));
        float sd = max(dot(d, uSunDir), 0.0);
        col += uSunColor * (pow(sd, 5.0) * 0.16 + pow(sd, 36.0) * 0.30) * uGlow;
        float c = cos(0.038 * uSunSize);
        float disc = smoothstep(c - 0.0012, c + 0.0012, sd);
        col = mix(col, uSunColor * 2.6, disc * step(0.01, uSunSize));
        if (uNebula > 0.001) {
          // 外太空：低饱和、缓慢流动的星云 + 暗尘带（不闪烁）
          vec2 p = d.xz / (abs(d.y) + 0.55);
          float n = fbm(p * 1.1 + vec2(uTime * 0.004, 0.0));
          float n2 = fbm(p * 2.3 + vec2(7.0, uTime * 0.003));
          float m = smoothstep(0.40, 0.86, n);
          vec3 nc = mix(uNebA, uNebB, smoothstep(0.3, 0.75, n2));
          col += nc * m * uNebula * (0.16 + 0.22 * n2);
          col *= 1.0 - 0.28 * smoothstep(0.52, 0.9, fbm(p * 3.1 + 3.0)) * uNebula;
        }
        if (uStars > 0.001) {
          vec3 q = d * 150.0;
          vec3 id = floor(q);
          vec3 f = fract(q) - 0.5;
          float rnd = hash31(id);
          float tw = 0.55 + 0.45 * sin(uTime * (1.0 + rnd * 3.0) + rnd * 60.0);
          float st = step(0.982, rnd) * smoothstep(0.34, 0.0, length(f)) * tw;
          float sh = mix(smoothstep(0.02, 0.35, h), 1.0, clamp(uNebula, 0.0, 1.0));
          col += vec3(0.85, 0.92, 1.0) * st * uStars * 1.6 * sh;
        }
        if (uAurora > 0.001) {
          vec2 p = d.xz / (abs(d.y) + 0.32);
          float n = fbm(p * 1.3 + vec2(uTime * 0.02, 0.0));
          float band = sin(p.x * 2.6 + n * 5.0 + uTime * 0.08);
          float a = smoothstep(0.15, 1.0, band) * smoothstep(0.04, 0.35, h) * (1.0 - smoothstep(0.45, 0.95, h));
          float ray = 0.6 + 0.4 * vnoise(vec2(p.x * 14.0, uTime * 0.3));
          col += mix(uAuroraA, uAuroraB, smoothstep(0.2, 0.7, n)) * a * ray * uAurora * 0.85;
        }
        if (uCloud > 0.001) {
          vec2 cp = d.xz / (d.y + 0.22) * 0.9;
          float cl = fbm(cp + vec2(uTime * 0.006, 0.0));
          float m = smoothstep(0.48, 0.82, cl) * smoothstep(0.02, 0.22, d.y);
          col = mix(col, uCloudColor, m * uCloud * 0.55);
        }
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = -10;
  return mesh;
}

/* ======================= 云朵（柔光精灵簇） ======================= */
let _blob = null;
export function getBlob() {
  if (!_blob) _blob = blobTexture(128, 0.0, 1.7);
  return _blob;
}

export function makeClouds({ rng = Math.random, count = 14, r0 = 120, r1 = 320, y0 = 30, y1 = 90, s0 = 22, s1 = 60, color = 0xffffff, shade: shadeCol = 0xbfd4f0, opacity = 0.9, drift = 0.6, flat = 0.42, sy = null }) {
  const group = new THREE.Group();
  const tex = getBlob();
  const mats = [color, shadeCol].map(
    (c) => new THREE.SpriteMaterial({ map: tex, color: c, transparent: true, opacity, depthWrite: false, fog: true })
  );
  const clusters = [];
  for (let i = 0; i < count; i++) {
    const g = new THREE.Group();
    const ang = rng() * Math.PI * 2;
    const r = r0 + rng() * (r1 - r0);
    g.position.set(Math.cos(ang) * r, y0 + rng() * (y1 - y0), Math.sin(ang) * r);
    const size = s0 + rng() * (s1 - s0);
    const n = 5 + Math.floor(rng() * 5);
    for (let k = 0; k < n; k++) {
      const sp = new THREE.Sprite(mats[k % 3 === 0 ? 1 : 0]);
      const t = (k / (n - 1 || 1)) * 2 - 1;
      const sc = size * (0.55 + rng() * 0.6) * (1 - Math.abs(t) * 0.35);
      sp.position.set(t * size * 0.9 + (rng() - 0.5) * size * 0.2, (rng() - 0.3) * size * flat * 0.5, (rng() - 0.5) * size * 0.5);
      sp.scale.set(sc, sc * (sy ?? 0.55 + rng() * 0.25), 1);
      g.add(sp);
    }
    g.userData.speed = drift * (0.5 + rng());
    group.add(g);
    clusters.push(g);
  }
  const lim = r1 + s1 * 2;
  group.userData.update = (dt) => {
    for (const g of clusters) {
      g.position.x += g.userData.speed * dt;
      if (g.position.x > lim) g.position.x = -lim;
    }
  };
  return group;
}

/* ======================= 云海 ======================= */
export function makeCloudSea({ y = -40, size = 1800, top = 0xffffff, shadow = 0xb9d3f2, fogColor = 0xdff0ff, fogDensity = 0.004 }) {
  const geo = new THREE.PlaneGeometry(size, size, 1, 1);
  geo.rotateX(-Math.PI / 2);
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uTop: { value: new THREE.Color(top) },
      uShadow: { value: new THREE.Color(shadow) },
      uFogColor: { value: new THREE.Color(fogColor) },
      uFogDensity: { value: fogDensity },
      uTime: G.uTime,
    },
    vertexShader: `
      varying vec3 vW;
      void main(){ vec4 w = modelMatrix * vec4(position,1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: `
      uniform vec3 uTop,uShadow,uFogColor; uniform float uFogDensity,uTime; varying vec3 vW;
      ${NOISE_GLSL}
      void main(){
        vec2 p = vW.xz * 0.012;
        float n = fbm(p + vec2(uTime*0.01, uTime*0.004));
        float n2 = fbm(p * 3.1 - vec2(uTime*0.015, 0.0));
        float v = smoothstep(0.25, 0.85, n * 0.75 + n2 * 0.35);
        vec3 col = mix(uShadow, uTop, v);
        col += vec3(1.0) * pow(v, 6.0) * 0.15;
        float dist = length(vW - cameraPosition);
        float f = 1.0 - exp(-uFogDensity * uFogDensity * dist * dist);
        col = mix(col, uFogColor, clamp(f, 0.0, 1.0));
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.y = y;
  return mesh;
}

/* ======================= 异世界：带环行星 ======================= */
export function makePlanet({ dir = [-0.6, 0.45, -0.7], dist = 620, radius = 70, color = 0x8f7bff, ring = 0x9fe8ff, ringOpacity = 0.42, emissive = 0.06 }) {
  const g = new THREE.Group();
  g.position.copy(new THREE.Vector3(...dir).normalize().multiplyScalar(dist));
  const body = new THREE.Mesh(
    new THREE.SphereGeometry(radius, 40, 28),
    new THREE.MeshStandardMaterial({ color, roughness: 1, fog: false, emissive: new THREE.Color(color).multiplyScalar(emissive) })
  );
  g.add(body);
  const rg = new THREE.RingGeometry(radius * 1.35, radius * 2.1, 72, 1);
  const cols = new Float32Array(rg.attributes.position.count * 3);
  const c = new THREE.Color();
  for (let i = 0; i < rg.attributes.position.count; i++) {
    const x = rg.attributes.position.getX(i), y = rg.attributes.position.getY(i);
    const t = (Math.hypot(x, y) - radius * 1.35) / (radius * 0.75);
    c.set(ring).multiplyScalar(0.5 + 0.5 * Math.sin(t * 14.0) * Math.sin(t * 14.0));
    cols[i * 3] = c.r; cols[i * 3 + 1] = c.g; cols[i * 3 + 2] = c.b;
  }
  rg.setAttribute('color', new THREE.BufferAttribute(cols, 3));
  const rm = new THREE.Mesh(
    rg,
    new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: ringOpacity, side: THREE.DoubleSide, fog: false, depthWrite: false })
  );
  rm.rotation.x = Math.PI * 0.42;
  rm.rotation.y = 0.35;
  g.add(rm);
  g.userData.update = (dt) => { body.rotation.y += dt * 0.02; };
  return g;
}

/* ======================= 浮岛：彩虹 ======================= */
export function makeRainbow({ radius = 210, tube = 2.4, opacity = 0.3 } = {}) {
  const geo = new THREE.TorusGeometry(radius, tube, 6, 96, Math.PI);
  const pos = geo.attributes.position;
  const cols = new Float32Array(pos.count * 3);
  const c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const ang = Math.atan2(pos.getY(i), pos.getX(i));
    const r = Math.hypot(pos.getX(i), pos.getY(i));
    const band = (r - radius + tube) / (2 * tube);
    c.setHSL(0.78 - band * 0.72, 0.9, 0.6);
    cols[i * 3] = c.r; cols[i * 3 + 1] = c.g; cols[i * 3 + 2] = c.b;
    void ang;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(cols, 3));
  const m = new THREE.Mesh(
    geo,
    new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity, depthWrite: false, fog: false, side: THREE.DoubleSide })
  );
  return m;
}

export function rngFrom(seed) {
  return mulberry32(seed);
}
