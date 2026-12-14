// 可选的 Three.js 显示层，独立管理自己的网格，不向世界添加灯光。
import * as T from 'three';
import { BASE } from '../../src/env.js';
import { paint, rod, part } from '../parts.js';

function makeFan() {
  const g = new T.Group();
  const pieces = [rod(0x944425,[0,-0.37,0],[0,0.07,0],0.036)];
  for (let i=0;i<12;i++) {
    const start = Math.PI/2 - 1.2+i*0.2;
    pieces.push(paint(new T.RingGeometry(0.025,0.58,3,1,start,0.2)
      .translate(0,-0.15,0),i%2 ? 0xffc054 : 0xffebae));
    pieces.push(rod(0xb5571d,[0,-0.15,0.008],
      [0.56*Math.cos(start),0.56*Math.sin(start)-0.15,0.008],0.009));
  }
  part(g,pieces,new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide})).castShadow = false;
  const circle = new T.Mesh(new T.RingGeometry(0.65,0.713,36),
    new T.MeshBasicMaterial({color:0xff923a,side:T.DoubleSide,transparent:true,opacity:0.85,depthWrite:false}));
  circle.rotation.x = -Math.PI/2;
  g.add(circle);
  return g;
}

// 技能效果与巡逻模型解耦。仅给正在暴怒的实例换材质，避免同款角色共用材质时一起变色。
function heat(root, ring) {
  const originals = [], copies = new Map();
  root.traverse(o=>{
    if (!o.isMesh || o===ring || !o.material.isMeshLambertMaterial) return;
    const old = o.material;
    if (!copies.has(old)) {
      const hot = old.clone();
      hot.onBeforeCompile = old.onBeforeCompile;
      hot.color.setHex(0xff4d40);
      hot.emissive.setHex(0xff1705);
      copies.set(old,hot);
    }
    originals.push([o,old]);
    o.material = copies.get(old);
  });
  return {
    pulse(t) {
      for(const hot of copies.values()) hot.emissiveIntensity = 0.46+0.16*Math.sin(10*t);
    },
    remove() {
      for(const [mesh,old] of originals) mesh.material = old;
      for(const hot of copies.values()) hot.dispose();
    }
  };
}

export function createSkillEffects(parent,skills) {
  const group = new T.Group();
  group.name = '巡逻技能';
  parent.add(group);
  const heated = new Map(), pool = [];
  function sync() {
    for(const [m,fx] of heated) {
      if (!skills.states.get(m)?.rage) { fx.remove(); heated.delete(m); }
    }
    for(const [m,s] of skills.states) if (s.rage) {
      if (!heated.has(m)) heated.set(m,heat(m.model.root,m.model.ring));
      heated.get(m).pulse(skills.time);
    }
    while (pool.length<skills.fans.length) {
      const mesh = makeFan();
      pool.push(mesh);
      group.add(mesh);
    }
    pool.forEach((node,i)=>{
      const f=skills.fans[i];
      node.visible=!!f;
      if(!f) return;
      const t = f.flying ? f.age/f.duration : 1;
      const [fan,ring]=node.children;
      node.position.set(f.pos.x,BASE+0.066,f.pos.z);
      fan.position.y = 0.045+(1-t)*1.05+0.64*Math.sin(Math.PI*t);
      fan.rotation.set(f.flying ? -0.54 : -Math.PI/2,0,f.flying ? t*4*Math.PI : 0);
      ring.visible = !f.flying;
      ring.material.opacity=0.68+0.23*Math.sin(skills.time*(f.left<2?15:4));
    });
  }
  function dispose() {
    for(const fx of heated.values()) fx.remove();
    heated.clear();
    group.removeFromParent();
    group.traverse(o=>{if(o.isMesh){o.geometry.dispose(); o.material.dispose();}});
    group.clear();
    pool.length=0;
  }
  return {group,sync,dispose};
}
