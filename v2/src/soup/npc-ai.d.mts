export type NpcIntent = 'death_inquiry' | 'motive_inquiry' | 'migration_inquiry';
export type Polarity = 'positive' | 'negative';

export interface NpcQuestion {
  player_text: string;
  visible_claims: Array<{ id: string; claim: string }>;
  available_intents: Array<{ id: NpcIntent; meaning: string }>;
  available_special: { id: 'protect_shen'; trigger_meaning: string } | null;
}

export interface NpcClassification {
  kind: 'match' | 'unknown' | 'irrelevant' | 'multiple' | 'ambiguous' | 'special';
  claim_id: string | null;
  polarity: Polarity | null;
  intent_id: NpcIntent | null;
  special_id: 'protect_shen' | null;
}

export function npcQuestionTask(input: unknown): {
  system: string;
  user: string;
  maxTokens: number;
  result(data: unknown): NpcClassification | null;
} | null;
