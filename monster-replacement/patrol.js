// 四款巡逻角色。局部 +Z 向前，脚底为原点。寻路、碰撞和朝向由 Monster 驱动。
import * as T from 'three';
import { paint, part, joint, oval, surface, form, texture, cloth, lock, rod, curve } from './parts.js';

const { sin, cos, PI } = Math;
const sides = [-1,1];
const skin = 0xffaf81, dark = 0x262337, sole = 0x3b2830, navy = 0x28304c;
const silver = 0xb6c9db, tire = 0x181723, gold = 0xf5aa49;

export const PATROLS = [
  {
    kind: 'floral',
    name: '×张伟',
    avatar: './avatars/floral.png',
    quote: '“MP3拿来！不准打羽毛球！”',
    skillName: '红温通报',
    detail: '在直线 5 格内亲眼看见主角时全身红温，并持续向全场所有巡逻队友通报主角当前所在格（刷新队友 3.5 秒搜寻记忆，不会直接触发队友的机车加速或扔扇子）；遮断所有×张伟的视线后停止通报并恢复常态。',
    desc: '“MP3拿来！不准打羽毛球！” 在直线 5 格内亲眼看见主角时全身红温，并持续向全场所有巡逻队友通报主角当前所在格（刷新队友 3.5 秒搜寻记忆，不会直接触发队友的机车加速或扔扇子）；遮断所有×张伟的视线后停止通报并恢复常态。',
  },
  {
    kind: 'fan',
    name: '牛KO',
    avatar: './avatars/fan.png',
    quote: '“........对.....”',
    skillName: '飞扇减速',
    detail: '移动巡逻每累计 4–7 秒随机掉落一把蒲扇；在直线无遮挡 0–2 格内发现主角时，朝出手瞬间的位置投掷蒲扇（独立冷却 3.5 秒，飞扇落空后留地 12 秒，全场飞行与落地合计最多 3 把）。主角碰到飞扇或地扇不扣血，但移速降至 50%，持续 2.5 秒（受击无敌期间可清除减速）。',
    desc: '“........对.....” 移动巡逻每累计 4–7 秒随机掉落一把蒲扇；在直线无遮挡 0–2 格内发现主角时，朝出手瞬间的位置投掷蒲扇（独立冷却 3.5 秒，飞扇落空后留地 12 秒，全场飞行与落地合计最多 3 把）。主角碰到飞扇或地扇不扣血，但移速降至 50%，持续 2.5 秒（受击无敌期间可清除减速）。',
  },
  {
    kind: 'suit',
    name: '五六星',
    avatar: './avatars/suit.png',
    quote: '“跑路了上重庆了”',
    skillName: '稳步巡查',
    detail: '无额外主动技能，沿用标准巡逻（2.2 单位/秒）与 5 格直线视野追击（3.5 单位/秒，失联记忆 3.5 秒）；收到×张伟的全场通报后会同步前往主角最后暴露的格子搜寻。',
    desc: '“跑路了上重庆了” 无额外主动技能，沿用标准巡逻（2.2 单位/秒）与 5 格直线视野追击（3.5 单位/秒，失联记忆 3.5 秒）；收到×张伟的全场通报后会同步前往主角最后暴露的格子搜寻。',
  },
  {
    kind: 'rider',
    name: '天使翼',
    avatar: './avatars/rider.png',
    quote: '“真人真事哦”',
    skillName: '机车疾驰',
    detail: '在直线 5 格内亲眼发现主角时触发机车加速，追击速度提升至主角正常移速的 1.2 倍（默认 6.72 单位/秒）；一旦拐弯脱离视线或拉开至 5 格之外，立刻回落至常规追击速度（3.5 单位/秒）。',
    desc: '“真人真事哦” 在直线 5 格内亲眼发现主角时触发机车加速，追击速度提升至主角正常移速的 1.2 倍（默认 6.72 单位/秒）；一旦拐弯脱离视线或拉开至 5 格之外，立刻回落至常规追击速度（3.5 单位/秒）。',
  },
];

