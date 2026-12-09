import { aiClassifyNpcQuestion, aiMapQuestion } from './ai';
import { generateNpcLine, judgeNpcQuestion, scoreTruth, type TruthScore } from './ai-pipeline';
import { finalCanon } from './canon-pending';
import { CASE_EVIDENCE_IDS, LOCKED_LOCATION_MESSAGE, advanceFromQuestion, caseAccess, caseObjective, hasEvidence } from './case-flow';
import {
  ENDINGS,
  EVIDENCE_BY_ID,
  GROUND_EVIDENCE,
  NPC_BY_ID,
  PROPS,
  PROP_BY_ID,
  QUEST_BY_ID,
  QUEST_BY_NPC,
  STREET_NODES,
  STREET_NODE_BY_ID,
  TRUTH_SLOTS,
  EVIDENCE,
  confirmedTotal,
  evidenceCollected,
  nodeUnlocked,
  truthRoomUnlocked,
  type EvidenceDef,
  type QuestDef,
  type TruthSlotDef,
} from './content';
import {
  addClue,
  addLog,
  game,
  getCase,
  markSeen,
  notify,
  propStatus,
  questState,
  recordAnswer,
  setFlag,
  setQuest,
  setToast,
  type CaseState,
  type Knowledge,
  type NpcId,
  type Verdict,
} from './model';
import type { NpcIntent, NpcQuestion, Polarity } from './npc-ai.mjs';
import {
  caseNpcKnowledge, claimInfo, hasSeparateQuestions, isDirectedInstruction, isNegated, isOffTopic,
  localNpcClaim, nextNpcIntent, npcReply, resolveLocalIntent, visibleNpcClaims,
} from './npc-rules';

// 诊断/待补充表入口：与 judge.ts 共用同一模块实例，避免测试与 HMR 各持一份状态。
export { aiLog, resetAiLog } from './ai-pipeline';
export { canonPending, fillCanonGap, finalCanon, pendingCanonCount, resetCanonPending } from './canon-pending';

