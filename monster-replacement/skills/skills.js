// 一局一个实例。只准备技能与共享情报，移动、寻路、受击仍由原 Monster.update 负责。
import { hasLineOfSight, posToCell } from '../../src/maze.js';
import { mulberry32 } from '../../src/util.js';

export const DEFAULTS = Object.freeze({
  playerSpeed: 5.6, riderBoost: 1.2, memory: 3.5,
  throwRange: 2, throwCooldown: 3.5, throwSpeed: 11,
  dropMin: 4, dropMax: 7, lifetime: 12, slowTime: 2.5,
});
const MAX_FANS = 3;
const VISION = 5;
const HIT = 0.77;
const distance = (a,b) => Math.hypot(a.x-b.x,a.z-b.z);
const point = ({x,z}) => ({x,z});
const decay = (time,dt) => time <= dt+1e-9 ? 0 : time-dt;
function release(m,s) {
  if (s.boost) m.chase = s.baseChase;
  if (s.informed) {
    m.chaseMem = 0;
    m.lastSeen = null;
    m.nextCell = null;
  }
}

export class PatrolSkills {
  constructor({maze, monsters, seed=1215, config={}}) {
    this.maze = maze;
    this.monsters = monsters;
    this.config = Object.freeze({...DEFAULTS,...config});
    const c = this.config;
    if (!Object.values(c).every(v=>Number.isFinite(v) && v>0) ||
        c.riderBoost<=1 || c.dropMax<c.dropMin || !Number.isInteger(c.throwRange) || c.throwRange>VISION)
      throw new RangeError('Invalid patrol skill configuration');
    this.seed = seed;
    this.fans = [];
    this.states = new Map();
    this.reset();
  }

  get speedFactor() { return this.slowLeft>0 ? 0.5 : 1; }

  reset() {
    for (const [m,s] of this.states) release(m,s);
    this.states.clear();
    this.random = mulberry32(this.seed);
    this.fans.length = 0;
    this.slowLeft = 0;
    this.alarm = false;
    this.time = 0;
  }

  dropDelay() {
    const {dropMin,dropMax} = this.config;
    return dropMin + this.random()*(dropMax-dropMin);
  }

  // 玩家完成位移后、所有怪物 update 之前只调用一次，避免数组顺序影响全队响应。
  step(dt, player, {invulnerable=false,hidden=false}={}) {
    if (!Number.isFinite(dt) || dt<0) throw new RangeError('dt must be nonnegative seconds');
    const pc = posToCell(this.maze,player.x,player.z);
    if (dt===0) return hidden ? null : pc;
    this.time += dt;
    this.slowLeft = invulnerable ? 0 : decay(this.slowLeft,dt);
    this.advanceFans(dt,player,pc,invulnerable);
    this.alarm = false;
    const active = new Set(this.monsters);
    for (const [m,s] of this.states) if (!active.has(m)) {
      release(m,s);
      this.states.delete(m);
    }
    for (const m of this.monsters) {
      let s = this.states.get(m);
      if (!s) {
        const kind = m.model?.kind ?? m.kind;
        s = {kind,baseChase:m.chase,throwLeft:0,dropLeft:kind==='fan'?this.dropDelay():0};
        this.states.set(m,s);
      }
      s.cell = posToCell(this.maze,m.pos.x,m.pos.z);
      if (hidden) {
        // 只取消追击路径。隐身期间新选的正常巡逻目标要保留。
        if (m.chaseMem>0 || m.lastSeen || s.informed) m.nextCell = null;
        m.chaseMem = 0;
        m.lastSeen = null;
        s.informed = false;
      }
      s.sees = !hidden && !(m.stun>0) && hasLineOfSight(this.maze,s.cell,pc,VISION);
      s.rage = s.kind==='floral' && s.sees;
      if (s.rage) this.alarm = true;
    }

    for (const m of this.monsters) {
      const s = this.states.get(m);
      // 只共享格子快照，不把警报当成目击。原 AI 会逐帧消耗记忆，到达空格也会自行脱战。
      if (this.alarm && !s.sees) {
        m.lastSeen = pc.slice();
        // 原 update 仅在非硬直时扣除这一帧 dt。
        m.chaseMem = this.config.memory + (m.stun>0 ? 0 : dt);
        m.pause = 0;
        s.informed = true;
      } else {
        if (s.sees || !m.lastSeen) s.informed = false;
        if (s.informed) {
          // 硬直不延长转达的位置情报。原 AI 自己看到的目标仍按原规则处理。
          if (m.chaseMem<=dt+1e-9) {
            release(m,s);
            s.informed = false;
          } else if (m.stun>0) m.chaseMem-=dt;
        }
      }
      if (s.kind==='rider') {
        s.boost = s.sees;
        m.chase = s.boost ? this.config.playerSpeed*this.config.riderBoost : s.baseChase;
      }
      if (s.kind==='fan') this.fanAction(m,s,dt,player,pc,invulnerable);
    }
    // 交给 Monster.update 的第三个参数。第四个仍传真实位置，以保留身体碰撞。
    return hidden ? null : pc;
  }