function portrait(kind) {
  const angry = kind==='floral', man = kind==='fan' || kind==='rider';
  return texture((g,dot,path) => {
    const base = g.createLinearGradient(0,0,0,512);
    base.addColorStop(0, man ? '#eba173' : '#f9ad81');
    base.addColorStop(0.44, man ? '#ffbb88' : '#ffca9f');
    base.addColorStop(0.65,'#ffb182');
    base.addColorStop(1, man ? '#a66b5e' : '#e28c6c');
    g.fillStyle = base;
    g.fillRect(-512,0,1024,512);
    if (man) {
      const stubble = g.createLinearGradient(0,305,0,480);
      stubble.addColorStop(0,'#744a4400');
      stubble.addColorStop(1,'#744a444e');
      g.fillStyle = stubble; g.fillRect(-512,305,1024,207);
      if (kind==='fan') {
        path('#b366502f','M-52 144 Q0 154 52 144 M-36 126 Q0 134 36 126',3);
        const shade = g.createLinearGradient(0,87,0,303);
        shade.addColorStop(0,'#6e484200');
        shade.addColorStop(0.56,'#6e484241');
        shade.addColorStop(1,'#6e484200');
        path(shade,'M202 85 H512 V305 H180Z M-202 85 H-512 V305 H-180Z');
      }
    }
    for (const s of sides) {
      g.save(); g.scale(s,1);
      const blush = g.createRadialGradient(96,317,3,96,317,46);
      blush.addColorStop(0,angry?'#e4473ca1':'#f7595688');
      blush.addColorStop(1,'#e4524800');
      dot(96,317,47,44,blush);
      const brow = angry ? 'M18 241 Q38 241 87 202' :
        kind==='rider' ? 'M22 219 Q58 201 86 208' : 'M25 213 Q54 194 84 211';
      path('#412329',brow, man ? 19 : 13);
      g.save();
      const lid = angry ? 'M25 257 L83 234 Q81 281 53 283 Q33 282 25 257' :
        'M27 258 Q48 225 83 249 Q77 281 53 281 Q35 280 27 258';
      path('#fff4df',lid);
      g.clip(new Path2D(lid));
      dot(52,256,17,23,'#492728');
      dot(52,265,13,12,'#a24a2d');
      dot(52,252,13,17,'#281623');
      dot(52-6*s,248,5,6,'#ffffff');
      g.restore();
      path('#391f23',angry?'M25 257 L87 232':'M27 258 Q48 225 83 249',man?4:6);
      if (kind==='suit') path('#391f23','M68 244 Q83 246 89 238 L82 251Z');
      if (angry) for (const [x,y] of [[84,308],[94,317],[101,302]]) dot(x,y,2.5,2.5,'#ad534c');
      g.restore();
    }
    if (angry) path('#982d37','M-31 367 Q0 330 31 367 Q0 350 -31 367');
    else if (kind==='suit') path('#ba3843','M-31 340 Q-7 348 0 342 Q8 346 31 336 Q0 372 -31 340');
    else path('#8c3634',kind==='fan'?'M-35 353 Q4 365 39 341':'M-30 348 Q1 359 28 341',6);
  });
}

