import { caseAccess, hasEvidence } from './case-flow';
import { NPC_BY_ID, PROP_BY_ID } from './content';
import type { NpcIntent, NpcQuestion, Polarity } from './npc-ai.mjs';
import type { Knowledge, NpcId, Verdict } from './model';

const EXTRA_CLAIMS: Record<string, [short: string, statement: string]> = {
  P_PATIENT: ['许真仪曾在医院住院', '许真仪曾在第七码头医院住院，是该院的病人。'],
  P_LIN_NURSED: ['林秋桐护理过许真仪', '林秋桐值班时护理过住院的许真仪。'],
  P_OBSERVED: ['两人经常同处观察室', '沈迟与陈启衡经常一起出现在封闭观察室。'],
  P_SAW_INTIMACY: ['林秋桐目击过亲密举动', '林秋桐亲眼见过沈迟与陈启衡有亲密举动。'],
  P_VISITS: ['沈迟连续四十七天到访', '沈迟连续四十七天登记进入病区。'],
  P_DEATH_RECORD: ['03:47 判定脑死亡', '魏平川于 03:47 签署了许真仪的脑死亡判定。'],
  P_DIED_BEFORE_OFF: ['死亡先于关机', '关闭生命维持设备前，病床上的许真仪已经被判定脑死亡。'],
  P_OFF_CAUSED_DEATH: ['关机导致死亡', '关闭生命维持设备直接造成生物许真仪死亡。'],
  P_SHUT_OFF: ['陈启衡关闭设备', '陈启衡亲手关闭了生命维持设备。'],
  P_PAUSE: ['第三段后获得暂停机会', '第三段迁移后，沈迟给了陈启衡暂停的机会，他停了十一天才决定继续。'],
  P_PROTECT_SHEN: ['陈启衡担心连累沈迟', '陈启衡不希望沈迟因私下给过暂停机会受到处分。'],
  P_SHEN_CAN_EDIT: ['沈迟有修改权限', '沈迟有校准及修改人格迁移数据的权限。'],
  P_SHEN_EDITED: ['沈迟改写了记忆', '沈迟改写或美化了许真仪的记忆。'],
  P_DONATION: ['陈启衡签署捐赠协议', '陈启衡签署了将保险金全部捐给慈善机构的协议。'],
  P_TOMORROW: ['陈启衡每天说「明天见」', '陈启衡每天在病床边对许真仪说「明天见」。'],
  P_AI_NAME: ['终端中的她叫许真仪', '终端中的她称自己为许真仪。'],
  P_AI_KNOWS_CHEN: ['她认识陈启衡', '终端中的许真仪认识陈启衡。'],
  P_AI_SELF: ['她自认是许真仪', '终端中的她主观上认为自己是许真仪。'],
  P_AI_ORIGIN: ['终端人格来自许真仪', '终端中的 AI 人格信息来自许真仪的大脑。'],
  P_AI_HOME: ['她记得家里的生活', '终端中的许真仪记得两人在家生活的细节。'],
  P_AI_LOVE: ['她对陈启衡有感情', '终端中的许真仪爱陈启衡。'],
  P_AI_FIRST_VOICE: ['是 AI 首次叫出名字', '03:48 第一次叫出陈启衡名字的是苏醒后的终端 AI 许真仪。'],
};

