/**
 * 研究所主界面 · 真分层版
 *
 * 图层顺序（从后到前）：
 *   背景(空场景) → 光带/网格 → 卡片 → 导航/顶栏 → 角色 → 前景暗角 → 底栏 → 角色档案卡
 * 角色与背景是两张独立素材，因此可以各自位移、虚化、被底栏裁切。
 * 底栏 z-index 高于角色，角色的胯部及其以下自然被压在栏后。
 *
 * 纯 DOM + CSS，无 canvas / WebGL。
 * 对外：instituteHtml() / bindInstitute(el) -> 解绑函数
 */

import { CHARACTER_ART } from './soup/character-art';
import bgUrl from './assets/institute/bg.webp';
import card1Url from './assets/institute/card1.webp';
import card2Url from './assets/institute/card2.webp';
import card3Url from './assets/institute/card3.webp';
import ringUrl from './assets/institute/music-ring.webp';
import './institute.css';
import { createCase, game, notify } from './soup/model';
import { BGM_TITLE, armBgm, bgmRms, bgmTitle, bgmVolume, isBgmPlaying, nudgeVolume, sleepBgm, toggleBgm } from './bgm';
import { ENDINGS, TALE } from './soup/content';

const heroUrl = CHARACTER_ART.admin.portrait;
const STAGE_W = 1671;
const STAGE_H = 941;
const TOTAL_ENDINGS = Object.keys(ENDINGS).length;

interface CardDef {
  id: string;
  art: string;
  alt: string;
  locked: boolean;
}

const CARDS: CardDef[] = [
  { id: 'card1', art: card1Url, alt: '再见之前 · 开始或继续调查', locked: false },
  { id: 'card2', art: card2Url, alt: '红皇后：封城协议 · 敬请期待', locked: true },
  { id: 'card3', art: card3Url, alt: '第七次回应 · 敬请期待', locked: true },
];

/* ------------------------------------------------------------------ HTML */

interface Dossier {
  name: string;
  status: string;
  volume: string;
  endings: string;
  clues: string;
}

function readDossier(): Dossier {
  const c = game.save.case;
  const solved = c?.truth.solved ?? false;
  return {
    name: '管理员 N-0',
    status: c ? (solved ? '已归档 · 本卷结束' : '在册 · 调查中') : '待入职 · 无进行中的副本',
    volume: `《${TALE.title}》`,
    endings: `${game.save.meta.endings.length} / ${TOTAL_ENDINGS}`,
    clues: c ? `${c.clues.length} 条已确认` : '0 条已确认',
  };
}

function cardHtml(def: CardDef, index: number): string {
  const n = index + 1;
  const resume = def.id === 'card1' && game.save.case ? '<span class="inst-badge" aria-hidden="true"></span>' : '';
  return `<button class="inst-card inst-card--${n}${def.locked ? ' is-locked' : ''}" type="button"
      aria-label="${def.alt}" data-inst-act="${def.id}">
      <img src="${def.art}" alt="" draggable="false" />
      ${resume}
      <span class="inst-card__soon" aria-hidden="true">敬请期待</span>
    </button>`;
}

