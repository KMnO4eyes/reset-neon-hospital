import {dmaElement as el, dmaButton, dmaTitle} from '../dma-ui';
import './exit-dialog.css';
export interface ExitDialogText {
 title?: string; subtitle?: string; question?: string; yesLabel?: string; noLabel?: string;
}
export interface ExitDialogOptions extends ExitDialogText {
 onConfirm: () => void;
 onOpen?: () => void;
 onDismiss?: (reason: 'confirm' | 'cancel' | 'escape' | 'destroy') => void;
}
/** App-level instance. Native top layer blurs and blocks the whole document. */
export function createExitDialog(options: ExitDialogOptions) {
 options = {...options};
 let dead = false;
 let opener: HTMLElement | null = null;
 const dialog = el('dialog', 'dma-root dma-exit-dialog');
 const title = dmaTitle(options.title ?? '退出副本', options.subtitle ?? 'LEAVE INSTANCE');
 const uid = 'dma-exit-' + Math.random().toString(36).slice(2);
 title.id = uid;
 const question = el('p', 'dma-exit-question', options.question ?? '是否确定退出副本？');
 question.id = uid + '-question';
 dialog.setAttribute('aria-labelledby', title.id);
 dialog.setAttribute('aria-describedby', question.id);
 const actions = el('div', 'dma-exit-actions');
 const yes = dmaButton({label: options.yesLabel ?? '是', onClick: () => finish('confirm')});
 const no = dmaButton({label: options.noLabel ?? '否', onClick: () => finish('cancel')});
 yes.classList.add('dma-exit-yes');
 no.autofocus = true;
 actions.append(yes, no);
 dialog.append(title, question, actions);
 document.body.append(dialog);
 function finish(reason: 'confirm' | 'cancel' | 'escape' | 'destroy') {
  if (!dialog.open) return;
  dialog.close();
  opener?.focus({preventScroll: true});
  options.onDismiss?.(reason);
  if (reason === 'confirm') options.onConfirm();
 }
 // Keep modal keyboard input out of the host's bubbling game shortcuts.
 dialog.addEventListener('keydown', event => event.stopPropagation());
 dialog.addEventListener('keyup', event => event.stopPropagation());
 dialog.addEventListener('cancel', event => {event.preventDefault(); finish('escape');});
 return {
  open() {
   if (dead || dialog.open) return;
   opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
   options.onOpen?.();
   try {dialog.showModal(); no.focus({preventScroll: true});}
   catch (error) {options.onDismiss?.('cancel'); throw error;}
  },
  update(patch: Partial<ExitDialogText>) {
   if (dead) return;
   // Only display fields can change; event callbacks stay owned by the host.
   for (const key of ['title', 'subtitle', 'question', 'yesLabel', 'noLabel'] as const) {
    if (key in patch) options[key] = patch[key];
   }
   const nextTitle = dmaTitle(options.title ?? '退出副本', options.subtitle ?? 'LEAVE INSTANCE');
   title.replaceChildren(...Array.from(nextTitle.childNodes));
   question.textContent = options.question ?? '是否确定退出副本？';
   yes.querySelector('.dma-label')!.textContent = options.yesLabel ?? '是';
   no.querySelector('.dma-label')!.textContent = options.noLabel ?? '否';
  },
  close() {if (!dead) finish('cancel');},
  destroy() {if (dead) return; dead = true; finish('destroy'); dialog.remove();},
 };
}