function hair(kind) {
  if (kind==='fan') return [];
  const rider = kind==='rider', suit = kind==='suit';
  const base = suit ? 0x47232a : 0x2c1d26;
  const high = suit ? 0x61342f : 0x43282a;
  const out = [];
  // 两款长发有不同的分缝和下摆。骑手留出发顶和前额。
  out.push(paint(surface(36,12,(a,v) => {
    const edge = -0.25 + 0.89*cos(a) + (rider?0.22:0.134)*Math.exp(-9*a*a);
    const top = rider ? 0.82+0.12*cos(a) : PI/2;
    const p = edge+(top-edge)*v;
    const w = rider ? 0.34+0.032*sin(PI*v) : 0.368;
    return [w*cos(p)*sin(a), 0.366*sin(p), 0.352*cos(p)*cos(a)-0.015];
  }),base));
  if (rider) {
    out.push(lock([[-0.92,0.34,0.1],[-0.78,0.99,0.58],[0.36,0.77,0.52]],0.068,0.02,high));
    return out;
  }
  const end = suit ? -0.77 : -0.565;
  // 长发用一整片起伏的曲面接入发帽，两侧收窄，不遮挡耳钉。
  const waves = [
    [end,0.012,0.012,-0.255],[end+0.046,0.19,0.084,-0.244],
    [end+0.118,0.321,0.147,-0.238],[end+0.202,0.379,0.181,-0.221],
    [-0.26,0.387,0.198,-0.199],[-0.155,0.368,0.193,-0.185],
    [-0.052,0.354,0.184,-0.167],[0.054,0.342,0.181,-0.162],
    [0.164,0.284,0.133,-0.158],[0.258,0.181,0.058,-0.137],
    [0.298,0.045,0.029,-0.09],
  ];
  out.push(paint(surface(64,waves.length-1,(a,v,j)=>{
    const [y,w,d,z] = waves[j];
    const phase = a*12 + 1.12*sin(7*v);
    const fullness = 1 + sin(PI*v)*(0.04*cos(phase)+0.019*cos(2*phase));
    return [w*sin(a)*fullness,y+0.018*cos(a*7)*(1-v),z+d*cos(a)*fullness];
  }),base));
  for (const s of sides) {
    const root = [suit?0.31:0,0.86,0.46];
    out.push(lock([root,[s*0.66,0.82,0.53],[s*0.97,0.03,0.16]],0.135,0.055,base));
    out.push(lock([root,[s*0.43,0.47,0.99],[s*0.975,0.165,0.34]],0.104,0.043,high));
  }
  return out;
}

function makeHead(body, kind, solid) {
  const man = kind==='fan' || kind==='rider', stout = kind==='fan';
  const head = joint(body,0,1.785,0.026);
  head.scale.set(stout?1.13:1,man?1.08:1,1);
  const g = surface(36,24,(a,t) => {
    const p = (t-0.5)*PI, w = cos(p)*(1-(stout?0.16:0.02)*sin(p));
    return [0.338*w*sin(a),0.34*sin(p),0.322*w*cos(a)];
  });
  part(head,g,cloth({map:portrait(kind)}));
  const features = hair(kind);
  features.push(oval(0xf58b68,0,-0.062,0.318,stout?0.083:man?0.052:0.031,man?0.054:0.023,man?0.07:0.016));
  for (const s of sides) {
    features.push(oval(skin,s*0.333,-0.032,0,0.059,0.076,0.053));
    features.push(oval(0xe88063,s*0.351,-0.033,0.04,0.027,0.041,0.018));
    if (kind==='suit') features.push(oval(0xfff5db,s*0.355,-0.093,0.047,0.026,0.027,0.026));
    if (kind==='rider') {
      const frame = [[0.026,0.024,0.352],[0.072,0.05,0.35],[0.219,0.043,0.285],
        [0.235,-0.015,0.276],[0.207,-0.087,0.289],[0.062,-0.092,0.346],[0.026,0.024,0.352]];
      features.push(curve(0x63617a,frame.map(([x,y,z])=>[x*s,y,z]),0.011,24));
      features.push(rod(silver,[s*0.235,0.014,0.276],[s*0.349,0.015,0],0.011));
    }
  }
  if(kind==='rider') {
    features.push(rod(silver,[-0.036,0.007,0.352],[0.036,0.007,0.352],0.009));
    // 滤嘴略嵌进嘴角，烟身斜向下，与头部共用同一个网格。
    const lip = new T.Vector3(-0.026,-0.185,0.254);
    const tip = new T.Vector3(-0.209,-0.238,0.449);
    const at = t => lip.clone().lerp(tip,t).toArray();
    features.push(rod(0xce7932,at(0),at(0.31),0.017),
      rod(0xfff7e4,at(0.31),at(0.90),0.017),
      rod(0x635351,at(0.90),at(0.95),0.017),
      rod(0xff5722,at(0.95),at(1),0.017,0.015));
  }
  part(head,features,solid);
  return head;
}

