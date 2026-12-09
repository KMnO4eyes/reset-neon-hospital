/**
 * 结局过场（Ending Video）
 *
 * 玩家在真相室提交回答、被归类进某结局后：
 *   黑屏 → 屏幕缓缓浮现「结局一 · 欢迎回来」→ 自动播放对应结局动画
 *        → 播完淡出 → 自动回到游戏主界面（副本结束）。
 *
 * 结局视频体量大（30s/20s/33s，共 35MB），不走 Vite 内联，放在 public/video/
 * 作为独立资源，运行时以相对路径加载（本地 dev / 发布 media 目录均可）。
 * 对外：endingVideoHtml() / bindEndingVideo(el, { ending, done }) -> 解绑函数
 */

import './ending-video.css';

export type EndingId = 'yes' | 'unknown' | 'no';

/** 结局编号 + 片名 + 视频文件名（public/video/ 下） */
const ENDING_META: Record<EndingId, { no: string; title: string; file: string }> = {
  yes: { no: '一', title: '欢迎回来', file: 'ending-yes.mp4' },
  unknown: { no: '二', title: '明天见', file: 'ending-unknown.mp4' },
  no: { no: '三', title: '再见之前', file: 'ending-no.mp4' },
};

/** 视频根路径（相对当前文档；dev 下由 Vite 从 public 提供，发布下由 media 目录提供） */
const VIDEO_ROOT = './video/';

/** 黑屏 → 标题浮现 → 视频（ms） */
const TITLE_IN = 400;
const TITLE_HOLD = 2200;
const VIDEO_FADE = 600;
const LAYER_OUT = 700;

/** 视频无法解码时的兜底等待（ms） */
const VIDEO_FALLBACK_MS = 8000;

export function endingVideoHtml(ending: EndingId): string {
  const meta = ENDING_META[ending];
  return `<div class="ev" data-ev-root>
  <div class="ev__black" data-ev-black></div>
  <p class="ev__title" data-ev-title><span class="ev__no">结局${meta.no}</span><span class="ev__dot">·</span><span class="ev__name">${meta.title}</span></p>
  <video class="ev__video" data-ev-video playsinline webkit-playsinline muted preload="auto"
    src="${VIDEO_ROOT}${meta.file}" aria-label="结局动画"></video>
  <div class="ev__fade" aria-hidden="true"></div>
</div>`;
}

export interface EndingVideoHooks {
  /** 视频播完、整层淡出后回调：切回主界面并结算副本 */
  done: () => void;
}

function need<T>(v: T | null, what: string): T {
  if (v === null) throw new Error(`ending-video: missing ${what}`);
  return v;
}

export function bindEndingVideo(root: HTMLElement, hooks: EndingVideoHooks): () => void {
  const video = need(root.querySelector<HTMLVideoElement>('[data-ev-video]'), 'video');
  const title = need(root.querySelector<HTMLElement>('[data-ev-title]'), 'title');
  const black = need(root.querySelector<HTMLElement>('[data-ev-black]'), 'black');

  const timers: number[] = [];
  const later = (fn: () => void, ms: number): void => {
    timers.push(window.setTimeout(fn, ms));
  };
  const clearTimers = (): void => {
    for (const t of timers.splice(0)) window.clearTimeout(t);
  };

  let disposed = false;
  let leaving = false;
  let videoStarted = false;

  /* ------------------------------------------------------------ 视频 */
  const startVideo = (): void => {
    if (disposed || leaving) return;
    videoStarted = true;
    title.classList.add('is-dim');
    video.classList.add('is-on');
    video.muted = true;
    const p = video.play();
    if (p) p.catch(() => {});

    // 兜底：即便 ended/error 都没触发，也确保能收尾回主界面
    const d = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 10;
    later(() => {
      if (!leaving) finish();
    }, Math.ceil((d + 1.6) * 1000));
  };

  const finish = (): void => {
    if (leaving || disposed) return;
    leaving = true;
    clearTimers();
    root.classList.add('is-leaving');
    later(() => {
      hooks.done();
    }, LAYER_OUT);
  };

  const onEnded = (): void => finish();
  const onError = (): void => {
    // 视频解不出来也不卡住玩家，直接收尾
    finish();
  };
  video.addEventListener('ended', onEnded);
  video.addEventListener('error', onError);

  /* ------------------------------------------------------------ 启动 */
  // 黑屏已在 HTML 中默认可见；先浮现标题，再播视频
  title.classList.add('is-on');
  later(startVideo, TITLE_HOLD);

  /* ------------------------------------------------------------ 解绑 */
  let unbound = false;
  return (): void => {
    if (unbound) return;
    unbound = true;
    disposed = true;
    clearTimers();
    video.removeEventListener('ended', onEnded);
    video.removeEventListener('error', onError);
    try {
      video.pause();
      video.removeAttribute('src');
      video.load();
    } catch {
      /* 已卸载 */
    }
  };
}