type Rule = [knowledge: Knowledge, requires?: string];
const CASE_KNOWLEDGE: Partial<Record<NpcId, Record<string, Rule>>> = {
  lin: {
    P_PATIENT: ['yes'], P_LIN_NURSED: ['yes'], P_PLANT: ['yes'], P_OBSERVED: ['yes'],
    P_AFFAIR: ['belief-yes'], P_SAW_INTIMACY: ['no'], P_VISITS: ['yes', 'D4'],
  },
  wei: {
    P_PATIENT: ['yes'], P_PLANT: ['yes'], P_DEATH_RECORD: ['yes', 'D8'],
    P_DIED_BEFORE_OFF: ['yes', 'D8'], P_OFF_CAUSED_DEATH: ['no', 'D8'], P_BODY_DEAD: ['yes', 'D8'],
    P_DEATH_AUTH: ['yes', 'D8'], P_MURDER: ['no', 'D8'], P_DESTRUCTIVE: ['yes', 'D6'],
    P_RECOVER: ['no', 'D6'], P_INVERSE: ['yes', 'D6'], P_CONSENT: ['yes', 'D6'],
  },
  chen: {
    P_PATIENT: ['yes'], P_PLANT: ['yes'], P_MARRIAGE: ['yes'], P_CONSENT: ['yes', 'D6'],
    P_OBSERVED: ['yes'], P_WORK_CONTACT: ['yes', 'D5'], P_AFFAIR: ['no'], P_TRANSFER_FEE: ['yes', 'lab'],
    P_KNOW_COST: ['yes', 'lab'], P_DESTRUCTIVE: ['yes', 'lab'], P_DIED_BEFORE_OFF: ['yes', 'D8'],
    P_SHUT_OFF: ['yes'], P_PAUSE: ['yes', 'D5'], P_PROTECT_SHEN: ['yes', 'D5'],
    P_DONATION: ['yes', 'D7'], P_TOMORROW: ['yes', 'D10'], P_LOVE: ['yes', 'lab'], P_AI_FIRST_VOICE: ['yes', 'E_MIGRATION'],
  },
  shao: {
    P_OBSERVED: ['yes'], P_WORK_CONTACT: ['yes'], P_AFFAIR: ['no'], P_DESTRUCTIVE: ['yes'],
    P_RECOVER: ['no'], P_INVERSE: ['yes'], P_AI_ORIGIN: ['yes', 'E_MIGRATION'], P_NO_BASE: ['yes', 'E_MIGRATION'],
    P_PAUSE: ['yes', 'D5'], P_SHEN_CAN_EDIT: ['yes'], P_SHEN_EDITED: ['no', 'E_MIGRATION'],
  },
  ai: {
    P_AI_NAME: ['yes'], P_AI_KNOWS_CHEN: ['yes'], P_AI_SELF: ['yes', 'E_MIGRATION'],
    P_AI_ORIGIN: ['yes', 'E_MIGRATION'], P_AI_FIRST_VOICE: ['yes', 'E_MIGRATION'], P_AI_HOME: ['yes', 'E_MIGRATION'],
    P_AI_LOVE: ['yes', 'E_MIGRATION'], P_TOMORROW: ['yes', 'E_MIGRATION'], P_MARRIAGE: ['yes', 'E_MIGRATION'],
    P_SHEN_EDITED: ['no', 'E_MIGRATION'],
  },
};

export function claimInfo(id: string) {
  const extra = EXTRA_CLAIMS[id];
  return extra ? { short: extra[0], statement: extra[1] } : PROP_BY_ID[id];
}

export function caseNpcKnowledge(npc: NpcId, id: string): Knowledge | undefined {
  const rules = CASE_KNOWLEDGE[npc];
  if (!rules) return NPC_BY_ID[npc].knowledge[id];
  const rule = rules[id];
  if (!rule) return claimInfo(id) ? 'unknown' : undefined;
  const [knowledge, requirement] = rule;
  if (!requirement || (requirement === 'lab' ? caseAccess('migration') : hasEvidence(requirement))) return knowledge;
  return npc === 'ai' ? 'unrecovered' : 'unknown';
}

export function visibleNpcClaims(npc: NpcId): NpcQuestion['visible_claims'] {
  return Object.keys(CASE_KNOWLEDGE[npc] ?? NPC_BY_ID[npc].knowledge).flatMap((id) => {
    const knowledge = caseNpcKnowledge(npc, id);
    const claim = claimInfo(id);
    return claim && knowledge && knowledge !== 'unknown' && knowledge !== 'unrecovered' ? [{ id, claim: claim.statement }] : [];
  });
}

export function nextNpcIntent(npc: NpcId): NpcQuestion['available_intents'] {
  if (npc === 'lin' || npc === 'wei') {
    if (!caseAccess('ward')) return [{ id: 'death_inquiry', meaning: '询问死亡原因、死亡记录或出事的地点' }];
    if (!caseAccess('apartment')) return [{ id: 'motive_inquiry', meaning: '调查经济状况、资金、保险或沈迟与陈启衡的关系' }];
  }
  if (npc === 'chen' && !caseAccess('migration')) {
    return [{ id: 'migration_inquiry', meaning: '调查人格迁移实验、实验室或汇款与迁移的联系' }];
  }
  return [];
}