// 纹样按固定间距绘在面料上，无外部图片依赖。
function outfit(kind, sleeve = false) {
  return texture((g,dot,path)=>{
    const floral = kind==='floral', suit = kind==='suit';
    g.fillStyle = floral ? '#ffedcf' : suit ? '#2e3455' : '#242034';
    g.fillRect(-512,0,1024,512);
    if (floral) {
      const colors = ['#fa8252','#ef5460','#678bc4','#ffb548'];
      for (let j=0;j<7;j++) for (let i=0;i<10;i++) {
        g.save();
        g.translate(-487+102*i+(j%2)*46,34+73*j+7*sin(i*13+j));
        g.rotate(0.47*i+0.9*j);
        const r = 7+(i+j*3)%6;
        path('#72997c','M-9 16 Q-41 9 -36 33 Q-14 37 -9 16 M13 -10 Q42 -6 38 -29 Q21 -25 13 -10');
        for(let k=0;k<5;k++) {
          g.rotate(PI*0.4);
          dot(0,r*1.2,r,r*1.15,colors[(i*3+j)%4]);
        }
        dot(0,0,r*0.59,'#ffc75e');
        g.restore();
      }
      if (!sleeve) {
        path('#ec9869','M-130 0 H130 L102 40 Q48 44 0 75 Q-45 44 -102 40 Z');
        path('#df7854','M-512 203 H512',16);
        path('#ffda96','M-512 203 H512',6);
        path('#ee9763','M-512 489 H512',6);
      }
      return;
    }
    for (const s of sides) {
      g.save(); g.scale(s,1);
      path(suit?'#fffaf0':'#504251','M-1 0 H115 L48 280 L-1 318Z');
      path(suit?'#444d72':'#383149','M95 0 L186 80 L115 100 L173 122 L18 337Z');
      path(suit?'#626787':'#c0b4b1','M150 128 L23 330',4);
      path('#16182c','M83 366 L162 358',11);
      if (!suit) {
        dot(139,65,10,'#dfdadd'); dot(117,142,8,'#dfdadd');
      }
      if (suit) path('#ffffff','M0 47 L95 0 L69 116Z');
      g.restore();
    }
    if (suit) {
      path('#233564','M-29 54 H29 L14 97 L29 266 L0 314 L-29 266 L-14 97Z');
      dot(0,354,7,7,'#fcdc9d'); dot(0,411,7,7,'#fcdc9d');
    } else {
      path('#d8c7b1','M26 326 V502',6);
      path('#b3b3cd','M-512 465 H512',5);
    }
  });
}

function makeTorso(parent,kind,solid) {
  const pieces = [rod(skin,[0,1.29,0],[0,1.60,0],0.133,0.12)];
  if (kind==='fan') {
    pieces.push(form([[0.66,0.28,0.24],[0.73,0.437,0.37],[0.78,0.467,0.385],
      [0.93,0.493,0.40],[1.08,0.477,0.38],[1.28,0.409,0.32],[1.37,0.349,0.26],
      [1.445,0.197,0.18],[1.45,0.145,0.134]],0xfff7e6,24));
    pieces.push(form([[0.748,0.458,0.39],[0.77,0.476,0.398],[0.805,0.484,0.40]],0xe6d3c7,24));
    pieces.push(form([[0.49,0.386,0.274],[0.55,0.425,0.32],[0.73,0.442,0.38],[0.756,0.43,0.36]],dark));
    for(const s of sides) {
      pieces.push(curve(0xffe6bd,[[0,0.706,0.38],[s*0.081,0.72,0.378],[s*0.029,0.675,0.376],[s*0.046,0.60,0.355]],0.011));
    }
  } else if(kind==='floral') {
    part(parent,form([[0.437,0.523,0.398],[0.456,0.53,0.397],[0.584,0.505,0.379],
      [0.813,0.459,0.339],[1.045,0.326,0.256],[1.107,0.312,0.242],
      [1.226,0.365,0.283],[1.307,0.365,0.267],[1.389,0.326,0.191],
      [1.447,0.155,0.132]],null,32),cloth({map:outfit(kind),side:T.DoubleSide}));
  } else {
    if (kind==='suit') pieces.push(form([[0.545,0.341,0.249],[0.56,0.353,0.258],[0.716,0.331,0.223],[0.85,0.256,0.188]],0x201f34,32));
    const coat = form([[0.744,0.339,0.232],[0.764,0.352,0.25],[0.965,0.279,0.203],
      [1.095,0.275,0.21],[1.25,0.313,0.242],[1.35,0.321,0.207],
      [1.39,0.29,0.179],[1.45,0.146,0.128]],null,32);
    if (kind==='rider') coat.scale(1.21,1,1.24);
    part(parent,coat,cloth({map:outfit(kind),side:T.DoubleSide}));
  }
  part(parent,pieces,solid);
}

