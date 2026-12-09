export type Gender = 'm' | 'f';
export type Verdict = 'yes' | 'no' | 'unknown' | 'irrelevant' | 'compound' | 'unrecovered' | 'ambiguous' | 'locked' | 'special' | 'unavailable';
export type Knowledge = 'yes' | 'no' | 'unknown' | 'unrecovered' | 'belief-yes' | 'belief-no';
export type NpcId = 'lin' | 'wei' | 'shao' | 'chen' | 'ai' | 'zhou' | 'young' | 'teacher';
export type AreaId = 'street' | 'hospital' | 'ward' | 'apartment' | 'school' | 'migration';

export type LayeredIndoorArea = 'hospital' | 'ward' | 'apartment' | 'migration';

export function isLayeredIndoorArea(area: AreaId): area is LayeredIndoorArea {
  return area === 'hospital' || area === 'ward' || area === 'apartment' || area === 'migration';
}
export type NodeId =
  | 'hospital'
  | 'apartment'
  | 'school'
  | 'studio'
  | 'store'
  | 'station'
  | 'migration'
  | 'crossing';
export type Screen = 'boot' | 'cover' | 'cutscene' | 'intro' | 'game' | 'ending';
export type Panel = 'none' | 'hub' | 'board' | 'truth' | 'settings' | 'clues';
export type QuestState = 'locked' | 'active' | 'ready' | 'done';
export type PropStatus = 'unseen' | 'pending' | 'confirmed' | 'excluded' | 'unverifiable';

export interface AnswerRecord {
  source: NpcId | 'evidence' | 'ai';
  verdict: 'yes' | 'no';
  weight: number;
  testimony: boolean;
  at: number;
}

export interface InterviewRecord {
  eventId?: string;
  question: string;
  speaker: string;
  verdict: Verdict;
  reply: string;
  propId?: string;
  stance?: 'yes' | 'no';
  impression?: boolean;
}

export interface NpcCaseState {
  met: boolean;
  stability: number;
  gifts: number;
  lastGiftAt: number;
  asked: string[];
}

export interface CaseState {
  startedAt: number;
  introSeen: boolean;
  openingLine: number | null;
  visitedCrossing: boolean;
  node: NodeId;
  area: AreaId;
  street: { x: number; z: number; yaw: number };
  indoor: { x: number; y: number };
  visitedNodes: NodeId[];
  npcs: Record<NpcId, NpcCaseState>;
  answers: Record<string, AnswerRecord[]>;
  interviews: InterviewRecord[];
  seenProps: string[];
  clues: string[];
  quests: Record<string, QuestState>;
  flags: Record<string, boolean | number | string>;
  truth: {
    attempts: number;
    solved: boolean;
    ending?: 'yes' | 'no' | 'unknown';
    lastHits: string[];
    statement?: string;
  };
  log: Array<{ at: number; who: string; text: string; kind: 'answer' | 'event' | 'system' }>;
  map: { w: number; h: number; collapsed: boolean; x?: number; y?: number };
}

export interface Profile {
  name: string;
  gender: Gender;
}

export interface MetaState {
  createdAt: number;
  updatedAt: number;
  endings: string[];
  completed: boolean;
}

export interface SaveDataV4 {
  version: 4;
  profile: Profile;
  case: CaseState | null;
  meta: MetaState;
}

export interface Settings {
  typingSpeed: 'slow' | 'normal' | 'fast' | 'instant';
  aiJudge: boolean;
  aiBaseUrl: string;
  aiModel: string;
  aiKey: string;
}

export const SAVE_KEY = 'reset_save_v4';
export const SETTINGS_KEY = 'reset_settings_v2';

export const CASE_OPENING_LINES = [
  '本次副本目标人：陈启衡。',
  '任务目标：复核一起有关陈启衡妻子——许真仪的生命维持终止事件，确认代理签字人陈启衡是否存在违法行为、设备关闭是否合规。',
  '大概了解了，那么就开始调查吧。',
  '先去医院看看吧。',
] as const;

export const NPC_IDS: NpcId[] = ['lin', 'wei', 'shao', 'chen', 'ai', 'zhou', 'young', 'teacher'];

