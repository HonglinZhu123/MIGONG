import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const { PI, sin, cos } = Math;
const V = THREE.Vector3;

// 按刚性部位合并几何体，头发、手指和轮辐不单独发起绘制。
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
  return paint(new THREE.SphereGeometry(1, 10, 8).scale(rx, ry, rz).translate(x, y, z), hex);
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
function form(profile, hex, cols = 16) {
  const g = surface(cols, profile.length - 1, (a, v, j) => {
    const [y, w, d = w, x = 0, z = 0] = profile[j];
    return [x + w*sin(a), y, z + d*cos(a), (y-profile[0][0])/(profile[profile.length-1][0]-profile[0][0])];
  });
  return hex == null ? g : paint(g, hex);
}

// 在表面 UV 上画五官和衣片，斜看时眉眼、嘴角、口袋都紧贴曲面。
function texture(draw) {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 256;
  const g = c.getContext('2d');
  g.scale(0.5,0.5);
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

// 曲线横截面沿头皮滑动，根部埋进发帽，发梢自然收尖。
function lock(points, width, depth, hex) {
  const curve = new THREE.QuadraticBezierCurve3(...points.map(p => new V(...p)));
  const frames = Array.from({length: 9}, (_, j) => {
    const t = j / 8, c = curve.getPoint(t), tangent = curve.getTangent(t);
    const n = c.clone().normalize();
    const across = n.clone().cross(tangent).normalize();
    n.crossVectors(tangent, across).normalize();
    const f = Math.pow(Math.max(0.0001, sin(PI*t)), 0.66) * (1.18-0.42*t);
    c.setLength(0.347 + 0.029*f).multiply(new V(1.02, 1.015, 0.97));
    return { c, across, n, f };
  });
  return paint(surface(8, 8, (a, t, j) => {
    const {c, across, n, f} = frames[j];
    const x = sin(a)*width*f;
    return c.clone().addScaledVector(across, -x).addScaledVector(n, cos(a)*depth*f - x*x*1.3).toArray();
  }), hex);
}


function rod(color, a, b, r, end = r) {
  const start = new V(...a), finish = new V(...b);
  const axis = finish.clone().sub(start);
  const g = new THREE.CylinderGeometry(end, r, axis.length(), 10);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new V(0,1,0), axis.normalize()));
  const p = start.lerp(finish,0.5);
  return paint(g.translate(p.x,p.y,p.z),color);
}

function curve(color, pts, radius, segments = 10) {
  const path = new THREE.CatmullRomCurve3(pts.map(p => new V(...p)));
  return paint(new THREE.TubeGeometry(path,segments,radius,6,false),color);
}

export { paint, part, joint, oval, surface, form, texture, cloth, lock, rod, curve };