function makeFan(hand,solid) {
  const fan = joint(hand,0,0,0);
  const sticks = [rod(0x904825,[0,-0.156,0],[0,0.15,0],0.023)];
  for(let i=-7;i<7;i++) {
    const a = i*0.15, b = a+0.15;
    // 交替的竹骨和浅色扇面，背面也有折痕。
    const sector = new T.RingGeometry(0.125,0.47,3,1,PI/2+a,b-a);
    sector.translate(0,0,i%2 ? 0.003 : 0);
    sticks.push(paint(sector,i%2 ? 0xf3b65b : 0xffdb90));
  }
  for(let i=-7;i<=7;i++) {
    const a = i*0.15;
    sticks.push(rod(0xba7237,[0,0,0.009],[sin(a)*0.467,cos(a)*0.467,0.009],0.007));
  }
  const material = solid.clone();
  material.onBeforeCompile = solid.onBeforeCompile;
  material.side = T.DoubleSide;
  part(fan,sticks,material);
  return fan;
}

function makeArm(parent,kind,s,solid) {
  const large = kind==='fan', bent = s<0 && (large || kind==='floral');
  const x = large?0.389:kind==='suit'?0.267:0.303;
  const arm = joint(parent,s*x,1.285);
  const elbow = [s*(bent?0.244:large?0.155:0.117),-0.305,bent?0.077:0.013];
  const wrist = bent ? (large?[-0.021,-0.29,0.53]:[0.033,-0.312,0.226]) :
    [s*(large?0.171:kind==='floral'?0.193:0.142),-0.598,0.101];
  const hand = joint(arm,...wrist);
  const shapes = [oval(skin,...wrist,0.083,0.098,0.087)];
  if(kind==='suit') {
    shapes.push(oval(navy,0,0,0,0.11,0.109,0.119),
      rod(navy,[0,0,0],elbow,0.11,0.085),oval(navy,...elbow,0.087,0.087,0.088),
      rod(navy,elbow,[wrist[0],-0.504,0.079],0.086,0.092),
      rod(0xffeee1,[wrist[0],-0.50,0.079],[wrist[0],-0.534,0.085],0.085));
  } else {
    const axis = new T.Vector3(...elbow).normalize();
    const sleeve = form([[-0.212,0.136],[-0.199,0.14],[-0.161,0.139],
      [0,0.14],[0.068,0.124],[0.116,0.084],[0.14,0.008]],null);
    sleeve.applyQuaternion(new T.Quaternion().setFromUnitVectors(new T.Vector3(0,-1,0),axis));
    if(large) shapes.push(paint(sleeve,0xfff7e6));
    else part(arm,sleeve,cloth({map:outfit('floral',true),side:T.DoubleSide}));
    shapes.push(rod(skin,[0,0,0],elbow,0.124,0.091),
      oval(skin,...elbow,0.095,0.094,0.094),rod(skin,elbow,wrist,0.094,0.061));
  }
  part(arm,shapes,solid);
  return {arm,bent,fan:large&&bent?makeFan(hand,solid):null};
}

