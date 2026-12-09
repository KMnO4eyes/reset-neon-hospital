import coverBg from '../assets/soup/bg-hospital.webp';
import { chat, hasAiConnectionSettings } from './ai';
import { LOCKED_LOCATION_MESSAGE } from './case-flow';
import {
  BUSTS,
  ENDINGS,
  INDOORS,
  PROP_BY_ID,
  STREET_NODE_BY_ID,
  TALE,
  TRUTH_SLOTS,
  TRUTH_START,
  bagItems,
  confirmedTotal,
  truthRoomUnlocked,
} from './content';
import { DialogController } from './dialog';
import { mountInterrogation, type DialogueData } from '../interrogation';
import { btn, clear, h, qs } from './dom';
import {
  respondToEnding,
  inspectEvidence,
  submitTruth,
  visitCrossing,
  type EvidenceOutcome,
} from './judge';
import {
  CASE_OPENING_LINES,
  SAVE_KEY,
  createCase,
  coreConfirmedCount,
  game,
  getCase,
  isLayeredIndoorArea,
  notify,
  saveGame,
  saveSettings,
  setToast,
  subscribe,
  type NpcId,
  type Panel,
} from './model';
import { World } from './world';
import { bindInstitute, instituteHtml } from '../institute';
import { armBgm, duckBgm, preloadBgm, setTrack } from '../bgm';
import { bindCutscene, cutsceneHtml, cutsceneUrl } from '../cutscene';
import { bindBoot, bootHtml } from '../boot';
import { bindEndingVideo, endingVideoHtml } from '../ending-video';
import { createMapUI, type MapUIState } from '../map-ui';
import { createExitDialog } from '../exit-confirm';
import { mount as mountInventory, type InventoryData, type InventoryHandle } from '../clue-inventory';
import './ui.css';
import './fade.css';

const ALL_ENDINGS = [ENDINGS.yes, ENDINGS.no, ENDINGS.unknown];

let world: World | null = null;
const dialog = new DialogController();

let canvas: HTMLCanvasElement;
let mini: HTMLCanvasElement;
let miniWrap: HTMLElement;
let mapGrip: HTMLElement;
let coverLayer: HTMLElement;
let introLayer: HTMLElement;
let bootLayer: HTMLElement;
let worldLayer: HTMLElement;
let panelLayer: HTMLElement;
let modalLayer: HTMLElement;
let endingLayer: HTMLElement;
let cutsceneLayer: HTMLElement;
/** 过场的解绑函数；换屏时必须先解绑再清空，否则视频与定时器会继续跑 */
let cutsceneUnbind: (() => void) | null = null;
/** 研究所主界面（挂在 coverLayer 上）；解绑函数在离屏时停音频与 rAF */
let coverUnbind: (() => void) | null = null;
/** 开场画面（挂在 bootLayer 上）；解绑函数在离屏时停视频与定时器 */
let bootUnbind: (() => void) | null = null;
/** 结局过场（挂在 endingLayer 上）；解绑函数在离屏时停视频与定时器 */
let endingUnbind: (() => void) | null = null;
let promptEl: HTMLElement;
let toastEl: HTMLElement;
let hudLoc: HTMLElement;
let hudNav: HTMLElement;
let leaveBtn: HTMLButtonElement;
let hospitalMapExpanded = false;
let screenFade: HTMLElement;
/** 地图 UI（dma-ui 版式）：buildShell 时挂到 worldLayer，之后只 update，不重建。 */
let mapUI: ReturnType<typeof createMapUI> | null = null;
/** 全局退出副本确认框：initUI 时挂到 body，任意界面共用同一实例，不随 renderAll 重建。 */
let exitDialog: ReturnType<typeof createExitDialog> | null = null;
/** 询问记录册（dma-ui 版式）：替换推理板三列看板，只在 board 面板打开期间挂载。 */
let interrogationView: ReturnType<typeof mountInterrogation> | null = null;
let shownInterviewCount = 0;
/** 线索背包（dma-ui 版式）：替换旧三 tab 背包，只在 clues 面板打开期间挂载。 */
let clueView: InventoryHandle | null = null;

/**
 * 全局「退出副本」确认框：与「回到主界面」按钮（buildHub 脚注 / renderEnding）保持一致，
 * 仅切回中枢主界面，不重置副本进度、不清存档。onOpen/onDismiss 沿用现有 game.modalOpen 暂停标志。
 */
function createGlobalExitConfirmation(): ReturnType<typeof createExitDialog> {
  let previousModalOpen = false;
  return createExitDialog({
    onOpen() {
      previousModalOpen = game.modalOpen;
      game.modalOpen = true;
      notify();
    },
    onDismiss() {
      game.modalOpen = previousModalOpen;
      notify();
    },
    onConfirm() {
      game.screen = 'cover';
      game.panel = 'none';
      notify();
    },
  });
}

let fadeTimer = 0;

/** 黑屏淡出 → 在全黑时切换场景 → 淡入。 */
function fadeTransition(apply: () => void): void {
  if (!screenFade) { apply(); return; }
  window.clearTimeout(fadeTimer);
  screenFade.classList.add('is-on');
  fadeTimer = window.setTimeout(() => {
    apply();
    requestAnimationFrame(() => requestAnimationFrame(() => screenFade.classList.remove('is-on')));
  }, 230);
}

export function initUI(app: HTMLElement): void {
  app.innerHTML = '';
  buildShell(app);
  // 退出确认框挂载到 document.body，须在 body 已存在时创建一次；UI 不卸载，无需主动 destroy。
  if (!exitDialog) exitDialog = createGlobalExitConfirmation();
  bindGlobal();
  subscribe(renderAll);
  renderAll();

  // BGM 是贯穿全局的：提前解码，首次任意手势即开始播放
  preloadBgm();
  const primeBgm = (): void => {
    armBgm();
  };
  document.addEventListener('pointerdown', primeBgm, { once: true, passive: true });
  document.addEventListener('touchstart', primeBgm, { once: true, passive: true });
  document.addEventListener('keydown', primeBgm, { once: true });
}

