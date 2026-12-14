import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { G } from './sky.js';
import { mulberry32 } from './util.js';

/* ======================= 环境粒子 ======================= */
export function makeParticles({ count, color, size = 1, fall = 0.5, drift = 0.5, twinkle = 0.5, opacity = 0.8, additive = true, box = [42, 16, 42], seed = 1, fogDensity = 0.006 }) {
  const rng = mulberry32(seed);
  const pos = new Float32Array(count * 3), seeds = new Float32Array(count * 3), sizes = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    pos[i * 3] = (rng() * 2 - 1) * box[0];
    pos[i * 3 + 1] = (rng() * 2 - 1) * box[1];
    pos[i * 3 + 2] = (rng() * 2 - 1) * box[2];
    seeds[i * 3] = rng();
    seeds[i * 3 + 1] = rng();
    seeds[i * 3 + 2] = rng();
    sizes[i] = 0.5 + rng();
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 3));
  geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    uniforms: {
      uTime: G.uTime,
      uCenter: { value: new THREE.Vector3() },
      uBox: { value: new THREE.Vector3(...box) },
      uColor: { value: new THREE.Color(color) },
      uSize: { value: size },
      uFall: { value: fall },
      uDrift: { value: drift },
      uTwinkle: { value: twinkle },
      uOpacity: { value: opacity },
      uPR: { value: Math.min(window.devicePixelRatio || 1, 2) },
      uFog: { value: fogDensity },
    },
    vertexShader: `
      attribute vec3 aSeed; attribute float aSize;
      uniform float uTime,uSize,uFall,uDrift,uTwinkle,uOpacity,uPR,uFog;
      uniform vec3 uCenter,uBox;
      varying float vA;
      void main(){
        vec3 p = position;
        p.y += uTime * uFall * (0.6 + aSeed.x * 0.8);
        p.x += sin(uTime * uDrift * (0.5 + aSeed.y) + aSeed.z * 6.283) * uDrift * 1.6;
        p.z += cos(uTime * uDrift * (0.4 + aSeed.x) + aSeed.y * 6.283) * uDrift * 1.6;
        vec3 rel = mod(p - uCenter + uBox, 2.0 * uBox) - uBox;
        vec4 mv = viewMatrix * vec4(uCenter + rel, 1.0);
        gl_Position = projectionMatrix * mv;
        float tw = mix(1.0, 0.45 + 0.55 * sin(uTime * (1.5 + aSeed.y * 2.5) + aSeed.z * 40.0), uTwinkle);
        float fade = smoothstep(uBox.x, uBox.x * 0.72, length(rel.xz)) * smoothstep(uBox.y, uBox.y * 0.7, abs(rel.y));
        vA = tw * uOpacity * fade * exp(-uFog * length(mv.xyz));
        gl_PointSize = uSize * aSize * uPR * (170.0 / max(1.0, -mv.z));
      }`,
    fragmentShader: `
      uniform vec3 uColor; varying float vA;
      void main(){
        float d = length(gl_PointCoord - 0.5);
        float a = smoothstep(0.5, 0.05, d);
        gl_FragColor = vec4(uColor, a * vA);
      }`,
  });
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  points.renderOrder = 5;
  return { points, mat };
}

/* ======================= 后期：辉光 + 色调 ======================= */
const GradeShader = {
  uniforms: {
    tDiffuse: { value: null },
    uVig: { value: 0.32 },
    uSat: { value: 1.08 },
    uTint: { value: new THREE.Color(1, 1, 1) },
    uLift: { value: new THREE.Color(0, 0, 0) },
  },
  vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
  fragmentShader: `
    uniform sampler2D tDiffuse; uniform float uVig, uSat; uniform vec3 uTint, uLift; varying vec2 vUv;
    void main(){
      vec4 c = texture2D(tDiffuse, vUv);
      vec2 q = vUv - 0.5;
      float v = smoothstep(0.9, 0.25, length(q) * 1.12);
      c.rgb *= mix(1.0 - uVig, 1.0, v);
      float l = dot(c.rgb, vec3(0.299, 0.587, 0.114));
      c.rgb = mix(vec3(l), c.rgb, uSat) * uTint + uLift * (1.0 - l);
      gl_FragColor = c;
    }`,
};

export function makePost(renderer, scene, camera) {
  const size = renderer.getDrawingBufferSize(new THREE.Vector2());
  const rt = new THREE.WebGLRenderTarget(size.x, size.y, { type: THREE.HalfFloatType, samples: 4 });
  const composer = new EffectComposer(renderer, rt);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(size.x, size.y), 0.7, 0.75, 0.82);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());
  const grade = new ShaderPass(GradeShader);
  composer.addPass(grade);
  return {
    composer,
    bloom,
    grade,
    resize(w, h, pr) {
      composer.setPixelRatio(pr);
      composer.setSize(w, h);
    },
    apply(p) {
      bloom.strength = p.bloom.strength;
      bloom.radius = p.bloom.radius;
      bloom.threshold = p.bloom.threshold;
      grade.uniforms.uVig.value = p.grade?.vig ?? 0.32;
      grade.uniforms.uSat.value = p.grade?.sat ?? 1.08;
      grade.uniforms.uTint.value.set(p.grade?.tint ?? 0xffffff);
      grade.uniforms.uLift.value.set(p.grade?.lift ?? 0x000000);
    },
  };
}