function makeLeg(parent,kind,s,solid) {
  const large = kind==='fan', suit = kind==='suit', w = large ? 0.123 : 0.092;
  const leg = joint(parent,(large?0.203:0.139)*s,0.57);
  const pieces = [
    form([[-0.47,w*0.69],[-0.386,w*0.78],[-0.267,w*1.07],[-0.135,w],[0.138,w*1.31]],skin),
  ];
  if (large) {
    pieces.push(form([[-0.18,0.189,0.238],[-0.16,0.202,0.25],[0.04,0.211,0.302],[0.10,0.201,0.274]],dark));
    pieces.push(rod(0xd2bbc1,[s*0.191,-0.16,0.06],[s*0.209,0.06,0.06],0.012));
  }
  part(leg,pieces,solid);
  const foot = joint(leg,0,-0.439);
  const shoe = [
    form([[-0.131,0.02,0.05,0,0.046],[-0.13,0.119,0.192,0,0.046],[-0.092,0.123,0.197,0,0.046]],sole),
    oval(suit?dark:skin,0,suit?-0.049:-0.066,0.052,0.116,suit?0.08:0.056,0.175),
  ];
  if(!suit) shoe.push(oval(sole,0,-0.055,0.079,0.123,0.076,0.075));
  part(foot,shoe,solid);
  return {leg,foot};
}

function walker(root,kind,solid) {
  const torso = joint(root,0,0);
  makeTorso(torso,kind,solid);
  const head = makeHead(torso,kind,solid);
  const arms = sides.map(s=>makeArm(torso,kind,s,solid));
  const legs = sides.map(s=>makeLeg(root,kind,s,solid));
  let phase = 0;
  return (dt,t,mv,alert) => {
    phase += dt*(7.8+3.8*alert)*mv;
    const step = sin(phase)*mv*(0.32+0.12*alert);
    const shift = 0.439*(cos(step)-1);
    torso.position.y = shift + 0.006*sin(t*2.6);
    torso.rotation.set(0.033*alert,-step*0.19,step*0.035);
    head.rotation.set(0.026*sin(t*3)+0.063*alert,0.21*cos(t*1.9)*(1-mv),-0.04*step);
    for(let i=0;i<2;i++) {
      const side = sides[i], {arm,bent,fan} = arms[i], {leg,foot} = legs[i];
      leg.rotation.x = side*step;
      leg.position.y = 0.57 + shift + Math.max(0,-side*cos(phase))*mv*0.09;
      foot.rotation.x = -side*step;
      arm.rotation.x = bent ? 0.025*sin(t*3) : -side*step;
      if(fan) fan.rotation.set(0.39+0.38*sin(t*(3.6+alert)),0.14,-0.22+0.12*sin(t*2.8));
    }
  };
}

