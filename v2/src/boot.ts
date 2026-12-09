/**
 * 开场画面（Boot / Splash）
 *
 * 玩家扫描二维码 / 点击链接进入浏览器后，加载完毕即自动播放游戏开头动画；
 * 视频播完（或无法解码时走兜底）淡入游戏封面；封面底部显示缓慢闪烁的
 * 「按任意键开始游戏....」字样；玩家按任意键后淡出，进入研究所主界面。
 *
 * 视频体量大，不走内联，放 public/video/ 作独立资源；封面图内联 data URI。
 * 对外：bootHtml() / bindBoot(el, { enter }) -> 解绑函数
 */

import coverUrl from './assets/intro-cover.jpg?inline';
import './boot.css';

export { coverUrl };

/** 视频根路径（相对当前文档；dev 下由 Vite 从 public 提供，发布下由 media 目录提供） */
const VIDEO_ROOT = './video/';
const VIDEO_FILE = 'intro-video.mp4';

/** 视频淡入 / 封面淡入 / 整层淡出的时长（ms） */
const VIDEO_FADE = 420;
const COVER_FADE = 900;
const LAYER_OUT = 520;

/** 视频无法解码时的兜底等待（ms）：不卡玩家，直接进入封面 */
const VIDEO_FALLBACK_MS = 6000;

export function bootHtml(): string {
  return `<div class="boot" data-boot-root>
  <video class="boot__video" data-boot-video playsinline webkit-playsinline muted preload="auto"
    src="${VIDEO_ROOT}${VIDEO_FILE}" aria-label="游戏开场动画"></video>
  <div class="boot__cover is-hidden" data-boot-cover>
    <img class="boot__cover-img" src="${coverUrl}" alt="游戏封面" draggable="false" />
    <p class="boot__hint" data-boot-hint>按任意键开始游戏....</p>
  </div>
  <div class="boot__fade" data-boot-fade aria-hidden="true"></div>
</div>`;
}

export interface BootHooks {
  /** 封面淡出完成、下层已就绪：把屏幕切到研究所主界面 */
  enter: () => void;
}

function need<T>(v: T | null, what: string): T {
  if (v === null) throw new Error(`boot: missing ${what}`);
  return v;
}

export function bindBoot(root: HTMLElement, hooks: BootHooks): () => void {
  const video = need(root.querySelector<HTMLVideoElement>('[data-boot-video]'), 'video');
  const cover = need(root.querySelector<HTMLElement>('[data-boot-cover]'), 'cover');
  const hint = need(root.querySelector<HTMLElement>('[data-boot-hint]'), 'hint');
  const fade = need(root.querySelector<HTMLElement>('[data-boot-fade]'), 'fade');

  const timers: number[] = [];
  const later = (fn: () => void, ms: number): void => {
    timers.push(window.setTimeout(fn, ms));
  };
  const clearTimers = (): void => {
    for (const t of timers.splice(0)) window.clearTimeout(t);
  };

  let disposed = false;
  let phase: 'video' | 'cover' | 'leaving' = 'video';
  let leavingTimerStarted = false;

  /* ------------------------------------------------------ 视频 → 封面 */
  const showCover = (): void => {
    if (disposed || phase !== 'video') return;
    phase = 'cover';
    video.classList.remove('is-on');
    try {
      video.pause();
      video.removeAttribute('src');
      video.load();
    } catch {
      /* 已卸载 */
    }
    // 封面淡入，随后文字开始闪烁提示
    cover.classList.remove('is-hidden');
    requestAnimationFrame(() => requestAnimationFrame(() => cover.classList.add('is-on')));
  };

  const startVideo = (): void => {
    if (disposed) return;
    video.muted = true;
    video.classList.add('is-on');
    const p = video.play();
    if (p) p.catch(() => {});
    // 兜底：即便 ended/error 都没触发，也确保能进入封面
    later(() => {
      if (phase === 'video') showCover();
    }, VIDEO_FALLBACK_MS);
  };

  const onEnded = (): void => showCover();
  const onError = (): void => showCover();
  video.addEventListener('ended', onEnded);
  video.addEventListener('error', onError);

  /* ------------------------------------------------------ 任意键进入 */
  const enter = (): void => {
    if (disposed || phase !== 'cover' || leavingTimerStarted) return;
    leavingTimerStarted = true;
    phase = 'leaving';
    clearTimers();
    cover.classList.add('is-leaving');
    root.classList.add('is-leaving');
    later(() => {
      hooks.enter();
    }, LAYER_OUT);
  };

  const onKey = (event: KeyboardEvent): void => {
    if (phase !== 'cover') return;
    // 忽略纯修饰键，避免 Shift/Ctrl 误触发
    if (event.key === 'Shift' || event.key === 'Control' || event.key === 'Alt' || event.key === 'Meta') return;
    event.preventDefault();
    enter();
  };
  const onPointer = (): void => {
    if (phase !== 'cover') return;
    enter();
  };

  root.addEventListener('click', onPointer);
  document.addEventListener('keydown', onKey, true);

  /* ------------------------------------------------------------ 启动 */
  // 先尝试播视频；若元数据迟迟不来也直接进入封面兜底
  startVideo();

  /* ------------------------------------------------------------ 解绑 */
  let unbound = false;
  return (): void => {
    if (unbound) return;
    unbound = true;
    disposed = true;
    clearTimers();
    video.removeEventListener('ended', onEnded);
    video.removeEventListener('error', onError);
    root.removeEventListener('click', onPointer);
    document.removeEventListener('keydown', onKey, true);
    try {
      video.pause();
      video.removeAttribute('src');
      video.load();
    } catch {
      /* 已卸载 */
    }
  };
}