export function uid(prefix = 'id'): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 9)}_${Date.now().toString(36)}`;
}

export function defaultSettings(): Settings {
  return {
    typingSpeed: 'normal',
    aiJudge: true,
    aiBaseUrl: 'https://api.openai.com/v1',
    aiModel: 'gpt-4o-mini',
    aiKey: '',
  };
}

function defaultNpcs(): Record<NpcId, NpcCaseState> {
  return Object.fromEntries(
    NPC_IDS.map((id) => [id, { met: false, stability: 100, gifts: 0, lastGiftAt: 0, asked: [] as string[] }]),
  ) as unknown as Record<NpcId, NpcCaseState>;
}

export function createCase(): CaseState {
  const now = Date.now();
  return {
    startedAt: now,
    introSeen: false,
    openingLine: 0,
    visitedCrossing: false,
    node: 'hospital',
    area: 'street',
    street: { x: 0, z: 180, yaw: 0.1 },
    indoor: { x: 220, y: 860 },
    visitedNodes: [],
    npcs: defaultNpcs(),
    answers: {},
    interviews: [],
    seenProps: [],
    clues: [],
    quests: {},
    flags: { nodes_seen: 'hospital', case_flow: true },
    truth: { attempts: 0, solved: false, lastHits: [] },
    log: [],
    map: { ...DEFAULT_MAP, collapsed: false },
  };
}

const DEFAULT_MAP = { w: 480, h: 440 };

/** Saves written before the HUD reskin stored an older default size; lift them to the current default. */
function normalizeMap(map: { w: number; h: number; collapsed: boolean; x?: number; y?: number }): { w: number; h: number; collapsed: boolean; x?: number; y?: number } {
  if ((map.w === 250 && map.h === 160) || (map.w === 460 && map.h === 340)) {
    return { ...DEFAULT_MAP, collapsed: map.collapsed, x: map.x, y: map.y };
  }
  return map;
}

export function defaultMeta(): MetaState {
  const now = Date.now();
  return { createdAt: now, updatedAt: now, endings: [], completed: false };
}

export function defaultSave(): SaveDataV4 {
  return { version: 4, profile: { name: '', gender: 'f' }, case: null, meta: defaultMeta() };
}

export function loadSave(): SaveDataV4 {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (raw) {
      const data = JSON.parse(raw) as Partial<SaveDataV4>;
      if (data && data.version === 4 && data.meta && data.profile) {
        return {
          version: 4,
          profile: { name: String(data.profile.name || ''), gender: data.profile.gender === 'f' ? 'f' : 'm' },
          case: data.case ? migrateCase(data.case) : null,
          meta: { ...defaultMeta(), ...data.meta, endings: Array.isArray(data.meta.endings) ? data.meta.endings : [] },
        };
      }
    }
  } catch {
    // ignore corrupt saves
  }
  return defaultSave();
}

function migrateCase(raw: Partial<CaseState>): CaseState {
  const base = createCase();
  const currentFlow = raw.flags?.case_flow === true;
  const openingLine = typeof raw.openingLine === 'number' && Number.isInteger(raw.openingLine)
    && raw.openingLine >= 0 && raw.openingLine < CASE_OPENING_LINES.length ? raw.openingLine : raw.introSeen ? null : 0;
  const npcs = { ...base.npcs, ...(raw.npcs ?? {}) };
  for (const id of NPC_IDS) {
    npcs[id] = { ...base.npcs[id], ...(npcs[id] ?? {}) };
  }
  return {
    ...base,
    ...raw,
    openingLine,
    area: openingLine !== null ? base.area : !currentFlow || raw.area === 'school' ? 'hospital' : raw.area ?? 'hospital',
    node: openingLine !== null || !currentFlow || raw.node === 'school' ? base.node : raw.node ?? base.node,
    street: openingLine !== null ? base.street : { ...base.street, ...(raw.street ?? {}) },
    indoor: { ...base.indoor, ...(raw.indoor ?? {}) },
    npcs,
    answers: raw.answers ?? {},
    interviews: Array.isArray(raw.interviews) ? raw.interviews : restoreInterviews(raw.log),
    seenProps: Array.isArray(raw.seenProps) ? raw.seenProps : [],
    clues: Array.isArray(raw.clues) ? raw.clues : [],
    quests: raw.quests ?? {},
    flags: currentFlow ? raw.flags ?? base.flags : { ...raw.flags, ...base.flags, hospital_layout: false },
    truth: currentFlow ? { ...base.truth, ...raw.truth } : base.truth,
    log: Array.isArray(raw.log) ? raw.log.slice(-60) : [],
    map: normalizeMap({ ...base.map, ...(raw.map ?? {}) }),
  };
}

function restoreInterviews(log: CaseState['log'] | undefined): InterviewRecord[] {
  if (!Array.isArray(log)) return [];
  const interviews: InterviewRecord[] = [];
  for (const entry of log) {
    if (entry.kind !== 'answer') continue;
    const asked = /^你问「(.+)」：(.+?)回答「(不知道|不相关)」$/.exec(entry.text);
    if (asked) {
      const [, question, speaker, reply] = asked;
      interviews.push({ question, speaker, verdict: reply === '不知道' ? 'unknown' : 'irrelevant', reply });
      continue;
    }
    const answered = /^(.+?)回答「(是|不是)」：(.+)$/.exec(entry.text);
    if (answered && answered[1] === entry.who) {
      const [, speaker, reply, question] = answered;
      interviews.push({ question, speaker, verdict: reply === '是' ? 'yes' : 'no', reply });
    }
  }
  return interviews;
}

export function loadSettings(): Settings {
  const base = defaultSettings();
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return base;
    const data = JSON.parse(raw) as Partial<Settings>;
    return {
      ...base,
      ...data,
      aiJudge: data.aiJudge !== false,
      typingSpeed:
        data.typingSpeed === 'slow' || data.typingSpeed === 'fast' || data.typingSpeed === 'instant'
          ? data.typingSpeed
          : 'normal',
      aiBaseUrl: typeof data.aiBaseUrl === 'string' ? data.aiBaseUrl : base.aiBaseUrl,
      aiModel: typeof data.aiModel === 'string' ? data.aiModel : base.aiModel,
      aiKey: typeof data.aiKey === 'string' ? data.aiKey : '',
    };
  } catch {
    return base;
  }
}

export interface GameState {
  save: SaveDataV4;
  settings: Settings;
  screen: Screen;
  panel: Panel;
  toast: string;
  toastTimer: number | null;
  activeNpc: NpcId | null;
  dialogOpen: boolean;
  modalOpen: boolean;
  aiBusy: boolean;
  aiStatus: string;
  truthFeedback: string | null;
}

export const game: GameState = {
  save: loadSave(),
  settings: loadSettings(),
  screen: 'boot',
  panel: 'none',
  toast: '',
  toastTimer: null,
  activeNpc: null,
  dialogOpen: false,
  modalOpen: false,
  aiBusy: false,
  aiStatus: '',
  truthFeedback: null,
};

type Listener = (state: GameState) => void;
const listeners = new Set<Listener>();

export function subscribe(listener: Listener): void {
  listeners.add(listener);
}

export function saveGame(): void {
  try {
    game.save.meta.updatedAt = Date.now();
    localStorage.setItem(SAVE_KEY, JSON.stringify(game.save));
  } catch {
    // storage unavailable
  }
}

export function saveSettings(): void {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(game.settings));
  } catch {
    // ignore
  }
}

export function notify(): void {
  saveGame();
  for (const listener of listeners) listener(game);
}

export function setToast(text: string, ms = 2800): void {
  game.toast = text;
  if (game.toastTimer !== null) window.clearTimeout(game.toastTimer);
  game.toastTimer = window.setTimeout(() => {
    game.toast = '';
    game.toastTimer = null;
    notify();
  }, ms);
  notify();
}

export function getCase(): CaseState {
  if (!game.save.case) game.save.case = createCase();
  return game.save.case;
}

export function propRecords(id: string): AnswerRecord[] {
  const c = game.save.case;
  return c?.answers[id] ?? [];
}

export function propStatus(id: string, unverifiable = false): PropStatus {
  const c = game.save.case;
  if (!c || !c.seenProps.includes(id)) return 'unseen';
  if (unverifiable) return 'unverifiable';
  const records = c.answers[id] ?? [];
  let yes = 0;
  let no = 0;
  for (const r of records) {
    if (r.testimony || r.source === 'ai') continue;
    if (r.verdict === 'yes') yes += 1;
    else no += 1;
  }
  if (yes >= 2) return 'confirmed';
  if (no >= 2) return 'excluded';
  return 'pending';
}

export function recordAnswer(
  propId: string,
  source: AnswerRecord['source'],
  verdict: 'yes' | 'no',
  weight: number,
  testimony: boolean,
): void {
  const c = getCase();
  const list = c.answers[propId] ?? [];
  if (source !== 'ai') {
    const existing = list.find((r) => r.source === source);
    if (existing) {
      existing.verdict = verdict;
      existing.weight = weight;
      existing.testimony = testimony;
      existing.at = Date.now();
    } else {
      list.push({ source, verdict, weight, testimony, at: Date.now() });
    }
  } else {
    list.push({ source, verdict, weight, testimony, at: Date.now() });
  }
  c.answers[propId] = list;
  if (!c.seenProps.includes(propId)) c.seenProps.push(propId);
}

export function addClue(id: string): void {
  const c = getCase();
  if (!c.clues.includes(id)) {
    c.clues.push(id);
  }
}

export function markSeen(propId: string): void {
  const c = getCase();
  if (!c.seenProps.includes(propId)) c.seenProps.push(propId);
}

export function addLog(who: string, text: string, kind: 'answer' | 'event' | 'system' = 'event'): void {
  const c = getCase();
  c.log.push({ at: Date.now(), who, text, kind });
  if (c.log.length > 60) c.log.splice(0, c.log.length - 60);
}

export function setQuest(id: string, state: QuestState): void {
  const c = getCase();
  if (c.quests[id] === 'done') return;
  c.quests[id] = state;
}

export function questState(id: string): QuestState {
  return game.save.case?.quests[id] ?? 'locked';
}

export function getFlag(key: string): boolean | number | string | undefined {
  return game.save.case?.flags[key];
}

export function setFlag(key: string, value: boolean | number | string): void {
  getCase().flags[key] = value;
}

const CORE = ['P_PLANT', 'P_DESTRUCTIVE', 'P_TRANSFER_FEE', 'P_AFFAIR', 'P_WORK_CONTACT', 'P_TIMELINE', 'P_AI_CARRIER'];

export function coreFacts(): Array<{ id: string; status: PropStatus }> {
  return CORE.map((id) => ({ id, status: propStatus(id) }));
}

export function coreConfirmedCount(): number {
  return CORE.filter((id) => propStatus(id) === (id === 'P_AFFAIR' ? 'excluded' : 'confirmed')).length;
}

export function isCore(id: string): boolean {
  return CORE.includes(id);
}
