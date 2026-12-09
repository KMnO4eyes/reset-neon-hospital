/**
 * 《再见之前》系统提示词（只读、版本化）
 *
 * 来源：《再见之前》AI系统提示词_纯提示词版.docx
 * 按原文章节逐字切分，未改写 / 压缩 / 润色 / 重排。
 * 玩家不可修改：这是构建期打包的只读字符串。
 */
import promptA from './a-fact-judge.txt?raw';
import promptB from './b-npc-dialogue.txt?raw';
import promptC from './c-truth-score.txt?raw';

export const PROMPT_VERSION = '2026-11-29.1';

export const PROMPTS = {
  /** 系统提示词A：剧情事实判定器（可读完整剧情事实） */
  A: promptA,
  /** 系统提示词B：NPC台词生成器（不可读完整剧情，只接收本轮判定） */
  B: promptB,
  /** 系统提示词C：汤底评分器（仅在玩家正式提交汤底时调用） */
  C: promptC,
} as const;

export type PromptId = keyof typeof PROMPTS;

/** 文档要求的运行时变量占位符，用于部署自检。 */
export const PROMPT_VARS: Record<PromptId, string[]> = {
  A: [
    'NPC_ID', 'CURRENT_STAGE', 'UNLOCKED_CLUES', 'TRIGGERED_EVENTS',
    'AI_MEMORY_STAGE', 'FINAL_CANON', 'RELEVANT_DIALOGUE_HISTORY', 'PLAYER_QUESTION',
  ],
  B: [
    'NPC_NAME', 'NPC_STYLE', 'VERDICT', 'ALLOWED_FACTS', 'FORBIDDEN_FACTS',
    'TONE', 'SPECIAL_LINE', 'ACTION_ID',
  ],
  C: ['PLAYER_TRUTH_SUBMISSION'],
};

/** 把 {{KEY}} 替换成运行时值；缺失的变量直接报错，避免带病调用。 */
export function renderPrompt(id: PromptId, vars: Record<string, string>): string {
  const template = PROMPTS[id];
  const missing = PROMPT_VARS[id].filter((k) => !(k in vars));
  if (missing.length) throw new Error(`prompt ${id} missing vars: ${missing.join(', ')}`);
  return template.replace(/\{\{([A-Z_]+)\}\}/g, (_, key: string) => vars[key] ?? '');
}