function buildShell(app: HTMLElement): void {
  bootLayer = h('section', 'layer boot is-hidden');
  coverLayer = h('section', 'layer cover');
  introLayer = h('section', 'layer intro is-hidden');
  endingLayer = h('section', 'layer ending is-hidden');
  panelLayer = h('section', 'layer panel-layer is-hidden');
  modalLayer = h('section', 'layer modal-layer is-hidden');

  cutsceneLayer = h('section', 'layer cutscene is-hidden');

  worldLayer = h('section', 'layer world is-hidden');
  canvas = h('canvas', 'world__canvas');
  canvas.setAttribute('aria-label', '黄昏城区场景');
  const vignette = h('div', 'world__vignette');
  const grain = h('div', 'world__grain');

  const hud = h('header', 'hud');
  hudLoc = h('div', 'hud__loc');
  hudNav = h('nav', 'hud__nav');
  hud.append(hudLoc, hudNav);

  miniWrap = h('aside', 'minimap');
  const miniHead = h('header', 'minimap__head');
  // 标题双层：中文主标题 + 英文小字，对齐 dma-ui 的 .dma-title 结构
  const miniTitleWrap = h('div', 'minimap__titlewrap');
  miniTitleWrap.append(
    h('strong', 'minimap__title', '节点图'),
    h('small', 'minimap__title-en', 'NODE MAP'),
  );
  miniHead.append(miniTitleWrap);
  const collapseBtn = h('button', 'iconbtn minimap__collapse');
  collapseBtn.type = 'button';
  collapseBtn.setAttribute('aria-label', '折叠地图');
  collapseBtn.append(h('span', undefined, '—'));
  collapseBtn.addEventListener('click', () => toggleMap());
  miniHead.append(collapseBtn);
  const miniBody = h('div', 'minimap__body');
  mini = h('canvas', 'minimap__canvas');
  miniBody.append(mini);
  miniWrap.append(miniHead, miniBody);
  mapGrip = h('div', 'minimap__grip');
  mapGrip.setAttribute('aria-hidden', 'true');

  promptEl = h('div', 'prompt');
  toastEl = h('div', 'toast');
  toastEl.setAttribute('role', 'status');

  const keyhint = h('div', 'keyhint');
  setKeyhint(keyhint, 'WASD 移动 · Shift 疾跑 · 拖动旋转 · 滚轮缩放 · E 互动 · B 推理板');
  const mobile = h('div', 'mobile');
  const joystick = h('div', 'joystick');
  const knob = h('div', 'joystick__knob');
  joystick.append(knob);
  const actBtn = h('button', 'actbtn', '互动');
  actBtn.type = 'button';
  actBtn.addEventListener('click', () => world?.interact());
  const boardBtn = h('button', 'mobile__board', '推理板');
  boardBtn.type = 'button';
  boardBtn.addEventListener('click', () => openPanel('board'));
  const zoom = h('div', 'mobile__zoom');
  const zoomOut = btn('−', 'mobile__zoom-button', () => world?.changeZoom(1 / 1.2));
  zoomOut.setAttribute('aria-label', '缩小场景');
  const zoomIn = btn('+', 'mobile__zoom-button', () => world?.changeZoom(1.2));
  zoomIn.setAttribute('aria-label', '放大场景');
  zoom.append(zoomOut, zoomIn);
  mobile.append(joystick, boardBtn, actBtn, zoom);

  leaveBtn = h('button', 'leave is-hidden');
  leaveBtn.type = 'button';
  setLeaveLabel('离开建筑');
  leaveBtn.addEventListener('click', () => {
    if (isLayeredIndoorArea(getCase().area)) world?.navigateHospitalExit();
    else {
      world?.changeArea('street');
      setToast('回到黄昏城区。');
    }
  });

  worldLayer.append(canvas, vignette, grain, hud, miniWrap, mapGrip, promptEl, leaveBtn, keyhint, mobile);

  app.append(worldLayer, coverLayer, introLayer, panelLayer, modalLayer, endingLayer, cutsceneLayer, bootLayer);
  screenFade = h('div', 'screen-fade');
  app.append(screenFade);
  document.body.append(toastEl);

  buildJoystick(joystick, knob);
  buildMinimapDrag(mapGrip);
  buildMapDrag(miniHead);
  buildHud();
  // 地图 UI 挂在与 Canvas 同级的 worldLayer 上；之后只 update，不重建。
  mapUI?.destroy();
  mapUI = createMapUI(worldLayer, {
    state: readMapUIState(),
    onAction(action, event) {
      // 交还焦点：map-ui 在 root 上对冒泡事件做了 stopPropagation，按钮保持焦点时
      // window 上的快捷键（B/C/H/M/T、Esc）收不到。动作处理完由本轮 render 重建节点。
      if (event.currentTarget instanceof HTMLElement) event.currentTarget.blur();
      if (action === 'location') return; // 位置条只做展示，不新增地图行为
      if (action === 'hub') {
        exitDialog?.open(); // 「大厅」按钮已改为「退出」：弹出退出确认框而非打开大厅面板
        return;
      }
      if (action === 'exit') {
        leaveBtn.click(); // 复用现有出口事件（含室内/室外分支）
        return;
      }
      handleAct(action); // board / clues / truth / settings
    },
  });
  new ResizeObserver(() => {
    world?.resize();
    if (game.screen === 'game') renderMapSize();
  }).observe(worldLayer);
}

function navBtnHtml(label: string, count: string, en: string): string {
  return `<i class="hudbtn__ico" aria-hidden="true"></i><span class="hudbtn__text"><span class="hudbtn__label">${label} <b>${count}</b></span><small>${en}</small></span>`;
}

/** Leave button: long-arrow icon + label (textContent stays the plain label). */
function setLeaveLabel(label: string): void {
  leaveBtn.innerHTML = `<i class="leave__ico" aria-hidden="true"></i>${label}`;
}

const KEYHINT_EN: Record<string, string> = {
  移动: 'MOVE',
  方向键: 'DIRECTION KEYS',
  疾跑: 'SPRINT',
  点击寻路: 'CLICK TO NAVIGATE',
  拖动旋转: 'DRAG TO ROTATE',
  滚轮缩放: 'SCROLL TO ZOOM',
  互动: 'INTERACT',
  推理板: 'DEDUCTION BOARD',
};

/** Build the mockup key bar: keycaps (W A S D), arrow-cluster / mouse glyphs, label + English sub.
 *  textContent stays equal to the input text. */
function setKeyhint(el: HTMLElement, text: string): void {
  el.innerHTML = '';
  text.split(' · ').forEach((segment, index) => {
    if (index) el.append(h('span', 'keyhint__sep', '·'));
    const item = h('span', 'keyhint__item');
    const tokens = segment.split(' ');
    let i = 0;
    while (i < tokens.length && /^[A-Za-z/]+$/.test(tokens[i])) {
      const token = tokens[i];
      if (token === '/') {
        item.append(h('span', 'keyhint__slash', '/'));
      } else if (token.length === 1 || token === 'WASD') {
        for (const ch of token) item.append(h('kbd', undefined, ch));
      } else {
        item.append(h('kbd', undefined, token));
      }
      i += 1;
    }
    const labels = tokens.slice(i);
    if (labels.includes('方向键')) item.append(h('i', 'keyhint__arrows'));
    if (labels.includes('点击寻路')) item.append(h('i', 'keyhint__mouse'));
    labels.forEach((label) => {
      const t = h('span', 'keyhint__t', label);
      t.append(h('small', undefined, KEYHINT_EN[label] ?? ''));
      item.append(t);
    });
    el.append(item);
  });
}

function buildHud(): void {
  const buttons: Array<{ act: string; label: string; en: string; title: string }> = [
    { act: 'board', label: '推理板', en: 'DEDUCTION BOARD', title: '查看已确认与待定的命题' },
    { act: 'clues', label: '背包', en: 'INVENTORY', title: '线索背包：物证、证词与记录（C）' },
    { act: 'truth', label: '真相室', en: 'TRUTH ROOM', title: '提交完整真相' },
    { act: 'settings', label: '设置', en: 'SETTINGS', title: '阅读与 AI 设置' },
    { act: 'hub', label: '大厅', en: 'LOBBY', title: '返回副本大厅' },
  ];
  for (const item of buttons) {
    const b = h('button', `hudbtn hudbtn--${item.act}`);
    b.type = 'button';
    b.dataset.act = item.act;
    b.title = item.title;
    b.innerHTML = navBtnHtml(item.label, '', item.en);
    b.addEventListener('click', () => handleAct(item.act));
    hudNav.append(b);
  }
}

function handleAct(act: string): void {
  if (game.screen !== 'game') return;
  if (act === 'truth') {
    if (!truthRoomUnlocked()) {
      setToast(LOCKED_LOCATION_MESSAGE);
      return;
    }
    if (getCase().area === 'hospital') {
      game.panel = 'none';
      notify();
      world?.navigateIndoor('truth', 'E_TRUTH');
      return;
    }
    setToast('请回到医院，乘 F-13 电梯进入真相室。');
    return;
  }
  if (act === 'settings') {
    openPanel('settings');
    return;
  }
  openPanel(act as Panel);
}

/**
 * 研究所主界面挂在 coverLayer 上。
 * - 进入 cover：按存档状态算 sig，变化则重建并重新绑定；
 * - 离开 cover：解绑（停 Web Audio / rAF）并清空，下次回来重建（重播入场动效）。
 * 注意 cover 层被 is-hidden 只是 display:none，DOM 还在，所以必须显式解绑，
 * 否则进游戏后音乐还在响、rAF 还在跑。
 */
function unmountCover(): void {
  if (!coverUnbind && !coverLayer.firstElementChild) return;
  if (coverUnbind) {
    const off = coverUnbind;
    coverUnbind = null;
    off();
  }
  coverLayer.innerHTML = '';
  coverLayer.dataset.sig = '';
}

