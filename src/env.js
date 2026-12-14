import * as THREE from 'three';
import { G, fadeable } from './sky.js';

export const BASE = 0.4; // 迷宫所在平台高度

export function edgeDist(maze, x, z) {
  const dx = Math.max(Math.abs(x) - maze.hw, 0), dz = Math.max(Math.abs(z) - maze.hh, 0);
  return Math.hypot(dx, dz);
}

export function addLights(ctx, L) {
  const hemi = new THREE.HemisphereLight(L.hemiSky, L.hemiGround, L.hemi);
  ctx.add(hemi);
  const sun = new THREE.DirectionalLight(L.sun, L.sunI);
  sun.position.copy(new THREE.Vector3(...L.dir).normalize().multiplyScalar(150));
  sun.castShadow = true;
  const r = Math.max(ctx.maze.hw, ctx.maze.hh) + 12;
  const sc = sun.shadow.camera;
  sc.left = -r; sc.right = r; sc.top = r; sc.bottom = -r;
  sc.near = 20; sc.far = 340;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.bias = -0.0005;
  sun.shadow.normalBias = 0.05;
  ctx.add(sun);
  ctx.add(sun.target);
  ctx.sun = sun;
  if (L.fill) {
    const fill = new THREE.DirectionalLight(L.fill, L.fillI ?? 0.5);
    fill.position.set(-sun.position.x, 60, -sun.position.z);
    ctx.add(fill);
  }
}

/* ======================= 地形 ======================= */
export function makeTerrain({ half, seg, height, color, rough = 0.95, metal = 0 }) {
  const geo = new THREE.PlaneGeometry(half * 2, half * 2, seg, seg);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) pos.setY(i, height(pos.getX(i), pos.getZ(i)));
  geo.computeVertexNormals();
  const nrm = geo.attributes.normal;
  const col = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const c = color(pos.getX(i), pos.getZ(i), pos.getY(i), nrm.getY(i));
    col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: rough, metalness: metal });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  return { mesh, heightAt: height, material: mat };
}

