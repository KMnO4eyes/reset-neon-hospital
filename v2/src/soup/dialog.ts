import { BUSTS, NPC_BY_ID, QUEST_BY_ID, QUEST_BY_NPC, TALE, type QuestDef } from './content';
import { mountDialogue } from '../dialogue';
import { clear, h } from './dom';
import {
  acceptQuest,
  askNpc,
  meetNpc,
  questLock,
  turnInQuest,
  type AskResult,
  type QuestLock,
} from './judge';
import {
  game,
  getCase,
  notify,
  questState,
  setToast,
  uid,
  type NpcId,
  type Verdict,
} from './model';

const VERDICT_META: Record<Verdict, { label: string; cls: string }> = {
  yes: { label: '是', cls: 'yes' },
  no: { label: '不是', cls: 'no' },
  unknown: { label: '不知道', cls: 'unknown' },
  irrelevant: { label: '不相关', cls: 'irrelevant' },
  unrecovered: { label: '记忆尚未恢复', cls: 'unrecovered' },
  compound: { label: '复合问题', cls: 'warn' },
  ambiguous: { label: '指代不明', cls: 'ambiguous' },
  locked: { label: '委托未完成', cls: 'locked' },
  special: { label: '特殊回应', cls: 'unknown' },
  unavailable: { label: '问询可重试', cls: 'warn' },
};

function typingDelay(): number {
  const speed = game.settings.typingSpeed;
  if (speed === 'instant') return 0;
  if (speed === 'fast') return 12;
  if (speed === 'slow') return 38;
  return 24;
}

function questOnlyAsk(lock: QuestLock | null): boolean {
  return Boolean(lock && lock.state !== 'locked' && lock.quest.askProps?.length);
}

function stepDone(quest: QuestDef, index: number, state: string): boolean {
  if (state === 'done') return true;
  if (quest.askProps) return getCase().npcs[quest.npc].asked.includes(quest.askProps[index]);
  return state === 'ready' && index < quest.steps.length - 1;
}

function greeting(npcId: NpcId): string {
  const lock = questLock(npcId);
  if (!lock) return '“还有想问的吗？”';
  if (lock.state === 'locked') return '“在你问我之前……能先帮我一件事吗？”';
  if (lock.state === 'ready') return '“……你找到了？”';
  if (questOnlyAsk(lock)) return '“问吧。只问那两个问题。”';
  return '“事情办得怎么样了？”';
}

export class DialogController {
  private root: HTMLElement | null = null;
  private npcId: NpcId | null = null;
  private dialogueView: ReturnType<typeof mountDialogue> | null = null;
  private feed!: HTMLElement;
  private verdictEl!: HTMLElement;
  private questEl!: HTMLElement;
  private lockEl!: HTMLElement;
  private freeEl!: HTMLElement;
  private input!: HTMLInputElement;
  private sendBtn!: HTMLButtonElement;
  private busy = false;
  private token = 0;
  private currentText = '';
  private currentWho = '';
  private currentKind = 'npc';
  private currentTag: Verdict | undefined;
  private keyHandler: ((e: KeyboardEvent) => void) | null = null;
  private skipTyping: (() => void) | null = null;