function renderAll(): void {
  const c = game.save.case;
  if (game.screen === 'game' && c?.area === 'street' && c.openingLine !== null && !game.dialogOpen) {
    dialog.openMonologue(CASE_OPENING_LINES, c.openingLine, (line) => {
      c.openingLine = line;
      saveGame();
    });
  }
  document.body.dataset.screen = game.screen;
  document.body.classList.toggle('has-overlay', game.dialogOpen || game.modalOpen || game.panel !== 'none');
  // 打开面板/弹窗时隐藏小地图浮窗，避免压住面板按钮（如推理板的「返回场景/对话问询」）
  if (miniWrap) miniWrap.classList.toggle('is-hidden', game.panel !== 'none' || game.modalOpen);
  bootLayer.classList.toggle('is-hidden', game.screen !== 'boot');
  coverLayer.classList.toggle('is-hidden', game.screen !== 'cover');
  introLayer.classList.toggle('is-hidden', game.screen !== 'intro');
  worldLayer.classList.toggle('is-hidden', game.screen !== 'game');
  endingLayer.classList.toggle('is-hidden', game.screen !== 'ending');

  // 主界面播主题曲；进副本（序章 / 过场 / 大地图 / 结局）换成副本曲。
  // 开场画面（boot）阶段尚未播放 BGM：BGM 由首次手势 armBgm 触发，视频自动播放不构成手势。
  setTrack(game.screen === 'cover' ? 'menu' : 'case1');
  // 离开过场/结局过场一定解除闪避；进入过场时不压 —— 开头是纯黑打字，没有原声可遮。
  // 真正的压低在视频开始播放那一刻由 onVideoStart / renderEnding 触发。
  if (game.screen !== 'cutscene' && game.screen !== 'ending') duckBgm(false);

  // 过场层：正在淡出时要保持可见，否则淡出会变成硬切
  const cutsceneLeaving = cutsceneLayer.classList.contains('is-leaving');
  cutsceneLayer.classList.toggle('is-hidden', game.screen !== 'cutscene' && !cutsceneLeaving);

  if (game.screen === 'boot') renderBoot();
  else unmountBoot();
  if (game.screen === 'cover') renderCover();
  else unmountCover();
  if (game.screen === 'cutscene') renderCutscene();
  else if (!cutsceneLeaving) unmountCutscene();
  if (game.screen === 'intro') renderIntro();
  if (game.screen === 'game') {
    ensureWorld();
    renderHud();
    renderMapSize();
  }
  if (game.screen === 'ending') renderEnding();
  else unmountEnding();

  renderPanels();
  renderModalState();
  dialog.sync();
  toastEl.textContent = game.toast;
  toastEl.classList.toggle('is-on', game.screen === 'game' && Boolean(game.toast));
}

function ensureWorld(): void {
  if (world) return;
  world = new World(canvas, mini, {
    onPrompt: (text) => {
      promptEl.textContent = text ?? '';
      promptEl.classList.toggle('is-on', Boolean(text));
    },
    onInteract: handleWorldInteract,
    onArea: (area) => {
      hospitalMapExpanded = false;
      const def = area === 'street' ? null : INDOORS[area];
      if (def) setToast(`进入 ${def.name}`);
      else setToast('回到黄昏城区。');
      notify();
    },
    onToast: (text) => setToast(text),
    onMinimap: () => undefined,
    onTransition: (apply) => fadeTransition(apply),
    onChoose: (targets) => {
      dismissModal();
      game.modalOpen = true;
      modalLayer.innerHTML = '';
      const scrim = h('div', 'modal__scrim');
      scrim.addEventListener('click', closeDossier);
      const card = h('article', 'modal modal--targets');
      const head = h('header', 'modal__head');
      head.append(h('h2', undefined, '要前往哪一个？'));
      const close = btn('×', 'iconbtn', closeDossier);
      close.setAttribute('aria-label', '关闭');
      head.append(close);
      const body = h('div', 'modal__body');
      for (const target of targets) body.append(btn(target.label, 'btn--ghost', () => {
        closeDossier();
        world?.navigateHospitalInteraction(target);
      }));
      card.append(head, body);
      modalLayer.append(scrim, card);
      notify();
    },
  });
  world.mount();
  if (import.meta.env.DEV) (window as unknown as { __world?: World }).__world = world;
  requestAnimationFrame(() => world?.resize());
}

function resetWorld(): void {
  dialog.close(true);
  world?.destroy();
  world = null;
  game.dialogOpen = false;
  game.modalOpen = false;
  promptEl.classList.remove('is-on');
}

function handleWorldInteract(target: { type: string; id: string }): void {
  if (target.type === 'npc') {
    dialog.open(target.id as NpcId);
    return;
  }
  if (target.type === 'evidence') {
    const out = inspectEvidence(target.id);
    openDossier(out, '档案');
    return;
  }
  if (target.type === 'truth') {
    if (truthRoomUnlocked()) openPanel('truth');
    else setToast(LOCKED_LOCATION_MESSAGE);
    return;
  }
  if (target.type === 'crossing') {
    const lines = visitCrossing();
    openDossier(
      {
        title: '事故路口',
        lines,
        locked: false,
        openTruth: false,
        grants: [],
        clue: '事故路口：她们都爱他，但没有人能回答“是否同一个意识”。',
      },
      '现场',
    );
  }
}

function renderCover(): void {
  /**
   * cover 层 = 研究所主界面（reference_final 1:1 还原）。
   * 旧的「封面」DOM 已被整体替换，路由与状态仍走既有 game.screen / notify。
   * sig 只关心会改变主界面的状态：有没有存档（卡 1「开始」还是「继续」）、
   * 已归档结局数（存档结构不变，只影响重建时机）。
   */
  const c = game.save.case;
  const sig = `${c ? 1 : 0}|${game.save.meta.endings.length}`;
  if (coverUnbind && coverLayer.dataset.sig === sig) return;
  unmountCover();
  coverLayer.dataset.sig = sig;
  coverLayer.innerHTML = instituteHtml();
  const root = coverLayer.firstElementChild;
  if (root instanceof HTMLElement) coverUnbind = bindInstitute(root);
}

/**
 * 开场画面（boot 层）= 开头视频 → 游戏封面（底部闪烁提示）→ 任意键进入研究所主界面。
 * 只在 boot 屏幕挂载，任意键淡出后切到 cover；离开时解绑停视频与定时器。
 */
function unmountBoot(): void {
  if (bootUnbind) {
    const off = bootUnbind;
    bootUnbind = null;
    off();
  }
  if (bootLayer.dataset.built === '1') {
    bootLayer.dataset.built = '';
    bootLayer.innerHTML = '';
  }
}

function renderBoot(): void {
  if (bootLayer.dataset.built === '1') return;
  bootLayer.dataset.built = '1';
  bootLayer.innerHTML = bootHtml();
  const root = bootLayer.querySelector<HTMLElement>('[data-boot-root]');
  if (!root) return;
  bootUnbind = bindBoot(root, {
    enter: () => {
      game.screen = 'cover';
      notify();
    },
  });
}

function renderCutscene(): void {
  if (cutsceneLayer.dataset.built === '1') return;
  cutsceneLayer.dataset.built = '1';
  cutsceneLayer.innerHTML = cutsceneHtml();
  const root = cutsceneLayer.querySelector<HTMLElement>('[data-cs-root]');
  if (!root) return;
  cutsceneUnbind = bindCutscene(root, {
    reveal: () => {
      if (game.screen === 'cutscene') game.screen = getCase().introSeen ? 'game' : 'intro';
      notify();
    },
    // 视频自带原声，这时才把 BGM 压下去，避免和监控录音糊在一起
    onVideoStart: () => {
      duckBgm(true);
    },
  });
}

function unmountCutscene(): void {
  if (cutsceneUnbind) {
    cutsceneUnbind();
    cutsceneUnbind = null;
  }
  if (cutsceneLayer.dataset.built === '1') {
    cutsceneLayer.dataset.built = '';
    cutsceneLayer.innerHTML = '';
  }
}

function renderIntro(): void {
  if (introLayer.dataset.built === '1') return;
  introLayer.dataset.built = '1';
  introLayer.innerHTML = '';
  const card = h('article', 'intro__card');
  const back = h('button', 'intro__back', '← 返回主界面');
  back.type = 'button';
  back.addEventListener('click', () => {
    game.screen = 'cover';
    notify();
  });
  card.append(
    h('span', 'kicker', '汤面 · THE SURFACE'),
    h('h2', 'intro__title', `《${TALE.title}》`),
    h('p', 'intro__line', TALE.line),
  );
  const task = h('div', 'intro__task');
  task.append(h('span', 'tag', '任务'), h('p', undefined, TALE.task));
  const foot = h('div', 'intro__foot');
  const start = btn('进入副本', 'btn--primary btn--lg', () => {
    const c = getCase();
    c.introSeen = true;
    saveGame();
    game.screen = 'game';
    notify();
  });
  foot.append(start, back);
  card.append(task, foot);
  introLayer.append(card);
}

/**
 * 地图 UI 的状态映射：全部取自现有副本数据，不新增业务逻辑。
 * 注意：这里用 `game.save.case ?? createCase()` 而不是 getCase()——getCase() 会把新建的
 * 副本写回存档，会在「首次进入」的封面阶段提前造出一份存档（主界面会从「待入职」变成
 * 「在册 · 调查中」并出现继续角标）。临时副本只用于封面阶段的占位，此时 visible=false。
 */
