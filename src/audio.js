/* 程序化氛围音乐：柔和的 pad 和弦 + 稀疏的玻璃音 + 风声底噪。
 *
 * 之前"像警报"的原因：pad 用 setTargetAtTime 在和弦之间做音高滑移，
 * 听起来就是一直在扫频的警报；随机钟琴又密又尖。
 * 现在每个和弦都是一组独立声部，只做淡入淡出、绝不变调；
 * 旋律以级进为主，音量更轻、起音更软。
 *
 * 紧张度 tension = base（模式带来的基础值）+ urge（受击后临时升高并自行衰减），
 * 只影响和弦时长、旋律密度、滤波亮度和一层柔和的"心跳"低音，整体仍然是唯美的。
 */
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const lerp = (a, b, t) => a + (b - a) * t;

export class Ambience {
  constructor() {
    this.ctx = null;
    this.on = true;
    this.cfg = null;
    this.timer = null;
    this.nextChord = 0;
    this.nextNote = 0;
    this.nextBeat = 0;
    this.chordIdx = 0;
    this.noteIdx = 0;
    this.base = 0;
    this.urge = 0;
    this.lastT = 0;
    this.padVoices = [];
    // 预渲染音轨（五中专属 BGM）
    this.trackEl = null;
    this.trackSrc = null;
    this.trackMode = false;
  }

  get tension() {
    return clamp(this.base + this.urge, 0, 1);
  }

  init() {
    if (this.ctx) return true;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    const ctx = (this.ctx = new AC());
    this.master = ctx.createGain();
    this.master.gain.value = 0;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -20;
    comp.knee.value = 18;
    comp.ratio.value = 3;
    comp.attack.value = 0.02;
    comp.release.value = 0.4;
    this.master.connect(comp);
    comp.connect(ctx.destination);

    // 混响：压暗高频，尾巴更长更柔
    const len = Math.floor(ctx.sampleRate * 4.4);
    const ir = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = ir.getChannelData(ch);
      let lp = 0;
      for (let i = 0; i < len; i++) {
        lp += (Math.random() * 2 - 1 - lp) * 0.3;
        d[i] = lp * Math.pow(1 - i / len, 2.3);
      }
    }
    this.rev = ctx.createConvolver();
    this.rev.buffer = ir;
    const revGain = ctx.createGain();
    revGain.gain.value = 0.7;
    this.rev.connect(revGain);
    revGain.connect(this.master);

    // 延迟
    this.delay = ctx.createDelay(2);
    this.delay.delayTime.value = 0.52;
    const fb = ctx.createGain();
    fb.gain.value = 0.34;
    this.delay.connect(fb);
    fb.connect(this.delay);
    const dg = ctx.createGain();
    dg.gain.value = 0.3;
    this.delay.connect(dg);
    dg.connect(this.master);
    dg.connect(this.rev);

    // pad 总线
    this.padFilter = ctx.createBiquadFilter();
    this.padFilter.type = 'lowpass';
    this.padFilter.frequency.value = 900;
    this.padFilter.Q.value = 0.3;
    this.padGain = ctx.createGain();
    this.padGain.gain.value = 0.5;
    this.padFilter.connect(this.padGain);
    this.padGain.connect(this.master);
    this.padGain.connect(this.rev);

    // 底噪（风 / 水），再过一层低通避免嘶嘶声
    const nlen = ctx.sampleRate * 2;
    const nb = ctx.createBuffer(1, nlen, ctx.sampleRate);
    const nd = nb.getChannelData(0);
    for (let i = 0; i < nlen; i++) nd[i] = Math.random() * 2 - 1;
    this.noiseBuf = nb;
    const ns = ctx.createBufferSource();
    ns.buffer = nb;
    ns.loop = true;
    this.noiseFilter = ctx.createBiquadFilter();
    this.noiseFilter.type = 'bandpass';
    this.noiseFilter.frequency.value = 450;
    this.noiseFilter.Q.value = 0.5;
    const nlp = ctx.createBiquadFilter();
    nlp.type = 'lowpass';
    nlp.frequency.value = 1600;
    this.noiseGain = ctx.createGain();
    this.noiseGain.gain.value = 0;
    ns.connect(this.noiseFilter);
    this.noiseFilter.connect(nlp);
    nlp.connect(this.noiseGain);
    this.noiseGain.connect(this.master);
    ns.start();

