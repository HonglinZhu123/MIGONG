import { cellX, cellZ, posToCell } from '../../src/maze.js';

export const TALENTS = {
  sprint: {
    name: '泡面吃涨了',
    duration: 3,
    cooldown: 15,
    multiplier: 1.5,
    flavor: '吃了两包泡面，跑得更快了。',
    detail: '角色移动速度提高 50%，持续 3 秒，释放后冷却 15 秒（每局次数不限）。',
    desc: '吃了两包泡面，跑得更快了。角色移动速度提高 50%，持续 3 秒，释放后冷却 15 秒（每局次数不限）。',
    icon: './icons/sprint.png',
  },
  jump: {
    name: '羽球达人',
    cooldown: 10,
    uses: 3,
    flavor: '羽毛球打多了，感觉可以跳到天上去。',
    detail: '角色沿当前方向越过面前的一面迷宫内墙并落到相邻格中心，冷却 10 秒，每局最多使用 3 次（外墙、无墙或斜向时不消耗次数与冷却）。',
    desc: '羽毛球打多了，感觉可以跳到天上去。角色沿当前方向越过面前的一面迷宫内墙并落到相邻格中心，冷却 10 秒，每局最多使用 3 次（外墙、无墙或斜向时不消耗次数与冷却）。',
    icon: './icons/jump.png',
  },
  disguise: {
    name: '博学者的伪装',
    delay: 3.5,
    flavor: '老师我只是在看书，哪来的MP3。',
    detail: '角色原地静止 3.5 秒后自动进入伪装隐身状态，立即解除怪物的追击与全队锁定；移动或与怪物发生身体接触时显形（隐身不免疫接触伤害与已触发的技能效果）。',
    desc: '老师我只是在看书，哪来的MP3。角色原地静止 3.5 秒后自动进入伪装隐身状态，立即解除怪物的追击与全队锁定；移动或与怪物发生身体接触时显形（隐身不免疫接触伤害与已触发的技能效果）。',
    icon: './icons/disguise.png',
  },
};

const decay = (left,dt) => left <= dt + 1e-9 ? 0 : left-dt;

// 每局一个实例。只更新计时、位置和可见性，不绑定键位或模型。
export class HeroTalents {
  constructor({maze,position,enabled=Object.keys(TALENTS)}) {
    this.maze = maze;
    this.enabled = new Set(enabled);
    this.reset(position);
  }

  reset(position) {
    this.sprintLeft = this.sprintCooldown = this.jumpCooldown = 0;
    this.jumpsLeft = TALENTS.jump.uses;
    this.x = position.x;
    this.z = position.z;
    this.onContact();
  }

  get speedFactor() { return this.sprintLeft>0 ? TALENTS.sprint.multiplier : 1; }
  get hidden() { return this.still >= TALENTS.disguise.delay; }

  sprint() {
    if (!this.enabled.has('sprint') || this.sprintCooldown>0) return false;
    this.sprintLeft = TALENTS.sprint.duration;
    this.sprintCooldown = TALENTS.sprint.cooldown;
    return true;
  }

  // 方向为世界坐标。只跨一面相邻内墙，非法尝试不消耗次数和冷却。
  jump(position,dx,dz) {
    if (!this.enabled.has('jump') || this.jumpCooldown>0 || !this.jumpsLeft) return false;
    if (!Number.isFinite(dx) || !Number.isFinite(dz) || Math.abs(dx)===Math.abs(dz)) return false;
    const m = this.maze;
    const [i,j] = posToCell(m,position.x,position.z);
    const horizontal = Math.abs(dx)>Math.abs(dz);
    const a = horizontal ? i+Math.sign(dx) : i;
    const b = horizontal ? j : j+Math.sign(dz);
    if (a<0 || b<0 || a>=m.W || b>=m.H) return false;
    const wall = horizontal ? m.vW[j][Math.max(i,a)] : m.hW[Math.max(j,b)][i];
    if (!wall) return false;
    position.x = this.x = cellX(m,a);
    position.z = this.z = cellZ(m,b);
    this.jumpsLeft--;
    this.jumpCooldown = TALENTS.jump.cooldown;
    this.onContact();
    return true;
  }

  // 在玩家移动和墙体碰撞结算后调用。停在墙边按住方向键也按实际位移判断。
  step(dt,position) {
    if (!Number.isFinite(dt) || dt<0) throw new RangeError('dt must be nonnegative seconds');
    if (!dt) return;
    this.sprintLeft = decay(this.sprintLeft,dt);
    this.sprintCooldown = decay(this.sprintCooldown,dt);
    this.jumpCooldown = decay(this.jumpCooldown,dt);
    if (Math.hypot(position.x-this.x,position.z-this.z)>1e-5) {
      this.x = position.x;
      this.z = position.z;
      this.onContact();
    } else if (this.enabled.has('disguise')) {
      const delay = TALENTS.disguise.delay;
      this.still = this.still+dt >= delay-1e-9 ? delay : this.still+dt;
    }
  }

  // 在受伤无敌判定之前调用，碰到怪物就要重新累计静止时间。
  onContact() { this.still = 0; }
}
