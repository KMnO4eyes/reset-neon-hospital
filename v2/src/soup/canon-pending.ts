/**
 * canon_undefined 待补充表。
 *
 * 提示词 A 判定“剧情尚未定义”（internal_status=canon_undefined）时，运行时会登记到这张表。
 * 策划补齐设定后调用 fillCanonGap()，finalCanon() 会把已补齐条目注入 A 的 FINAL_CANON，
 * 让后续判定有据可依，不再让模型临场编造日期、金额或人物关系。
 */

export interface CanonGapEntry {
  id: string;
  /** 提示词 A 使用的 NPC_ID，例如 chen_qiheng。 */
  npcId: string;
  question: string;
  normalized: string;
  claimIds: string[];
  stage: string;
  at: number;
  status: 'pending' | 'filled';
  /** 策划补齐后的正式设定；只有 filled 状态才会进入 FINAL_CANON。 */
  fill?: string;
}

/** 文档已确认的缺口：提示词 A 第五章的示例（事实库没有定义婚龄）。 */
const SEED: CanonGapEntry[] = [
  {
    id: 'canon_seed_chen_marriage_years',
    npcId: 'chen_qiheng',
    question: '你和许真仪具体结婚几年？',
    normalized: '你和许真仪具体结婚几年',
    claimIds: [],
    stage: '任意阶段',
    at: 0,
    status: 'pending',
  },
];

const TABLE: CanonGapEntry[] = SEED.map((entry) => ({ ...entry }));
let seq = 0;

function normalize(text: string): string {
  return text
    .toLowerCase()
    .replace(/[\s，。！？、,.!?；;：:“”"'‘’（）()《》〈〉【】\[\]\-—…~～]/g, '');
}

export function canonPending(): readonly CanonGapEntry[] {
  return TABLE;
}

/** 测试或新开局时恢复成“只有文档示例”的初始状态。 */
export function resetCanonPending(): void {
  TABLE.length = 0;
  for (const entry of SEED) TABLE.push({ ...entry });
  seq = 0;
}

export interface CanonGapInput {
  npcId: string;
  question: string;
  normalizedQuestion?: string;
  claimIds?: string[];
  stage?: string;
}

/** 登记一条待补充设定；同一 NPC 的同一问题只保留最早一条。 */
export function recordCanonGap(input: CanonGapInput): CanonGapEntry {
  const normalized = normalize(input.normalizedQuestion ?? input.question);
  const existing = TABLE.find((entry) => entry.npcId === input.npcId && entry.normalized === normalized);
  if (existing) return existing;
  seq += 1;
  const entry: CanonGapEntry = {
    id: `canon_${seq}_${Date.now().toString(36)}`,
    npcId: input.npcId,
    question: input.question,
    normalized,
    claimIds: [...(input.claimIds ?? [])],
    stage: input.stage ?? '',
    at: Date.now(),
    status: 'pending',
  };
  TABLE.push(entry);
  return entry;
}

/** 策划补齐一条设定。空字符串会被拒绝，避免“已补齐但没有内容”。 */
export function fillCanonGap(id: string, fill: string): boolean {
  const text = fill.trim();
  if (!text) return false;
  const entry = TABLE.find((row) => row.id === id);
  if (!entry) return false;
  entry.fill = text;
  entry.status = 'filled';
  return true;
}

/** 注入提示词 A 的 {{FINAL_CANON}}：只有已补齐条目，未补齐的缺口绝不当作事实。 */
export function finalCanon(): string {
  const filled = TABLE.filter((entry) => entry.status === 'filled' && entry.fill);
  if (!filled.length) return '（无程序覆盖项；以系统提示词 A 的事实库为准）';
  return filled.map((entry) => `- ${entry.question} → ${entry.fill}`).join('\n');
}

export function pendingCanonCount(): number {
  return TABLE.filter((entry) => entry.status === 'pending').length;
}