function motorcycle(root,solid) {
  const wheels = [-0.50,0.50].map(z=>{
    const wheel = joint(root,0,0.31,z);
    const bits = [paint(new T.TorusGeometry(0.226,0.084,10,32).rotateY(PI/2),tire),
      paint(new T.TorusGeometry(0.158,0.022,6,28).rotateY(PI/2),silver),
      rod(dark,[-0.112,0,0],[0.112,0,0],0.076)];
    for(let j=0;j<8;j++) {
      const a = j*PI/4;
      bits.push(rod(silver,[0,0,0],[0,0.147*cos(a),0.147*sin(a)],0.016));
    }
    part(wheel,bits,solid);
    return wheel;
  });
  const frame = joint(root,0,0);
  const metal = [
    oval(0x244459,0,0.717,0.165,0.241,0.203,0.288),
    oval(sole,0,0.712,-0.28,0.233,0.088,0.34),
    oval(dark,0,0.461,-0.015,0.199,0.19,0.2),
    oval(0x27415b,0,0.677,0.526,0.126,0.044,0.251),
    rod(dark,[0,0.687,0.422],[0,0.882,0.43],0.088),
    oval(0xe43932,0,0.676,-0.594,0.105,0.058,0.043),
    rod(dark,[0,0.962,0.355],[0,0.962,0.58],0.195),
    rod(silver,[0,0.962,0.572],[0,0.962,0.602],0.183),
    rod(silver,[0,1.085,0.383],[0,1.169,0.39],0.048),
  ];
  for (const s of sides) {
    metal.push(rod(silver,[s*0.116,0.31,0.50],[s*0.116,1.093,0.348],0.03),
      rod(dark,[s*0.117,0.31,-0.50],[s*0.117,0.52,0],0.045),
      rod(silver,[s*0.139,0.43,0.22],[s*0.139,0.32,-0.64],0.057),
      rod(silver,[0,1.169,0.39],[s*0.411,1.183,0.422],0.024),
      rod(dark,[s*0.299,1.183,0.422],[s*0.492,1.183,0.422],0.04),
      rod(silver,[s*0.327,1.177,0.43],[s*0.478,1.355,0.41],0.013),
      oval(dark,s*0.49,1.372,0.412,0.084,0.055,0.032),
      oval(silver,s*0.49,1.372,0.39,0.07,0.044,0.021),
      oval(gold,s*0.229,0.924,0.498,0.048,0.05,0.058),
      oval(gold,s*0.162,0.663,-0.586,0.045,0.044,0.038));
  }
  part(frame,metal,solid);
  const lamp = part(frame,new T.SphereGeometry(1,16,10).scale(0.155,0.155,0.041).translate(0,0.962,0.60),
    new T.MeshBasicMaterial({color:0xffe6a5,toneMapped:false}));
  lamp.castShadow = false;
  const rider = joint(frame,0,0,-0.223);
  makeTorso(rider,'rider',solid);
  const head = makeHead(rider,'rider',solid);
  const limbs = [oval(dark,0,0.786,0,0.29,0.123,0.238)];
  for (const s of sides) {
    const shoulder = [s*0.313,1.309,0], elbow = [s*0.44,1.144,0.303], wrist = [s*0.399,1.183,0.646];
    const knee = [s*0.314,0.671,0.393], boot = [s*0.313,0.301,0.285];
    limbs.push(oval(dark,...shoulder,0.13,0.126,0.13),
      rod(dark,shoulder,elbow,0.13,0.094),oval(dark,...elbow,0.096,0.096,0.10),
      rod(dark,elbow,[s*0.399,1.18,0.586],0.099,0.085),
      oval(skin,...wrist,0.086,0.073,0.093),
      rod(navy,[s*0.174,0.805,0],knee,0.144,0.106),
      oval(navy,...knee,0.111,0.111,0.111),rod(navy,knee,boot,0.11,0.083),
      oval(tire,...boot,0.114,0.091,0.17));
  }
  part(rider,limbs,solid);
  return (dt,t,mv,alert)=>{
    for(const w of wheels) w.rotation.x += dt*mv*(2.2+1.3*alert)/0.31;
    frame.position.y = 0.006*sin(t*17)*mv;
    head.rotation.set(0.075*alert,0.19*sin(t*1.72)*(1-mv),0.025*sin(t*3));
    lamp.material.color.setHex(0xffe6a5).multiplyScalar(1.1+alert*1.3);
  };
}

// 危险环保持在地面，透明度和缩放交给游戏原本的 Monster.update 处理。
export function createPatrolModel(kind) {
  const def = PATROLS.find(d=>d.kind===kind);
  if (!def) throw new RangeError('Unknown patrol: '+kind);
  const root = new T.Group();
  root.name = def.name;
  const ring = new T.Mesh(new T.RingGeometry(0.8,0.92,48),
    new T.MeshBasicMaterial({color:0xff5a72,transparent:true,opacity:0.3,depthWrite:false,side:T.DoubleSide,fog:false}));
  ring.rotation.x = -PI/2;
  ring.position.y = 0.045;
  const body = joint(root,0,0);
  root.add(ring);
  const solid = cloth({vertexColors:true});
  const animate = kind==='rider' ? motorcycle(body,solid) : walker(body,kind,solid);
  return {root,ring,animate,kind};
}