  fanAction(m,s,dt,player,pc,invulnerable) {
    const c = this.config;
    s.throwLeft = decay(s.throwLeft,dt);
    if (m.stun>0) return;
    if (s.sees && !invulnerable && !s.throwLeft &&
        hasLineOfSight(this.maze,s.cell,pc,c.throwRange)) {
      // 投掷也占名额。优先替换最早落地的扇子，绝不删除仍在飞行的扇子。
      if (this.fans.length>=MAX_FANS) {
        const oldest = this.fans.filter(f=>!f.flying).sort((a,b)=>a.left-b.left)[0];
        if (!oldest) return;
        this.fans.splice(this.fans.indexOf(oldest),1);
      }
      const start = point(m.pos), target = point(player);
      this.fans.push({flying:true,start,target,pos:point(start),age:0,
        duration:Math.max(0.22,distance(start,target)/c.throwSpeed),left:c.lifetime});
      s.throwLeft = c.throwCooldown;
      return;
    }
    if (s.sees || this.alarm || m.chaseMem>0 || m.mv<0.1) return;
    s.dropLeft = decay(s.dropLeft,dt);
    if (!s.dropLeft) {
      s.dropLeft = this.dropDelay();
      if (this.fans.length<MAX_FANS && this.fans.every(f=>distance(f.pos,m.pos)>1.1))
        this.fans.push({flying:false,pos:point(m.pos),left:c.lifetime});
    }
  }

  advanceFans(dt,player,pc,invulnerable) {
    for (let i=this.fans.length-1;i>=0;i--) {
      const f = this.fans[i];
      const x = f.pos.x, z = f.pos.z;
      if (f.flying) {
        f.age = Math.min(f.duration,f.age+dt);
        const t = f.age/f.duration;
        f.pos.x = f.start.x+(f.target.x-f.start.x)*t;
        f.pos.z = f.start.z+(f.target.z-f.start.z)*t;
        f.flying = t<1;
      } else {
        f.left = decay(f.left,dt);
        if (!f.left) { this.fans.splice(i,1); continue; }
      }
      // 用本帧运动线段上的最近点判定接触，避免低帧率漏判；隔墙不能命中。
      const dx=f.pos.x-x, dz=f.pos.z-z;
      const u = Math.min(1,Math.max(0,((player.x-x)*dx+(player.z-z)*dz)/(dx*dx+dz*dz || 1)));
      const hit = {x:x+dx*u,z:z+dz*u};
      if (distance(hit,player)<=HIT &&
          hasLineOfSight(this.maze,posToCell(this.maze,hit.x,hit.z),pc,1)) {
        this.fans.splice(i,1);
        if (!invulnerable) this.slowLeft = this.config.slowTime;
      }
    }
  }
}