function readMapUIState(): MapUIState {
  const c = game.save.case ?? createCase();
  const indoor = c.area !== 'street';
  const touch = window.matchMedia('(pointer: coarse)').matches;
  const def = indoor ? INDOORS[c.area as Exclude<typeof c.area, 'street'>] : null;
  return {
    title: c.area === 'migration' ? '实验室平面图' : c.area === 'ward' ? '病房平面图'
      : isLayeredIndoorArea(c.area) ? '医院平面图' : '场景平面图',
    titleEnglish: c.area === 'migration' ? 'LAB MAP' : isLayeredIndoorArea(c.area) ? 'HOSPITAL MAP' : 'SCENE MAP',
    dungeon: indoor ? def?.name ?? '' : '黄昏城区',
    dungeonEnglish: indoor ? AREA_EN[c.area] ?? '' : 'DUSK STREET',
    scene: indoor ? def?.sub ?? '' : indoorsNodeName(c.node),
    boardCount: `${coreConfirmedCount()}/${TRUTH_SLOTS.length}`,
    bagCount: bagItems().length,
    truthLocked: !truthRoomUnlocked(),
    exitLabel: c.area === 'ward' ? '返回医院大厅' : c.area === 'hospital' ? '前往正门'
      : c.area === 'migration' ? '前往入口' : '离开建筑',
    exitVisible: indoor,
    visible: game.screen === 'game',
    blocked: game.panel !== 'none' || game.dialogOpen || game.modalOpen,
    background: null,
    hints: touch ? [
      { key: '轻点', label: '寻路或互动' },
      { key: '双指', label: '缩放' },
    ] : isLayeredIndoorArea(c.area) ? [
      { key: 'W A S D', label: '方向键', subtitle: 'DIRECTION KEYS' },
      { key: '↔', label: '移动', subtitle: 'MOVE' },
      { key: 'Shift', label: '疾跑', subtitle: 'SPRINT' },
      { key: '◉', label: '点击寻路', subtitle: 'AUTO NAVIGATE' },
      { key: 'E', label: '互动', subtitle: 'INTERACT' },
      { key: 'B', label: '推理板', subtitle: 'DEDUCTION BOARD' },
    ] : [
      { key: 'W A S D', label: '移动', subtitle: 'MOVE' },
      { key: 'Shift', label: '疾跑', subtitle: 'SPRINT' },
      { key: '鼠标', label: '拖动旋转', subtitle: 'DRAG TO ROTATE' },
      { key: '滚轮', label: '缩放', subtitle: 'SCROLL TO ZOOM' },
      { key: 'E', label: '互动', subtitle: 'INTERACT' },
      { key: 'B', label: '推理板', subtitle: 'DEDUCTION BOARD' },
    ],
  };
}

function renderHud(): void {
  const c = getCase();
  document.body.dataset.area = c.area;
  const keyhint = worldLayer.querySelector('.keyhint');
  if (keyhint) setKeyhint(keyhint as HTMLElement, isLayeredIndoorArea(c.area)
    ? 'WASD / 方向键 移动 · Shift 疾跑 · 点击寻路 · E 互动 · B 推理板'
    : 'WASD 移动 · Shift 疾跑 · 拖动旋转 · 滚轮缩放 · E 互动 · B 推理板');
  setLeaveLabel(c.area === 'ward' ? '返回医院大厅' : c.area === 'hospital' ? '前往正门'
    : c.area === 'apartment' ? '前往入户门' : c.area === 'migration' ? '前往入口' : '离开建筑');
  const indoor = c.area !== 'street';
  const def = indoor ? INDOORS[c.area as Exclude<typeof c.area, 'street'>] : null;
  const street = indoorsNodeName(c.node);
  hudLoc.innerHTML = '';
  hudLoc.append(h('span', `hud__dot ${indoor ? 'is-indoor' : ''}`));
  const text = h('div', 'hud__loctext');
  text.append(h('strong', undefined, indoor ? def?.name ?? '' : '黄昏城区'), h('small', undefined, indoor ? def?.sub ?? '' : street));
  const en = indoor ? AREA_EN[c.area] : 'DUSK STREET';
  if (en) text.append(h('em', undefined, en));
  hudLoc.append(text);

  const core = coreConfirmedCount();
  const navCount = (act: string, label: string, count: string, en: string) => {
    qs(hudNav, `[data-act="${act}"]`).innerHTML = navBtnHtml(label, count, en);
  };
  navCount('board', '推理板', `${core}/${TRUTH_SLOTS.length}`, 'DEDUCTION BOARD');
  navCount('clues', '背包', `${bagItems().length}`, 'INVENTORY');
  const truthBtn = qs(hudNav, '[data-act="truth"]');
  truthBtn.innerHTML = navBtnHtml('真相室', truthRoomUnlocked() ? 'F-13' : '锁', 'TRUTH ROOM');
  truthBtn.classList.toggle('is-ready', truthRoomUnlocked());
  leaveBtn.classList.toggle('is-hidden', !indoor);

  // 同步到 dma-ui 版式的地图 UI；旧 HUD / 键位提示 / 离开按钮只隐藏不删除（leaveBtn 仍需可 click）。
  mapUI?.update(readMapUIState());
  worldLayer.querySelector<HTMLElement>('.hud')?.style.setProperty('display', 'none');
  worldLayer.querySelector<HTMLElement>('.keyhint')?.style.setProperty('display', 'none');
  leaveBtn.style.setProperty('display', 'none');
}

function indoorsNodeName(node: string): string {
  if (node === 'crossing') return '事故路口';
  return STREET_NODE_BY_ID[node]?.name ?? '街区';
}

/** English sub-line of the location bar (decorative only). */
const AREA_EN: Record<string, string> = {
  hospital: 'SEVENTH PIER HOSPITAL',
  ward: 'PATIENT ROOM',
  apartment: 'THE OLD APARTMENT',
  school: 'QINGHE PRIMARY SCHOOL',
  studio: 'ABANDONED STUDIO',
  store: 'CORNER STORE',
  station: 'COAST BUS TERMINAL',
  migration: 'PERSONA MIGRATION CENTER',
  truth: 'TRUTH ROOM',
};

function renderMapSize(): void {
  if (!game.save.case) return;
  const m = game.save.case.map;
  const area = getCase().area;
  const layered = isLayeredIndoorArea(area);
  const hospitalMobile = layered
    && (window.innerWidth <= 760 || window.matchMedia('(pointer: coarse)').matches);
  const collapsed = hospitalMobile ? !hospitalMapExpanded : m.collapsed;
  miniWrap.classList.toggle('is-collapsed', collapsed);
  const title = miniWrap.querySelector('.minimap__title');
  if (title) title.textContent = area === 'migration' ? '实验室平面图' : area === 'apartment' ? '公寓平面图'
    : area === 'ward' ? '病房平面图' : layered ? '医院平面图' : '节点图';
  const titleEn = miniWrap.querySelector('.minimap__title-en');
  if (titleEn) titleEn.textContent = area === 'migration' ? 'LAB MAP' : area === 'apartment' ? 'APARTMENT MAP'
    : area === 'ward' ? 'WARD MAP' : layered ? 'HOSPITAL MAP' : 'NODE MAP';
  const isCompact = window.innerWidth <= 760 || window.matchMedia('(pointer: coarse)').matches;
  if (!collapsed) {
    const u = Math.min(1.1, Math.max(0.72, window.innerWidth / 1920));
    const maxW = isCompact
      ? Math.min(330, Math.round(window.innerWidth * 0.36))
      : Math.min(640 * u, window.innerWidth - 225);
    const w = Math.min(Math.round(m.w * u), Math.max(150, maxW));
    const h = Math.min(Math.round(m.h * u), Math.round(w * 0.95),
      Math.round(window.innerHeight * (isCompact && window.innerHeight <= 500 ? 0.38 : 0.5)));
    miniWrap.style.width = `${w}px`;
    miniWrap.style.height = `${h}px`;
  }
  applyMapPosition();
  syncMapGrip();
  requestAnimationFrame(() => world?.resize());
  // 首帧时 HUD 可能还没完成折行（移动端），布局稳定后再夹一次位置
  requestAnimationFrame(() => { applyMapPosition(); syncMapGrip(); });
}