    this.timer = setInterval(() => this.tick(), 250);
    return true;
  }

  /* 切换主题：正在响的 pad 声部快速淡出，新的和弦稍后淡入 */
  setTheme(a) {
    this.cfg = a;
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    for (const g of this.padVoices) {
      try {
        if (g.gain.cancelAndHoldAtTime) g.gain.cancelAndHoldAtTime(t);
        else g.gain.cancelScheduledValues(t);
        g.gain.setTargetAtTime(0, t, 0.45);
      } catch (e) { /* 忽略 */ }
    }
    this.padVoices = [];
    this.nextChord = Math.min(this.nextChord || t + 0.4, t + 0.4);
    this.padFilter.frequency.setTargetAtTime((a.bright ?? 1000) * (1 + this.tension * 0.5), t, 1.2);
    this.noiseFilter.frequency.setTargetAtTime(a.windFreq ?? 450, t, 1.0);
  }

  /* 预渲染音轨：传入 data URI / URL 后循环播放，并停掉程序化音乐；传 null 关闭。
   * 受击时 urge 升高会让音轨略微提速（不变调），随后自行回落。 */
  setTrack(src) {
    src = src || null;
    if (src === this.trackSrc) return;
    this.trackSrc = src;
    if (!src) {
      if (this.trackEl) {
        this.trackEl.pause();
        this.trackEl.removeAttribute('src');
        this.trackEl.load();
      }
      this.trackMode = false;
      return;
    }
    if (!this.trackEl) {
      const el = new Audio();
      el.loop = true;
      el.preload = 'auto';
      el.volume = 0.85;
      this.trackEl = el;
      // 浏览器若拦截了自动播放，下一次点击 / 按键时补一次
      const kick = () => {
        if (this.trackMode && this.on && this.trackEl.paused) this.trackEl.play().catch(() => {});
      };
      window.addEventListener('pointerdown', kick, true);
      window.addEventListener('keydown', kick, true);
    }
    this.trackEl.src = src;
    this.trackMode = true;
    this._silenceProcedural();
    if (this.on) this.trackEl.play().catch(() => {});
  }

  _silenceProcedural() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    for (const g of this.padVoices) {
      try {
        if (g.gain.cancelAndHoldAtTime) g.gain.cancelAndHoldAtTime(t);
        else g.gain.cancelScheduledValues(t);
        g.gain.setTargetAtTime(0, t, 0.3);
      } catch (e) { /* 忽略 */ }
    }
    this.padVoices = [];
    this.noiseGain.gain.setTargetAtTime(0, t, 0.3);
    this.nextChord = 0;
  }

  setBase(v) {
    this.base = clamp(v, 0, 1);
  }

  /* 受击等事件：临时提高紧张度，随后自行回落 */
  bump(v) {
    this.urge = clamp(Math.max(this.urge, v), 0, 1);
  }

  setOn(on) {
    this.on = on;
    if (this.trackEl) {
      if (on && this.trackMode) this.trackEl.play().catch(() => {});
      else this.trackEl.pause();
    }
    if (!this.ctx) return;
    this.master.gain.setTargetAtTime(on ? 0.6 : 0, this.ctx.currentTime, 0.4);
  }

  resume() {
    if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume();
  }

  tick() {
    if (!this.ctx) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const dt = Math.max(0, t - this.lastT);
    this.lastT = t;
    this.urge *= Math.exp(-dt / 5.5);
    if (this.urge < 0.005) this.urge = 0;
    if (this.trackMode) {
      // 音轨模式：只让音轨随受击略微提速，程序化音乐完全停掉
      const rate = 1 + clamp(this.urge, 0, 1) * 0.1;
      if (this.trackEl && Math.abs(this.trackEl.playbackRate - rate) > 0.004) this.trackEl.playbackRate = rate;
      return;
    }
    if (!this.cfg) return;
    const a = this.cfg;
    const k = this.tension;

    if (t >= this.nextChord) {
      const chord = a.chords[this.chordIdx % a.chords.length];
      this.chordIdx++;
      const dur = lerp(10, 6.2, k);
      this.playChord(chord, dur);
      this.nextChord = t + dur;
      this.padFilter.frequency.setTargetAtTime((a.bright ?? 1000) * (1 + k * 0.5), t, 1.5);
      this.noiseFilter.frequency.setTargetAtTime(a.windFreq ?? 450, t, 1.2);
    }
    if (this.on && t >= this.nextNote) {
      this.playNote();
      this.nextNote = t + lerp(5.4, 2.1, k) * (0.7 + Math.random() * 0.8);
    }
    if (this.on && k > 0.12 && t >= this.nextBeat) {
      this.playBeat(t + 0.02, clamp((k - 0.1) / 0.9, 0, 1));
      this.nextBeat = t + lerp(1.18, 0.62, k);
    }
    const wind = (a.wind ?? 0.05) * (0.55 + 0.45 * Math.sin(t * 0.21) + 0.2 * Math.sin(t * 0.63));
    this.noiseGain.gain.setTargetAtTime(Math.max(0, wind), t, 0.9);
    if (this.padVoices.length > 40) this.padVoices = this.padVoices.slice(-24);
  }

  /* 一个和弦 = 若干独立声部，缓慢淡入、缓慢淡出，音高固定不动 */
  playChord(chord, dur) {
    const ctx = this.ctx, t = ctx.currentTime, a = this.cfg;
    const fadeIn = 3.2, fadeOut = 4.8, end = t + dur + fadeOut;
    const layers = [[1, -6, 0.055, 'sine'], [1, 6, 0.05, 'sine'], [2, 0, 0.016, 'triangle']];
    chord.forEach((n, k) => {
      const f = a.root * Math.pow(2, n / 12);
      for (const [oct, det, vol, type] of layers) {
        const o = ctx.createOscillator();
        o.type = type;
        o.frequency.value = f * oct;
        o.detune.value = det + (k - 1) * 1.5;
        const g = ctx.createGain();
        g.gain.setValueAtTime(0, t);
        g.gain.linearRampToValueAtTime(vol, t + fadeIn + k * 0.35);
        g.gain.setValueAtTime(vol, t + dur);
        g.gain.linearRampToValueAtTime(0, end);
        o.connect(g);
        g.connect(this.padFilter);
        o.start(t);
        o.stop(end + 0.1);
        this.padVoices.push(g);
      }
    });
    // 低音
    const b = ctx.createOscillator();
    b.type = 'sine';
    b.frequency.value = a.root * 0.5 * Math.pow(2, chord[0] / 12);
    const bg = ctx.createGain();
    bg.gain.setValueAtTime(0, t);
    bg.gain.linearRampToValueAtTime(0.085, t + fadeIn);
    bg.gain.setValueAtTime(0.085, t + dur);
    bg.gain.linearRampToValueAtTime(0, end);
    b.connect(bg);
    bg.connect(this.padFilter);
    b.start(t);
    b.stop(end + 0.1);
    this.padVoices.push(bg);
  }

  /* 旋律：以级进为主，听起来像一句轻轻的哼唱而不是随机蜂鸣 */
  playNote() {
    const a = this.cfg, sc = a.scale;
    const step = [-2, -1, -1, 1, 1, 2][Math.floor(Math.random() * 6)];
    this.noteIdx = clamp(this.noteIdx + step, 0, sc.length * 2 - 1);
    const oct = this.noteIdx >= sc.length ? 2 : 1;
    const deg = sc[this.noteIdx % sc.length];
    const f = a.root * 4 * oct * Math.pow(2, deg / 12);
    this.bell(f, 0.042 + Math.random() * 0.022, 3.8, 0.55, 0.03);
  }

  /* 紧张时出现的柔和"心跳"，只在中低频，不刺耳 */
  playBeat(t, strength) {
    const ctx = this.ctx, a = this.cfg;
    const chord = a.chords[(this.chordIdx + a.chords.length - 1) % a.chords.length];
    const f = a.root * Math.pow(2, chord[0] / 12);
    for (const [dt, v] of [[0, 1], [0.2, 0.55]]) {
      const o = ctx.createOscillator();
      o.type = 'sine';
      o.frequency.setValueAtTime(f * 1.03, t + dt);
      o.frequency.exponentialRampToValueAtTime(f * 0.76, t + dt + 0.22);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0, t + dt);
      g.gain.linearRampToValueAtTime(0.1 * strength * v, t + dt + 0.035);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dt + 0.42);
      o.connect(g);
      g.connect(this.master);
      o.start(t + dt);
      o.stop(t + dt + 0.5);
    }
  }

  bell(f, vol = 0.1, dur = 2.5, delaySend = 0.5, attack = 0.014) {
    const ctx = this.ctx;
    if (!ctx) return;
    const t = ctx.currentTime;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    const parts = [[1, 1], [2.0, 0.2], [3.01, 0.06]];
    for (const [m, a] of parts) {
      const o = ctx.createOscillator();
      o.type = 'sine';
      o.frequency.value = f * m;
      const og = ctx.createGain();
      og.gain.value = a;
      o.connect(og);
      og.connect(g);
      o.start(t);
      o.stop(t + dur + 0.1);
    }
    g.connect(this.master);
    g.connect(this.rev);
    if (delaySend > 0) {
      const s = ctx.createGain();
      s.gain.value = delaySend;
      g.connect(s);
      s.connect(this.delay);
    }
  }

  /* 吃到星光 */
  chime(i) {
    if (!this.ctx || !this.on || !this.cfg) return;
    const a = this.cfg;
    const deg = a.scale[i % a.scale.length];
    const oct = i >= a.scale.length ? 8 : 4;
    this.bell(a.root * oct * Math.pow(2, deg / 12), 0.15, 2.4);
    setTimeout(() => this.bell(a.root * oct * 2 * Math.pow(2, deg / 12), 0.06, 1.7), 90);
  }

  /* 胶囊按钮：和"吃到光束"同一类的一串上行的光音 */
  pick() {
    if (!this.ctx || !this.on || !this.cfg) return;
    const a = this.cfg, sc = a.scale;
    const base = a.root * 4;
    const seq = [[sc[0], 1], [sc[2 % sc.length], 1], [sc[4 % sc.length], 2]];
    seq.forEach(([deg, oct], k) => {
      setTimeout(() => this.bell(base * oct * Math.pow(2, deg / 12), 0.1 - k * 0.015, 1.5, 0.6, 0.02), k * 68);
    });
    // 一缕上扬的光束
    const ctx = this.ctx, t = ctx.currentTime;
    const s = ctx.createBufferSource();
    s.buffer = this.noiseBuf;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.Q.value = 2.2;
    bp.frequency.setValueAtTime(900, t);
    bp.frequency.exponentialRampToValueAtTime(5200, t + 0.32);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.05, t + 0.08);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.42);
    s.connect(bp);
    bp.connect(g);
    g.connect(this.master);
    g.connect(this.rev);
    s.start(t, Math.random());
    s.stop(t + 0.5);
  }

  hint() {
    if (!this.ctx || !this.on) return;
    this.bell(880, 0.06, 1.3);
    setTimeout(() => this.bell(1318.5, 0.05, 1.5), 130);
  }

  win() {
    if (!this.ctx || !this.on || !this.cfg) return;
    const a = this.cfg;
    [0, 2, 4, 7, 9, 12].forEach((d, k) => {
      setTimeout(() => this.bell(a.root * 4 * Math.pow(2, d / 12), 0.13, 3.4), k * 150);
    });
  }

  /* 被怪兽撞到：一声低沉的闷响 + 两个下行音（不刺耳） */
  hurt() {
    if (!this.ctx || !this.on) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(190, t);
    o.frequency.exponentialRampToValueAtTime(68, t + 0.34);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.3, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.5);
    o.connect(g);
    g.connect(this.master);
    o.start(t);
    o.stop(t + 0.6);
    if (this.cfg) {
      const a = this.cfg, f = a.root * 4;
      this.bell(f * Math.pow(2, a.scale[2 % a.scale.length] / 12), 0.075, 1.2, 0.3, 0.02);
      setTimeout(() => this.bell((f / 2) * Math.pow(2, a.scale[0] / 12), 0.07, 1.7, 0.3, 0.02), 120);
    }
  }

  lose() {
    if (!this.ctx || !this.on || !this.cfg) return;
    const a = this.cfg;
    [4, 2, 1, 0].forEach((s, k) => {
      const deg = a.scale[s % a.scale.length];
      setTimeout(() => this.bell(a.root * 2 * Math.pow(2, deg / 12), 0.11, 3.0, 0.5, 0.03), k * 260);
    });
  }
}
