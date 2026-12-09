import { game } from './model';
import { npcQuestionTask, type NpcClassification, type NpcQuestion } from './npc-ai.mjs';

interface Msg {
  role: 'system' | 'user';
  content: string;
}

export function hasAiConnectionSettings(): boolean {
  const { aiBaseUrl, aiModel, aiKey } = game.settings;
  return Boolean(aiBaseUrl.trim() && aiModel.trim() && aiKey.trim());
}

export async function chat(messages: Msg[], maxTokens: number, temperature = 0): Promise<string> {
  if (!hasAiConnectionSettings()) return '';
  const { aiBaseUrl, aiModel, aiKey } = game.settings;
  const base = aiBaseUrl.trim().replace(/\/+$/, '');
  const endpoint = /\/chat\/completions$/i.test(base) ? base : `${base}/chat/completions`;
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 11_000);
  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${aiKey.trim()}` },
      body: JSON.stringify({ model: aiModel.trim(), messages, temperature, max_tokens: maxTokens }),
      signal: controller.signal,
    });
    if (!response.ok) return '';
    const data = (await response.json()) as { choices?: Array<{ message?: { content?: string } }> };
    return data.choices?.[0]?.message?.content?.trim() ?? '';
  } catch {
    return '';
  } finally {
    window.clearTimeout(timer);
  }
}

function jsonSlice(text: string): string {
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start < 0 || end <= start) return '';
  return text.slice(start, end + 1);
}

export async function aiClassifyNpcQuestion(input: NpcQuestion): Promise<NpcClassification | null> {
  const task = npcQuestionTask(input);
  if (!game.settings.aiJudge || !task) return null;
  const raw = await chat([{ role: 'system', content: task.system }, { role: 'user', content: task.user }], task.maxTokens);
  try { return task.result(JSON.parse(raw)); } catch { return null; }
}

export interface AiMapping {
  prop: string | null;
  compound: boolean;
  ambiguous: boolean;
}

export async function aiMapQuestion(
  npcName: string,
  npcStyle: string,
  knowledge: Array<{ id: string; statement: string; answer: string }>,
  question: string,
): Promise<AiMapping | null> {
  if (!game.settings.aiJudge) return null;
  const system = [
    '你是《再见之前》海龟汤的语义映射器，只做结构化分类，不创造剧情。',
    '任务：把玩家问题映射到给定的命题 id；若同时包含两个判断，compound=true；若“许真仪”指代不明，ambiguous=true。',
    '只能使用给出的命题 id。无法对应时 prop=null。',
    '严格只输出 JSON：{"prop":"P_X"|null,"compound":false,"ambiguous":false}',
    `NPC：${npcName}。语气设定：${npcStyle}`,
    'NPC 可回答的命题（id｜命题｜该NPC的答案）：',
    ...knowledge.map((k) => `${k.id}｜${k.statement}｜${k.answer}`),
  ].join('\n');
  const raw = await chat(
    [
      { role: 'system', content: system },
      { role: 'user', content: `玩家问题：${question}` },
    ],
    120,
  );
  const json = jsonSlice(raw);
  if (!json) return null;
  try {
    const data = JSON.parse(json) as Partial<AiMapping>;
    return {
      prop: typeof data.prop === 'string' ? data.prop : null,
      compound: Boolean(data.compound),
      ambiguous: Boolean(data.ambiguous),
    };
  } catch {
    return null;
  }
}

export async function aiJudgeTruth(
  statement: string,
  slots: Array<{ id: string; title: string; short: string }>,
): Promise<string[] | null> {
  if (!game.settings.aiJudge) return null;
  const system = [
    '你是《再见之前》真相判定的语义检查器。只判断玩家陈述覆盖了哪些事实槽位，不补充事实，不评价道德。',
    '严格只输出 JSON：{"hits":["S1","S2"]}，hits 只能来自给定槽位 id。',
    '槽位：',
    ...slots.map((s) => `${s.id}｜${s.title}｜${s.short}`),
  ].join('\n');
  const raw = await chat(
    [
      { role: 'system', content: system },
      { role: 'user', content: `玩家陈述：${statement}` },
    ],
    160,
  );
  const json = jsonSlice(raw);
  if (!json) return null;
  try {
    const data = JSON.parse(json) as { hits?: unknown };
    if (!Array.isArray(data.hits)) return null;
    const allowed = new Set(slots.map((s) => s.id));
    return data.hits.filter((id): id is string => typeof id === 'string' && allowed.has(id));
  } catch {
    return null;
  }
}
