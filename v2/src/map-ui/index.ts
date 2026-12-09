import { dmaElement as el, dmaButton, dmaNavigation, dmaTitle, dmaHUD, dmaDecoration, type DmaButtonOptions } from '../dma-ui';
import './map-ui.css';
export type MapAction = 'location' | 'board' | 'clues' | 'truth' | 'settings' | 'hub' | 'exit';
export interface MapHint { key: string; label: string; subtitle?: string }
export interface MapUIState {
  title: string; titleEnglish: string; dungeon: string; dungeonEnglish: string;
  scene: string; boardCount: string | number; bagCount: string | number;
  truthLocked: boolean; exitLabel: string; exitVisible: boolean;
  visible: boolean; blocked: boolean;
  /** Optional independent, UI-free background URL. Existing Canvas remains untouched. */
  background: string | null;
  hints: readonly MapHint[];
}
export interface MapUIOptions {
  state: MapUIState;
  onAction: (action: MapAction, event: MouseEvent) => void;
}
/** Mount inside the existing positioned world layer, alongside Canvas. No global events. */
export function createMapUI(host: HTMLElement, options: MapUIOptions) {
  let state: MapUIState = { ...options.state, hints: [...options.state.hints] };
  let destroyed = false;
  const root = el('div', 'dma-root dma-map-ui');
  const background = el('div', 'dma-map-background');
  const frame = el('div', 'dma-map-frame');
  root.append(background, frame); host.append(root);
  const actionButtons = new Map<MapAction, HTMLButtonElement>();
  function syncControls() {
    root.hidden = !state.visible;
    root.dataset.blocked = String(state.blocked);
    for (const [action, button] of actionButtons) {
      button.disabled = state.blocked || (action === 'truth' && state.truthLocked);
    }
    const texts: [MapAction, string][] = [
      ['board', '推理板'],
      ['clues', `背包 ${state.bagCount}`],
      ['truth', `真相室${state.truthLocked ? ' 锁' : ''}`],
    ];
    for (const [action, text] of texts) {
      const label = actionButtons.get(action)?.querySelector('.dma-label')?.firstChild;
      if (label && label.textContent !== text) label.textContent = text;
    }
    const truth = actionButtons.get('truth');
    if (truth && state.truthLocked) truth.dataset.locked = 'true';
    else if (truth) delete truth.dataset.locked;
  }
  function render() {
    const focused = [...actionButtons].find(([, button]) => button === document.activeElement)?.[0];
    actionButtons.clear(); frame.replaceChildren();
    root.hidden = !state.visible; root.dataset.blocked = String(state.blocked);
    background.style.backgroundImage = state.background ? `url(${JSON.stringify(state.background)})` : '';
    const ornaments = el('div', 'dma-map-ornaments'); ornaments.setAttribute('aria-hidden', 'true');
    const rings = dmaDecoration(); rings.classList.add('dma-map-orbit');
    const lower = dmaDecoration(); lower.classList.add('dma-map-lower-orbit');
    ornaments.append(rings, lower, el('i','dma-map-slash'), el('i','dma-map-corner'));
    const header = el('header', 'dma-map-header');
    header.append(dmaTitle(state.title, state.titleEnglish, true));
    function button(action: MapAction, data: DmaButtonOptions): DmaButtonOptions {
      return { ...data, disabled: state.blocked || data.disabled, onClick: event => {
        if (!destroyed && !state.blocked && state.visible) options.onAction(action, event);
      }};
    }
    const actions: MapAction[] = ['location','board','clues','truth','settings','hub'];
    const nav = dmaNavigation([
      button('location', {label: state.dungeon, subtitle: state.dungeonEnglish, icon: 'hospital'}),
      button('board', {label: '推理板', subtitle: 'DEDUCTION BOARD', icon: 'board'}),
      button('clues', {label: `背包 ${state.bagCount}`, subtitle: 'INVENTORY', icon: 'bag'}),
      button('truth', {label: `真相室${state.truthLocked ? ' 锁' : ''}`, subtitle: 'TRUTH ROOM', icon: 'lock', locked: state.truthLocked}),
      button('settings', {label: '设置', subtitle: 'SETTINGS', icon: 'settings'}),
      button('hub', {label: '退出', subtitle: 'EXIT', icon: 'back'}),
    ]);
    nav.classList.add('dma-map-nav');
    nav.querySelectorAll<HTMLButtonElement>('button').forEach((b,i) => { const a=actions[i]; if(a) { b.dataset.dmaAction=a; actionButtons.set(a,b); } });
    const loc = nav.querySelector('.dma-label');
    if (loc) { const scene = el('span','dma-map-scene',state.scene); loc.insertBefore(scene,loc.querySelector('small')); }
    header.append(nav);
    const exit = dmaButton(button('exit',{label:state.exitLabel,icon:'back'}));
    exit.classList.add('dma-map-exit'); exit.hidden = !state.exitVisible; actionButtons.set('exit',exit);
    const footer = dmaHUD(state.hints.map(h => ({key:h.key,label:h.label})));
    footer.classList.add('dma-map-footer'); footer.setAttribute('aria-label','操作提示');
    footer.querySelectorAll('span').forEach((item,i) => {const hint=state.hints[i];if(hint?.subtitle)item.append(el('small','dma-map-hint-en',hint.subtitle));});
    footer.append(el('i','dma-map-meter'));
    frame.append(ornaments,header,exit,footer);
    syncControls();
    if (focused) {const b=actionButtons.get(focused);if(b&&!b.disabled&&!b.hidden)b.focus({preventScroll:true});}
  }
  // Keep HUD actions from bubbling into world pointer handlers; empty space passes through.
  const stop = (event: Event) => { if ((event.target as Element).closest('button')) event.stopPropagation(); };
  for (const type of ['pointerdown','pointerup','click','dblclick','wheel','keydown','keyup']) root.addEventListener(type,stop);
  render();
  return {
    element:root,
    update(patch: Partial<MapUIState>) {
      if (destroyed) return;
      const next = { ...state, ...patch };
      const layoutChanged = next.title !== state.title || next.titleEnglish !== state.titleEnglish
        || next.dungeon !== state.dungeon || next.dungeonEnglish !== state.dungeonEnglish
        || next.scene !== state.scene || next.exitLabel !== state.exitLabel
        || next.exitVisible !== state.exitVisible || next.background !== state.background
        || next.hints.length !== state.hints.length || next.hints.some((hint, i) =>
          hint.key !== state.hints[i].key || hint.label !== state.hints[i].label || hint.subtitle !== state.hints[i].subtitle);
      state = next;
      if (layoutChanged) render();
      else syncControls();
    },
    destroy() { if(destroyed)return;destroyed=true;root.remove();actionButtons.clear(); },
  };
}