export function instituteHtml(): string {
  const d = readDossier();
  const cards = CARDS.map(cardHtml).join('');
  return `<div class="inst-root" data-inst-root>
  <div class="inst-stage" data-inst-stage style="--inst-bg-img:url(&quot;${bgUrl}&quot;);--inst-hero-img:url(&quot;${heroUrl}&quot;)">
    <div class="inst-bg" data-inst-bg></div>
    <div class="inst-bg-tint"></div>
    <div class="inst-bg-grid"></div>
    <div class="inst-bg-rays"></div>
    <div class="inst-bg-band"></div>
    <div class="inst-bg-ticks"></div>

    <section class="inst-cards" aria-label="副本列表">${cards}</section>

    <header class="inst-brand" data-inst-parallax="14">
      <h1>研究所</h1>
      <p>RESEARCH INSTITUTE</p>
      <small>ARCHIVE / N-0</small>
    </header>

    <div class="inst-topbar" data-inst-parallax="10">
      <span class="inst-tag">RESEARCH INSTITUTE</span>
      <button class="inst-iconbtn" type="button" aria-label="档案夹 · 敬请期待" data-inst-act="folder"></button>
      <button class="inst-iconbtn" type="button" aria-label="设置" data-inst-act="settings"></button>
      <button class="inst-iconbtn" type="button" aria-label="待机" data-inst-act="power"></button>
    </div>

    <nav class="inst-rail" aria-label="主导航">
      <button class="inst-rail__item is-on" type="button" data-inst-act="nav-entry">
        <span class="inst-rail__bar"></span><span class="inst-rail__no">01</span><span class="inst-rail__lab">副本入口</span>
      </button>
      <button class="inst-rail__item" type="button" data-inst-act="nav-archive">
        <span class="inst-rail__bar"></span><span class="inst-rail__no">02</span><span class="inst-rail__lab">副本档案</span>
      </button>
      <button class="inst-rail__item" type="button" data-inst-act="nav-settings">
        <span class="inst-rail__bar"></span><span class="inst-rail__no">03</span><span class="inst-rail__lab">设置</span>
      </button>
    </nav>

    <div class="inst-dust" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i><i></i></div>

    <div class="inst-hero" data-inst-hero>
      <span class="inst-hero__floor" aria-hidden="true"></span>
      <img src="${heroUrl}" alt="管理员 N-0 立绘" draggable="false" />
      <span class="inst-hero__rim" aria-hidden="true"></span>
      <button class="inst-hero__hit" type="button" aria-label="查看管理员档案" data-inst-act="hero"></button>
    </div>

    <div class="inst-spot" aria-hidden="true"></div>

    <aside class="inst-sheet" data-inst-sheet aria-hidden="true">
      <header class="inst-sheet__head">
        <span class="inst-sheet__avatar" aria-hidden="true"></span>
        <div>
          <span class="inst-sheet__kick">DOSSIER · ADMINISTRATOR</span>
          <h2>${d.name}</h2>
          <p class="inst-sheet__role">人类存续局 · 外勤调查员</p>
        </div>
      </header>
      <div class="inst-sheet__body">
        <dl>
          <dt>STATUS</dt><dd>${d.status}</dd>
          <dt>VOLUME</dt><dd>${d.volume}</dd>
          <dt>ENDINGS</dt><dd>${d.endings} 已归档</dd>
          <dt>CLUES</dt><dd>${d.clues}</dd>
        </dl>
        <button class="inst-sheet__close" type="button" data-inst-act="hero-close">CLOSE / ESC</button>
      </div>
    </aside>

    <footer class="inst-dock">
      <div class="inst-music">
        <div class="inst-ring">
          <span class="inst-ring__halo"></span>
          <span class="inst-ring__arc"></span>
          <img src="${ringUrl}" alt="" aria-hidden="true" />
        </div>
        <div class="inst-track">
          <span class="inst-track__now">NOW PLAYING · 0${1}</span>
          <span class="inst-track__name" data-inst-track>${BGM_TITLE}</span>
          <div class="inst-ctrl">
            <button type="button" aria-label="上一首" data-inst-act="music-prev">◀◀</button>
            <button type="button" aria-label="播放或暂停" data-inst-act="music-toggle" data-inst-play>▶</button>
            <button type="button" aria-label="下一首" data-inst-act="music-next">▶▶</button>
          </div>
        </div>
      </div>
      <div class="inst-code">
        <b>U-00 / SECTOR 07</b>
        <span>HUMAN CONTINUITY BUREAU · ARCHIVE TERMINAL</span>
      </div>
      <div class="inst-corner" aria-hidden="true">
        <span class="inst-corner__grid">${'<i></i>'.repeat(12)}</span>
        <span class="inst-corner__dot"></span>
      </div>
    </footer>

    <div class="inst-fg" aria-hidden="true"></div>
    <div class="inst-toast" role="status" aria-live="polite" data-inst-toast>敬请期待</div>
    <div class="inst-standby" data-inst-standby><span>待机中 · 按任意键或点击唤醒</span></div>
  </div>
</div>`;
}

