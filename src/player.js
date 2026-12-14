import * as THREE from 'three';
import { G, getBlob } from './sky.js';
import { mulberry32, damp } from './util.js';

export class Hero {
  constructor(accent = 0xffc56b) {
    this.group = new THREE.Group();
    this.uSpeed = { value: 0 };
    this.t = 0;
    this.walk = 0;
    const root = new THREE.Group();
    root.scale.setScalar(1.2);
    this.root = root;
    this.group.add(root);

    const robeMat = new THREE.MeshStandardMaterial({ color: 0xfffaf0, roughness: 0.85, side: THREE.DoubleSide, emissive: accent, emissiveIntensity: 0.08 });
    this.robeMat = robeMat;
    const pts = [[0.44, 0.05], [0.41, 0.14], [0.33, 0.4], [0.25, 0.72], [0.2, 0.95], [0.15, 1.1], [0.09, 1.2], [0.001, 1.22]].map((p) => new THREE.Vector2(p[0], p[1]));
    const robe = new THREE.Mesh(new THREE.LatheGeometry(pts, 24), robeMat);
    robe.castShadow = true;
    root.add(robe);

    const glowM = new THREE.MeshBasicMaterial({ color: accent });
    glowM.color.multiplyScalar(1.8);
    this.glowMat = glowM;
    const hem = new THREE.Mesh(new THREE.TorusGeometry(0.425, 0.028, 6, 30), glowM);
    hem.rotation.x = Math.PI / 2;
    hem.position.y = 0.09;
    root.add(hem);
    const collar = new THREE.Mesh(new THREE.TorusGeometry(0.13, 0.045, 8, 22), new THREE.MeshStandardMaterial({ color: accent, roughness: 0.6, emissive: accent, emissiveIntensity: 0.35 }));
    this.collarMat = collar.material;
    collar.rotation.x = Math.PI / 2;
    collar.position.y = 1.19;
    root.add(collar);

    const head = new THREE.Mesh(new THREE.SphereGeometry(0.2, 22, 16), new THREE.MeshStandardMaterial({ color: 0xffe2cc, roughness: 0.8 }));
    head.position.y = 1.39;
    head.castShadow = true;
    root.add(head);
    const hairMat = new THREE.MeshStandardMaterial({ color: 0x3d2c26, roughness: 0.55 });
    const hair = new THREE.Mesh(new THREE.SphereGeometry(0.218, 22, 14, 0, Math.PI * 2, 0, Math.PI * 0.6), hairMat);
    hair.position.set(0, 1.41, -0.025);
    hair.rotation.x = -0.32;
    hair.castShadow = true;
    root.add(hair);
    const tuft = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.2, 6), hairMat);
    tuft.position.set(0.02, 1.65, 0.02);
    tuft.rotation.set(0.3, 0, -0.3);
    root.add(tuft);
    const eyeMat = new THREE.MeshBasicMaterial({ color: 0x2a1c1a });
    for (const sx of [-1, 1]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.03, 10, 8), eyeMat);
      eye.scale.set(1, 1.5, 0.5);
      eye.position.set(sx * 0.075, 1.375, 0.185);
      root.add(eye);
    }

    // 披风
    const capeGeo = new THREE.PlaneGeometry(0.8, 1.02, 8, 12);
    capeGeo.translate(0, -0.51, 0);
    const capeMat = new THREE.MeshStandardMaterial({ color: accent, roughness: 0.7, side: THREE.DoubleSide, emissive: accent, emissiveIntensity: 0.28 });
    const uSpeed = this.uSpeed;
    capeMat.onBeforeCompile = (sh) => {
      sh.uniforms.uTime = G.uTime;
      sh.uniforms.uCapeSpeed = uSpeed;
      sh.vertexShader =
        'uniform float uTime;\nuniform float uCapeSpeed;\n' +
        sh.vertexShader.replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
          {
            float k = 1.0 - uv.y;
            float sp = uCapeSpeed;
            transformed.x *= mix(0.5, 1.0, k);
            transformed.z -= k * (0.2 + 0.32 * sp);
            transformed.y += k * (0.16 * sp);
            float wave = sin(uTime * (3.2 + sp * 6.0) - uv.y * 7.0 + position.x * 4.0);
            transformed.z += wave * k * (0.04 + 0.09 * sp);
            transformed.x += sin(uTime * 2.6 + uv.y * 5.0) * k * 0.035 * (1.0 + sp);
          }`
        );
    };
    this.capeMat = capeMat;
    const cape = new THREE.Mesh(capeGeo, capeMat);
    cape.position.set(0, 1.2, -0.12);
    cape.castShadow = true;
    root.add(cape);

    const armMat = new THREE.MeshStandardMaterial({ color: 0xfffaf0, roughness: 0.85 });
    this.arms = [];
    for (const sx of [-1, 1]) {
      const arm = new THREE.Mesh(new THREE.CapsuleGeometry(0.045, 0.3, 3, 8), armMat);
      arm.position.set(sx * 0.2, 0.95, 0.02);
      arm.rotation.z = sx * 0.22;
      root.add(arm);
      this.arms.push(arm);
    }
    const footMat = new THREE.MeshStandardMaterial({ color: 0x5a3f33, roughness: 0.8 });
    this.feet = [];
    for (const sx of [-1, 1]) {
      const f = new THREE.Mesh(new THREE.SphereGeometry(0.07, 10, 8), footMat);
      f.scale.set(1, 0.7, 1.6);
      f.position.set(sx * 0.1, 0.045, 0.03);
      root.add(f);
      this.feet.push(f);
    }
    const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.055, 0), glowM);
    gem.position.set(0, 0.98, 0.2);
    gem.scale.set(1, 1.4, 1);
    root.add(gem);

    this.light = new THREE.PointLight(0xffe2b8, 16, 12, 2);
    this.light.position.set(0, 1.5, 0);
    this.group.add(this.light);

    const halo = new THREE.Mesh(
      new THREE.CircleGeometry(1.0, 28),
      new THREE.MeshBasicMaterial({ map: getBlob(), color: accent, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false })
    );
    halo.rotation.x = -Math.PI / 2;
    halo.position.y = 0.04;
    this.halo = halo;
    this.group.add(halo);

    // 尾迹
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
  }

  setAccent(hex) {
    this.robeMat.emissive.set(hex);
    this.glowMat.color.set(hex).multiplyScalar(1.8);
    this.collarMat.color.set(hex);
    this.collarMat.emissive.set(hex);
    this.capeMat.color.set(hex);
    this.capeMat.emissive.set(hex);
    this.halo.material.color.set(hex);
    this.trailMat.uniforms.uColor.value.set(hex).multiplyScalar(1.6);
  }

  /* world: 角色世界坐标（group.position），速度归一化 0..1 */
  update(dt, speedNorm) {
    this.t += dt;
    const s = damp(this.uSpeed.value, speedNorm, 8, dt);
    this.uSpeed.value = s;
    this.walk += dt * (4 + s * 8);
    const sw = Math.sin(this.walk);
    this.root.position.y = Math.abs(Math.cos(this.walk)) * 0.05 * s;
    this.root.rotation.x = 0.14 * s;
    this.root.rotation.z = sw * 0.04 * s;
    this.feet[0].position.z = 0.03 + sw * 0.13 * s;
    this.feet[1].position.z = 0.03 - sw * 0.13 * s;
    this.arms[0].rotation.x = -sw * 0.5 * s;
    this.arms[1].rotation.x = sw * 0.5 * s;
    const pulse = 0.85 + 0.15 * Math.sin(this.t * 2.4);
    this.light.intensity = 16 * pulse;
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
