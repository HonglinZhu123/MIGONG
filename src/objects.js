import * as THREE from 'three';
import { G, getBlob } from './sky.js';
import { glowMat, stdMat } from './env.js';
import { archGeo } from './props.js';

export function makeOrb() {
  const g = new THREE.Group();
  const core = new THREE.Mesh(new THREE.IcosahedronGeometry(0.26, 1), glowMat(0xffe9a8, 3.0));
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.46, 0.025, 6, 32), glowMat(0xffffff, 1.6, { transparent: true, opacity: 0.8 }));
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: getBlob(), color: 0xffd98a, transparent: true, opacity: 0.7, blending: THREE.AdditiveBlending, depthWrite: false }));
  halo.scale.setScalar(2.4);
  const beam = new THREE.Mesh(
    new THREE.CylinderGeometry(0.05, 0.24, 7, 8, 1, true),
    new THREE.MeshBasicMaterial({ color: 0xffe0a0, transparent: true, opacity: 0.2, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false })
  );
  beam.position.y = 3.5;
  g.add(core, ring, halo, beam);
  g.userData = { core, ring, halo, beam, taken: false, k: 0, ph: Math.random() * 6.28, y0: 0 };
  return g;
}

export function updateOrb(o, dt, t) {
  const u = o.userData;
  if (!u.taken) {
    const y = u.y0 + Math.sin(t * 1.8 + u.ph) * 0.16;
    o.position.y = y;
    u.core.rotation.y += dt * 1.2;
    u.core.rotation.x += dt * 0.7;
    u.ring.rotation.x = Math.PI / 2 + Math.sin(t * 1.1 + u.ph) * 0.5;
    u.ring.rotation.y += dt * 1.6;
    u.halo.material.opacity = 0.55 + 0.2 * Math.sin(t * 3 + u.ph);
  } else if (u.k < 1) {
    u.k = Math.min(1, u.k + dt * 1.7);
    const k = u.k;
    o.position.y = u.y0 + k * 2.2;
    const s = k < 0.35 ? 1 + k * 2.2 : 1.77 * (1 - (k - 0.35) / 0.65);
    u.core.scale.setScalar(Math.max(0.001, s));
    u.ring.scale.setScalar(1 + k * 3);
    u.ring.material.opacity = 0.8 * (1 - k);
    u.halo.scale.setScalar(2.4 + k * 5);
    u.halo.material.opacity = 0.7 * (1 - k);
    u.beam.material.opacity = 0.2 * (1 - k);
    u.core.rotation.y += dt * 9;
    if (k >= 1) o.visible = false;
  }
}

export function makeExit(theme, accent) {
  const g = new THREE.Group();
  const a = archGeo(theme.wall.cap);
  const stone = new THREE.Mesh(a.stone, stdMat({ roughness: 0.7 }));
  stone.castShadow = true;
  stone.receiveShadow = true;
  const glowM = glowMat(accent, 0.5);
  const glow = new THREE.Mesh(a.glow, glowM);
  g.add(stone, glow);

  const portalMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    uniforms: { uTime: G.uTime, uActive: { value: 0 }, uColor: { value: new THREE.Color(accent) } },
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
    fragmentShader: `
      uniform float uTime, uActive; uniform vec3 uColor; varying vec2 vUv;
      void main(){
        vec2 p = vUv * 2.0 - 1.0;
        float r = length(p);
        float a = atan(p.y, p.x);
        float sw = sin(a * 3.0 + r * 9.0 - uTime * 2.4) * 0.5 + 0.5;
        float sw2 = sin(a * 5.0 - r * 14.0 + uTime * 1.7) * 0.5 + 0.5;
        float m = smoothstep(1.0, 0.15, r);
        vec3 col = mix(uColor, vec3(1.0), sw * 0.55 + sw2 * 0.2) * (0.3 + 2.2 * uActive);
        gl_FragColor = vec4(col, m * (0.22 + 0.78 * uActive));
      }`,
  });
  const portal = new THREE.Mesh(new THREE.CircleGeometry(0.86, 36), portalMat);
  portal.scale.y = 1.45;
  portal.position.y = 1.75;
  g.add(portal);

  const pillarMat = new THREE.MeshBasicMaterial({ color: accent, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false });
  const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 1.0, 34, 18, 1, true), pillarMat);
  pillar.position.y = 17;
  g.add(pillar);

  const ringMat = glowMat(accent, 0.6, { transparent: true, opacity: 0.9, side: THREE.DoubleSide });
  const ring = new THREE.Mesh(new THREE.RingGeometry(1.25, 1.38, 44), ringMat);
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.03;
  g.add(ring);

  g.userData = { portalMat, pillarMat, glowM, ringMat, ring, active: 0, target: 0, accent: new THREE.Color(accent) };
  return g;
}

export function updateExit(e, dt, t) {
  const u = e.userData;
  u.active = u.active + (u.target - u.active) * Math.min(1, dt * 2.2);
  u.portalMat.uniforms.uActive.value = u.active;
  u.pillarMat.opacity = u.active * (0.2 + 0.05 * Math.sin(t * 2.0));
  u.glowM.color.copy(u.accent).multiplyScalar(0.5 + 1.8 * u.active);
  u.ringMat.color.copy(u.accent).multiplyScalar(0.6 + 1.4 * u.active);
  u.ring.rotation.z += dt * (0.3 + u.active * 1.2);
  const s = 1 + 0.04 * Math.sin(t * 2.2);
  u.ring.scale.set(s, s, 1);
}

export function makeHintPath(max = 96) {
  const geo = new THREE.SphereGeometry(0.26, 10, 8);
  const mat = new THREE.MeshBasicMaterial({ color: 0xfff0b0, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
  mat.color.multiplyScalar(2.4);
  const mesh = new THREE.InstancedMesh(geo, mat, max);
  mesh.count = 0;
  mesh.frustumCulled = false;
  const o = new THREE.Object3D();
  return {
    mesh,
    set(points) {
      const n = Math.min(max, points.length);
      for (let i = 0; i < n; i++) {
        o.position.copy(points[i]);
        o.updateMatrix();
        mesh.setMatrixAt(i, o.matrix);
      }
      mesh.count = n;
      mesh.instanceMatrix.needsUpdate = true;
    },
    setOpacity(v) {
      mat.opacity = v;
      mesh.visible = v > 0.01;
    },
  };
}