/* --------------------------------------------------------------- 绑定 */

const PREFS_REDUCED = '(prefers-reduced-motion: reduce)';

function need<T>(value: T | null, what: string): T {
  if (value === null) throw new Error(`institute: missing ${what}`);
  return value;
}

export function bindInstitute(root: HTMLElement): () => void {
  const stage = need(root.querySelector<HTMLElement>('[data-inst-stage]'), 'stage');
  const bg = need(root.querySelector<HTMLElement>('[data-inst-bg]'), 'background');
  const hero = need(root.querySelector<HTMLElement>('[data-inst-hero]'), 'hero');
  const sheet = need(root.querySelector<HTMLElement>('[data-inst-sheet]'), 'dossier');
  const toast = need(root.querySelector<HTMLElement>('[data-inst-toast]'), 'toast');
  const track = need(root.querySelector<HTMLElement>('[data-inst-track]'), 'track name');
  const playBtn = need(root.querySelector<HTMLElement>('[data-inst-play]'), 'play button');
  const standby = need(root.querySelector<HTMLElement>('[data-inst-standby]'), 'standby');

  // 扫光层的遮罩直接用卡片图片本身：高光因此严格贴合斜切轮廓，
  // 不会在卡片透明区域露出矩形白块。写进 style 而不是 HTML，避免体积翻倍。
  root.querySelectorAll<HTMLImageElement>('.inst-card > img').forEach((img) => {
    img.parentElement?.style.setProperty('--inst-art', `url("${img.src}")`);
  });

  const reduceQuery = window.matchMedia(PREFS_REDUCED);
  let reduced = reduceQuery.matches;
  const disposers: (() => void)[] = [];
  let rafId = 0;
  let toastTimer = 0;
  let standbyTimer = 0;
  let disposed = false;

  const listen = <E extends Event>(
    target: EventTarget,
    type: string,
    handler: (event: E) => void,
    options?: AddEventListenerOptions,
  ): void => {
    const listener: EventListener = (event) => handler(event as E);
    target.addEventListener(type, listener, options);
    disposers.push(() => target.removeEventListener(type, listener, options));
  };

  /* ------------------------------------------------------------ 缩放 */
  const fit = (): void => {
    const w = window.innerWidth || 1;
    const h = window.innerHeight || 1;
    const scale = Math.min(w / STAGE_W, h / STAGE_H);
    stage.style.transform = `scale(${scale})`;
    stage.style.left = `${Math.round((w - STAGE_W * scale) / 2)}px`;
    stage.style.top = `${Math.round((h - STAGE_H * scale) / 2)}px`;
  };
  fit();
  listen(window, 'resize', fit);
  listen(window, 'orientationchange', fit);
  const viewport = window.visualViewport;
  if (viewport) listen(viewport, 'resize', fit);

  /* ------------------------------------------------ 景深视差（分层） */
  const parallaxNodes = Array.from(root.querySelectorAll<HTMLElement>('[data-inst-parallax]'));
  const resetParallax = (): void => {
    bg.style.transform = '';
    hero.style.setProperty('--inst-hero-x', '0px');
    for (const node of parallaxNodes) node.style.transform = '';
  };
  const onPointerMove = (event: PointerEvent): void => {
    if (reduced || disposed) return;
    if (document.body.classList.contains('inst-char-open')) return;
    const rect = stage.getBoundingClientRect();
    if (rect.width <= 0) return;
    const nx = (event.clientX - rect.left) / rect.width - 0.5;
    const ny = (event.clientY - rect.top) / rect.height - 0.5;
    bg.style.transform = `scale(1.03) translate(${(-nx * 8).toFixed(2)}px, ${(-ny * 6).toFixed(2)}px)`;
    hero.style.setProperty('--inst-hero-x', `${(nx * 9).toFixed(2)}px`);
    hero.style.setProperty('--inst-hero-y', `${(ny * 5).toFixed(2)}px`);
    for (const node of parallaxNodes) {
      const depth = Number(node.dataset.instParallax ?? '8');
      node.style.transform = `translate(${(-nx * depth).toFixed(2)}px, ${(-ny * depth * 0.6).toFixed(2)}px)`;
    }
  };
  listen(root, 'pointermove', onPointerMove);
  listen(root, 'pointerleave', resetParallax);

  /* ------------------------------------------------------------ 提示 */
  const showToast = (text: string): void => {
    toast.textContent = text;
    toast.classList.add('is-on');
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => {
      toast.classList.remove('is-on');
      toastTimer = 0;
    }, 2000);
  };

  /* -------------------------------------------------------- 角色档案 */
  const setCharOpen = (open: boolean): void => {
    document.body.classList.toggle('inst-char-open', open);
    stage.classList.toggle('is-char', open);
    sheet.setAttribute('aria-hidden', open ? 'false' : 'true');
    if (open) resetParallax();
  };
  listen(stage, 'click', (event: Event) => {
    const target = event.target;
    if (!(target instanceof Element)) return;
    if (stage.classList.contains('is-char') && !target.closest('[data-inst-act="hero"]') && !target.closest('.inst-sheet')) {
      // 点空白处收起档案
      if (!target.closest('[data-inst-act]')) setCharOpen(false);
    }
  });

  /* ------------------------------------------------------------ 路由 */
  const enterCase = (): void => {
    // 防御：任何面板/档案卡都先收起，避免叠加到过场上
    if (game.panel !== 'none') game.panel = 'none';
    setCharOpen(false);
    if (!game.save.case) game.save.case = createCase();
    if (game.save.case.introSeen) {
      game.screen = game.save.case.truth.ending ? 'ending' : 'game';
      notify();
      return;
    }
    // 音频交给过场：卸载时做 0.55s 淡出，不硬切
    game.screen = 'cutscene';
    notify();
  };

  const openSettings = (): void => {
    game.panel = 'settings';
    notify();
  };

  /* -------------------------------------------------------- 待机黑屏 */
  const wake = (): void => {
    if (!standby.classList.contains('is-on')) return;
    standby.classList.remove('is-on');
    window.clearTimeout(standbyTimer);
    document.removeEventListener('keydown', wake, true);
    document.removeEventListener('pointerdown', wake, true);
    sleepBgm(false);
    syncPlay();
  };
  const enterStandby = (): void => {
    standby.classList.add('is-on');
    sleepBgm(true);
    standby.classList.add('show-hint');
    window.clearTimeout(standbyTimer);
    standbyTimer = window.setTimeout(() => standby.classList.remove('show-hint'), 2400);
    document.addEventListener('keydown', wake, true);
    document.addEventListener('pointerdown', wake, true);
  };
  disposers.push(() => {
    window.clearTimeout(standbyTimer);
    document.removeEventListener('keydown', wake, true);
    document.removeEventListener('pointerdown', wake, true);
  });

  /* -------------------------------------------------------- 音乐状态 */
  const syncPlay = (): void => {
    const on = isBgmPlaying();
    playBtn.textContent = on ? '▮▮' : '▶';
    playBtn.setAttribute('aria-label', on ? '暂停背景音乐' : '播放背景音乐');
    track.textContent = bgmVolume() === 0 ? '已静音' : bgmTitle();
  };
  syncPlay();

  const startAudio = (): void => {
    if (disposed) return;
    armBgm();
    syncPlay();
    if (!reduced) {
      const tick = (): void => {
        if (disposed) return;
        stage.style.setProperty('--inst-rms', bgmRms().toFixed(3));
        rafId = window.requestAnimationFrame(tick);
      };
      rafId = window.requestAnimationFrame(tick);
    }
  };
  listen(document, 'pointerdown', startAudio, { once: true });
  listen(document, 'keydown', startAudio, { once: true });

  disposers.push(() => {
    if (rafId) window.cancelAnimationFrame(rafId);
    rafId = 0;
    stage.style.removeProperty('--inst-rms');
    document.body.classList.remove('inst-char-open');
  });

  /* -------------------------------------------------------- 点击分发 */
  const onActivate = (act: string): void => {
    switch (act) {
      case 'card1':
        enterCase();
        return;
      case 'card2':
      case 'card3': {
        const card = root.querySelector<HTMLElement>(`[data-inst-act="${act}"]`);
        if (card) {
          card.classList.add('is-soon');
          window.setTimeout(() => card.classList.remove('is-soon'), 2000);
        }
        return;
      }
      case 'nav-entry':
        return;
      case 'nav-archive':
      case 'folder':
        showToast('副本档案 · 敬请期待');
        return;
      case 'nav-settings':
      case 'settings':
        openSettings();
        return;
      case 'power':
        enterStandby();
        return;
      case 'hero':
        setCharOpen(!stage.classList.contains('is-char'));
        return;
      case 'hero-close':
        setCharOpen(false);
        return;
      case 'music-prev': {
        // 曲库只有一首，两个箭头改为音量微调（图标与参考图保持一致）
        const v = nudgeVolume(-1);
        syncPlay();
        showToast(v === 0 ? '背景音乐 · 已静音' : `背景音乐音量 ${Math.round(v * 100)}%`);
        return;
      }
      case 'music-next': {
        const v = nudgeVolume(1);
        syncPlay();
        showToast(v === 0 ? '背景音乐 · 已静音' : `背景音乐音量 ${Math.round(v * 100)}%`);
        return;
      }
      case 'music-toggle':
        toggleBgm();
        syncPlay();
        return;
      default:
    }
  };

  const onClick = (event: Event): void => {
    if (!(event.target instanceof Element)) return;
    const hit = event.target.closest<HTMLElement>('[data-inst-act]');
    if (!hit) return;
    const act = hit.dataset.instAct;
    if (!act) return;
    event.preventDefault();
    onActivate(act);
  };
  listen(root, 'click', onClick);

  const onKeyDown = (event: KeyboardEvent): void => {
    const t = event.target;
    if (t instanceof HTMLInputElement || t instanceof HTMLTextAreaElement) return;
    if (event.key === 'Escape' && stage.classList.contains('is-char') && game.panel === 'none') {
      setCharOpen(false);
      event.preventDefault();
      return;
    }
    if (event.key !== 'Enter' && event.key !== ' ' && event.key !== 'Spacebar') return;
    if (!(t instanceof Element)) return;
    const hit = t.closest<HTMLElement>('[data-inst-act]');
    if (!hit) return;
    const act = hit.dataset.instAct;
    if (!act) return;
    event.preventDefault();
    onActivate(act);
  };
  listen(root, 'keydown', onKeyDown);

  const onReduceChange = (): void => {
    reduced = reduceQuery.matches;
    if (reduced) {
      resetParallax();
      stage.style.setProperty('--inst-rms', '0');
    }
  };
  reduceQuery.addEventListener('change', onReduceChange);
  disposers.push(() => reduceQuery.removeEventListener('change', onReduceChange));

  /* ------------------------------------------------------------ 解绑 */
  let unbound = false;
  return (): void => {
    if (unbound) return;
    unbound = true;
    disposed = true;
    window.clearTimeout(toastTimer);
    for (const dispose of disposers.splice(0)) {
      try {
        dispose();
      } catch {
        /* 单个清理失败不影响其余 */
      }
    }
  };
}