/** The invisible resize grip sits on the panel's outer bottom-right corner. */
function syncMapGrip(): void {
  if (!mapGrip) return;
  const collapsed = miniWrap.classList.contains('is-collapsed');
  mapGrip.style.display = collapsed ? 'none' : 'block';
  if (collapsed) return;
  const wr = worldLayer.getBoundingClientRect();
  const r = miniWrap.getBoundingClientRect();
  mapGrip.style.left = `${Math.round(r.right - wr.left - 34)}px`;
  mapGrip.style.top = `${Math.round(r.bottom - wr.top - 34)}px`;
}

/** Follow the map model: keep the saved panel position (if the player dragged it) inside the viewport. */
function applyMapPosition(): void {
  const c = game.save.case;
  if (!c) return;
  const m = c.map;
  const rect = miniWrap.getBoundingClientRect();
  const margin = 6;
  // 给顶部 HUD 让位：面板不得压住导航条（移动端 HUD 会折行变高，同样按真实高度让位）
  let minY = margin;
  const head = worldLayer.querySelector<HTMLElement>('.dma-map-header');
  const hr = head?.getBoundingClientRect();
  if (hr && hr.height > 0) minY = Math.max(margin, Math.ceil(hr.bottom + 10));
  const maxX = Math.max(margin, window.innerWidth - rect.width - margin);
  const maxY = Math.max(margin, window.innerHeight - rect.height - margin);
  // 只夹视觉位置，不把夹出来的像素写回存档：存档里的坐标是上一次拖拽的意图，
  // 写回会让手机端的位置被带到桌面端（反之亦然）。
  const wantX = typeof m.x === 'number' ? m.x : rect.left;
  const wantY = typeof m.y === 'number' ? m.y : rect.top;
  miniWrap.style.left = `${Math.round(Math.max(margin, Math.min(maxX, wantX)))}px`;
  miniWrap.style.top = `${Math.round(Math.max(minY, Math.min(maxY, wantY)))}px`;
  miniWrap.style.right = 'auto';
  miniWrap.style.bottom = 'auto';
}

/** Drag the panel by its title bar (the collapse button keeps its own click). */
function buildMapDrag(head: HTMLElement): void {
  let drag: { id: number; ox: number; oy: number } | null = null;
  const move = (e: PointerEvent) => {
    if (!drag || e.pointerId !== drag.id) return;
    const c = game.save.case;
    if (!c) return;
    const rect = miniWrap.getBoundingClientRect();
    const margin = 6;
    const maxX = Math.max(margin, window.innerWidth - rect.width - margin);
    const maxY = Math.max(margin, window.innerHeight - rect.height - margin);
    const hb = worldLayer.querySelector<HTMLElement>('.dma-map-header')?.getBoundingClientRect();
    const minY = hb && hb.height > 0 ? Math.max(margin, Math.ceil(hb.bottom + 10)) : margin;
    c.map.x = Math.max(margin, Math.min(maxX, e.clientX - drag.ox));
    c.map.y = Math.max(minY, Math.min(maxY, e.clientY - drag.oy));
    miniWrap.style.left = `${Math.round(c.map.x)}px`;
    miniWrap.style.top = `${Math.round(c.map.y)}px`;
    miniWrap.style.right = 'auto';
    miniWrap.style.bottom = 'auto';
    syncMapGrip();
  };
  head.addEventListener('pointerdown', (e) => {
    if ((e.target as HTMLElement).closest('.minimap__collapse')) return;
    if (e.button !== 0) return;
    const rect = miniWrap.getBoundingClientRect();
    drag = { id: e.pointerId, ox: e.clientX - rect.left, oy: e.clientY - rect.top };
    head.setPointerCapture(e.pointerId);
    miniWrap.classList.add('is-dragging');
    e.preventDefault();
    e.stopPropagation();
  });
  head.addEventListener('pointermove', move);
  const end = (e: PointerEvent) => {
    if (!drag || e.pointerId !== drag.id) return;
    drag = null;
    miniWrap.classList.remove('is-dragging');
    saveGame();
  };
  head.addEventListener('pointerup', end);
  head.addEventListener('pointercancel', end);
}

function toggleMap(): void {
  const c = getCase();
  if (isLayeredIndoorArea(c.area) && (window.innerWidth <= 760 || window.matchMedia('(pointer: coarse)').matches)) {
    hospitalMapExpanded = !hospitalMapExpanded;
    renderMapSize();
    return;
  }
  c.map.collapsed = !c.map.collapsed;
  saveGame();
  if (!c.map.collapsed) {
    c.map.w = Math.max(240, c.map.w);
    c.map.h = Math.max(160, c.map.h);
  }
  renderMapSize();
  notify();
}

/** Drag the bottom-right grip to scale the whole panel; the plan re-fits live. */
function buildMinimapDrag(handle: HTMLElement): void {
  let drag: { id: number; x: number; y: number; w: number; h: number } | null = null;
  const uni = () => Math.min(1.1, Math.max(0.72, window.innerWidth / 1920));
  const apply = (w: number, h: number) => {
    miniWrap.style.width = `${Math.round(w)}px`;
    miniWrap.style.height = `${Math.round(h)}px`;
    syncMapGrip();
    world?.resize();
  };
  handle.addEventListener('pointerdown', (e) => {
    if (miniWrap.classList.contains('is-collapsed')) return;
    e.preventDefault();
    e.stopPropagation();
    handle.setPointerCapture(e.pointerId);
    const rect = miniWrap.getBoundingClientRect();
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY, w: rect.width, h: rect.height };
    miniWrap.classList.add('is-resizing');
  });
  handle.addEventListener('pointermove', (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const u = uni();
    const compact = window.innerWidth <= 760 || window.matchMedia('(pointer: coarse)').matches;
    const maxW = compact
      ? Math.min(330, window.innerWidth - 20)
      : Math.min(640 * u, window.innerWidth - 225);
    const maxH = Math.min(560 * u, window.innerHeight * (compact && window.innerHeight <= 500 ? 0.38 : 0.5));
    const w = Math.max(180, Math.min(maxW, drag.w + (e.clientX - drag.x)));
    const h = Math.max(130, Math.min(maxH, Math.min(w * 0.95, drag.h + (e.clientY - drag.y))));
    apply(w, h);
  });
  const end = (e: PointerEvent) => {
    if (!drag || e.pointerId !== drag.id) return;
    drag = null;
    miniWrap.classList.remove('is-resizing');
    const u = uni();
    const rect = miniWrap.getBoundingClientRect();
    const m = getCase().map;
    // store in 1920-baseline units so the saved size survives viewport changes
    m.w = Math.round(rect.width / u);
    m.h = Math.round(rect.height / u);
    saveGame();
    renderMapSize();
    world?.resize();
    if (handle.hasPointerCapture(e.pointerId)) handle.releasePointerCapture(e.pointerId);
  };
  handle.addEventListener('pointerup', end);
  handle.addEventListener('pointercancel', end);
}

function buildJoystick(base: HTMLElement, knob: HTMLElement): void {
  let active = false;
  let id = -1;
  let origin = { x: 0, y: 0 };
  let radius = 62;
  const ring = h('div', 'joystick__ring');
  base.append(ring);

  const reset = () => {
    active = false;
    id = -1;
    base.classList.remove('is-active');
    ring.style.removeProperty('left');
    ring.style.removeProperty('top');
    knob.style.removeProperty('left');
    knob.style.removeProperty('top');
    knob.style.transform = 'translate(-50%, -50%)';
    world?.setJoystick(0, 0);
  };

  const place = (e: PointerEvent) => {
    let dx = e.clientX - origin.x;
    let dy = e.clientY - origin.y;
    const len = Math.hypot(dx, dy);
    if (len < 4) { dx = 0; dy = 0; }
    const k = len > radius ? radius / len : 1;
    knob.style.transform = `translate(calc(-50% + ${dx * k}px), calc(-50% + ${dy * k}px))`;
    world?.setJoystick(dx * k / radius, dy * k / radius);
  };

  base.addEventListener('pointerdown', (e) => {
    if (active || e.button !== 0) return;
    e.preventDefault();
    const rect = base.getBoundingClientRect();
    radius = Math.max(38, Math.min(76, rect.width * 0.28));
    origin = { x: e.clientX, y: e.clientY };
    ring.style.left = `${origin.x - rect.left}px`;
    ring.style.top = `${origin.y - rect.top}px`;
    knob.style.left = `${origin.x - rect.left}px`;
    knob.style.top = `${origin.y - rect.top}px`;
    active = true;
    id = e.pointerId;
    base.setPointerCapture(id);
    base.classList.add('is-active');
    place(e);
  });
  base.addEventListener('pointermove', (e) => {
    if (!active || e.pointerId !== id) return;
    place(e);
  });
  const end = (e: PointerEvent) => { if (e.pointerId === id) reset(); };
  base.addEventListener('pointerup', end);
  base.addEventListener('pointercancel', end);
  base.addEventListener('lostpointercapture', end);
}

