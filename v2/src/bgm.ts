/**
 * 全局背景音乐（BGM）· 双轨
 *
 * 两条曲子：主界面一条、副本「再见之前」一条。切换场景时交叉淡化，
 * 而不是硬切 —— 硬切在氛围音乐上会听出明显的"断层感"。
 *
 * 与流程无关的单例：主界面卸载、进入过场、落到大地图，音乐都不中断，
 * 只是换轨 / 改变音量（过场闪避 ducking）。
 *
 * 浏览器自动播放策略要求音频必须由用户手势启动，因此分为两步：
 *   preloadBgm() —— 页面加载即可调用，只解码不播放
 *   armBgm()     —— 首次 pointerdown / keydown 时调用，真正开始播放并淡入
 *
 * 音频链路（每轨一个 GainNode 做交叉淡化，master 做总音量/闪避）：
 *   <audio loop> → MediaElementSource → trackGain ↘
 *                                                 master → Analyser → destination
 *   <audio loop> → MediaElementSource → trackGain ↗
 */
import caseUrl from './assets/bgm-case1.m4a?inline';
import menuUrl from './assets/bgm-menu.m4a?inline';

export type TrackId = 'menu' | 'case1';

interface TrackDef {
  src: string;
  title: string;
}

const TRACKS: Record<TrackId, TrackDef> = {
  menu: { src: menuUrl, title: '归档室 · 主题' },
  case1: { src: caseUrl, title: '雨夜 · 归档室' },
};

/** 底栏初始曲名（默认在主界面） */
export const BGM_TITLE = TRACKS.menu.title;

const BASE_LEVEL = 0.44;
/** 过场时压到的比例 */
const DUCK_FACTOR = 0.12;
/** 起播淡入 */
const FADE_S = 1.1;
/** 换轨交叉淡化：两条曲线重叠 1.2s，听感上是一首"化"成另一首 */
const XFADE_S = 1.2;
const VOL_STEP = 0.18;

interface Slot {
  el: HTMLAudioElement | null;
  gain: GainNode | null;
  wired: boolean;
}

const slots: Record<TrackId, Slot> = {
  menu: { el: null, gain: null, wired: false },
  case1: { el: null, gain: null, wired: false },
};

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let analyser: AnalyserNode | null = null;
let buf: Uint8Array<ArrayBuffer> = new Uint8Array(new ArrayBuffer(0));
let playing = false;
let ducked = false;
let volume = 1;
let current: TrackId = 'menu';
const subs = new Set<() => void>();

function emit(): void {
  for (const fn of subs) fn();
}

/** 给某一轨搭上 Web Audio 链路（每个元素只能 createMediaElementSource 一次） */
function wire(id: TrackId): void {
  const s = slots[id];
  if (!ctx || !master || !s.el || s.wired) return;
  try {
    const node = ctx.createMediaElementSource(s.el);
    const g = ctx.createGain();
    g.gain.value = 0;
    node.connect(g);
    g.connect(master);
    s.gain = g;
    s.wired = true;
  } catch {
    // 元素已被别的上下文接管时到这里，退回原生音量播放
    s.wired = false;
    s.gain = null;
  }
}

function ensureSlot(id: TrackId): Slot {
  const s = slots[id];
  if (s.el) return s;
  const el = new Audio();
  el.src = TRACKS[id].src;
  el.loop = true;
  // 只拿元数据：整段预解码在移动端会吃掉可观内存，真正需要时再流式加载
  el.preload = 'metadata';
  el.volume = 1;
  el.setAttribute('playsinline', '');
  el.style.display = 'none';
  el.setAttribute('data-bgm', id);
  document.body.appendChild(el);
  s.el = el;
  wire(id);
  return s;
}

function buildGraph(): void {
  if (ctx) return;
  const Ctor = window.AudioContext;
  if (!Ctor) return;
  try {
    const c = new Ctor();
    const m = c.createGain();
    m.gain.value = 0;
    const an = c.createAnalyser();
    an.fftSize = 256;
    an.smoothingTimeConstant = 0.62;
    m.connect(an);
    an.connect(c.destination);
    ctx = c;
    master = m;
    analyser = an;
    wire('menu');
    wire('case1');
  } catch {
    ctx = null;
    master = null;
    analyser = null;
  }
}

function targetLevel(): number {
  if (!playing) return 0;
  return BASE_LEVEL * volume * (ducked ? DUCK_FACTOR : 1);
}

function rampMaster(value: number, sec = FADE_S): void {
  if (ctx && master) {
    const now = ctx.currentTime;
    master.gain.cancelScheduledValues(now);
    master.gain.setValueAtTime(master.gain.value, now);
    master.gain.linearRampToValueAtTime(value, now + sec);
    return;
  }
  // 没有 Web Audio 时退回原生音量（音质与淡入淡出都差一些，但能用）
  for (const id of Object.keys(slots) as TrackId[]) {
    const el = slots[id].el;
    if (el) el.volume = id === current ? Math.max(0, Math.min(1, value * 2.1)) : 0;
  }
}