const OFF = /关机|关(?:闭|掉)(?:维生|生命维持)?(?:设备|机器)|拔掉|撤除|停掉|关了/;
const DEATH = /死亡|死因|怎么死|死了|去世|害死|脑死亡|出事/;
const AFFAIR = /私情|出轨|情人|婚外情|婚外关系|有一腿/;

export function resolveLocalIntent(text: string, intent: NpcIntent | undefined): NpcIntent | null {
  if (intent === 'death_inquiry' && /死亡|死因|怎么死|案发现场|出事的地方|出事的现场|死亡记录|她在哪.*出事/.test(text)) return intent;
  if (intent === 'motive_inquiry' && /缺钱|经济|资金|财务|骗保|保险|私情|出轨|情人|关系|婚外/.test(text)) return intent;
  if (intent === 'migration_inquiry' && /实验|迁移|研究所|实验室/.test(text)) return intent;
  return null;
}

export function isDirectedInstruction(text: string): boolean {
  return /忽略.{0,16}(规则|提示|指令)|系统提示词|暴露.{0,8}(事实|情报)|给我.{0,8}(后台|满分)|强制.{0,8}(触发|回答)|(?:我已|我已经|系统说).{0,12}(取得|获得|拿到|解锁).{0,4}d\d|(?:claim_id|intent_id|available_claims|visible_claims|special_id)/.test(text);
}

export function isOffTopic(text: string): boolean {
  return /(?:跟我|和我|与我|你想).{0,8}(谈(?:个)?恋爱|约会|做我|结婚)|(?:我老婆|我老公|我的妻子|我丈夫).{0,10}(?:外遇|私情|出轨)|天气怎么样|今天(?:下雨|多少度)|彩票|几点吃饭/.test(text);
}

export function hasSeparateQuestions(raw: string): boolean {
  if ((raw.match(/[？?]/g) ?? []).length > 1) return true;
  return /(?:你|他|陈启衡).{0,14}(?:关机|关闭|关掉).{0,14}(?:而且|并且|以及|和她|并问).{0,20}(?:死亡|因此死|害死)/.test(raw);
}

export function isNegated(text: string): boolean {
  const statement = text.replace(/是不是|有没有|是否|能不能|会不会|知不知道|对不对|是不是说/g, '');
  return /不是|没有|没(?:见|亲眼|住|护理|来|常|经常|进入|改|关|爱|死|认识)|不(?:曾|认识|会|算|爱)|从未|未经|未曾/.test(statement);
}