function bindGlobal(): void {
  window.addEventListener('resize', () => {
    if (game.screen !== 'game') return;
    renderMapSize();
    requestAnimationFrame(() => { applyMapPosition(); syncMapGrip(); });
  });
  window.addEventListener('keydown', (e) => {
    const el = document.activeElement;
    if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) return;
    if (e.key === 'Escape') {
      if (game.modalOpen) {
        closeDossier();
        e.preventDefault();
        return;
      }
      if (game.panel !== 'none') {
        closePanel();
        e.preventDefault();
      }
      return;
    }
    if (game.screen !== 'game' || game.dialogOpen || game.modalOpen || game.panel !== 'none') return;
    const key = e.key.toLowerCase();
    if (key === 'b') openPanel('board');
    else if (key === 'c') openPanel('clues');
    else if (key === 'h') openPanel('hub');
    else if (key === 'm') toggleMap();
    else if (key === 't') handleAct('truth');
  });
}

function openPanel(panel: Panel): void {
  if (game.screen !== 'game') return;
  dialog.close(true);
  game.panel = panel;
  notify();
}

function closePanel(): void {
  game.panel = 'none';
  panelLayer.classList.add('is-hidden');
  panelLayer.dataset.panel = '';
  panelLayer.innerHTML = '';
  notify();
}

function renderPanels(): void {
  if (game.panel === 'none') {
    if (interrogationView) {
      interrogationView.destroy();
      interrogationView = null;
    }
    if (clueView) {
      clueView.destroy();
      clueView = null;
    }
    if (!panelLayer.classList.contains('is-hidden')) {
      panelLayer.classList.add('is-hidden');
      panelLayer.innerHTML = '';
      panelLayer.dataset.panel = '';
    }
    return;
  }
  panelLayer.classList.remove('is-hidden');
  if (panelLayer.dataset.panel !== game.panel) {
    if (interrogationView) {
      interrogationView.destroy();
      interrogationView = null;
    }
    if (clueView) {
      clueView.destroy();
      clueView = null;
    }
    panelLayer.dataset.panel = game.panel;
    panelLayer.innerHTML = '';

    // board 面板使用询问记录册模块：收成居中窗口（.panel-window），
    // 让 .dma-log-host 相对窗口铺满，舞台 fit() 自动等比缩放，背后场景露出。
    if (game.panel === 'board') {
      const host = h('div', 'panel-bare panel-window');
      panelLayer.append(host);
      const data = buildInterrogationData();
      shownInterviewCount = data.options.length;
      interrogationView = mountInterrogation(host, {
        data,
        onAction(action) {
          if (action === 'inventory') openPanel('clues');
          else if (action === 'settings') openPanel('settings');
          else if (action === 'lobby') openPanel('hub');
          else if (action === 'back') closePanel();
          // action === 'board' → 已在推理板内，无需操作
        },
      });
      return;
    }

    // clues 面板使用线索背包模块：收成居中窗口（.panel-window），
    // 模块自带 .dma-inventory 的 85%×82% 相对窗口内容盒收缩。
    if (game.panel === 'clues') {
      const host = h('div', 'panel-bare panel-window');
      panelLayer.append(host);
      // host 只加 .dma-inventory-host（负责 flex 居中），不加 .dma-inventory；
      // .dma-inventory 由 mountInventory 作为子节点 append，居中 85%×82%。
      host.classList.add('dma-root', 'dma-inventory-host');
      // 覆盖 .dma-inventory-host 的 padding:0 0 2%（百分比内边距按宽度解析，
      // 会压缩 .dma-inventory 的 height:82% 内容盒，导致实际高度落到 ~79%）。内联 padding:0
      // 让 .dma-inventory 的 82% 相对 host 内容盒精确对齐 82% 视口高度。
      host.style.padding = '0';
      // 上一处 if (clueView) 已在切面板时统一 destroy 并置 null，这里直接重建（同 board 分支）。
      clueView = mountInventory(host, buildClueInventoryData(), {
        onSelect(_id) {
          // 模块已自行更新选中态与右侧详情，这里无业务动作。
        },
        onClose: () => closePanel(),
      });
      return;
    }

    // settings 面板复用无旧壳的裸容器，套 .dma-root 让 dma-ui 设计令牌与字体生效，
    // 再用 ui.css 的 .dma-settings 蓝紫玻璃风覆盖把旧暖色控件翻成冷色。业务逻辑仍走 buildSettings。
    if (game.panel === 'settings') {
      const host = h('div', 'panel-bare panel-window');
      panelLayer.append(host);
      host.classList.add('dma-root', 'dma-settings-host');
      const inner = h('div', 'dma-settings');
      host.append(inner);
      const title = h('header', 'dma-page-title');
      title.append('设置', h('small', undefined, 'SYSTEM'));
      inner.append(title);
      buildSettings(inner);
      return;
    }

    const wrap = h('div', 'panel-wrap');
    const panel = h('article', 'panel');
    const head = h('header', 'panel__head');
    const titles: Record<string, [string, string]> = {
      hub: ['副本大厅', 'ARCHIVE / SELECT DUNGEON'],
      truth: ['真相室 · F-13', 'TRUTH ASSEMBLY'],
    };
    const [title, kicker] = titles[game.panel] ?? ['档案', 'ARCHIVE'];
    const titleBox = h('div', 'panel__title');
    titleBox.append(h('span', 'kicker', kicker), h('h2', undefined, title));
    const close = h('button', 'iconbtn panel__close', '×');
    close.type = 'button';
    close.setAttribute('aria-label', '关闭');
    close.addEventListener('click', closePanel);
    head.append(titleBox, close);
    panel.append(head);
    const body = h('div', 'panel__body');
    if (game.panel === 'hub') buildHub(body);
    else buildTruth(body);
    panel.append(body);
    wrap.append(panel);
    panelLayer.append(wrap);
  }
  if (interrogationView && shownInterviewCount !== getCase().interviews.length) {
    const data = buildInterrogationData();
    shownInterviewCount = data.options.length;
    interrogationView.update(data);
  }
  if (game.panel === 'truth') refreshTruth();
}

function buildHub(root: HTMLElement): void {
  const c = getCase();
  const vol1 = h('article', 'vol vol--active');
  const thumb = h('div', 'vol__thumb');
  thumb.style.backgroundImage = `url(${coverBg})`;
  const info = h('div', 'vol__info');
  const stats = h('div', 'vol__stats');
  const endings = game.save.meta.endings;
  stats.append(
    h('span', undefined, `核心事实 ${coreConfirmedCount()}/${TRUTH_SLOTS.length}`),
    h('span', undefined, `已确认 ${confirmedTotal()}`),
    h('span', undefined, `物证 ${bagItems().length}`),
    h('span', undefined, `结局 ${endings.length}/3`),
  );
  info.append(
    h('span', 'kicker', 'VOL.01 · 进行中'),
    h('h3', undefined, `《${TALE.title}》`),
    h('p', undefined, '妻子最后一次醒来，发生在她被确认死亡之后。'),
    stats,
  );
  const acts = h('div', 'vol__acts');
  acts.append(
    btn('继续调查', 'btn--primary', () => closePanel()),
    btn('重开本卷', 'btn--ghost', () => restartCase()),
  );
  info.append(acts);
  vol1.append(thumb, info);

  const vol2 = h('article', 'vol vol--locked');
  const lock = h('div', 'vol__lock', 'LOCKED');
  const info2 = h('div', 'vol__info');
  info2.append(
    h('span', 'kicker', 'VOL.02 · 筹备中'),
    h('h3', undefined, '《霓虹医院》'),
    h('p', undefined, '一栋只在夜里营业的医院，和一份永远不会出院的病历。'),
    h('p', 'vol__note', '第二卷尚未开放。本卷的命题与线索不会被继承。'),
  );
  vol2.append(lock, info2);

  const archive = h('section', 'archive');
  archive.append(h('h4', undefined, '结局归档'));
  const grid = h('div', 'archive__grid');
  for (const ending of ALL_ENDINGS) {
    const got = endings.includes(ending.title);
    const card = h('div', `archive__card ${got ? 'is-got' : ''}`);
    card.append(h('span', 'kicker', got ? 'ARCHIVED' : 'UNKNOWN'), h('strong', undefined, got ? ending.title : '？？？'));
    card.append(h('p', undefined, got ? ending.line : '尚未抵达这个答案。'));
    grid.append(card);
  }
  archive.append(grid);

  const foot = h('div', 'panel__foot');
  foot.append(
    btn('设置', 'btn--ghost', () => openPanel('settings')),
    btn('回到主界面', 'btn--ghost', () => {
      game.screen = 'cover';
      game.panel = 'none';
      notify();
    }),
  );
  root.append(vol1, vol2, archive, foot);
}