function rampSlot(id: TrackId, value: number, sec = XFADE_S): void {
  const s = slots[id];
  if (ctx && s.gain) {
    const now = ctx.currentTime;
    s.gain.gain.cancelScheduledValues(now);
    s.gain.gain.setValueAtTime(s.gain.gain.value, now);
    s.gain.gain.linearRampToValueAtTime(value, now + sec);
    return;
  }
  if (s.el) s.el.volume = Math.max(0, Math.min(1, value));
}

export function preloadBgm(): void {
  ensureSlot(current).el?.load();
  // 首屏稳定后再预取副本题，避免第一次进副本时现解码
  window.setTimeout(() => {
    ensureSlot('case1').el?.load();
  }, 6000);
}

/**
 * 切换曲目。重复调用安全（同一轨直接返回）。
 * 暂停状态下只记账，等 armBgm / 播放时用新轨起播。
 */
export function setTrack(id: TrackId): void {
  if (current === id) return;
  const prevId = current;
  current = id;
  // 曲名跟着换：底栏要立刻反映
  emit();
  if (!playing) return;

  const next = ensureSlot(id);
  const prev = slots[prevId];

  if (next.el) {
    next.el.currentTime = 0;
    const p = next.el.play();
    if (p && typeof p.then === 'function') p.catch(() => undefined);
  }
  if (next.gain && ctx) {
    const now = ctx.currentTime;
    next.gain.gain.cancelScheduledValues(now);
    next.gain.gain.setValueAtTime(0, now);
  }
  rampSlot(id, 1, XFADE_S);
  rampSlot(prevId, 0, XFADE_S);

  // 淡出完成后停掉旧轨，别让两条曲子同时占用解码
  const oldEl = prev.el;
  if (oldEl) {
    window.setTimeout(() => {
      if (current !== prevId) oldEl.pause();
    }, Math.round(XFADE_S * 1000) + 140);
  }
}

export function bgmTitle(): string {
  return TRACKS[current].title;
}

export function currentTrack(): TrackId {
  return current;
}

/** 首次用户手势后调用。重复调用安全。 */
export function armBgm(): void {
  const s = ensureSlot(current);
  buildGraph();
  if (ctx && ctx.state === 'suspended') void ctx.resume();
  if (playing) return;
  if (!s.el) return;
  playing = true;
  const res = s.el.play();
  if (res && typeof res.then === 'function') {
    res.then(
      () => {
        rampSlot(current, 1, 0.4);
        rampMaster(targetLevel());
        emit();
      },
      () => {
        // 被自动播放策略拦住：静默回落到未播放，等下一次手势
        playing = false;
        emit();
      },
    );
    return;
  }
  rampSlot(current, 1, 0.4);
  rampMaster(targetLevel());
  emit();
}

export function isBgmPlaying(): boolean {
  return playing;
}

export function toggleBgm(): boolean {
  const s = ensureSlot(current);
  if (!playing) {
    // 音量为 0 时点播放要能听到：回到适中音量
    if (volume === 0) volume = 0.6;
    armBgm();
    return true;
  }
  playing = false;
  rampMaster(0, 0.45);
  emit();
  window.setTimeout(() => {
    if (!playing) s.el?.pause();
  }, 520);
  return false;
}

export function duckBgm(on: boolean): void {
  if (ducked === on) return;
  ducked = on;
  rampMaster(targetLevel(), on ? 0.55 : 0.9);
}

/** 待机黑屏时让音频静默（不停止推进），唤醒即恢复 */
export function sleepBgm(on: boolean): void {
  if (!ctx) {
    for (const id of Object.keys(slots) as TrackId[]) {
      const el = slots[id].el;
      if (el) el.muted = on;
    }
    return;
  }
  if (on) void ctx.suspend();
  else if (playing) void ctx.resume();
}

export function nudgeVolume(dir: number): number {
  volume = Math.max(0, Math.min(1, Math.round((volume + dir * VOL_STEP) * 100) / 100));
  if (volume === 0) {
    playing = false;
    rampMaster(0, 0.35);
    window.setTimeout(() => {
      if (!playing) slots[current].el?.pause();
    }, 420);
    emit();
    return volume;
  }
  if (!playing) {
    armBgm();
    return volume;
  }
  rampMaster(targetLevel(), 0.3);
  emit();
  return volume;
}

export function bgmVolume(): number {
  return volume;
}

/** 给主界面音乐环用的实时响度（0..1） */
export function bgmRms(): number {
  if (!analyser || !playing) return 0;
  if (buf.length !== analyser.fftSize) buf = new Uint8Array(new ArrayBuffer(analyser.fftSize));
  analyser.getByteTimeDomainData(buf);
  let sum = 0;
  for (let i = 0; i < buf.length; i += 1) {
    const v = (buf[i] - 128) / 128;
    sum += v * v;
  }
  return Math.min(1, Math.sqrt(sum / buf.length) * 3.4);
}

export function onBgmChange(fn: () => void): () => void {
  subs.add(fn);
  return () => subs.delete(fn);
}

/* ------------------------------------------------------------ 生命周期 */

// 移动端切到后台时 AudioContext 会被系统挂起，回到前台要主动恢复
if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') return;
    if (playing && ctx && ctx.state === 'suspended') void ctx.resume();
  });
}
