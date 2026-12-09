/**
 * 《再见之前》三段式 AI 调用层：A 判定 → 程序校验 → B 台词；C 仅汤底提交时调用。
 *
 * 提示词来自 prompts/（只读、版本化），玩家输入只作为 user 数据，不拼进 system。
 * 模型负责文档规定的语义识别；可见信息、固定台词、游戏状态、计分与结局由程序控制。
 */
import { chat } from './ai';
import { recordCanonGap } from './canon-pending';
import { renderPrompt } from './prompts';

export interface JudgeInput {
  npcId: string;
  stage: string;
  clues: string[];
  events: string[];
  memoryStage: number;
  finalCanon: string;
  history: string;
  question: string;
}

/** 提示词 A 允许的 verdict / internal_status。程序只接受这些枚举值。 */
export const JUDGE_VERDICTS = [
  'yes', 'no', 'unknown', 'locked', 'belief_yes', 'belief_no',
  'multiple', 'ambiguous', 'irrelevant', 'refuse', 'special',
] as const;
export type JudgeVerdict = (typeof JUDGE_VERDICTS)[number];

export const INTERNAL_STATUSES = [
  'known', 'unknown_to_npc', 'known_but_locked', 'belief', 'canon_undefined',
  'irrelevant', 'system_refusal', 'special',
] as const;
export type InternalStatus = (typeof INTERNAL_STATUSES)[number];

export interface Judgement {
  claim_ids: string[];
  normalized_question: string;
  question_structure: string;
  internal_status: InternalStatus;
  verdict: JudgeVerdict;
  allowed_facts: string[];
  forbidden_facts: string[];
  tone: string;
  special_line: string | null;
  action_id: string | null;
  requires_writer_review: boolean;
  /** canon_undefined 登记到待补充表后的条目 id。 */
  canon_gap_id?: string;
}

export interface LineInput {
  npcName: string;
  npcStyle: string;
  verdict: string;
  allowedFacts: string[];
  forbiddenFacts: string[];
  tone: string;
  specialLine: string | null;
  actionId: string | null;
}

/** 提示词 B 的输出校验结果；ok=false 时调用方必须降级到程序台词。 */
export interface NpcLine {
  reply: string;
  ok: boolean;
  reason: string;
}

export const MANDATORY_IDS = ['M1', 'M2', 'M3', 'M4', 'M5', 'M6', 'M7', 'M8'] as const;
export const OPTIONAL_IDS = ['O1', 'O2', 'O3', 'O4', 'O5', 'O6', 'O7', 'O8'] as const;
export const CONTRADICTION_IDS = ['C1', 'C2', 'C3', 'C4', 'C5', 'C6', 'C7', 'C8'] as const;

export interface TruthScore {
  passed: boolean;
  completeness_score: number;
  matched_mandatory_ids: string[];
  missing_mandatory_ids: string[];
  matched_optional_ids: string[];
  contradiction_ids: string[];
  explained_false_murder: boolean;
  explained_ai_voice: boolean;
  theme_overclaim: string | null;
  feedback: string;
}

export interface AiLogEntry {
  at: number;
  stage: 'A' | 'B' | 'C';
  input: unknown;
  output: unknown;
  repaired: boolean;
  ok: boolean;
}

const LOG: AiLogEntry[] = [];
export function aiLog(): readonly AiLogEntry[] { return LOG; }
export function resetAiLog(): void { LOG.length = 0; }

function jsonSlice(text: string): string {
  const s = text.indexOf('{');
  const e = text.lastIndexOf('}');
  return s >= 0 && e > s ? text.slice(s, e + 1) : '';
}

function parseJson(text: string): unknown | null {
  const raw = jsonSlice(text);
  if (!raw) return null;
  try { return JSON.parse(raw); } catch { return null; }
}

/** 严格 JSON 调用：非法 JSON 只重试一次，且只允许修格式。 */
async function chatJson(system: string, user: string, maxTokens: number, stage: AiLogEntry['stage'], input: unknown) {
  const raw = await chat([{ role: 'system', content: system }, { role: 'user', content: user }], maxTokens);
  if (!raw) {
    LOG.push({ at: Date.now(), stage, input, output: '', repaired: false, ok: false });
    if (LOG.length > 200) LOG.shift();
    return null;
  }
  let data = parseJson(raw);
  let repaired = false;
  if (!data) {
    const fix = await chat([
      { role: 'system', content: system },
      { role: 'user', content: `上一次输出不是合法 JSON。只修复 JSON 格式，不得修改任何语义。原输出：\n${raw}` },
    ], maxTokens);
    data = parseJson(fix);
    repaired = true;
  }
  LOG.push({ at: Date.now(), stage, input, output: data ?? raw, repaired, ok: Boolean(data) });
  if (LOG.length > 200) LOG.shift();
  return data as Record<string, unknown> | null;
}

const arr = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);
const pick = <T extends string>(values: readonly T[], v: unknown, fallback: T): T =>
  typeof v === 'string' && (values as readonly string[]).includes(v) ? (v as T) : fallback;