function restartCase(): void {
  if (!window.confirm('重开《再见之前》？当前副本进度会被覆盖，已归档结局会保留。')) return;
  game.save.case = createCase();
  game.panel = 'none';
  game.screen = 'intro';
  saveGame();
  resetWorld();
  notify();
}

function buildInterrogationData(): DialogueData {
  return {
    left: {
      name: '你',
      portrait: game.save.profile.gender === 'f' ? BUSTS.adminF : BUSTS.adminM,
    },
    right: { name: '问询记录' },
    options: (game.save.case?.interviews ?? []).map((entry, index) => ({
      id: String(index),
      text: entry.question,
      reply: `${entry.speaker}${entry.impression ? '（个人判断）' : ''}：${entry.reply}`,
      tone: entry.verdict === 'yes' || entry.verdict === 'no' ? entry.verdict : 'pending',
    })),
  };
}

function buildClueInventoryData(): InventoryData {
  return {
    title: '线索背包',
    subtitle: 'EVIDENCE BAG',
    clues: bagItems().map((item) => ({
      id: `evt:${item.id}`,
      title: item.name,
      summary: item.text[0] ?? item.clue,
      description: (item.quest ? [...item.text, `委托「${item.quest.title}」`] : item.text).join('\n'),
      location: item.place,
      quantity: 1,
    })),
  };
}

function buildTruth(root: HTMLElement): void {
  const c = getCase();
  if (!truthRoomUnlocked()) {
    const box = h('div', 'truth__locked');
    box.append(h('p', undefined, LOCKED_LOCATION_MESSAGE));
    root.append(box);
    return;
  }
  const intro = h('div', 'truth__intro');
  for (const line of TRUTH_START) intro.append(h('p', undefined, line));
  root.append(intro);

  const layout = h('div', 'truth');
  const slots = h('section', 'truth__slots');
  slots.append(h('h4', undefined, '七项复核事实'));
  for (const slot of TRUTH_SLOTS) {
    const card = h('div', 'slot');
    card.dataset.slot = slot.id;
    const head = h('div', 'slot__head');
    head.append(h('span', 'slot__id', slot.id), h('strong', undefined, slot.title));
    const coreProp = PROP_BY_ID[slot.coreProp];
    const chip = h('span', 'slot__state', '');
    card.append(head, h('p', 'slot__short', slot.missing), chip);
    if (coreProp) card.append(h('span', 'slot__core', `关联命题：${coreProp.short}`));
    slots.append(card);
  }

  const composer = h('section', 'truth__composer');
  const label = h('label', 'truth__label', '用你自己的话，说明“再见事件”的完整真相');
  const area = h('textarea', 'truth__input');
  area.rows = 8;
  area.maxLength = 900;
  area.placeholder = '结合物证和证词，说明事件经过。';
  area.value = c.truth.statement ?? '';
  const row = h('div', 'truth__row');
  const count = h('span', 'truth__count', `${c.truth.attempts} 次提交`);
  const submit = btn('提交真相', 'btn--primary', async () => {
    const text = area.value.trim();
    if (text.length < 6) {
      feedback.textContent = '太短了。至少把结果、代价与动机说清楚。';
      feedback.className = 'truth__feedback is-warn';
      return;
    }
    submit.disabled = true;
    submit.textContent = '判定中…';
    feedback.textContent = '正在比对你陈述中的事实…';
    feedback.className = 'truth__feedback';
    const out = await submitTruth(text);
    submit.disabled = out.solved;
    area.readOnly = out.solved;
    submit.textContent = '提交真相';
    count.textContent = `${getCase().truth.attempts} 次提交`;
    feedback.textContent = out.feedback;
    feedback.className = `truth__feedback ${out.solved ? 'is-ok' : 'is-warn'}`;
    if (out.aiUsed) feedback.append(h('span', 'truth__ai', '（AI 语义兜底已启用）'));
    refreshTruth();
    if (out.solved) notify();
  });
  submit.disabled = c.truth.solved;
  area.readOnly = c.truth.solved;
  row.append(count, submit);
  const feedback = h('div', 'truth__feedback');
  composer.append(label, area, row, feedback);
  const final = h('div', 'truth__final');
  final.id = 'truthFinal';
  composer.append(final);
  layout.append(slots, composer);
  root.append(layout);
}

function refreshTruth(): void {
  if (game.panel !== 'truth') return;
  const c = getCase();
  const hits = new Set(c.truth.lastHits);
  for (const slot of TRUTH_SLOTS) {
    const el = panelLayer.querySelector<HTMLElement>(`[data-slot="${slot.id}"]`);
    if (!el) continue;
    const hit = hits.has(slot.id);
    el.classList.toggle('is-hit', hit);
    const state = el.querySelector<HTMLElement>('.slot__state');
    if (state) state.textContent = hit ? '已覆盖' : '未覆盖';
  }
  const final = panelLayer.querySelector<HTMLElement>('#truthFinal');
  if (!final) return;
  if (!c.truth.solved || c.truth.ending) {
    if (!c.truth.ending) {
      final.innerHTML = '';
    }
    return;
  }
  if (final.dataset.built === '1') return;
  final.dataset.built = '1';
  clear(final);
  const q = h('div', 'finalq');
  q.append(
    h('span', 'kicker', 'FINAL QUESTION'),
    h('h3', undefined, '当一个人的一切都被迁移到 AI 上，她还是原来的那个人吗？'),
  );
  const response = h('textarea', 'truth__input');
  response.rows = 3;
  response.maxLength = 120;
  response.placeholder = '写下你的回答，带给陈启衡。';
  response.setAttribute('aria-label', '回答最后的问题');
  const send = btn('带给陈启衡', 'btn--primary', async () => {
    if (!response.value.trim()) { response.focus(); return; }
    send.disabled = true;
    send.textContent = '记录中…';
    if (!await respondToEnding(response.value)) {
      send.disabled = false;
      send.textContent = '带给陈启衡';
    }
  });
  q.append(response, send);
  final.append(q);
}

