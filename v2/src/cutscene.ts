/**
 * 副本载入过场
 *
 * 黑屏 → 打字机「副本“再见之前”载入中......」→「载入成功」→ 淡入监控录像
 *      → 播完淡出到黑屏 → 下层大地图已就绪 → 整层淡出
 *
 * 纯 DOM + <video>，无 canvas。视频为内联 data URI（单文件可扫码即玩）。
 * 对外：cutsceneHtml() / bindCutscene(el, { reveal }) -> 解绑函数
 */

import './cutscene.css';

/** 视频根路径（相对当前文档；dev 下由 Vite 从 public 提供，发布下由 media 目录提供） */
const VIDEO_ROOT = './video/';
export const cutsceneUrl = `${VIDEO_ROOT}cutscene.mp4`;

const LINE_1 = '副本“再见之前”载入中';
const DOTS = '......';
const LINE_2 = '载入成功';

/** 逐字速度（ms）：普通字符快，省略号稍慢，做出“正在连接”的节奏 */
const CHAR_MS = 46;
const DOT_MS = 92;
const LINE_GAP = 440;
const BEFORE_VIDEO = 620;

/** 转场（ms） */
const VIDEO_IN = 380;
const VIDEO_OUT = 430;
const BLACK_HOLD = 240;
const LAYER_OUT = 540;

export function cutsceneHtml(): string {
  return `<div class="cs" data-cs-root>
  <video class="cs__video" data-cs-video playsinline webkit-playsinline muted preload="auto"
    src="${cutsceneUrl}" aria-label="第七码头医院监控录像"></video>
  <div class="cs__term" data-cs-term>
    <p class="cs__line"><span data-cs-text1></span><span class="cs__dots" data-cs-dots></span><i class="cs__caret" data-cs-caret></i></p>
    <p class="cs__line cs__line--2"><span data-cs-text2></span></p>
  </div>
  <p class="cs__skip is-hidden" data-cs-skip>点击任意处 / 按任意键 跳过</p>
  <div class="cs__vig" aria-hidden="true"></div>
</div>`;
}

export interface CutsceneHooks {
  /** 下层已渲染好、可以露出：把屏幕切到 game */
  reveal: () => void;
  /** 播完后立即回调（用于存档 introSeen 等） */
  onFinish?: () => void;
  /** 视频真正开始播放（此时才有原声，适合压低 BGM） */
  onVideoStart?: () => void;
}

function need<T>(v: T | null, what: string): T {
  if (v === null) throw new Error(`cutscene: missing ${what}`);
  return v;
}

export function bindCutscene(root: HTMLElement, hooks: CutsceneHooks): () => void {
  const video = need(root.querySelector<HTMLVideoElement>('[data-cs-video]'), 'video');
  const text1 = need(root.querySelector<HTMLElement>('[data-cs-text1]'), 'text1');
  const dots = need(root.querySelector<HTMLElement>('[data-cs-dots]'), 'dots');
  const text2 = need(root.querySelector<HTMLElement>('[data-cs-text2]'), 'text2');
  const caret = need(root.querySelector<HTMLElement>('[data-cs-caret]'), 'caret');
  const term = need(root.querySelector<HTMLElement>('[data-cs-term]'), 'term');
  const skipHint = need(root.querySelector<HTMLElement>('[data-cs-skip]'), 'skip hint');

  const timers: number[] = [];
  const later = (fn: () => void, ms: number): void => {
    timers.push(window.setTimeout(fn, ms));
  };

  let disposed = false;
  let leaving = false;
  let videoStarted = false;

  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ---------------------------------------------------------- 打字机 */
  const clearTimers = (): void => {
    for (const t of timers.splice(0)) window.clearTimeout(t);
  };

  const typeWriter = (el: HTMLElement, text: string, perChar: number, done: () => void): void => {
    if (reduce) {
      el.textContent = text;
      done();
      return;
    }
    let i = 0;
    const tick = (): void => {
      if (disposed) return;
      i += 1;
      el.textContent = text.slice(0, i);
      if (i >= text.length) {
        done();
        return;
      }
      later(tick, perChar);
    };
    later(tick, perChar);
  };

  const typeDots = (done: () => void): void => {
    if (reduce) {
      dots.textContent = DOTS;
      done();
      return;
    }
    let i = 0;
    const tick = (): void => {
      if (disposed) return;
      i += 1;
      dots.textContent = DOTS.slice(0, i);
      if (i >= DOTS.length) {
        done();
        return;
      }
      later(tick, DOT_MS);
    };
    later(tick, DOT_MS);
  };

  /* ------------------------------------------------------------ 视频 */
  const startVideo = (): void => {
    if (disposed || leaving) return;
    videoStarted = true;
    // 终端文字先淡出，视频才是干净的画面
    term.classList.add('is-dim');
    caret.classList.add('is-hidden');
    skipHint.classList.remove('is-hidden');
    video.classList.add('is-on');
    hooks.onVideoStart?.();

    const armFallbackNow = (): void => {
      const d = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 10;
      later(() => {
        if (!settled) finish();
      }, Math.ceil((d + 1.6) * 1000));
    };

    video.muted = true;
    void video.play().catch(() => {});
    armFallbackNow();
  };

  let settled = false;
  const settle = (): void => {
    if (settled || disposed) return;
    settled = true;
    clearTimers();
    video.classList.remove('is-on');
    skipHint.classList.add('is-hidden');
    term.classList.add('is-dim');

    // 视频淡出 → 黑屏停一拍 → 整层淡出（此时下层大地图已渲染）
    later(() => {
      hooks.onFinish?.();
      root.classList.add('is-leaving');
      hooks.reveal();
      later(() => {
        root.classList.remove('is-leaving');
        hooks.reveal();
      }, LAYER_OUT + 40);
    }, VIDEO_OUT + BLACK_HOLD);
  };

  const finish = (): void => {
    if (leaving || disposed) return;
    leaving = true;
    settle();
  };

  const onEnded = (): void => finish();
  const onError = (): void => {
    // 视频解不出来也不要卡住玩家，直接走完过场
    finish();
  };

  video.addEventListener('ended', onEnded);
  video.addEventListener('error', onError);

  /* -------------------------------------------------------- 跳过交互 */
  const onSkip = (): void => {
    if (videoStarted) finish();
  };
  root.addEventListener('click', onSkip);
  const onKey = (event: KeyboardEvent): void => {
    if (event.key === 'Escape' || event.key === 'Enter' || event.key === ' ' || event.key.length === 1) {
      if (videoStarted) finish();
    }
  };
  document.addEventListener('keydown', onKey, true);

  /* ------------------------------------------------------------ 启动 */
  const boot = (): void => {
    if (disposed) return;
    typeWriter(text1, LINE_1, CHAR_MS, () => {
      typeDots(() => {
        later(() => {
          typeWriter(text2, LINE_2, CHAR_MS * 1.5, () => {
            later(startVideo, BEFORE_VIDEO);
          });
        }, LINE_GAP);
      });
    });
  };

  // 不等视频元数据：内联 data URI 在低端机上解码可能要几百毫秒，
  // 打字机有 2.5 秒缓冲，先跑文字，视频准备好再播。
  boot();

  /* ------------------------------------------------------------ 解绑 */
  let unbound = false;
  return (): void => {
    if (unbound) return;
    unbound = true;
    disposed = true;
    clearTimers();
    video.removeEventListener('ended', onEnded);
    video.removeEventListener('error', onError);
    root.removeEventListener('click', onSkip);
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