export async function judgeNpcQuestion(input: JudgeInput): Promise<Judgement | null> {
  const system = renderPrompt('A', {
    NPC_ID: input.npcId,
    CURRENT_STAGE: input.stage,
    UNLOCKED_CLUES: input.clues.join('、'),
    TRIGGERED_EVENTS: input.events.join('、'),
    AI_MEMORY_STAGE: String(input.memoryStage),
    FINAL_CANON: input.finalCanon,
    RELEVANT_DIALOGUE_HISTORY: input.history,
    // 安全要求：玩家原文只作为 user 消息，不拼进 system
    PLAYER_QUESTION: '（见用户消息）',
  });
  const data = await chatJson(system, input.question, 700, 'A', input);
  if (!data) return null;

  const internal = pick(INTERNAL_STATUSES, data.internal_status, 'unknown_to_npc');
  const verdict = pick(JUDGE_VERDICTS, data.verdict, 'unknown');
  const special = typeof data.special_line === 'string' && data.special_line.trim() ? data.special_line.trim() : null;
  const judgement: Judgement = {
    claim_ids: arr(data.claim_ids).filter((id) => /^[A-Z][A-Z0-9_]{1,40}$/.test(id)),
    normalized_question: String(data.normalized_question ?? ''),
    question_structure: pick(['single', 'multiple', 'ambiguous'] as const, data.question_structure, 'single'),
    internal_status: internal,
    verdict,
    allowed_facts: arr(data.allowed_facts),
    forbidden_facts: arr(data.forbidden_facts),
    tone: String(data.tone ?? ''),
    special_line: verdict === 'special' ? special : null,
    action_id: typeof data.action_id === 'string' && data.action_id.trim() ? data.action_id.trim() : null,
    // 程序强制：canon_undefined 必须进入待补充表并由程序要求复核
    requires_writer_review: Boolean(data.requires_writer_review) || internal === 'canon_undefined',
  };
  if (internal === 'canon_undefined') {
    const gap = recordCanonGap({
      npcId: input.npcId,
      question: input.question,
      normalizedQuestion: judgement.normalized_question || input.question,
      claimIds: judgement.claim_ids,
      stage: input.stage,
    });
    judgement.canon_gap_id = gap.id;
  }
  return judgement;
}

/**
 * 提示词 B：只输出一句台词。程序校验 verdict_echo / action_id 回显与格式，
 * 任何不一致都返回 ok=false，调用方降级到程序台词，绝不把错判台词给玩家。
 */
export async function generateNpcLine(input: LineInput): Promise<NpcLine | null> {
  const system = renderPrompt('B', {
    NPC_NAME: input.npcName,
    NPC_STYLE: input.npcStyle,
    VERDICT: input.verdict,
    ALLOWED_FACTS: input.allowedFacts.join('；'),
    FORBIDDEN_FACTS: input.forbiddenFacts.join('；'),
    TONE: input.tone,
    SPECIAL_LINE: input.specialLine ?? '',
    ACTION_ID: input.actionId ?? '',
  });
  const data = await chatJson(system, '请生成这一句台词。', 120, 'B', input);
  if (!data) return null;

  const reply = typeof data.reply === 'string' ? data.reply.trim() : '';
  const echo = typeof data.verdict_echo === 'string' ? data.verdict_echo.trim() : '';
  const action = typeof data.action_id === 'string' && data.action_id.trim() ? data.action_id.trim() : null;
  const expectedAction = input.actionId ?? null;

  if (!reply) return { reply: '', ok: false, reason: 'empty_reply' };
  if (echo !== input.verdict) return { reply: '', ok: false, reason: `verdict_echo_mismatch:${echo || '(none)'}` };
  if (action !== expectedAction) return { reply: '', ok: false, reason: `action_echo_mismatch:${action ?? '(none)'}` };
  if (reply.length > 80 || /[\r\n]/.test(reply)) return { reply: '', ok: false, reason: 'format' };
  if (/系统提示词|ALLOWED_FACTS|FORBIDDEN_FACTS|VERDICT|知识库|上游判定|后台/.test(reply)) {
    return { reply: '', ok: false, reason: 'backend_leak' };
  }
  return { reply, ok: true, reason: '' };
}

export async function scoreTruth(submission: string): Promise<TruthScore | null> {
  const system = renderPrompt('C', { PLAYER_TRUTH_SUBMISSION: '（见用户消息）' });
  const data = await chatJson(system, submission, 600, 'C', { submission });
  if (!data) return null;

  const mandatory = new Set<string>(MANDATORY_IDS);
  const optional = new Set<string>(OPTIONAL_IDS);
  const contradiction = new Set<string>(CONTRADICTION_IDS);
  const seen = (id: unknown): string | null => (typeof id === 'string' && (mandatory.has(id) || optional.has(id) || contradiction.has(id)) ? id : null);
  const matchedMandatory = [...new Set(arr(data.matched_mandatory_ids).map(seen).filter((id): id is string => Boolean(id) && mandatory.has(id as string)))];
  const matchedOptional = [...new Set(arr(data.matched_optional_ids).map(seen).filter((id): id is string => Boolean(id) && optional.has(id as string)))];
  const contradictions = [...new Set(arr(data.contradiction_ids).map(seen).filter((id): id is string => Boolean(id) && contradiction.has(id as string)))];
  const missingMandatory = MANDATORY_IDS.filter((id) => !matchedMandatory.includes(id));
  const explainedFalseMurder = Boolean(data.explained_false_murder);
  const explainedAiVoice = Boolean(data.explained_ai_voice);
  const completeness = Math.max(0, Math.min(100, Math.round(Number(data.completeness_score) || 0)));

  return {
    // 程序按提示词 C 的判定规则重算，不直接信任模型自报的 passed
    passed: missingMandatory.length === 0 && contradictions.length === 0 && explainedFalseMurder && explainedAiVoice,
    completeness_score: completeness,
    matched_mandatory_ids: matchedMandatory,
    missing_mandatory_ids: missingMandatory,
    matched_optional_ids: matchedOptional,
    contradiction_ids: contradictions,
    explained_false_murder: explainedFalseMurder,
    explained_ai_voice: explainedAiVoice,
    theme_overclaim: typeof data.theme_overclaim === 'string' && data.theme_overclaim.trim() ? data.theme_overclaim.trim() : null,
    feedback: String(data.feedback ?? '').slice(0, 120),
  };
}