function buildSettings(root: HTMLElement): void {
  const settings = game.settings;
  const form = h('div', 'settings');

  const typing = h('section', 'setrow');
  const tlabel = h('div', 'setrow__label');
  tlabel.append(h('strong', undefined, '文字速度'), h('small', undefined, '影响对话打字机速度'));
  const select = h('select', 'field');
  for (const [value, text] of [
    ['slow', '慢'],
    ['normal', '标准'],
    ['fast', '快'],
    ['instant', '立即显示'],
  ] as const) {
    const opt = h('option', undefined, text);
    opt.value = value;
    select.append(opt);
  }
  select.value = settings.typingSpeed;
  select.addEventListener('change', () => {
    settings.typingSpeed = select.value as typeof settings.typingSpeed;
    saveSettings();
  });
  typing.append(tlabel, select);

  const ai = h('section', 'setrow setrow--stack');
  const aiLabel = h('div', 'setrow__label');
  aiLabel.append(h('strong', undefined, 'AI 语义兜底'), h('small', undefined, '本地命题库优先。只有无法匹配的问法才会发送给 AI，并写回缓存。离线时退化为“不知道 / 换个问法”。'));
  const toggle = h('label', 'switch');
  const check = h('input');
  check.type = 'checkbox';
  check.checked = settings.aiJudge;
  const aiState = h('span', undefined, settings.aiJudge ? '已启用' : '已关闭');
  toggle.append(check, h('span', 'switch__track'), aiState);
  ai.append(aiLabel, toggle);
  root.append(form);
  form.append(typing, ai);

  const custom = h('section', 'setrow setrow--stack');
  custom.append(
    h('div', 'setrow__label'),
  );
  const clabel = qs(custom, '.setrow__label');
  clabel.append(h('strong', undefined, '个人 AI 通道（可选）'), h('small', undefined, '填写自己的服务地址、模型名和 API Key。留空时使用游戏的本地规则。'));
  const fields = h('div', 'setgrid');
  const base = h('input', 'field');
  base.placeholder = 'Base URL，例如 https://api.openai.com/v1';
  base.value = settings.aiBaseUrl;
  base.addEventListener('change', () => {
    settings.aiBaseUrl = base.value.trim();
    saveSettings();
  });
  const model = h('input', 'field');
  model.placeholder = '模型名，例如 gpt-4o-mini';
  model.value = settings.aiModel;
  model.addEventListener('change', () => {
    settings.aiModel = model.value.trim();
    saveSettings();
  });
  const key = h('input', 'field');
  key.type = 'password';
  key.autocomplete = 'new-password';
  key.spellcheck = false;
  key.placeholder = 'API Key（仅存本地）';
  key.value = settings.aiKey;
  key.addEventListener('change', () => {
    settings.aiKey = key.value.trim();
    saveSettings();
  });
  fields.append(base, model, key);
  const testRow = h('div', 'setrow__actions');
  const testBtn = btn('测试通道', 'btn--ghost btn--sm');
  const status = () => !hasAiConnectionSettings() ? '请填写服务地址、模型名和 API Key。'
    : settings.aiJudge ? '本地优先，AI 仅兜底。' : 'AI 兜底已关闭。';
  const testOut = h('span', 'setrow__status', status());
  const resetStatus = () => {
    testOut.textContent = status();
    testOut.className = 'setrow__status';
  };
  for (const field of [base, model, key]) field.addEventListener('change', resetStatus);
  check.addEventListener('change', () => {
    settings.aiJudge = check.checked;
    aiState.textContent = check.checked ? '已启用' : '已关闭';
    resetStatus();
    saveSettings();
  });
  testBtn.addEventListener('click', async () => {
    if (!hasAiConnectionSettings()) {
      resetStatus();
      return;
    }
    testBtn.disabled = true;
    testOut.textContent = '测试中…';
    const out = await chat([{ role: 'user', content: '这是连接测试，请回复“连接成功”。' }], 32);
    testBtn.disabled = false;
    testOut.textContent = out ? '连接可用。' : '通道不可用或超时，请检查服务地址、模型名和 API Key。';
    testOut.className = `setrow__status ${out ? 'is-ok' : 'is-warn'}`;
  });
  testRow.append(testBtn, testOut);
  custom.append(fields, testRow);
  form.append(custom);

  const controls = h('section', 'setrow setrow--stack');
  const cl = h('div', 'setrow__label');
  cl.append(h('strong', undefined, '操作'), h('small', undefined, '键鼠与触屏'));
  const keys = h('div', 'keys');
  keys.append(
    h('span', 'keycap', 'WASD'),
    h('span', undefined, '移动'),
    h('span', 'keycap', 'Shift'),
    h('span', undefined, '疾跑'),
    h('span', 'keycap', '拖拽'),
    h('span', undefined, '旋转视角（仅街区）'),
    h('span', 'keycap', '滚轮'),
    h('span', undefined, '缩放（仅街区）'),
    h('span', 'keycap', 'E'),
    h('span', undefined, '互动'),
    h('span', 'keycap', 'B / C / H'),
    h('span', undefined, '推理板 / 线索 / 大厅'),
  );
  controls.append(cl, keys);

  const restart = h('section', 'setrow setrow--danger');
  const rl = h('div', 'setrow__label');
  rl.append(h('strong', undefined, '重新开始本卷'), h('small', undefined, '只重置《再见之前》的进度，已归档结局保留。'));
  const restartBtn = btn('重开本卷', 'btn--danger btn--sm', () => restartCase());
  restart.append(rl, restartBtn);

  const danger = h('section', 'setrow setrow--danger');
  const dl = h('div', 'setrow__label');
  dl.append(h('strong', undefined, '清除本地存档'), h('small', undefined, '存档只保存在此浏览器。清除后无法恢复。'));
  const clearBtn = btn('清除存档', 'btn--danger btn--sm', () => {
    if (!window.confirm('清除本地存档？当前副本进度与已归档结局都会消失。')) return;
    localStorage.removeItem(SAVE_KEY);
    window.location.reload();
  });
  danger.append(dl, clearBtn);

  form.append(controls, restart, danger);
  const foot = h('div', 'panel__foot');
  foot.append(
    h('span', 'panel__note', 'API Key 保存在当前浏览器，AI 请求直连你填写的服务。'),
    btn('完成', 'btn--primary', () => closePanel()),
  );
  form.append(foot);
}

function openDossier(out: EvidenceOutcome, kicker: string): void {
  dismissModal();
  game.modalOpen = true;
  modalLayer.classList.remove('is-hidden');
  modalLayer.innerHTML = '';
  const scrim = h('div', 'modal__scrim');
  scrim.addEventListener('click', () => closeDossier());
  const card = h('article', `modal dma-root dma-dossier ${out.locked ? 'is-locked' : ''}`);
  const head = h('header', 'modal__head');
  const title = h('div');
  title.append(h('span', 'kicker', kicker), h('h2', undefined, out.title));
  const close = h('button', 'iconbtn', '×');
  close.type = 'button';
  close.setAttribute('aria-label', '关闭');
  close.addEventListener('click', () => closeDossier());
  head.append(title, close);
  card.append(head);
  const body = h('div', 'modal__body');
  for (const line of out.lines) body.append(h('p', undefined, line));
  if (out.footage) {
    const video = h('video');
    video.src = cutsceneUrl;
    video.controls = true;
    video.playsInline = true;
    video.muted = true;
    video.preload = 'none';
    video.style.width = '100%';
    video.setAttribute('aria-label', '病房监控录像');
    body.append(video);
  }
  card.append(body);
  if (out.grants.length) {
    const box = h('div', 'modal__grants');
    box.append(h('span', 'kicker', '本次更新'));
    const chips = h('div', 'chips');
    for (const grant of out.grants) chips.append(h('span', 'tag tag--yes', grant));
    box.append(chips);
    card.append(box);
  }
  if (out.clue) {
    const clue = h('div', 'modal__clue');
    clue.append(h('span', 'kicker', '线索'), h('p', undefined, out.clue));
    card.append(clue);
  }
  if (out.collected) {
    card.append(h('div', 'modal__stored', out.keptInScene ? '已收入线索背包 · 可在现场复查' : '已收入线索背包 · 现场标记已移除'));
  }
  const foot = h('div', 'modal__foot');
  if (out.openTruth) {
    foot.append(
      btn('进入真相室', 'btn--primary', () => {
        closeDossier();
        handleAct('truth');
      }),
    );
  }
  if (out.collected) {
    foot.append(
      btn('打开背包', 'btn--ghost', () => {
        closeDossier();
        openPanel('clues');
      }),
    );
  }
  foot.append(btn(out.collected ? '收好' : '合上档案', out.collected ? 'btn--primary' : 'btn--ghost', () => closeDossier()));
  card.append(foot);
  modalLayer.append(scrim, card);
  notify();
}

function dismissModal(): void {
  modalLayer.classList.add('is-hidden');
  modalLayer.innerHTML = '';
  game.modalOpen = false;
}

function closeDossier(): void {
  dismissModal();
  notify();
}

function renderModalState(): void {
  modalLayer.classList.toggle('is-hidden', !game.modalOpen);
}

function unmountEnding(): void {
  if (endingUnbind) {
    const off = endingUnbind;
    endingUnbind = null;
    off();
  }
  if (endingLayer.dataset.built === '1') {
    endingLayer.dataset.built = '';
    endingLayer.innerHTML = '';
  }
  duckBgm(false);
}

function renderEnding(): void {
  const c = game.save.case;
  const ending = c?.truth.ending ? ENDINGS[c.truth.ending] : null;
  if (!ending) return;
  if (endingLayer.dataset.built === '1') return;
  endingLayer.dataset.built = '1';
  endingLayer.innerHTML = '';
  endingLayer.innerHTML = endingVideoHtml(ending.id);
  const root = endingLayer.querySelector<HTMLElement>('[data-ev-root]');
  if (!root) return;
  // 结局视频自带原声，压低 BGM
  duckBgm(true);
  endingUnbind = bindEndingVideo(root, {
    done: () => {
      // 副本结束：清空当前副本进度（已归档结局保留），回到主界面
      game.save.case = null;
      game.save.meta.completed = true;
      saveGame();
      resetWorld();
      game.panel = 'none';
      game.screen = 'cover';
      notify();
    },
  });
}