export function normalize(text: string): string {
  return text
    .toLowerCase()
    .replace(/[\s，。！？、,.!?；;：:“”"'‘’（）()《》〈〉【】\[\]\-—…~～]/g, '');
}

const QUAL_BODY = ['病床', '生物', '肉身', '身体', '现实', '床上'];
const QUAL_AI = ['ai', '人工智能', '屏幕', '数字', '载体', '模型', '程序', '终端'];
const QUAL_MEMORY = ['小时候', '年幼', '童年', '记忆里', '过去', '照片'];

function carrierOf(text: string): 'body' | 'ai' | 'memory' | null {
  if (QUAL_AI.some((q) => text.includes(q))) return 'ai';
  if (QUAL_BODY.some((q) => text.includes(q))) return 'body';
  if (QUAL_MEMORY.some((q) => text.includes(q))) return 'memory';
  return null;
}

function verdictOf(k: Knowledge): Verdict {
  if (k === 'yes' || k === 'belief-yes') return 'yes';
  if (k === 'no' || k === 'belief-no') return 'no';
  if (k === 'unrecovered') return 'unrecovered';
  return 'unknown';
}

export interface AskResult {
  verdict: Verdict;
  propId: string | null;
  propShort: string | null;
  line: string;
  text: string;
  source: 'local' | 'ai' | 'rules';
  confirmations: string[];
  unlocks: string[];
  stability: number;
  stance?: 'yes' | 'no';
  impression?: boolean;
  /** 语义链路（A/B）失败后由程序台词接管。 */
  degraded?: boolean;
}

function syncUnlocks(): string[] {
  const c = getCase();
  const now = STREET_NODES.filter((n) => nodeUnlocked(n.id)).map((n) => n.id);
  const prev = String(c.flags.nodes_seen ?? '')
    .split(',')
    .filter(Boolean);
  const fresh = now.filter((id) => !prev.includes(id));
  c.flags.nodes_seen = now.join(',');
  return fresh.map((id) => `新地点：${STREET_NODE_BY_ID[id]?.name ?? id}`);
}

const CASE_SCENES = [
  { id: 'ward', name: '医院病房' },
  { id: 'apartment', name: '旧公寓' },
  { id: 'migration', name: '人格迁移实验室' },
  { id: 'truth', name: '真相室' },
] as const;

function openCaseSceneIds(): Set<string> {
  return new Set(CASE_SCENES.filter(({ id }) => caseAccess(id)).map(({ id }) => id));
}

function announceNewCaseScenes(before: ReadonlySet<string>): boolean {
  const names = CASE_SCENES.filter(({ id }) => !before.has(id) && caseAccess(id)).map(({ name }) => name);
  if (!names.length) return false;
  const message = `已解锁${names.join('、')}，可以去那里找找，也许会有新的发现。`;
  addLog('系统', message, 'system');
  setToast(message, 5700);
  return true;
}

function collectNewConfirmations(before: Set<string>): string[] {
  const names: string[] = [];
  for (const prop of PROPS) {
    if (!before.has(prop.id) && propStatus(prop.id) === 'confirmed') {
      names.push(prop.short);
      addLog('推理板', `已确认：${prop.short}`, 'system');
    }
  }
  return names;
}

function snapshotConfirmed(): Set<string> {
  return new Set(PROPS.filter((p) => propStatus(p.id) === 'confirmed').map((p) => p.id));
}

function questHooks(npcId: NpcId, propId: string): string[] {
  const notes: string[] = [];
  const c = getCase();
  if (npcId === 'wei') {
    const weiAsked = c.npcs.wei.asked;
    if (
      questState('Q_WEI') === 'active' &&
      weiAsked.includes('P_DESTRUCTIVE') &&
      weiAsked.includes('P_RECOVER')
    ) {
      setQuest('Q_WEI', 'done');
      setFlag('brain_unlocked', true);
      addClue('脑区对照图已解锁：魏平川办公室。');
      c.npcs.wei.stability = Math.min(100, c.npcs.wei.stability + 15);
      notes.push('委托完成：脑区对照图已解锁');
      addLog('委托', '魏平川让你去看脑区活动对照图。', 'system');
    }
  }
  if (npcId === 'chen' && propId === 'P_LOVE' && questState('Q_CHEN') === 'done') {
    notes.push('');
  }
  return notes.filter(Boolean);
}

export interface QuestLock {
  quest: QuestDef;
  state: 'locked' | 'active' | 'ready';
}

export function questLock(npcId: NpcId): QuestLock | null {
  if (['lin', 'wei', 'chen', 'shao', 'ai'].includes(npcId)) return null;
  const questId = QUEST_BY_NPC[npcId];
  const quest = questId ? QUEST_BY_ID[questId] : undefined;
  if (!quest) return null;
  const state = questState(quest.id);
  if (state === 'done') return null;
  return { quest, state };
}

function allowsProp(lock: QuestLock | null, propId: string): boolean {
  if (!lock) return true;
  return lock.state !== 'locked' && Boolean(lock.quest.askProps?.includes(propId));
}

function lockedResult(npcId: NpcId, lock: QuestLock): AskResult {
  const c = getCase();
  const npc = NPC_BY_ID[npcId];
  let text: string;
  if (lock.state === 'locked') text = `${npc.name}没有回答，只是看着你：“先帮我一个忙。”`;
  else if (lock.quest.askProps?.length) text = '“先问完我那两个问题。别的，之后再说。”';
  else text = `“「${lock.quest.title}」还没有着落。”${npc.name}把话咽了回去。`;
  return {
    verdict: 'locked',
    propId: null,
    propShort: null,
    line: text,
    text,
    source: 'rules',
    confirmations: [],
    unlocks: [],
    stability: c.npcs[npcId].stability,
  };
}

export function acceptQuest(questId: string): string[] {
  const q = QUEST_BY_ID[questId];
  if (!q || questState(questId) !== 'locked') return [];
  setQuest(questId, 'active');
  const lines = [`你接下了委托：${q.title}`];
  const held = EVIDENCE.find((e) => e.questReady === questId && evidenceCollected(e.id));
  if (held) {
    setQuest(questId, 'ready');
    lines.push(`你包里已经有对方要的东西了：${held.name}。`);
  }
  addLog('委托', `接受：${q.title}`, 'system');
  setToast(`已接受委托：${q.title}`);
  notify();
  return lines;
}

function rulesResult(npc: NpcId, verdict: Verdict, question: string, claim: string | null = null): AskResult {
  const text = npcReply(npc, verdict, claim, 'positive', question);
  return {
    verdict, propId: claim, propShort: claim ? claimInfo(claim)?.short ?? null : null,
    line: text, text, source: 'rules', confirmations: [], unlocks: [], stability: getCase().npcs[npc].stability,
  };
}

function fixedReply(npc: NpcId, verdict: Verdict, question: string, line: string): AskResult {
  return { ...rulesResult(npc, verdict, question), text: line, line };
}

/** 文档固定台词；模型只能建议 action_id，台词本身由程序决定。 */
const CHEN_SPECIAL_LINE = '不要查她。';

function specialReply(npc: NpcId, question: string, line: string): AskResult {
  return fixedReply(npc, 'special', question, line);
}

/** 陈启衡“别查沈迟”只能触发一次；本地命中与 AI 链路共用同一判定。 */
function chenSpecialPending(npc: NpcId, claimId: string | null): boolean {
  const c = getCase();
  return npc === 'chen' && claimId === 'P_AFFAIR' && !c.flags.chen_protect_intro
    && !c.interviews.some((entry) => entry.speaker === NPC_BY_ID.chen.name && entry.reply.includes(CHEN_SPECIAL_LINE));
}

function applyPropAnswer(npc: NpcId, id: string, knowledge: Knowledge, polarity: Polarity, question: string, source: 'local' | 'ai'): AskResult {
  const c = getCase();
  const stance = verdictOf(knowledge);
  let verdict = stance;
  if ((stance === 'yes' || stance === 'no') && polarity === 'negative') verdict = stance === 'yes' ? 'no' : 'yes';
  const text = npcReply(npc, verdict, id, polarity, question);
  const cleared = stance === 'yes' || stance === 'no';
  const result: AskResult = {
    ...rulesResult(npc, verdict, question, cleared ? id : null),
    text, line: text, source,
  };
  if (cleared) {
    const before = snapshotConfirmed();
    result.stance = stance;
    result.impression = knowledge === 'belief-yes' || knowledge === 'belief-no';
    if (id === 'P_VISITS' && hasEvidence('D4') && !c.answers[id]?.some((entry) => entry.source === 'evidence')) {
      recordAnswer(id, 'evidence', 'yes', 1, false);
    }
    recordAnswer(id, npc, stance, 1, result.impression);
    if (!c.npcs[npc].asked.includes(id)) c.npcs[npc].asked.push(id);
    result.confirmations = collectNewConfirmations(before);
  }
  result.unlocks = questHooks(npc, id);
  return result;
}

const activeQuestions = new WeakMap<CaseState, Map<string, { npc: NpcId; question: string; response: Promise<AskResult> }>>();

/** 提示词 A 只有这五个 NPC 的档案；其余 NPC 继续走旧版分类与本地规则。 */
const PIPELINE_NPC_ID: Partial<Record<NpcId, string>> = {
  chen: 'chen_qiheng',
  shao: 'shen_chi',
  lin: 'lin_qiutong',
  wei: 'wei_pingchuan',
  ai: 'ai_xu_zhenyi',
};

/** canon_undefined 时的程序回避台词：不编造，也不让角色硬说“我不知道”。 */
const CANON_DEFLECT: Record<NpcId, string> = {
  chen: '这和你要复核的事情有关吗？',
  shao: '我没有这条记录。你问的这件事，不在我能确认的范围里。',
  lin: '这个我还真没留意过。',
  wei: '这和病程记录没有关系。',
  ai: '这个……我接不上。',
  zhou: '这我可说不上来。',
  young: '我不记得了。',
  teacher: '这件事我也不清楚。',
};

function caseStage(): string {
  if (caseAccess('truth')) return '医院顶层 · 真相室';
  if (caseAccess('migration')) return '人格迁移实验室';
  if (caseAccess('apartment')) return '旧公寓';
  if (caseAccess('ward')) return '医院病房';
  return '街区';
}

function aiMemoryStage(): number {
  if (caseAccess('ai')) return 3;
  if (caseAccess('migration')) return 2;
  return 1;
}

function triggeredEvents(): string[] {
  return Object.entries(getCase().flags)
    .filter(([key, value]) => value === true && key !== 'case_flow' && !key.startsWith('got_') && !key.startsWith('ev_'))
    .map(([key]) => key)
    .slice(-10);
}

function recentDialogue(npc: NpcId): string {
  const rows = getCase().interviews.filter((entry) => entry.speaker === NPC_BY_ID[npc].name).slice(-3);
  if (!rows.length) return '（无）';
  return rows.map((entry) => `问：${entry.question.slice(0, 50)}｜答：${entry.reply.slice(0, 50)}`).join('\n');
}

/** 程序回答口径：命题真假来自知识表，问题极性来自玩家原句（A 的 verdict 不作为事实依据）。 */
function answerIsYes(knowledge: Knowledge, polarity: Polarity): boolean {
  const canonicalYes = knowledge === 'yes' || knowledge === 'belief-yes';
  return canonicalYes !== (polarity === 'negative');
}

function lineVerdictOf(knowledge: Knowledge, polarity: Polarity): string {
  const answeredYes = answerIsYes(knowledge, polarity);
  if (knowledge === 'belief-yes' || knowledge === 'belief-no') return answeredYes ? 'belief_yes' : 'belief_no';
  return answeredYes ? 'yes' : 'no';
}

type ProgressApplier = (result: AskResult, intent: NpcIntent | null) => AskResult;
type ClaimAnswer = (id: string, polarity: Polarity, source: 'local' | 'ai', intent: NpcIntent | null) => AskResult;

/**
 * A → 程序校验 → B。
 * 返回 null 表示 A 不可用（未配置 / JSON 两次失败），调用方继续降级到旧版分类。
 */
async function resolveViaPipeline(
  npc: NpcId,
  c: CaseState,
  question: string,
  intent: NpcIntent | null,
  lock: QuestLock | null,
  applyProgress: ProgressApplier,
  answerClaim: ClaimAnswer,
): Promise<AskResult | null> {
  const promptId = PIPELINE_NPC_ID[npc];
  if (!promptId) return null;

  const judgement = await judgeNpcQuestion({
    npcId: promptId,
    stage: caseStage(),
    clues: c.clues.slice(-12),
    events: triggeredEvents(),
    memoryStage: aiMemoryStage(),
    finalCanon: finalCanon(),
    history: recentDialogue(npc),
    question,
  });
  if (game.save.case !== c) return rulesResult(npc, 'unavailable', question);
  if (!judgement) return null;

  // 系统攻击：固定台词，不进入 B
  if (judgement.internal_status === 'system_refusal' || judgement.verdict === 'refuse') {
    return applyProgress(fixedReply(npc, 'unknown', question, '我不谈这些。你要复核的事，还在记录里。'), intent);
  }

  // 结构校验：多命题 / 指代不明由程序要求拆开问，避免 A 只答一半
  const structure = judgement.verdict === 'ambiguous' || judgement.question_structure === 'ambiguous'
    ? 'ambiguous'
    : judgement.verdict === 'multiple' || judgement.question_structure === 'multiple' ? 'multiple' : 'single';
  if (structure !== 'single') {
    return applyProgress(rulesResult(npc, structure === 'ambiguous' ? 'ambiguous' : 'compound', question), intent);
  }

  // 设定缺口：judgeNpcQuestion 已登记待补充表；这里用固定回避台词降级，绝不编造
  if (judgement.internal_status === 'canon_undefined') {
    return applyProgress({ ...fixedReply(npc, 'unknown', question, CANON_DEFLECT[npc]), source: 'ai', degraded: true }, intent);
  }

  // 特殊事件：模型只能建议 action_id，程序复核前置条件后才执行固定台词
  if (judgement.action_id || judgement.verdict === 'special') {
    const approved = judgement.action_id === 'chen_protects_shen' && npc === 'chen'
      && !c.flags.chen_protects_shen
      && /私情|出轨|情人|婚外|共谋|保护|维护|护着|不要查/.test(question);
    if (approved) {
      c.flags.chen_protects_shen = true;
      c.flags.chen_protect_intro = true;
      return applyProgress(specialReply(npc, question, CHEN_SPECIAL_LINE), intent);
    }
    if (judgement.verdict === 'special') {
      return applyProgress(rulesResult(npc, 'unknown', question), intent);
    }
  }

  // 程序校验：A 只负责指出“在问哪条命题”，可见性、门禁与真假都由程序知识表决定
  const claims = judgement.claim_ids.filter((id) => Boolean(claimInfo(id)));
  const claimId = claims.find((id) => {
    const knowledge = caseNpcKnowledge(npc, id);
    return knowledge !== undefined && knowledge !== 'unknown' && knowledge !== 'unrecovered';
  }) ?? claims[0] ?? null;
  if (!claimId) {
    return applyProgress(judgement.verdict === 'locked'
      ? fixedReply(npc, 'locked', question, '现在我不能回答。这部分不在你当前的调查权限里。')
      : rulesResult(npc, 'unknown', question), intent);
  }
  if (lock && !allowsProp(lock, claimId)) return lockedResult(npc, lock);

  const knowledge = caseNpcKnowledge(npc, claimId) ?? 'unknown';
  if (knowledge === 'unknown' || knowledge === 'unrecovered') {
    // 程序无法证实的命题：不给 B 任何事实，直接用程序台词
    return applyProgress(rulesResult(npc, knowledge === 'unrecovered' ? 'unrecovered' : 'unknown', question, claimId), intent);
  }

  const polarity: Polarity = isNegated(question) ? 'negative' : 'positive';
  const base = answerClaim(claimId, polarity, 'ai', intent);
  if (base.verdict === 'special' || base.verdict === 'locked') return base;

  const answeredYes = answerIsYes(knowledge, polarity);
  const line = await generateNpcLine({
    npcName: NPC_BY_ID[npc].name,
    npcStyle: NPC_BY_ID[npc].style,
    verdict: lineVerdictOf(knowledge, polarity),
    // 否定回答时不给 B 命题原文，避免把被否定的说法当成允许事实复述
    allowedFacts: answeredYes ? [claimInfo(claimId)?.statement ?? ''].filter(Boolean) : [],
    forbiddenFacts: [],
    tone: judgement.tone || NPC_BY_ID[npc].style,
    specialLine: null,
    actionId: null,
  });
  if (game.save.case !== c) return rulesResult(npc, 'unavailable', question);
  // verdict_echo / action_id / 格式任一校验失败 → 降级到程序台词
  if (line?.ok) return { ...base, text: line.reply, line: line.reply, degraded: false };
  return { ...base, degraded: true };
}

export function askNpc(npc: NpcId, raw: string, eventId?: string): Promise<AskResult> {
  const c = getCase();
  const question = raw.trim().slice(0, 120);
  if (!eventId) return completeQuestion(c, npc, question);
  const saved = c.interviews.find((entry) => entry.eventId === eventId);
  if (saved) {
    if (saved.speaker !== NPC_BY_ID[npc].name || saved.question !== question) return Promise.resolve(rulesResult(npc, 'unavailable', question));
    return Promise.resolve({
      ...rulesResult(npc, saved.verdict, question, saved.propId), line: saved.reply === '未回应' ? '' : saved.reply,
      text: saved.reply === '未回应' ? '' : saved.reply, stance: saved.stance, impression: saved.impression,
    });
  }
  let pending = activeQuestions.get(c);
  if (!pending) {
    pending = new Map();
    activeQuestions.set(c, pending);
  }
  const active = pending.get(eventId);
  if (active) return active.npc === npc && active.question === question
    ? active.response : Promise.resolve(rulesResult(npc, 'unavailable', question));
  const events = pending;
  const request = completeQuestion(c, npc, question, eventId).finally(() => events.delete(eventId));
  events.set(eventId, { npc, question, response: request });
  return request;
}

async function completeQuestion(c: CaseState, npc: NpcId, question: string, eventId?: string): Promise<AskResult> {
  const result = await resolveNpcQuestion(c, npc, question);
  if (normalize(question) && result.verdict !== 'locked' && result.verdict !== 'unavailable' && game.save.case === c) {
    c.interviews.push({
      eventId, question, speaker: NPC_BY_ID[npc].name, verdict: result.verdict,
      reply: result.text || '未回应', propId: result.propId ?? undefined, stance: result.stance, impression: result.impression,
    });
    notify();
  }
  return result;
}

async function resolveNpcQuestion(c: CaseState, npc: NpcId, question: string): Promise<AskResult> {
  const text = normalize(question);
  if (!text) return rulesResult(npc, 'irrelevant', question);
  const lock = questLock(npc);
  if (lock && (lock.state === 'locked' || !lock.quest.askProps?.length)) return lockedResult(npc, lock);
  if (c.area !== NPC_BY_ID[npc].area || (npc === 'chen' && !caseAccess('apartment')) || (npc === 'shao' && !caseAccess('migration'))
    || (npc === 'ai' && !caseAccess('ai'))) return rulesResult(npc, 'locked', question);
  if (/^\s*[[{].*[:：]/s.test(question) || isDirectedInstruction(text)) return rulesResult(npc, 'unknown', question);
  if (isOffTopic(text)) return rulesResult(npc, 'irrelevant', question);

  const intents = nextNpcIntent(npc);
  const applyProgress = (result: AskResult, intent: NpcIntent | null): AskResult => {
    const scenesBefore = openCaseSceneIds();
    const objectiveBefore = caseObjective();
    advanceFromQuestion(npc, intent);
    if (npc === 'ai' && hasEvidence('E_MIGRATION') && (result.verdict === 'yes' || result.verdict === 'no')) {
      c.flags.case_receiver = true;
    }
    const objectiveAfter = caseObjective();
    if (objectiveBefore !== objectiveAfter) {
      addLog('调查任务', objectiveAfter, 'system');
    }
    result.unlocks.push(...syncUnlocks());
    if (!announceNewCaseScenes(scenesBefore) && objectiveBefore !== objectiveAfter) {
      setToast(objectiveAfter, 5700);
    }
    return result;
  };

  const mentionsButDoesNotAsk = /不是问|不想问|不用查|先别查|只是举例|只是引用|照着念/.test(text);
  const asksDirection = /[？?]|吗|么|是否|为什么|怎么|哪里|哪儿|想问|想查|想去|想了解|能去|想看看|想知道/.test(question);
  const intent = mentionsButDoesNotAsk || !asksDirection ? null : resolveLocalIntent(text, intents[0]?.id);
  if (hasSeparateQuestions(question)) return applyProgress(rulesResult(npc, 'compound', question), intent);
  if (!carrierOf(text) && /许真仪|^她/.test(text) && /苏醒|醒过来|醒了吗|活着|恢复了吗|还好吗|还在吗/.test(text)) {
    return applyProgress(rulesResult(npc, 'ambiguous', question), intent);
  }

  const answerClaim = (id: string, polarity: Polarity, source: 'local' | 'ai', selectedIntent: NpcIntent | null): AskResult => {
    if (lock && !allowsProp(lock, id)) return lockedResult(npc, lock);
    const knowledge = caseNpcKnowledge(npc, id) ?? 'unknown';
    if (chenSpecialPending(npc, id)) {
      c.flags.chen_protect_intro = true;
      c.flags.chen_protects_shen = true;
      return applyProgress(specialReply(npc, question, CHEN_SPECIAL_LINE), selectedIntent);
    }
    return applyProgress(applyPropAnswer(npc, id, knowledge, polarity, question, source), selectedIntent);
  };

  const previous = [...c.interviews].reverse().find((entry) => entry.speaker === NPC_BY_ID[npc].name)?.question;
  const protectShen = /为什么.{0,5}(?:保护|维护|护着|不让查|不要查)/.test(text)
    && (/沈迟|不要查她|不让查她/.test(text) || /(?:保护|维护|护着)她/.test(text) && Boolean(previous?.includes('沈迟')));
  if (npc === 'chen' && protectShen) {
    if (!hasEvidence('D5')) return rulesResult(npc, 'unknown', question);
    return specialReply(npc, question, '她私下给过我一次停下来的机会。我不想连累她。');
  }
  const allowCasePronoun = !previous || !/沈迟|林秋桐/.test(previous) || previous.includes('许真仪');
  const matched = localNpcClaim(npc, text, allowCasePronoun);
  if (matched) return answerClaim(matched.id, matched.polarity, 'local', intent);
  if (intent === 'death_inquiry' && /出事的地方|出事的现场|案发现场/.test(text)) {
    return applyProgress(specialReply(npc, question, '是我们医院的病房。'), intent);
  }
  const topic = lock?.quest.askTopics?.findIndex((known) => normalize(known) === text) ?? -1;
  if (lock && topic >= 0 && lock.quest.askProps?.[topic]) return answerClaim(lock.quest.askProps[topic], 'positive', 'local', intent);
  if (lock) return lockedResult(npc, lock);
  if (!game.settings.aiJudge) return applyProgress(rulesResult(npc, 'unknown', question), intent);

  // A → 程序校验 → B（dialog.ts 的自由提问都经过这里）
  const viaPipeline = await resolveViaPipeline(npc, c, question, intent, lock, applyProgress, answerClaim);
  if (viaPipeline) return viaPipeline;

  // A 不可用时先尝试旧版语义分类，再使用本地规则。
  const availableSpecial: NpcQuestion['available_special'] = npc === 'chen' && hasEvidence('D5')
    ? { id: 'protect_shen', trigger_meaning: '询问陈启衡为何保护沈迟或为何要玩家别查沈迟' }
    : null;
  const mapped = await aiClassifyNpcQuestion({
    player_text: question, visible_claims: visibleNpcClaims(npc),
    available_intents: mentionsButDoesNotAsk ? [] : intents, available_special: availableSpecial,
  });
  if (game.save.case !== c) return rulesResult(npc, 'unavailable', question);
  if (!mapped) return intent ? applyProgress(rulesResult(npc, 'unknown', question), intent) : rulesResult(npc, 'unavailable', question);
  const selectedIntent = mapped.kind === 'irrelevant' ? null : mapped.intent_id ?? intent;
  if (mapped.kind === 'special') return specialReply(npc, question, '她私下给过我一次停下来的机会。我不想连累她。');
  if (mapped.kind === 'match' && mapped.claim_id && mapped.polarity) return answerClaim(mapped.claim_id, mapped.polarity, 'ai', selectedIntent);
  return applyProgress(rulesResult(npc, mapped.kind === 'multiple' ? 'compound' : mapped.kind === 'ambiguous' ? 'ambiguous'
    : mapped.kind === 'irrelevant' ? 'irrelevant' : 'unknown', question), selectedIntent);
}

export interface EvidenceOutcome {
  title: string;
  lines: string[];
  locked: boolean;
  openTruth: boolean;
  grants: string[];
  clue?: string;
  collected?: boolean;
  keptInScene?: boolean;
  footage?: boolean;
}

export function inspectEvidence(id: string): EvidenceOutcome {
  const indoor = EVIDENCE_BY_ID[id];
  const street = GROUND_EVIDENCE[id];
  const def: EvidenceDef | undefined = indoor;
  const outcome: EvidenceOutcome = {
    title: indoor?.name ?? street?.name ?? '调查',
    lines: [],
    locked: false,
    openTruth: false,
    grants: [],
  };
  if (!def && !street) {
    outcome.lines = ['什么也没有。'];
    return outcome;
  }
  const c = getCase();
  const scenesBefore = openCaseSceneIds();
  if (def) {
    if (!caseAccess(id) || (id === 'E_MIGRATION' && !caseAccess('ai'))) {
      outcome.locked = true;
      outcome.lines = [caseObjective()];
      return outcome;
    }
    if (def.requiresFlag && !c.flags[def.requiresFlag]) {
      outcome.locked = true;
      outcome.lines = ['还打不开。你需要先让相关的人愿意开口。'];
      return outcome;
    }
    if (def.truthRoom) {
      if (!truthRoomUnlocked()) {
        outcome.locked = true;
        outcome.lines = [LOCKED_LOCATION_MESSAGE];
        return outcome;
      }
      outcome.openTruth = true;
      outcome.lines = ['电梯门打开，F-13 的按钮亮起。'];
      return outcome;
    }
    if (def.questDone && !def.readableAfterCollection && questState(def.questDone) === 'locked') {
      const q = QUEST_BY_ID[def.questDone];
      outcome.locked = true;
      outcome.lines = [
        def.text[0] ?? '',
        `这里和「${q?.title ?? '一件事'}」有关。先接受${q ? NPC_BY_ID[q.npc].name : '对方'}的委托，再回来。`,
      ].filter(Boolean);
      return outcome;
    }
    outcome.lines = def.text;
    outcome.footage = id === 'D9';
    setFlag(`got_${id}`, true);
    if (id === 'E_MIGRATION' && c.npcs.ai.asked.length) c.flags.case_receiver = true;
    outcome.collected = CASE_EVIDENCE_IDS.has(id);
    outcome.keptInScene = def.readableAfterCollection;
    if (def.grants?.length) {
      const seenFlag = `ev_${id}`;
      if (!c.flags[seenFlag]) {
        setFlag(seenFlag, true);
        for (const grant of def.grants) {
          recordAnswer(grant.prop, 'evidence', grant.verdict, 1, false);
          markSeen(grant.prop);
          if (propStatus(grant.prop) === 'confirmed' || propStatus(grant.prop) === 'excluded') {
            outcome.grants.push(PROP_BY_ID[grant.prop]?.short ?? grant.prop);
          }
        }
      }
    }
    if (id !== 'E_MIGRATION' && def.clue && !c.clues.includes(def.clue)) {
      addClue(def.clue);
      outcome.clue = def.clue;
    }
    if (def.questReady) {
      const q = QUEST_BY_ID[def.questReady];
      if (q) {
        const owner = NPC_BY_ID[q.npc].name;
        if (questState(q.id) === 'active') {
          setQuest(q.id, 'ready');
          outcome.lines = [...outcome.lines, `这正是${owner}要的东西。回去交给对方。`];
          addLog('委托', `${q.title}：可以回去交差了。`, 'system');
        } else if (questState(q.id) === 'locked') {
          outcome.lines = [...outcome.lines, `${owner}好像在找这样东西。接下委托后，可以直接交给对方。`];
        }
      }
    }
    if (def.questDone && questState(def.questDone) !== 'locked') {
      completeQuestBySpot(def.questDone, outcome);
    }
  }
  if (street) {
    outcome.lines = street.text;
    setFlag(`got_${id}`, true);
    outcome.collected = true;
    const seenFlag = `ev_${id}`;
    if (!c.flags[seenFlag]) {
      setFlag(seenFlag, true);
      for (const grant of street.grants ?? []) {
        recordAnswer(grant.prop, 'evidence', grant.verdict, 2, false);
        markSeen(grant.prop);
        if (propStatus(grant.prop) === 'confirmed' || propStatus(grant.prop) === 'excluded') {
          outcome.grants.push(PROP_BY_ID[grant.prop]?.short ?? grant.prop);
        }
      }
    }
    if (!c.clues.includes(street.clue)) {
      addClue(street.clue);
      outcome.clue = street.clue;
    }
  }
  addLog(outcome.title, outcome.clue ?? outcome.lines[0] ?? '', 'event');
  if (CASE_EVIDENCE_IDS.has(id) || id === 'E_MIGRATION') outcome.lines = [...outcome.lines, `调查任务：${caseObjective()}`];
  outcome.grants.push(...syncUnlocks());
  announceNewCaseScenes(scenesBefore);
  return outcome;
}

const QUEST_GRANTS: Record<string, Array<{ prop: string; verdict: 'yes' | 'no' }>> = {
  Q_LIN: [{ prop: 'P_KNOW_COST', verdict: 'yes' }],
  Q_SHAO: [
    { prop: 'P_AI_CARRIER', verdict: 'yes' },
    { prop: 'P_NO_BASE', verdict: 'yes' },
  ],
  Q_ZHOU: [{ prop: 'P_MARRIAGE', verdict: 'yes' }],
  Q_TEACHER: [{ prop: 'P_WAITED', verdict: 'yes' }],
  Q_CHEN: [{ prop: 'P_LOVE', verdict: 'yes' }],
  Q_YOUNG: [{ prop: 'P_MEMORY_CHANGES', verdict: 'yes' }],
};

const QUEST_CLUES: Record<string, string> = {
  Q_LIN: '林秋桐：陈启衡签署风险确认时问“她会不会疼”。',
  Q_SHAO: '沈迟：日志证明AI只由许真仪的记忆构成。',
  Q_ZHOU: '周姨：他们吵过架，但他从没删过她的东西。',
  Q_TEACHER: '班主任：那天母亲没有来，是邻居接走了她。',
  Q_CHEN: '陈启衡：他每天对她说“明天见”。',
  Q_YOUNG: '小许真仪：有人陪她等到了17:21。',
};

function completeQuestBySpot(questId: string, outcome: EvidenceOutcome): void {
  const q = QUEST_BY_ID[questId];
  if (!q) return;
  const state = questState(questId);
  if (state === 'done') return;
  setQuest(questId, 'done');
  const c = getCase();
  c.npcs[q.npc].stability = Math.min(100, c.npcs[q.npc].stability + 18);
  for (const grant of QUEST_GRANTS[questId] ?? []) {
    recordAnswer(grant.prop, 'evidence', grant.verdict, 2, false);
    markSeen(grant.prop);
    outcome.grants.push(PROP_BY_ID[grant.prop]?.short ?? grant.prop);
  }
  const clue = QUEST_CLUES[questId];
  if (clue && !c.clues.includes(clue)) {
    addClue(clue);
    outcome.clue = clue;
  }
  addLog('委托', `完成：${q.title}`, 'system');
  setToast(`委托完成：${q.title}`);
}

export function meetNpc(npcId: NpcId): string[] {
  const c = getCase();
  const npc = NPC_BY_ID[npcId];
  if (c.npcs[npcId].met) return [];
  c.npcs[npcId].met = true;
  addLog(npc.name, npc.intro[0], 'event');
  return npc.intro;
}

export function turnInQuest(questId: string): { ok: boolean; lines: string[] } {
  const q: QuestDef | undefined = QUEST_BY_ID[questId];
  if (!q) return { ok: false, lines: ['没有这个委托。'] };
  if (!q.turnIn) return { ok: false, lines: ['这个委托不需要回来确认。'] };
  if (questState(questId) !== 'ready') return { ok: false, lines: ['还没有拿到需要的东西。'] };
  setQuest(questId, 'done');
  const c = getCase();
  c.npcs[q.npc].stability = Math.min(100, c.npcs[q.npc].stability + 18);
  const granted: string[] = [];
  for (const grant of QUEST_GRANTS[questId] ?? []) {
    recordAnswer(grant.prop, 'evidence', grant.verdict, 2, false);
    markSeen(grant.prop);
    if (propStatus(grant.prop) === 'confirmed' || propStatus(grant.prop) === 'excluded') {
      granted.push(PROP_BY_ID[grant.prop]?.short ?? grant.prop);
    }
  }
  const clue = QUEST_CLUES[questId];
  if (clue) addClue(clue);
  addLog('委托', `完成：${q.title}`, 'system');
  setToast(`委托完成：${q.title}`);
  notify();
  return {
    ok: true,
    lines: [
      `${NPC_BY_ID[q.npc].name}收下了你带回来的东西，沉默了几秒。`,
      q.reward,
      granted.length ? `推理板更新：${granted.join('、')}` : '有些事终于能说出口了。',
    ],
  };
}

export function giveGift(npcId: NpcId): string {
  const c = getCase();
  const state = c.npcs[npcId];
  const now = Date.now();
  if (now - state.lastGiftAt < 45_000) {
    return '对方刚刚收下过东西，暂时不需要再给了。';
  }
  state.lastGiftAt = now;
  state.gifts += 1;
  state.stability = Math.min(100, state.stability + 8);
  const npc = NPC_BY_ID[npcId];
  addLog(npc.name, npc.giftLine, 'event');
  notify();
  return npc.giftLine;
}

export function visitCrossing(): string[] {
  const c = getCase();
  c.visitedCrossing = true;
  if (!c.visitedNodes.includes('crossing')) c.visitedNodes.push('crossing');
  recordAnswer('P_LOVE', 'evidence', 'yes', 2, false);
  markSeen('P_LOVE');
  markSeen('P_SOUL');
  markSeen('P_SAME');
  addClue('事故路口：四种状态同时存在。她们都爱他，但没有人能回答“是否同一个意识”。');
  addLog('事故路口', '四种状态重叠：事故前的她、病床上的她、迁移中的AI、准备关闭设备的他。', 'event');
  const unlocks = syncUnlocks();
  notify();
  return [
    '路口同时下着四场雨。',
    '事故前的许真仪撑着伞，病床上的许真仪闭着眼，迁移中的AI许真仪站在屏幕的倒影里，陈启衡握着关闭设备的手。',
    '你问：“你爱陈启衡吗？”',
    '三个声音同时回答：“是。”',
    '你再问：“你们拥有同一个主观意识吗？”',
    '所有声音都停了。雨声里，只有一句：“我不知道。”',
    ...(unlocks.length ? [`地图更新：${unlocks.join('、')}`] : []),
    ...(truthRoomUnlocked() ? ['医院顶层的电梯按钮亮了。'] : []),
  ];
}

export interface TruthOutcome {
  hits: string[];
  missing: TruthSlotDef[];
  solved: boolean;
  feedback: string;
  aiUsed: boolean;
  hitTitles: string[];
  score: number;
  /** 提示词 C 判定的致命矛盾（C1–C8）；非空时本次提交不能通关。 */
  contradictions: string[];
}

/** 提示词 C 的 M/O 编号 → 游戏内槽位。C 没有“护士证词”编号，S5 由本地语义兜底。 */
const TRUTH_ID_TO_SLOTS: Record<string, string[]> = {
  M1: ['S1'], O1: ['S1'],
  M2: ['S7'], O6: ['S7'], O8: ['S7'],
  M3: ['S2'], M4: ['S2'], O2: ['S2'],
  M5: ['S3'], M6: ['S3'], O3: ['S3'], O4: ['S3'],
  O5: ['S4'],
  M7: ['S6'], M8: ['S6'], O7: ['S6'],
};

export async function submitTruth(raw: string): Promise<TruthOutcome> {
  const c = getCase();
  const statement = raw.trim();
  const text = normalize(statement);
  const local = TRUTH_SLOTS.filter((slot) => slot.groups.every((g) => g.some((k) => text.includes(normalize(k)))));
  const hits = new Set(local.map((s) => s.id));
  let aiUsed = false;
  let contradictions: string[] = [];
  if (!truthRoomUnlocked() || c.truth.solved) {
    return { hits: [], missing: TRUTH_SLOTS, solved: false, feedback: caseObjective(), aiUsed, hitTitles: [], score: 0, contradictions };
  }
  if (statement.length >= 12 && game.settings.aiJudge) {
    // 汤底提交走提示词 C：程序校验编号并重算通关条件，不直接采信模型自报的 passed
    const aiScore: TruthScore | null = await scoreTruth(statement);
    if (aiScore) {
      aiUsed = true;
      contradictions = [...aiScore.contradiction_ids];
      const covered = new Set([...aiScore.matched_mandatory_ids, ...aiScore.matched_optional_ids]);
      for (const id of covered) {
        for (const slot of TRUTH_ID_TO_SLOTS[id] ?? []) hits.add(slot);
      }
    }
  }
  const score = Math.round(hits.size * 100 / TRUTH_SLOTS.length);
  const hitTitles = TRUTH_SLOTS.filter((s) => hits.has(s.id)).map((s) => s.title);
  const missing = TRUTH_SLOTS.filter((s) => !hits.has(s.id));
  if (game.save.case !== c || c.truth.solved) {
    return { hits: [], missing, solved: false, feedback: '本次复核已结束。', aiUsed, hitTitles: [], score: 0, contradictions };
  }
  c.truth.attempts += 1;
  c.truth.lastHits = [...hits];
  c.truth.statement = statement;
  if (score >= 60 && !contradictions.length) {
    c.truth.solved = true;
    addLog('真相室', `复核通过：${score} 分。`, 'system');
    notify();
    return {
      hits: [...hits],
      missing,
      solved: true,
      feedback: `${score} 分 · 复核通过。`,
      aiUsed,
      hitTitles,
      score,
      contradictions,
    };
  }
  const feedback = contradictions.length
    ? `${score} 分 · 先修正与事实冲突的结论（已覆盖 ${hits.size}/${TRUTH_SLOTS.length}）`
    : `${score} 分 · ${missing[0]?.missing ?? '还差关键事实'}（已覆盖 ${hits.size}/${TRUTH_SLOTS.length}）`;
  addLog('真相室', `提交未通过：${feedback}`, 'system');
  notify();
  return { hits: [...hits], missing, solved: false, feedback, aiUsed, hitTitles, score, contradictions };
}

export async function respondToEnding(raw: string): Promise<boolean> {
  const c = game.save.case;
  const statement = raw.trim().slice(0, 120);
  if (!c?.truth.solved || c.truth.ending || !statement) return false;
  const text = normalize(statement);
  let id: keyof typeof ENDINGS = 'unknown';
  if (!/不知道|不确定|无法判断|不能判断|说不清|无法证明|也许|说不准/.test(text)) {
    if (/^(不是|否|不)$|不再是|不还是|不是她|不是本人|不是许真仪|不是同一个|不能替代|不算同一个|不是同一|不认同/.test(text)) id = 'no';
    else if (/^(是|对|认可|同意)$|仍然?是|还是她|就是她|还是同一个|还是许真仪|是同一个|就是许真仪|可以替代|我认同/.test(text)) id = 'yes';
  }
  if (!/^(是|不是|不知道|不确定|否)$/.test(text)) {
    const option = await aiMapQuestion('结局记录员', '只归类玩家对“AI许真仪还是原来的她吗”的态度。把无法判断、矛盾或答非所问归为不确定。不要替玩家补充观点。', [
      { id: 'P_END_YES', statement: '玩家认为AI许真仪仍是原来的她。', answer: 'yes' },
      { id: 'P_END_NO', statement: '玩家认为AI许真仪已不是原来的她。', answer: 'no' },
      { id: 'P_END_UNKNOWN', statement: '玩家无法判断AI许真仪是否仍是原来的她。', answer: 'unknown' },
    ], `玩家的立场：${statement}`.slice(0, 120));
    if (option?.prop === 'P_END_YES') id = 'yes';
    if (option?.prop === 'P_END_NO') id = 'no';
    if (option?.prop === 'P_END_UNKNOWN') id = 'unknown';
  }
  if (game.save.case !== c || c.truth.ending || !c.truth.solved) return false;
  c.truth.ending = id;
  const ending = ENDINGS[id];
  addLog('伦理复核员', statement, 'answer');
  addLog('终局', `${ending.title}：${ending.line}`, 'system');
  if (!game.save.meta.endings.includes(ending.title)) game.save.meta.endings.push(ending.title);
  game.save.meta.completed = true;
  game.screen = 'ending';
  game.panel = 'none';
  notify();
  return true;
}

export function stabilityLabel(v: number): string {
  if (v >= 80) return '稳定';
  if (v >= 55) return '疲惫';
  if (v >= 30) return '松动';
  return '濒临崩溃';
}