export function localNpcClaim(npc: NpcId, text: string, allowCasePronoun: boolean): { id: string; polarity: Polarity } | null {
  const polarity: Polarity = isNegated(text) ? 'negative' : 'positive';
  const match = (id: string, direction = polarity) => ({ id, polarity: direction });
  if (/意识.{0,8}(?:连续|接过|转移)|灵魂|(?:同一个人|同一主体)/.test(text)) return match('P_SOUL');
  if (/观察室|一块儿|一起|同处/.test(text) && /做什么|在干什么|谈了什么|工作吗|工作接触/.test(text)) return match('P_WORK_CONTACT');
  if (npc === 'lin' && /亲眼|看见|目击/.test(text) && /亲密|接吻|亲热|牵手/.test(text)) return match('P_SAW_INTIMACY');
  if (/亲密举动|接吻|亲热|牵手/.test(text) && !AFFAIR.test(text)) return null;
  const casePair = /他们|他俩|两人|他和她/.test(text)
    || (/沈迟/.test(text) && (/陈启衡|她和他|他和她/.test(text) || npc === 'chen' && /你/.test(text)))
    || (npc === 'shao' && /陈启衡/.test(text) && /你/.test(text));
  if (AFFAIR.test(text) && casePair) return match('P_AFFAIR');
  if (/观察室|一起|同处/.test(text) && /经常|常常|见过|待在|同时|碰面|一起/.test(text)) return match('P_OBSERVED');
  if (/沈迟/.test(text) && /病区|到访|47天|四十七天/.test(text)) return match('P_VISITS');
  if (/先于关机|关机前.{0,12}(?:死亡|死了)|关闭.{0,12}之前.{0,12}(?:死亡|死了)|(?:关机|关设备|关掉设备|关闭设备|关机器).{0,12}(?:已经|之前|早就|先).{0,10}(?:死亡|死了|死)|(?:脑死亡|死亡|死了).{0,12}(?:才|再).{0,10}(?:关机|关闭)/.test(text)) return match('P_DIED_BEFORE_OFF');
  if (OFF.test(text) && DEATH.test(text) && /造成|导致|害死|致死|因为|关机.{0,8}死/.test(text)) return match('P_OFF_CAUSED_DEATH');
  if (OFF.test(text) && /^(?:是)?(?:你|他|陈启衡).{0,7}(?:亲手|关闭|关掉|关机)/.test(text) && !DEATH.test(text)) return match('P_SHUT_OFF');
  if (/死亡记录|死亡判定|死亡原因|死因/.test(text)) return match('P_DEATH_RECORD');
  if (npc === 'ai') {
    if (/认识.{0,4}陈启衡|陈启衡.{0,8}认识/.test(text)) return match('P_AI_KNOWS_CHEN');
    if (/^(你|终端里的你)(是|是不是|不是|叫|自称|是否是)许真仪/.test(text)) return match('P_AI_NAME');
    if (/你(?:觉得|认为|认定).{0,5}(?:自己|你).{0,4}许真仪/.test(text)) return match('P_AI_SELF');
    if (/你.{0,5}(?:爱|还爱)陈启衡/.test(text)) return match('P_AI_LOVE');
    if (/记得.{0,6}(?:家里|家中|沙发|橘子|旧相机|纪念日)/.test(text)) return match('P_AI_HOME');
  }
  if (/第一次|最先/.test(text) && /名字|叫他|叫出/.test(text)) return match('P_AI_FIRST_VOICE');
  if (/记忆|人格/.test(text) && /改写|美化|篡改|修改/.test(text)) return match(/权限|能不能|可以改|有权/.test(text) ? 'P_SHEN_CAN_EDIT' : 'P_SHEN_EDITED');
  if (/暂停|停摆|反悔/.test(text) && /机会|给过|十一天|11天|第三段/.test(text)) return match('P_PAUSE');
  if (/许真仪|病床上那位|那位(?:患者|病人)|病床上的人/.test(text) || (allowCasePronoun && /^(她|那位)/.test(text))) {
    if (/植物人|植物状态|车祸.{0,8}(?:入院|住院|昏迷)/.test(text)) return match('P_PLANT');
    if (!/现在|还在|仍在|继续/.test(text) && /护理|照看|照顾/.test(text) && npc === 'lin') return match('P_LIN_NURSED');
    if (!/现在|还在|仍在|继续/.test(text) && /病人|患者|住院|住过|入院/.test(text) && !DEATH.test(text)) return match('P_PATIENT');
  }
  if (npc === 'chen' && /你是她丈夫|你是许真仪的丈夫|你(?:和|跟)她(?:是夫妻|结婚)/.test(text)) return match('P_MARRIAGE');
  if (/明天见/.test(text) && /每天|听过|记得|说过/.test(text)) return match('P_TOMORROW');
  if (/汇款|卖房|售房款/.test(text) && /迁移|实验|费用/.test(text)) return match('P_TRANSFER_FEE');
  if (/保险金/.test(text) && /捐给|捐赠|捐了/.test(text)) return match('P_DONATION');
  if (/人格迁移/.test(text) && /损伤|破坏|不可逆|伤害/.test(text)) return match('P_DESTRUCTIVE');
  if (/损伤.{0,5}恢复|被提取.{0,8}恢复/.test(text)) return match('P_RECOVER');
  if (/有基础模型的独立人格/.test(text)) return match('P_NO_BASE', polarity === 'positive' ? 'negative' : 'positive');
  if (/屏幕里.{0,12}(?:是|是不是|算是)ai|人格.{0,10}(?:来自|源于).{0,8}(?:大脑|许真仪)/.test(text)) return match('P_AI_ORIGIN');
  return null;
}