/* ======================= 水面 ======================= */
export function makeWater({ y = 0, size = 1400, shallow, deep, sky, sunDir, sunColor, opacity = 0.88, shoreZ = null, foam = 0xffffff, fogColor = 0xffffff, fogDensity = 0.005 }) {
  const geo = new THREE.PlaneGeometry(size, size, 1, 1);
  geo.rotateX(-Math.PI / 2);
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      uShallow: { value: new THREE.Color(shallow) },
      uDeep: { value: new THREE.Color(deep) },
      uSky: { value: new THREE.Color(sky) },
      uSunDir: { value: new THREE.Vector3(...sunDir).normalize() },
      uSunColor: { value: new THREE.Color(sunColor) },
      uOpacity: { value: opacity },
      uShoreZ: { value: shoreZ === null ? 1e6 : shoreZ },
      uFoam: { value: new THREE.Color(foam) },
      uFogColor: { value: new THREE.Color(fogColor) },
      uFogDensity: { value: fogDensity },
      uTime: G.uTime,
    },
    vertexShader: `
      varying vec3 vW;
      void main(){ vec4 w = modelMatrix * vec4(position,1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: `
      uniform vec3 uShallow,uDeep,uSky,uSunDir,uSunColor,uFoam,uFogColor;
      uniform float uOpacity,uShoreZ,uTime,uFogDensity;
      varying vec3 vW;
      float hash21(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }
      float vnoise(vec2 p){ vec2 i=floor(p), f=fract(p); vec2 u=f*f*(3.0-2.0*f);
        return mix(mix(hash21(i),hash21(i+vec2(1,0)),u.x), mix(hash21(i+vec2(0,1)),hash21(i+vec2(1,1)),u.x), u.y); }
      float fbm(vec2 p){ float a=0.5, s=0.0; for(int i=0;i<4;i++){ s+=a*vnoise(p); p=p*2.02+vec2(13.1,7.7); a*=0.5; } return s; }
      void main(){
        vec2 p = vW.xz;
        float t = uTime;
        float e = 0.35;
        float h0 = fbm(p*0.18 + vec2(t*0.10, t*0.06));
        float hx = fbm((p+vec2(e,0.0))*0.18 + vec2(t*0.10, t*0.06));
        float hz = fbm((p+vec2(0.0,e))*0.18 + vec2(t*0.10, t*0.06));
        float rip = vnoise(p*1.6 + vec2(t*0.6, -t*0.4));
        vec3 n = normalize(vec3((h0-hx)*1.6 + (rip-0.5)*0.06, 1.0, (h0-hz)*1.6 + (rip-0.5)*0.06));
        vec3 V = normalize(cameraPosition - vW);
        float fres = pow(1.0 - max(dot(n, V), 0.0), 3.0);
        vec3 col = mix(uDeep, uShallow, 0.35 + 0.65*h0);
        col = mix(col, uSky, clamp(fres*0.55 + 0.04, 0.0, 1.0));
        vec3 R = reflect(-V, n);
        float spec = pow(max(dot(R, uSunDir), 0.0), 180.0);
        col += uSunColor * spec * 2.4;
        float glint = pow(max(dot(R, uSunDir), 0.0), 24.0);
        col += uSunColor * glint * 0.25;
        float alpha = mix(uOpacity, 1.0, fres);
        if (uShoreZ < 1e5) {
          float sw = sin(t*0.7)*1.1 + 0.7*sin(t*0.31 + 1.3);
          float fd = vW.z - (uShoreZ + sw);
          float dep = clamp(-fd / 46.0, 0.0, 1.0);
          col = mix(uShallow, uDeep, dep*0.85 + 0.15*h0);
          col = mix(col, uSky, clamp(fres*0.55 + 0.04, 0.0, 1.0));
          col += uSunColor * spec * 2.4 + uSunColor * glint * 0.25;
          alpha = mix(0.5, mix(uOpacity, 1.0, fres), smoothstep(0.0, 14.0, -fd));
          float nz = fbm(p*0.9 + vec2(0.0, t*0.2));
          float foam = smoothstep(-2.6, -1.4, fd) * (1.0 - smoothstep(-0.2, 0.5, fd + nz*0.5));
          float lines = smoothstep(0.93, 1.0, sin(fd*1.1 - t*1.2 + nz*3.0)) * smoothstep(2.5, 5.0, -fd) * (1.0 - smoothstep(10.0, 28.0, -fd));
          float fm = clamp(foam + lines*0.5, 0.0, 1.0);
          col = mix(col, uFoam, fm);
          alpha = max(alpha, fm);
        }
        float fdst = length(vW - cameraPosition);
        float ffog = 1.0 - exp(-uFogDensity * uFogDensity * fdst * fdst);
        col = mix(col, uFogColor, clamp(ffog, 0.0, 1.0));
        gl_FragColor = vec4(col, alpha);
      }`,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.y = y;
  mesh.renderOrder = 2;
  return mesh;
}

/* ======================= 摆放工具 ======================= */
export function scatter(ctx, { count, r0 = 0, r1 = 60, minDist = 0, accept }) {
  const pts = [];
  const { hw, hh } = ctx.maze;
  let guard = 0;
  while (pts.length < count && guard++ < count * 60) {
    const x = (ctx.rng() * 2 - 1) * (hw + r1), z = (ctx.rng() * 2 - 1) * (hh + r1);
    const d = edgeDist(ctx.maze, x, z);
    if (d < r0 || d > r1) continue;
    if (minDist && pts.some((p) => Math.hypot(p.x - x, p.z - z) < minDist)) continue;
    if (accept && !accept(x, z, d)) continue;
    pts.push({ x, z, d });
  }
  return pts;
}

export function instanced(ctx, geo, mat, items, opt = {}) {
  if (!items.length) return null;
  const m = new THREE.InstancedMesh(geo, mat, items.length);
  const o = new THREE.Object3D();
  const c = new THREE.Color();
  items.forEach((it, i) => {
    o.position.set(it.x, it.y, it.z);
    o.rotation.set(it.rx || 0, it.ry || 0, it.rz || 0);
    o.scale.set(it.sx ?? it.s ?? 1, it.sy ?? it.s ?? 1, it.sz ?? it.s ?? 1);
    o.updateMatrix();
    m.setMatrixAt(i, o.matrix);
    if (it.color !== undefined) {
      c.set(it.color);
      m.setColorAt(i, c);
    }
  });
  m.instanceMatrix.needsUpdate = true;
  if (m.instanceColor) m.instanceColor.needsUpdate = true;
  m.castShadow = opt.cast ?? true;
  m.receiveShadow = opt.receive ?? true;
  if (opt.fade) fadeable(mat, opt.fade === true ? 3.0 : opt.fade);
  ctx.add(m);
  return m;
}

export function stdMat(o = {}) {
  return new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.9, metalness: 0, ...o });
}

export function glowMat(hex, k = 2.2, o = {}) {
  const m = new THREE.MeshBasicMaterial({ color: hex, ...o });
  m.color.multiplyScalar(k);
  return m;
}

/* 用实例颜色自发光（需配合 InstancedMesh 的 instanceColor） */
export function selfGlowMat(k = 1.3, o = {}) {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, flatShading: true, roughness: 0.2, metalness: 0.2, ...o });
  m.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace(
      '#include <emissivemap_fragment>',
      `#include <emissivemap_fragment>\n totalEmissiveRadiance += vColor.rgb * ${k.toFixed(2)};`
    );
  };
  return m;
}