  openMonologue(lines: readonly string[], startLine: number, onProgress: (line: number | null) => void): void {
    if (this.root) return;
    let line = startLine;
    const advance = () => {
      line += 1;
      if (line === lines.length) {
        onProgress(null);
        this.close();
        return;
      }
      onProgress(line);
      this.dialogueView?.update({ text: lines[line] });
    };
    const speaker = '玩家（自言自语）';
    game.dialogOpen = true;
    const { layer, host } = this.createScene(speaker, advance);
    layer.classList.add('dlg--monologue');
    this.dialogueView = mountDialogue(host, {
      speaker,
      speakerSide: 'left',
      text: lines[line],
      left: this.playerPortrait(),
    }, { onContinue: advance, advanceOnTextClick: true }, 'scene');
    this.keyHandler = (e) => {
      if (e.key === 'Tab') {
        e.preventDefault();
        layer.querySelector<HTMLButtonElement>('.dma-hospital-next')?.focus();
      } else if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        if (!e.repeat) advance();
      }
    };
    window.addEventListener('keydown', this.keyHandler);
    layer.focus({ preventScroll: true });
  }

  open(npcId: NpcId): void {
    if (this.root && this.npcId === npcId) return;
    this.close(true);
    const npc = NPC_BY_ID[npcId];
    if (!npc) return;
    this.npcId = npcId;
    game.activeNpc = npcId;
    game.dialogOpen = true;
    this.build(npcId);
    const intro = meetNpc(npcId);
    const lines = [...intro];
    if (!intro.length || questLock(npcId)) lines.push(greeting(npcId));
    for (let i = 0; i < lines.length - 1; i += 1) this.addFeed(npc.name, lines[i], 'npc');
    void this.say(npc.name, lines[lines.length - 1], 'npc');
    this.refresh();
    notify();
    this.root?.focus({ preventScroll: true });
  }

  close(silent = false): void {
    if (this.dialogueView) {
      this.dialogueView.destroy();
      this.dialogueView = null;
    }
    if (this.root) {
      this.root.remove();
      this.root = null;
    }
    this.token += 1;
    this.skipTyping = null;
    this.npcId = null;
    this.busy = false;
    this.currentText = '';
    game.dialogOpen = false;
    game.activeNpc = null;
    game.aiBusy = false;
    if (this.keyHandler) {
      window.removeEventListener('keydown', this.keyHandler);
      this.keyHandler = null;
    }
    if (!silent) notify();
  }

  sync(): void {
    if (!this.root) return;
    if (!game.dialogOpen) {
      this.close(true);
      return;
    }
    if (this.npcId && !this.busy) {
      this.renderQuest();
      this.renderAsk();
    }
  }

  private refresh(): void {
    this.renderQuest();
    this.renderAsk();
  }

  private playerPortrait() {
    return { src: game.save.profile.gender === 'f' ? BUSTS.adminF : BUSTS.adminM, alt: '伦理审查员', fade: false };
  }

  private createScene(label: string, onScrim: () => void) {
    const layer = h('div', 'dlg');
    layer.tabIndex = -1;
    layer.setAttribute('role', 'dialog');
    layer.setAttribute('aria-modal', 'true');
    layer.setAttribute('aria-label', label);

    const scrim = h('div', 'dlg__scrim');
    scrim.addEventListener('click', onScrim);

    const stage = h('div', 'dlg__stage');
    const host = h('div', 'dlg__dialogue-host');
    stage.append(host);
    layer.append(scrim, stage);
    document.body.append(layer);
    this.root = layer;
    return { layer, stage, host };
  }

  private build(npcId: NpcId): void {
    const npc = NPC_BY_ID[npcId];
    const { stage, host } = this.createScene(`${npc.name} 对话`, () => this.close());

    const closeBtn = h('button', 'iconbtn dlg__close', '×');
    closeBtn.type = 'button';
    closeBtn.setAttribute('aria-label', '关闭对话');
    closeBtn.addEventListener('click', () => this.close());

    // 委托 / 真相判定 / 委托锁定 / 对话记录：业务逻辑仍会写入，放入离屏隐藏容器，
    // 不再展示在界面右侧（用户要求删除右侧侧栏）。
    const hiddenPanels = h('div', 'dlg__hidden');
    hiddenPanels.hidden = true;

    this.questEl = h('section', 'dlg__quest');
    this.verdictEl = h('div', 'dlg__verdict');
    this.lockEl = h('section', 'dlg__lock');
    const history = h('details', 'dlg__history');
    history.open = !window.matchMedia('(max-width: 760px), (pointer: coarse)').matches;
    history.append(h('summary', undefined, '对话记录'));
    this.feed = h('div', 'dlg__feed');
    history.append(this.feed);
    hiddenPanels.append(this.questEl, this.verdictEl, this.lockEl, history);

    this.freeEl = h('section', 'dlg__askzone dlg__askzone--free');
    this.freeEl.hidden = true;
    const form = h('form', 'dlg__ask');
    this.input = h('input', 'dlg__input');
    this.input.type = 'text';
    this.input.maxLength = 120;
    this.input.autocomplete = 'off';
    this.input.placeholder = '输入你想问的问题';
    this.input.setAttribute('aria-label', '自由提问');
    this.sendBtn = h('button', 'btn btn--primary dlg__send', '提问');
    this.sendBtn.type = 'submit';
    form.append(this.input, this.sendBtn);
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const value = this.input.value.trim();
      if (!value) return;
      this.input.value = '';
      this.hideFreeAsk();
      void this.ask(value);
    });
    this.freeEl.append(form);

    stage.append(this.freeEl, closeBtn, hiddenPanels);

    this.dialogueView = mountDialogue(host, {
      title: TALE.title,
      subtitle: npc.role,
      speaker: npc.name,
      text: '',
      choices: [],
      left: this.playerPortrait(),
      right: { src: npc.portrait ?? npc.bust, alt: npc.name, fade: false },
      background: null,
    }, {
      onChoice: (_index, id) => {
        if (id === '__free') {
          this.showFreeAsk();
          return;
        }
        if (id) void this.ask(id);
      },
      onContinue: () => this.finishTyping(),
    }, 'scene');

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        this.close();
      }
    };
    this.keyHandler = onKey;
    window.addEventListener('keydown', onKey);
  }

  private addFeed(who: string, text: string, kind: 'npc' | 'me' | 'system', tag?: Verdict): void {
    if (!text) return;
    const row = h('div', `dlg__row dlg__row--${kind}`);
    if (kind !== 'system') row.append(h('span', 'dlg__rowwho', who));
    if (tag) {
      const meta = VERDICT_META[tag];
      row.append(h('span', `tag tag--${meta.cls}`, meta.label));
    }
    row.append(h('span', 'dlg__rowtext', text));
    this.feed.append(row);
    while (this.feed.children.length > 30) this.feed.firstElementChild?.remove();
    this.feed.scrollTop = this.feed.scrollHeight;
  }

  private say(who: string, text: string, kind: 'npc' | 'me'): Promise<void> {
    this.commitCurrent();
    this.currentWho = who;
    this.currentKind = kind;
    this.currentTag = undefined;
    return this.typeInto(text);
  }

  private typeInto(text: string): Promise<void> {
    const delay = typingDelay();
    this.token += 1;
    const token = this.token;
    if (delay === 0) {
      this.currentText = text;
      this.renderLine();
      return Promise.resolve();
    }
    return new Promise((resolve) => {
      let i = 0;
      this.currentText = '';
      this.renderLine();
      const timer = window.setInterval(() => {
        if (token !== this.token || !this.root) {
          window.clearInterval(timer);
          resolve();
          return;
        }
        i += 1;
        this.currentText = text.slice(0, i);
        this.renderLine();
        if (i >= text.length) {
          window.clearInterval(timer);
          resolve();
        }
      }, delay);
      this.skipTyping = () => {
        window.clearInterval(timer);
        this.currentText = text;
        this.renderLine();
        resolve();
      };
    });
  }

  private finishTyping(): void {
    if (this.skipTyping) {
      const fn = this.skipTyping;
      this.skipTyping = null;
      fn();
    }
  }

  private commitCurrent(): void {
    if (!this.root) return;
    this.finishTyping();
    if (this.currentText) {
      this.addFeed(this.currentWho, this.currentText, this.currentKind as 'npc' | 'me', this.currentTag);
    }
    this.currentText = '';
    this.currentTag = undefined;
    this.verdictEl.textContent = '';
    this.verdictEl.className = 'dlg__verdict';
  }

  private async ask(raw: string): Promise<void> {
    if (this.busy || !this.npcId || !this.root) return;
    const npcId = this.npcId;
    const npc = NPC_BY_ID[npcId];
    const root = this.root;
    this.hideFreeAsk();
    this.busy = true;
    this.commitCurrent();
    this.addFeed('你', raw, 'me');
    this.setAskDisabled(true);
    this.currentWho = '你';
    this.currentKind = 'me';
    this.currentText = raw;
    this.renderLine();
    game.aiBusy = true;

    const [result] = await Promise.all([
      askNpc(npcId, raw, uid('ask')),
      new Promise<void>((resolve) => window.setTimeout(resolve, 550)),
    ]);
    if (this.root !== root) return;
    game.aiBusy = false;
    this.busy = false;

    this.currentText = '';
    this.renderLine();
    this.showVerdict(result);
    await this.typeLine(result.verdict === 'unavailable' ? '系统' : npc.name, result.text, result.verdict);
    if (this.root !== root) return;
    for (const note of result.confirmations) this.addFeed('推理板', `新确认：${note}`, 'system');
    for (const note of result.unlocks) this.addFeed('地图', `更新：${note}`, 'system');
    this.refresh();
    notify();
  }

  private typeLine(who: string, text: string, tag: Verdict): Promise<void> {
    this.currentWho = who;
    this.currentKind = 'npc';
    this.currentTag = tag;
    return this.typeInto(text);
  }

  private showVerdict(result: AskResult): void {
    const meta = VERDICT_META[result.verdict];
    this.verdictEl.textContent = '';
    this.verdictEl.className = `dlg__verdict is-${meta.cls}`;
    this.verdictEl.append(h('span', `tag tag--${meta.cls} tag--lg`, meta.label));
    if (result.propShort) this.verdictEl.append(h('span', 'dlg__verdictprop', result.propShort));
    if (result.source === 'ai') this.verdictEl.append(h('span', 'dlg__verdictsrc', 'AI 语义兜底'));
    else if (result.source === 'local') this.verdictEl.append(h('span', 'dlg__verdictsrc', '本地命题判定'));
  }

  private setAskDisabled(disabled: boolean): void {
    this.sendBtn.disabled = disabled;
    this.input.disabled = disabled;
    this.syncChoices();
  }

  /** 与 renderAsk 同源的选项来源：委托锁定期为空，其余为话题列表。 */
  private askTopics(): string[] {
    if (!this.npcId) return [];
    const npc = NPC_BY_ID[this.npcId];
    const lock = questLock(this.npcId);
    const limited = questOnlyAsk(lock);
    const blocked = Boolean(lock) && !limited;
    if (blocked) return [];
    return (limited && lock ? lock.quest.askTopics ?? [] : npc.topics).slice(0, 2);
  }

  /** 把话题列表同步成 mountDialogue 的 choices。 */
  private syncChoices(): void {
    if (!this.dialogueView) return;
    const topics = this.askTopics();
    const choices = topics.map((text) => ({ id: text, text, disabled: this.busy }));
    if (topics.length > 0) choices.push({ id: '__free', text: '自由提问', disabled: this.busy });
    this.dialogueView.update({ choices });
  }

  /** 把当前打字机文本与说话人同步到 mountDialogue。 */
  private renderLine(): void {
    if (!this.dialogueView) return;
    this.dialogueView.update({
      speaker: this.currentWho,
      speakerSide: this.currentKind === 'me' ? 'left' : 'right',
      text: this.currentText,
    });
  }

  private renderAsk(): void {
    if (!this.npcId) return;
    const npcId = this.npcId;
    const npc = NPC_BY_ID[npcId];
    const lock = questLock(npcId);
    const blocked = Boolean(lock) && !questOnlyAsk(lock);
    this.lockEl.hidden = !blocked;
    clear(this.lockEl);
    if (blocked && lock) {
      const title =
        lock.state === 'locked' ? '先接受委托' : lock.state === 'ready' ? '可以交付了' : '委托进行中';
      const sub =
        lock.state === 'locked'
          ? `${npc.name}暂时不会回答提问。接受并完成上方的委托后，提问才会解锁。`
          : lock.state === 'ready'
            ? '把找到的东西交给对方，提问就会解锁。'
            : `完成「${lock.quest.title}」后，才能继续向${npc.name}提问。`;
      this.lockEl.append(h('span', 'dlg__lockicon', '锁'), h('strong', undefined, title), h('p', undefined, sub));
    }
    this.setAskDisabled(this.busy);
  }

  private renderQuest(): void {
    if (!this.npcId) return;
    clear(this.questEl);
    const questId = QUEST_BY_NPC[this.npcId];
    const quest = questId ? QUEST_BY_ID[questId] : undefined;
    this.questEl.hidden = !quest;
    if (!quest) return;
    const state = questState(quest.id);
    const box = h('div', `quest quest--${state}`);
    const head = h('div', 'quest__head');
    const tagText = { locked: '新委托', active: '进行中', ready: '可交付', done: '已完成' }[state];
    head.append(h('span', 'quest__tag', tagText), h('strong', 'quest__title', quest.title));
    box.append(head);
    if (state === 'done') {
      box.append(h('p', 'quest__reward', quest.reward));
      this.questEl.append(box);
      return;
    }
    box.append(h('p', 'quest__brief', quest.brief));
    const steps = h('ol', 'quest__steps');
    quest.steps.forEach((step, i) => {
      const li = h('li', stepDone(quest, i, state) ? 'is-done' : undefined, step);
      steps.append(li);
    });
    box.append(steps);
    const actions = h('div', 'quest__actions');
    if (state === 'locked') {
      const accept = h('button', 'btn btn--primary quest__accept', '接受委托');
      accept.type = 'button';
      accept.addEventListener('click', () => this.accept(quest.id));
      actions.append(accept, h('span', 'quest__note', `奖励：${quest.reward}`));
    } else if (state === 'ready' && quest.turnIn) {
      const turn = h('button', 'btn btn--primary quest__turn', '交出你找到的东西');
      turn.type = 'button';
      turn.addEventListener('click', () => this.turnIn(quest.id));
      actions.append(turn);
    } else if (state === 'ready') {
      actions.append(h('span', 'quest__note', '回到现场完成最后一步，委托会自动结束。'));
    } else if (!quest.askProps) {
      actions.append(h('span', 'quest__note', quest.turnIn ? '找到东西后回来交付。已收集的物品在线索背包里。' : '去现场完成这一步。'));
    }
    if (actions.childElementCount) box.append(actions);
    this.questEl.append(box);
  }

  private accept(questId: string): void {
    if (this.busy || !this.npcId) return;
    const npc = NPC_BY_ID[this.npcId];
    const lines = acceptQuest(questId);
    if (!lines.length) return;
    this.commitCurrent();
    for (const line of lines) this.addFeed('委托', line, 'system');
    const q = QUEST_BY_ID[questId];
    const reply = questState(questId) === 'ready'
      ? '“……你已经带来了？”'
      : q?.askProps
        ? '“好。那就先问那两个问题。”'
        : '“谢谢。我在这里等你。”';
    void this.say(npc.name, reply, 'npc');
    this.refresh();
    notify();
  }

  private turnIn(questId: string): void {
    const result = turnInQuest(questId);
    if (!result.ok) {
      setToast(result.lines[0] ?? '还不能交付。');
      return;
    }
    this.busy = true;
    this.commitCurrent();
    void this.say('你', '把找到的东西递过去。', 'me').then(async () => {
      for (let i = 0; i < result.lines.length; i += 1) {
        const text = result.lines[i];
        if (i < result.lines.length - 1) this.addFeed('', text, 'system');
        else await this.say('你', text, 'me');
      }
      this.addFeed('委托', '委托完成：现在可以自由提问了。', 'system');
      this.busy = false;
      this.refresh();
      notify();
    });
  }

  private showFreeAsk(): void {
    if (!this.root || this.busy) return;
    this.freeEl.hidden = false;
    if (!this.isTouch()) this.input.focus({ preventScroll: true });
  }

  private hideFreeAsk(): void {
    this.freeEl.hidden = true;
  }

  private isTouch(): boolean {
    return window.matchMedia('(pointer: coarse)').matches;
  }
}