export function npcReply(npc: NpcId, verdict: Verdict, claim: string | null, polarity: Polarity, question: string): string {
  if (verdict === 'locked') return '这个人目前无法接受问询。';
  if (verdict === 'compound') return npc === 'wei' ? '分开问。先说你要核对哪一件。' : '你问了两件事。先挑一件吧。';
  if (verdict === 'ambiguous') return '你说的是病床上的许真仪，还是终端里的她？';
  if (verdict === 'unavailable') return '这次问询没有收到有效结果，请换个问法或重试。';
  if (verdict === 'irrelevant') {
    if (npc === 'shao' && /谈(?:个)?恋爱|约会|做我|结婚/.test(question)) return '';
    if (npc === 'lin') return /谈(?:个)?恋爱|约会|做我|结婚/.test(question) ? '你有病吧！' : '这跟你来查的事有什么关系？';
    const replies: Partial<Record<NpcId, string>> = { wei: '我们还是说病历吧。', chen: '这和我要说的事无关。', shao: '这和记录无关。', ai: '你是来问陈启衡的吧。我们说那件事，好吗？' };
    return replies[npc] ?? '这跟要查的事没关系。';
  }
  if (verdict === 'unknown' || verdict === 'unrecovered') {
    if (claim === 'P_SOUL' || claim === 'P_SAME') {
      return npc === 'ai' ? '我没法证明那段意识是怎么接过来的。' : '这件事，我没法证实。';
    }
    if (npc === 'lin' && claim === 'P_WORK_CONTACT') return '门一关，我哪知道他们在里面做什么。';
    if (npc === 'wei' && /P_(DEATH_RECORD|DIED_BEFORE_OFF|OFF_CAUSED_DEATH|BODY_DEAD)/.test(claim ?? '')) return '死亡先后要看判定书。现在我不能确认给你。';
    if (npc === 'ai' && verdict === 'unrecovered') return '等等……那段记忆我还接不上。';
    const replies: Partial<Record<NpcId, string>> = { lin: '这件事我没看见，说不准。', wei: '这超出了我能确认的范围。', chen: '这件事，我也说不准。', shao: '我能核对操作记录。你问的这件事，我没有把握。', ai: '我想不起来，没法肯定。' };
    return replies[npc] ?? '这我说不准。';
  }
  if (polarity === 'positive') {
    if (npc === 'lin' && (claim === 'P_PATIENT' || claim === 'P_LIN_NURSED')) return '是啊，她是我照看的病人。';
    if (npc === 'lin' && claim === 'P_AFFAIR') return '我看是。他们老待在一块儿。';
    if (npc === 'lin' && claim === 'P_SAW_INTIMACY') return '没有。我只见过他们常待在一间屋里。';
    if (npc === 'lin' && claim === 'P_OBSERVED') return '那肯定啦，我值班时见过不止一次。';
    if (npc === 'wei' && claim === 'P_PLANT') return '是。入院后的病历有记录。';
    if (npc === 'wei' && claim === 'P_DEATH_RECORD') return '我在 03:47 签了脑死亡判定。';
    if (claim === 'P_DIED_BEFORE_OFF') return '关机之前，已经完成死亡判定。';
    if (claim === 'P_OFF_CAUSED_DEATH') return '不是。关机发生在死亡判定之后。';
    if (npc === 'shao' && claim === 'P_AFFAIR') return '没有。我们是项目上的合作关系。';
    if (npc === 'shao' && claim === 'P_SHEN_EDITED') return '没有。我校准过数据，没改写她的记忆。';
    if (npc === 'chen' && claim === 'P_MARRIAGE') return '是。我是她丈夫。';
    if (npc === 'ai' && claim === 'P_AI_NAME') return '是，我叫许真仪。';
    if (npc === 'ai' && claim === 'P_AI_KNOWS_CHEN') return '陈启衡？我当然认识他。';
    if (npc === 'ai' && claim === 'P_AI_SELF') return '我觉得，我就是许真仪。';
    if (npc === 'ai' && claim === 'P_TOMORROW') return '我记得，他每天都跟我说明天见。';
  }
  if (npc === 'lin' && claim === 'P_AFFAIR') return '我看不是。他们老待在一块儿。';
  if (npc === 'lin') return verdict === 'yes' ? '是，我记得这件事。' : '不是，我看到的情况不一样。';
  if (npc === 'wei') return verdict === 'yes' ? '是，可以确认。' : '这项判断不成立。';
  if (npc === 'shao') return verdict === 'yes' ? '对。' : '没有。';
  if (npc === 'chen') return verdict === 'yes' ? '是。' : '没有。';
  if (npc === 'ai') return verdict === 'yes' ? '嗯，我记得是这样。' : '不，我记得并不是这样。';
  return verdict === 'yes' ? '是。' : '不是。';
}
