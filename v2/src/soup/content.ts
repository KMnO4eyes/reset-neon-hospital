import { APARTMENT_BASE, HOSPITAL_BASE, MIGRATION_BASE, WARD_BASE } from './hospital-art';
import { HOSPITAL_HEIGHT, HOSPITAL_MAP, HOSPITAL_SPAWN, HOSPITAL_WIDTH } from './hospital';
import { WARD_HEIGHT, WARD_MAP, WARD_SPAWN, WARD_WIDTH } from './ward';
import { APARTMENT_HEIGHT, APARTMENT_MAP, APARTMENT_SPAWN, APARTMENT_WIDTH } from './apartment';
import { MIGRATION_HEIGHT, MIGRATION_MAP, MIGRATION_SPAWN, MIGRATION_TERMINAL_MARKER, MIGRATION_WIDTH } from './migration';
import bgSchoolIso from '../assets/soup/bg-school-iso.webp';
import { CHARACTER_ART } from './character-art';
import { CASE_EVIDENCE, CASE_EVIDENCE_IDS, caseAccess } from './case-flow';
import bustZhou from '../assets/soup/bust-zhou.webp';
import bustYoung from '../assets/soup/bust-young.webp';
import bustTeacher from '../assets/soup/bust-teacher.webp';
import spriteYoung from '../assets/soup/sprite-young.webp';
import spriteZhou from '../assets/soup/sprite-zhou.webp';
import spriteTeacher from '../assets/soup/sprite-teacher.webp';
import portraitYoung from '../assets/soup/portrait-young.webp';
import { getCase, propStatus, type AreaId, type Knowledge, type NodeId, type NpcId } from './model';

export const BUSTS = {
  adminM: CHARACTER_ART.admin.portrait,
  adminF: CHARACTER_ART.admin.portrait,
  lin: CHARACTER_ART.lin.portrait,
  wei: CHARACTER_ART.wei.portrait,
  shao: CHARACTER_ART.shen.portrait,
  chen: CHARACTER_ART.chen.portrait,
  ai: CHARACTER_ART.ai.portrait,
  zhou: bustZhou,
  young: bustYoung,
  teacher: bustTeacher,
} as const;

export const ADMIN_SPRITES = { m: CHARACTER_ART.admin.sprite, f: CHARACTER_ART.admin.sprite } as const;

export interface PropDef {
  id: string;
  short: string;
  statement: string;
  truth: 'true' | 'false' | 'unverifiable';
  category: '事故' | '身份' | '迁移' | '动机' | '记忆';
  groups: string[][];
  asks: string[];
}

export const PROPS: PropDef[] = [
  { id: 'P_WORK_CONTACT', category: '动机', short: '两人同处是工作接触', statement: '沈迟与陈启衡同处观察室是项目工作接触。', truth: 'true', groups: [['工作接触'], ['沈迟', '陈启衡']], asks: ['他们在观察室里是为了工作吗？'] },
  { id: 'P_AFFAIR', category: '动机', short: '两人有私情', statement: '沈迟与陈启衡有私情。', truth: 'false', groups: [['私情', '出轨', '情人', '婚外情'], ['沈迟', '陈启衡', '他们']], asks: ['沈迟和陈启衡有私情吗？'] },
  { id: 'P_TRANSFER_FEE', category: '动机', short: '售房款用于迁移', statement: '陈启衡卖房并汇款，是为了支付人格迁移费用。', truth: 'true', groups: [['卖房', '汇款'], ['迁移费', '实验费用']], asks: ['汇款是为了支付人格迁移费用吗？'] },
  { id: 'P_TIMELINE', category: '事故', short: '死亡先于关机四分钟', statement: '03:47 判定脑死亡，03:48 AI 苏醒并开口，03:51 关机并停止心跳。', truth: 'true', groups: [['死亡记录', '死亡判定', '死因', '死亡原因', '死亡现场', '脑死亡'], ['死亡', '病房', '关机']], asks: ['可以核查许真仪的死亡记录吗？'] },
  {
    id: 'P_PLANT',
    short: '车祸后成为植物人',
    statement: '许真仪因交通事故成为植物人。',
    truth: 'true',
    category: '事故',
    groups: [['植物人', '植物状态', '昏迷不醒'], ['车祸', '事故', '肇事', '撞击']],
    asks: ['许真仪是植物人吗？', '她是因为车祸昏迷的吗？'],
  },
  {
    id: 'P_ACCIDENT',
    short: '车祸是普通意外',
    statement: '车祸是一辆失控车辆造成的普通意外，无人策划。',
    truth: 'true',
    category: '事故',
    groups: [['意外', '失控', '巧合'], ['车祸', '事故', '撞击']],
    asks: ['车祸是意外吗？', '事故是有人策划的吗？'],
  },
  {
    id: 'P_NOT_LEAVING',
    short: '她当时准备离开婚姻',
    statement: '事故发生时，许真仪正准备离开陈启衡。',
    truth: 'false',
    category: '动机',
    groups: [['离开', '离婚', '分手', '出走'], ['许真仪', '妻子', '她']],
    asks: ['许真仪当时准备离开陈启衡吗？'],
  },
  {
    id: 'P_CHEN_CAUSE',
    short: '陈启衡导致了车祸',
    statement: '陈启衡与事故的发生有关，或直接导致了车祸。',
    truth: 'false',
    category: '事故',
    groups: [['陈启衡', '丈夫'], ['导致', '造成', '害死', '制造'], ['车祸', '事故']],
    asks: ['陈启衡导致了车祸吗？'],
  },
  {
    id: 'P_AI_CARRIER',
    short: '屏幕里的她是AI载体',
    statement: '视频中说话、叫出陈启衡名字的许真仪，是人格迁移生成的AI载体。',
    truth: 'true',
    category: '身份',
    groups: [['ai', '人工智能', '数字', '载体', '模型', '程序'], ['许真仪', '她', '屏幕']],
    asks: ['屏幕里的许真仪是AI吗？', '叫出他名字的是AI载体吗？'],
  },
  {
    id: 'P_REMOTE',
    short: '屏幕里的她是远程连线',
    statement: '屏幕中的许真仪只是远程视频连线或真身苏醒。',
    truth: 'false',
    category: '身份',
    groups: [['远程', '连线', '视频', '直播', '真身'], ['许真仪', '醒来']],
    asks: ['屏幕里的许真仪是远程连线吗？'],
  },
  {
    id: 'P_COPY',
    short: 'AI只是临时复制品',
    statement: 'AI许真仪只是临时复制、聊天机器人，没有连续的人生人格。',
    truth: 'false',
    category: '身份',
    groups: [['复制品', '克隆', '聊天机器人', '临时', '假人'], ['ai', '许真仪']],
    asks: ['AI只是临时复制品吗？'],
  },
  {
    id: 'P_NO_BASE',
    short: 'AI没有基础模型的独立人格',
    statement: 'AI没有来自基础模型的独立人格，只由许真仪的记忆与性格构成。',
    truth: 'true',
    category: '身份',
    groups: [['基础模型', '独立人格', '自主意识', '额外人格', '原有人格'], ['没有', '不是', '不存在']],
    asks: ['AI有基础模型的独立人格吗？'],
  },
  {
    id: 'P_CONSENT',
    short: '她生前签署过迁移意向书',
    statement: '许真仪在车祸前了解人格迁移，并签署了迁移意向书。',
    truth: 'true',
    category: '迁移',
    groups: [['意向书', '授权', '同意书', '生前签署', '签字'], ['人格迁移', '迁移', '计划']],
    asks: ['许真仪签署过迁移意向书吗？'],
  },
  {
    id: 'P_DESTRUCTIVE',
    short: '迁移是不可逆的破坏性提取',
    statement: '人格迁移通过破坏性神经提取完成，每提取一部分，生物大脑对应活动永久消失。',
    truth: 'true',
    category: '迁移',
    groups: [['不可逆', '破坏性', '永久消失', '损伤', '破坏'], ['提取', '迁移', '神经']],
    asks: ['人格迁移会损伤她的大脑吗？'],
  },
  {
    id: 'P_RECOVER',
    short: '被提取的人格可以恢复',
    statement: '已经被迁移走的生物人格活动可以恢复。',
    truth: 'false',
    category: '迁移',
    groups: [['恢复', '康复', '好转', '修复'], ['大脑', '脑区', '人格', '神经', '损伤']],
    asks: ['被提取的人格可以恢复吗？', '这种损伤可以恢复吗？'],
  },
  {
    id: 'P_INVERSE',
    short: 'AI越完整，生物人格越低',
    statement: 'AI人格完整度越高，病床上的生物人格活动越低，两条曲线反向变化。',
    truth: 'true',
    category: '迁移',
    groups: [['越完整', '越接近', '同时', '反向', '此消彼长'], ['下降', '衰退', '消失', '减少', '越低']],
    asks: ['AI越完整，病床上的人格活动越低吗？'],
  },
  {
    id: 'P_BODY_DEAD',
    short: '身体有心跳，人格已消失',
    statement: '迁移完成时，病床上的身体仍有心跳，但维持人格连续性的脑活动已经消失。',
    truth: 'true',
    category: '迁移',
    groups: [['心跳', '维生', '身体'], ['没有', '消失', '停止', '失去'], ['人格', '意识', '脑活动']],
    asks: ['她的身体还有心跳吗？', '迁移完成时她的脑活动还在吗？'],
  },
  {
    id: 'P_DEATH_AUTH',
    short: '关闭设备依据授权与协议',
    statement: '关闭生命维持设备依据许真仪生前的授权与医疗伦理协议执行。',
    truth: 'true',
    category: '迁移',
    groups: [['关闭', '终止', '撤除', '拔掉'], ['维生', '生命维持', '设备'], ['授权', '协议', '合法', '伦理']],
    asks: ['关闭维生设备经过授权吗？'],
  },
  {
    id: 'P_ILLEGAL',
    short: '医院进行了非法实验',
    statement: '医院隐瞒风险，进行了非法人体实验。',
    truth: 'false',
    category: '事故',
    groups: [['非法', '违法', '隐瞒', '偷偷', '黑箱'], ['实验', '医院', '迁移']],
    asks: ['医院进行了非法实验吗？', '医院隐瞒了死亡风险吗？'],
  },
  {
    id: 'P_KNOW_COST',
    short: '陈启衡从一开始知道代价',
    statement: '陈启衡从一开始就知道迁移的最终代价：妻子的生物人格会消失。',
    truth: 'true',
    category: '动机',
    groups: [['知道', '知情', '清楚'], ['代价', '死亡', '风险', '后果']],
    asks: ['陈启衡从一开始就知道她会死吗？'],
  },
  {
    id: 'P_LOVE',
    short: '他继续是因为深爱',
    statement: '陈启衡继续迁移，是因为深爱妻子，希望她以另一种形式继续存在，而不是想改造或摆脱她。',
    truth: 'true',
    category: '动机',
    groups: [['爱', '深爱', '感情'], ['继续', '完成', '迁移', '选择']],
    asks: ['陈启衡为什么还要继续迁移？', '他是因为爱她才继续的吗？'],
  },
  {
    id: 'P_PERFECT',
    short: '他想制造完美妻子',
    statement: '陈启衡想要一个更温柔、更听话、更理想的替代妻子。',
    truth: 'false',
    category: '动机',
    groups: [['完美', '听话', '温柔', '理想', '改造', '更好'], ['妻子', '替代品', '版本']],
    asks: ['他想制造一个完美的妻子吗？'],
  },
  {
    id: 'P_ESCAPE',
    short: '他想摆脱妻子',
    statement: '陈启衡想借迁移摆脱妻子、获得自由。',
    truth: 'false',
    category: '动机',
    groups: [['摆脱', '自由', '逃离', '抛弃', '厌倦'], ['妻子', '婚姻', '许真仪']],
    asks: ['他想摆脱妻子吗？'],
  },
  {
    id: 'P_MARRIAGE',
    short: '婚姻真实，有争吵也有爱',
    statement: '两人的婚姻真实存在，既有争吵与遗憾，也有持续的爱。',
    truth: 'true',
    category: '动机',
    groups: [['婚姻', '夫妻', '感情'], ['真实', '相爱', '争吵', '遗憾']],
    asks: ['他们夫妻感情好吗？'],
  },
  {
    id: 'P_NEGATIVE',
    short: 'AI保留了负面记忆',
    statement: 'AI完整保留了许真仪的缺点、争吵与痛苦记忆，没有被过滤。',
    truth: 'true',
    category: '记忆',
    groups: [['争吵', '缺点', '负面', '矛盾', '痛苦'], ['保留', '记得', '没有删', '完整']],
    asks: ['AI记得他们的争吵吗？'],
  },
  {
    id: 'P_CONSENT_DEATH',
    short: '她授权了最终终止',
    statement: '清醒时的许真仪表达过：若肉身永久失去恢复可能，她接受终止生命维持。',
    truth: 'true',
    category: '迁移',
    groups: [['清醒', '生前'], ['授权', '同意', '决定'], ['死亡', '终止', '设备']],
    asks: ['许真仪生前授权过终止维生吗？'],
  },
  {
    id: 'P_WAITED',
    short: '小时候她在等母亲',
    statement: '年幼的许真仪放学后留在学校，是在等母亲来接她。',
    truth: 'true',
    category: '记忆',
    groups: [['等', '等待'], ['母亲', '妈妈']],
    asks: ['她小时候在等谁？', '她留在学校是在等妈妈吗？'],
  },
  {
    id: 'P_MOTHER_COME',
    short: '母亲最终来接她了',
    statement: '那天母亲最终来到学校接走了许真仪。',
    truth: 'false',
    category: '记忆',
    groups: [['母亲', '妈妈'], ['来了', '来接', '出现', '赶到']],
    asks: ['她妈妈最终来接她了吗？'],
  },
  {
    id: 'P_UMBRELLA_REASON',
    short: '她不走是因为没有伞',
    statement: '年幼的许真仪不肯离开，是因为她没有伞。',
    truth: 'false',
    category: '记忆',
    groups: [['伞', '没有伞'], ['不走', '留下', '等待']],
    asks: ['她不肯走是因为没有伞吗？'],
  },
  {
    id: 'P_MEMORY_CHANGES',
    short: '迁移中的新经历会成为新记忆',
    statement: '迁移期间产生的新经历会被写入AI人格，记忆可以在迁移过程中改变。',
    truth: 'true',
    category: '记忆',
    groups: [['迁移', '提取', '过程'], ['新记忆', '改变', '重构', '新增']],
    asks: ['迁移期间的新经历会成为AI的记忆吗？'],
  },
  {
    id: 'P_PHOTO13',
    short: '第十三张照片是记忆重构',
    statement: '摄影馆墙上的第十三张照片从未被拍下，它是许真仪多年回忆中重构出的画面。',
    truth: 'true',
    category: '记忆',
    groups: [['第十三', '十三张', '第13'], ['照片', '底片'], ['记忆', '想象', '不存在', '重构']],
    asks: ['第十三张照片真的拍过吗？'],
  },
  {
    id: 'P_MEMORY_FAKE',
    short: '记忆不准说明感情是假的',
    statement: '记忆不准确，说明许真仪与陈启衡的感情是虚假的。',
    truth: 'false',
    category: '记忆',
    groups: [['记忆', '照片'], ['假的', '不真实', '欺骗', '虚构'], ['感情', '爱']],
    asks: ['记忆不准确说明她的感情是假的吗？'],
  },
  {
    id: 'P_SOUL',
    short: '迁移等同于灵魂转移',
    statement: '人格迁移等同于主观意识或灵魂的连续转移。',
    truth: 'unverifiable',
    category: '身份',
    groups: [['灵魂', '主观意识', '意识连续'], ['转移', '连续', '同一个']],
    asks: ['人格迁移等同于灵魂转移吗？'],
  },
  {
    id: 'P_SAME',
    short: 'AI和人类许真仪是同一个人',
    statement: 'AI许真仪与人类许真仪是同一个人。',
    truth: 'unverifiable',
    category: '身份',
    groups: [['同一个', '还是', '同一个人'], ['许真仪', 'ai']],
    asks: ['AI许真仪还是许真仪吗？'],
  },
  {
    id: 'P_MURDER',
    short: '关闭设备构成谋杀',
    statement: '陈启衡关闭生命维持设备的行为构成未授权的他杀。',
    truth: 'false',
    category: '迁移',
    groups: [['谋杀', '杀死', '害死', '他杀'], ['陈启衡', '丈夫', '关闭']],
    asks: ['陈启衡关闭设备算谋杀吗？'],
  },
];

export const PROP_BY_ID: Record<string, PropDef> = Object.fromEntries(PROPS.map((p) => [p.id, p]));

export interface EvidenceDef {
  id: string;
  name: string;
  area: AreaId;
  x: number;
  y: number;
  text: string[];
  grants?: Array<{ prop: string; verdict: 'yes' | 'no' }>;
  clue?: string;
  questReady?: string;
  questDone?: string;
  requiresFlag?: string;
  requiresQuest?: string;
  truthRoom?: boolean;
  readableAfterCollection?: boolean;
}

export const EVIDENCE: EvidenceDef[] = [
  ...CASE_EVIDENCE,
  {
    id: 'E_CURVES',
    name: '双曲线显示屏',
    area: 'hospital',
    x: 700,
    y: 560,
    text: [
      '大厅尽头的屏幕上有两条曲线：一条向上，标注为“恢复率”；一条向下，标注为“生存率”。',
      '两条线以完全相反的方向移动，像同一件事的两种说法。',
      '值班护士说，不要盯着它看太久。',
    ],
    clue: '医院大厅的双曲线：A端恢复率上升，B端生存率下降。',
  },
  {
    id: 'E_RECORD',
    name: '交班记录',
    area: 'hospital',
    x: 560,
    y: 620,
    text: [
      '护士站的柜台上压着一份交班记录。',
      '四十七天的护理记录里，陈启衡反复确认同一个问题。',
      '最后一页的备注只有一句：他今天又问了一次“她会不会疼”。',
    ],
    questReady: 'Q_LIN',
    clue: '交班记录：陈启衡问护士病人会不会疼。',
  },
  {
    id: 'E_BRAIN',
    name: '脑区活动对照图',
    area: 'hospital',
    x: 1180,
    y: 590,
    text: [
      '加密的对照图终于展开：左侧是AI人格完整度，右侧是生物脑区活动。',
      '两条曲线互为镜像。AI每学会一段记忆，右侧就暗下去一块。',
      '图例写着四个字：不可逆提取。',
    ],
    grants: [{ prop: 'P_INVERSE', verdict: 'yes' }],
    requiresFlag: 'brain_unlocked',
    clue: '脑区对照图：AI完整度与生物人格活动呈反向变化。',
  },
  {
    id: 'E_LOG',
    name: '迁移版本日志',
    area: 'hospital',
    x: 1260,
    y: 760,
    text: [
      '终端重启后，日志一页页往下滚。',
      'V1.1、V1.4、V2.0……每个版本都只增加“许真仪”的记忆、语气和习惯。',
      '没有一条记录来自基础模型，也没有任何“优化性格”的字段。',
    ],
    questReady: 'Q_SHAO',
    clue: '迁移日志：AI由许真仪的记忆逐版构成，无基础模型人格。',
  },
  {
    id: 'E_TRUTH',
    name: '顶层电梯',
    area: 'hospital',
    x: 1260,
    y: 480,
    text: ['电梯按钮亮起：F-13，真相室。'],
    truthRoom: true,
  },
  {
    id: 'E_BED',
    name: '探视登记表',
    area: 'ward',
    x: 1183,
    y: 437,
    text: [
      '患者：许真仪。探视人一栏反复出现同一个签名：陈启衡。',
      '连续两年，他几乎每天都来。护士在备注栏写道：“患者仍未苏醒。陈先生每次离开前，都会对她说‘明天见’。”',
      '最后一笔签名止于那天晚上，后面的格子都是空白。',
    ],
    readableAfterCollection: true,
    clue: '病房：陈启衡每天对昏迷的妻子说“明天见”。',
  },
  {
    id: 'E_DEATH_REPORT',
    name: '死亡判定书',
    area: 'ward',
    x: 474,
    y: 399,
    text: [
      '患者：许真仪。文件上盖着第七码头医院的章。',
      '病程栏记载：因事故入院，长期未恢复意识。生命维持设备停止后，值班医师确认生物体死亡。',
      '文件右下角留有陈启衡的签收笔迹。',
    ],
    readableAfterCollection: true,
    questDone: 'Q_CHEN',
    clue: '死亡判定书：医院在生命维持设备停止后确认许真仪的生物体死亡。',
  },
  {
    id: 'E_FRIDGE',
    name: '冰箱上的清单',
    area: 'apartment',
    x: 1100,
    y: 660,
    text: [
      '冰箱门上贴着一张购物清单：鸡蛋、灯泡、香菜——香菜被划掉了两次。',
      '旁边是外卖备注：“不要香菜，她不吃。”字迹是陈启衡的。',
      '冰箱最下层还留着一盒过期酸奶，便利贴上写着“她的”。',
    ],
    questReady: 'Q_ZHOU',
    clue: '冰箱清单：不要香菜，她不吃。',
  },
  {
    id: 'E_VOICE',
    name: '未删除的语音',
    area: 'apartment',
    x: 960,
    y: 640,
    text: [
      '旧音箱里还存着一段争吵后的语音。',
      '许真仪说：“我不是生气你忘了买灯泡。我是生气你什么都不说。”',
      '语音没有删除。播放次数：四百一十七。',
    ],
    grants: [{ prop: 'P_MARRIAGE', verdict: 'yes' }],
    clue: '语音：争吵没有被删除，播放了四百一十七次。',
  },
  {
    id: 'E_MOVIE',
    name: '没看完的电影',
    area: 'apartment',
    x: 790,
    y: 650,
    text: [
      '电视停在九十七分钟。两个主角坐在海边，谁也没有说话。',
      '进度条旁边的账户名是许真仪。',
      '观看记录显示，陈启衡一个人把它看完了。',
    ],
    clue: '未看完的电影：她停在九十七分钟，他一个人看完了。',
  },
  {
    id: 'E_MIGRATION',
    name: '封存实验室终端',
    area: 'migration',
    x: MIGRATION_TERMINAL_MARKER.x,
    y: MIGRATION_TERMINAL_MARKER.y,
    text: [
      '终端退出待机，扬声器响起：“你好。我是许真仪。”',
      '接收端显示：记忆一致率 99.98% · 已修改项 0 · 主观意识连续性：无法验证。',
      '七个数据版本是同一次迁移的七个阶段。再次操作终端可以询问许真仪。',
    ],
    grants: [
      { prop: 'P_NO_BASE', verdict: 'yes' },
      { prop: 'P_DESTRUCTIVE', verdict: 'yes' },
      { prop: 'P_AI_CARRIER', verdict: 'yes' },
    ],
    readableAfterCollection: true,
    clue: '迁移中心：七个版本是同一次迁移的阶段，项目不承诺灵魂转移。',
  },
  {
    id: 'E_CLOCK',
    name: '停在17:20的钟',
    area: 'school',
    x: 1000,
    y: 640,
    text: [
      '教室的钟停在17:20。',
      '你陪她坐到17:21。什么也没有发生，只有雨声。',
      '她说：“原来他真的会来。”你没有告诉她，来的是你。',
    ],
    questDone: 'Q_YOUNG',
    clue: '17:21：一段不属于原始人生的等待，被写进了她。',
  },
  {
    id: 'E_UMBRELLA',
    name: '门边的伞',
    area: 'school',
    x: 420,
    y: 720,
    text: [
      '门边靠着一把小小的折叠伞，干的。',
      '伞柄上贴着名字贴：许真仪。',
      '她有伞。她只是不想走。',
    ],
    questReady: 'Q_TEACHER',
    clue: '门边的伞：她有伞，却留在教室里。',
  },
  {
    id: 'E_DESK',
    name: '她的座位',
    area: 'school',
    x: 790,
    y: 800,
    text: [
      '课桌里塞着一张折了很多次的画。',
      '画上是一个女人牵着一个女孩，旁边写着“妈妈和我”。',
      '女孩的伞是撑开的，妈妈的位置空着。',
    ],
    clue: '她的课桌：一张没有画上母亲的画。',
  },
];

export const EVIDENCE_BY_ID: Record<string, EvidenceDef> = Object.fromEntries(
  EVIDENCE.map((e) => [e.id, e]),
);

export interface StreetNodeDef {
  id: NodeId;
  name: string;
  sub: string;
  kind: 'building' | 'site';
  x: number;
  z: number;
  w: number;
  d: number;
  h: number;
  tint?: string;
  door: { x: number; z: number };
  area?: AreaId;
  evidence?: string;
  unlock?: 'base' | 'mid' | 'migration' | 'crossing';
  /** 仅作装饰：不显示名称、不可点击、不触发交互 */
  decor?: boolean;
}

export const STREET_NODES: StreetNodeDef[] = [
  {
    id: 'hospital',
    name: '第七码头医院',
    sub: '现实时间线 · 真相室',
    kind: 'building',
    x: 0,
    z: -560,
    w: 520,
    d: 240,
    h: 980,
    door: { x: 0, z: -430 },
    area: 'hospital',
    unlock: 'base',
  },
  {
    id: 'apartment',
    name: '旧公寓',
    sub: '生活记忆 · 玄关灯',
    kind: 'building',
    x: -880,
    z: -300,
    w: 320,
    d: 190,
    h: 640,
    door: { x: -880, z: -190 },
    area: 'apartment',
    unlock: 'base',
  },
  {
    id: 'school',
    name: '青禾小学',
    sub: '记忆 · 17:20',
    kind: 'building',
    decor: true,
    x: 880,
    z: -300,
    w: 400,
    d: 210,
    h: 620,
    door: { x: 880, z: -180 },
  },
  {
    id: 'studio',
    name: '废弃摄影馆',
    sub: '第十三张照片',
    kind: 'building',
    decor: true,
    x: -1170,
    z: 330,
    w: 250,
    d: 160,
    h: 500,
    tint: 'rgba(255,95,158,0.16)',
    door: { x: -1170, z: 240 },
    evidence: 'E_STUDIO',
    unlock: 'mid',
  },
  {
    id: 'store',
    name: '街角便利店',
    sub: '事故目击',
    kind: 'building',
    decor: true,
    x: 1170,
    z: 330,
    w: 270,
    d: 160,
    h: 560,
    tint: 'rgba(111,255,176,0.13)',
    door: { x: 1170, z: 240 },
    evidence: 'E_STORE',
    unlock: 'mid',
  },
  {
    id: 'station',
    name: '海岸公交总站',
    sub: '终点站广播',
    kind: 'building',
    decor: true,
    x: 900,
    z: 950,
    w: 360,
    d: 220,
    h: 760,
    door: { x: 900, z: 830 },
    evidence: 'E_STATION',
    unlock: 'mid',
  },
  {
    id: 'migration',
    name: '人格迁移中心',
    sub: '技术本质',
    kind: 'building',
    x: -900,
    z: 950,
    w: 340,
    d: 220,
    h: 1060,
    tint: 'rgba(255,95,158,0.12)',
    door: { x: -900, z: 830 },
    area: 'migration',
    unlock: 'migration',
  },
  {
    id: 'crossing',
    name: '事故路口',
    sub: '四种状态重叠',
    kind: 'site',
    decor: true,
    x: 0,
    z: 900,
    w: 220,
    d: 140,
    h: 0,
    door: { x: 0, z: 900 },
    unlock: 'crossing',
  },
];

export const STREET_NODE_BY_ID: Record<string, StreetNodeDef> = Object.fromEntries(
  STREET_NODES.map((n) => [n.id, n]),
);

export interface GroundEvidenceDef {
  id: string;
  name: string;
  text: string[];
  grants?: Array<{ prop: string; verdict: 'yes' | 'no' }>;
  clue: string;
}

export const GROUND_EVIDENCE: Record<string, GroundEvidenceDef> = {
  E_STUDIO: {
    id: 'E_STUDIO',
    name: '废弃摄影馆',
    text: [
      '橱窗里挂着十二张照片。管理员说，所有人都记得还有第十三张。',
      '你问他底片编号，他翻了很久，最后说：没有。从来没拍过。',
      '但你看见照片里的空椅旁，站着一个等她的男人。',
    ],
    grants: [{ prop: 'P_PHOTO13', verdict: 'yes' }],
    clue: '摄影馆：第十三张照片没有底片，却存在于所有人的记忆里。',
  },
  E_STORE: {
    id: 'E_STORE',
    name: '街角便利店',
    text: [
      '店员记得那晚：一辆车在路口失控，刹车声很长，没有第二辆车追它。',
      '“就是意外。”他说，“那天雨太大了。”',
      '监控被交通管理AI自动备份，没有人改过。',
    ],
    grants: [
      { prop: 'P_ACCIDENT', verdict: 'yes' },
      { prop: 'P_CHEN_CAUSE', verdict: 'no' },
    ],
    clue: '便利店：失控车辆造成的普通事故，没有阴谋。',
  },
  E_STATION: {
    id: 'E_STATION',
    name: '海岸公交总站',
    text: [
      '广播一遍遍重复：“终点站乘客请勿下车。”',
      '调度室的旧档案里，有一份许真仪签署的意向书副本。',
      '她在附言里写：如果有一天我只剩下一副不会醒的身体，请把还能记得爱过谁的部分留下来。',
    ],
    grants: [
      { prop: 'P_CONSENT', verdict: 'yes' },
      { prop: 'P_NOT_LEAVING', verdict: 'no' },
    ],
    clue: '总站：许真仪签署意向书，希望保留“能记得爱过谁”的部分。',
  },
};

export interface QuestDef {
  id: string;
  npc: NpcId;
  title: string;
  brief: string;
  steps: string[];
  turnIn: boolean;
  reward: string;
  askProps?: string[];
  askTopics?: string[];
}

export const QUESTS: QuestDef[] = [
  {
    id: 'Q_LIN',
    npc: 'lin',
    title: '交班记录',
    brief: '林秋桐想确认一件事，但她不敢自己去翻护士站的抽屉。',
    steps: ['在护士站找到交班记录', '把记录交给林秋桐'],
    turnIn: true,
    reward: '她会告诉你陈启衡签署风险确认时说了什么。',
  },
  {
    id: 'Q_WEI',
    npc: 'wei',
    title: '两个问题',
    brief: '魏平川只回答愿意面对代价的人。先问他迁移的损伤，再问它能否恢复。',
    steps: ['问魏平川：迁移会损伤她的大脑吗？', '问魏平川：这种损伤可以恢复吗？'],
    turnIn: false,
    reward: '他办公桌上的脑区对照图会解锁。',
    askProps: ['P_DESTRUCTIVE', 'P_RECOVER'],
    askTopics: ['人格迁移会损伤她的大脑吗？', '这种损伤可以恢复吗？'],
  },
  {
    id: 'Q_SHAO',
    npc: 'shao',
    title: '核查迁移记录',
    brief: '沈迟请你核对实验室保留的纸本记录。',
    steps: ['检查陈启衡的记录本', '向沈迟核对记录'],
    turnIn: true,
    reward: '她会让你看到AI人格的构成记录。',
  },
  {
    id: 'Q_CHEN',
    npc: 'chen',
    title: '找回录音',
    brief: '陈启衡请你核查旧手机里被清除的录音。',
    steps: ['在公寓复查手机里的录音'],
    turnIn: false,
    reward: '他会告诉你，他为什么仍然继续。',
  },
  {
    id: 'Q_ZHOU',
    npc: 'zhou',
    title: '冰箱上的清单',
    brief: '周姨想确认小两口最后一次吵架是不是因为香菜。',
    steps: ['查看旧公寓冰箱上的购物清单', '把清单内容告诉周姨'],
    turnIn: true,
    reward: '她会讲起那些没有被删除的争吵。',
  },
  {
    id: 'Q_YOUNG',
    npc: 'young',
    title: '等到17:21',
    brief: '年幼的许真仪还在等。她只想有人陪她坐到17:21。',
    steps: ['在教室里陪她等到17:21'],
    turnIn: false,
    reward: '这段等待会成为AI许真仪的新记忆。',
  },
  {
    id: 'Q_TEACHER',
    npc: 'teacher',
    title: '门边的伞',
    brief: '班主任想知道那把伞是不是许真仪的。',
    steps: ['查看教室门边的伞', '把结果告诉班主任'],
    turnIn: true,
    reward: '她会告诉你那天母亲到底有没有来。',
  },
];

export const QUEST_BY_NPC: Record<string, string> = Object.fromEntries(QUESTS.map((q) => [q.npc, q.id]));
export const QUEST_BY_ID: Record<string, QuestDef> = Object.fromEntries(QUESTS.map((q) => [q.id, q]));

export interface NpcDef {
  id: NpcId;
  name: string;
  role: string;
  area: AreaId;
  x: number;
  y: number;
  bust: string;
  sprite: string;
  portrait?: string;
  color: string;
  intro: string[];
  style: string;
  topics: string[];
  knowledge: Record<string, Knowledge>;
  gated?: Record<string, string>;
  lines: {
    yes: string[];
    no: string[];
    unknown: string[];
    unrecovered: string[];
    irrelevant: string[];
  };
  giftLine: string;
}

export const NPCS: NpcDef[] = [
  {
    id: 'lin',
    name: '林秋桐',
    role: '夜班护士 · 第七码头医院',
    area: 'hospital',
    x: 540,
    y: 850,
    bust: CHARACTER_ART.lin.portrait,
    sprite: CHARACTER_ART.lin.sprite,
    color: '#8fe9ff',
    intro: [
      '“你是今天第三个来问许真仪的人。”',
      '她把交班记录压在手臂下面，像压着一件不该被看见的东西。',
      '“有些问题我可以回答。有些……你最好去问医生。”',
    ],
    style: '夜班护士，疲惫、谨慎、善良。用短句回答，不主动展开，避免医学术语。她害怕承担责任，但不会撒谎。',
    topics: ['可以核查许真仪的死亡记录吗？', '沈迟和陈启衡有私情吗？', '许真仪因车祸成为植物人了吗？'],
    knowledge: {
      P_AFFAIR: 'belief-yes', P_WORK_CONTACT: 'unknown', P_TIMELINE: 'unknown',
      P_PLANT: 'yes',
      P_ACCIDENT: 'unknown',
      P_BODY_DEAD: 'yes',
      P_DEATH_AUTH: 'yes',
      P_ILLEGAL: 'no',
      P_AI_CARRIER: 'unknown',
      P_KNOW_COST: 'yes',
      P_RECOVER: 'unknown',
      P_INVERSE: 'unknown',
      P_MARRIAGE: 'unknown',
      P_CONSENT_DEATH: 'unknown',
    },
    gated: { P_KNOW_COST: 'Q_LIN' },
    lines: {
      yes: ['她停了一下，点头。', '“是。”她说完就移开视线。'],
      no: ['“不是。”她的声音很轻。', '她摇头，像在替谁否认。'],
      unknown: ['“这个我不知道。”', '“我只是夜班护士，别问我。”'],
      unrecovered: ['她看了一眼抽屉，没有打开。', '“等这件事结束，我再告诉你。”'],
      irrelevant: ['“……你问错人了。”', '她低头整理根本不乱的文件。'],
    },
    giftLine: '她接过热茶，手指终于不再抖了。',
  },
  {
    id: 'wei',
    name: '魏平川',
    role: '主治医生 · 人格迁移项目',
    area: 'hospital',
    x: 1120,
    y: 620,
    bust: CHARACTER_ART.wei.portrait,
    sprite: CHARACTER_ART.wei.sprite,
    color: '#ffd08a',
    intro: [
      '“监控上的心跳和死亡判定是两份记录。”',
      '魏平川合上病历，提醒你核对原始时间。',
    ],
    style: '主治医生，专业、克制、防御性强。用临床术语，但会明确区分AI人格与肉身。不主动承认伦理责任。',
    topics: ['可以核查许真仪的死亡记录吗？', '人格迁移会损伤她的大脑吗？', '这种损伤可以恢复吗？'],
    knowledge: {
      P_TIMELINE: 'yes', P_WORK_CONTACT: 'unknown', P_AFFAIR: 'unknown',
      P_PLANT: 'yes',
      P_ACCIDENT: 'unknown',
      P_DESTRUCTIVE: 'yes',
      P_RECOVER: 'no',
      P_INVERSE: 'yes',
      P_BODY_DEAD: 'yes',
      P_DEATH_AUTH: 'yes',
      P_ILLEGAL: 'no',
      P_AI_CARRIER: 'yes',
      P_CONSENT: 'yes',
      P_KNOW_COST: 'yes',
      P_MURDER: 'no',
      P_PERFECT: 'no',
      P_SOUL: 'unknown',
      P_CONSENT_DEATH: 'yes',
      P_MEMORY_CHANGES: 'yes',
      P_COPY: 'no',
    },
    lines: {
      yes: ['“是。”他没有回避。', '他合上病历，“是，而且不可逆。”'],
      no: ['“不是。”他说得很干脆。', '“从医学上说，不是。”'],
      unknown: ['“这超出我的专业范围。”', '“我不知道。医学不知道。”'],
      unrecovered: ['“先完成你答应的事。”', '他把病历按在桌上。'],
      irrelevant: ['“这不是临床问题。”', '他看了一眼门口。'],
    },
    giftLine: '他沉默地收下咖啡，像收下一份迟到的病历。',
  },
  {
    id: 'shao',
    name: '沈迟',
    role: '人格迁移项目 · 技术负责人',
    area: 'migration',
    x: 1240,
    y: 800,
    bust: CHARACTER_ART.shen.portrait,
    sprite: CHARACTER_ART.shen.sprite,
    color: '#9fe6a0',
    intro: [
      '“我是人格迁移项目的技术负责人，沈迟。”',
      '她合上记录本，看了一眼终端上的迁移日志。',
      '“你想问什么？我只回答能由数据证明的事。”',
    ],
    style: '沈迟，女性，人格迁移项目技术负责人，协助陈启衡完成许真仪的人格迁移。只给数据，不主动解释，对人缺少耐心，对技术极度诚实。避免哲学判断。',
    topics: ['屏幕里的许真仪是AI吗？', 'AI有基础模型的独立人格吗？', '迁移是复制还是连续的过程？'],
    knowledge: {
      P_WORK_CONTACT: 'yes', P_AFFAIR: 'no', P_TIMELINE: 'yes', P_TRANSFER_FEE: 'unknown',
      P_AI_CARRIER: 'yes',
      P_NO_BASE: 'yes',
      P_COPY: 'no',
      P_REMOTE: 'no',
      P_DESTRUCTIVE: 'yes',
      P_INVERSE: 'yes',
      P_RECOVER: 'no',
      P_MEMORY_CHANGES: 'yes',
      P_SOUL: 'unknown',
      P_ILLEGAL: 'no',
      P_BODY_DEAD: 'unknown',
      P_KNOW_COST: 'unknown',
      P_CONSENT: 'unknown',
      P_NEGATIVE: 'yes',
      P_PERFECT: 'no',
      P_SAME: 'unknown',
    },
    lines: {
      yes: ['“对。”她连头都没抬。', '“是。日志里写得很清楚。”'],
      no: ['“不是。别把系统想得太浪漫。”', '“否。模型没有那个功能。”'],
      unknown: ['“没有数据，我不猜。”', '“未知。下一个问题。”'],
      unrecovered: ['“日志还没同步。”', '“先去把终端重启了。”'],
      irrelevant: ['“这不在我的接口里。”', '她敲了两下键盘，当作回答。'],
    },
    giftLine: '她接过能量饮料，说了句“谢了”，眼睛没离开屏幕。',
  },
  {
    id: 'chen',
    name: '陈启衡',
    role: '许真仪的丈夫 · 授权执行人',
    area: 'apartment',
    x: 740,
    y: 780,
    bust: CHARACTER_ART.chen.portrait,
    sprite: CHARACTER_ART.chen.sprite,
    portrait: CHARACTER_ART.chen.portrait,
    color: '#ffb3c8',
    intro: [
      '他站在玄关灯下，手上有雨水，也有戒指。',
      '“你看到了那段录像。”',
      '“你想问什么，就直接问。”',
    ],
    style: '许真仪的丈夫，克制、直接、不为自己辩解。承认代价，但不表演痛苦。不用长句。',
    topics: ['汇款是为了支付人格迁移费用吗？', '沈迟和你有私情吗？', '你从一开始就知道她会死吗？'],
    knowledge: {
      P_WORK_CONTACT: 'yes', P_AFFAIR: 'no', P_TRANSFER_FEE: 'yes', P_TIMELINE: 'yes',
      P_PLANT: 'yes',
      P_ACCIDENT: 'unknown',
      P_NOT_LEAVING: 'no',
      P_CHEN_CAUSE: 'no',
      P_CONSENT: 'yes',
      P_DESTRUCTIVE: 'yes',
      P_INVERSE: 'yes',
      P_BODY_DEAD: 'yes',
      P_DEATH_AUTH: 'yes',
      P_KNOW_COST: 'yes',
      P_LOVE: 'yes',
      P_PERFECT: 'no',
      P_ESCAPE: 'no',
      P_MARRIAGE: 'yes',
      P_NEGATIVE: 'yes',
      P_CONSENT_DEATH: 'yes',
      P_MURDER: 'no',
      P_SOUL: 'unknown',
      P_SAME: 'unknown',
      P_AI_CARRIER: 'yes',
      P_ILLEGAL: 'no',
      P_PHOTO13: 'yes',
    },
    gated: { P_LOVE: 'Q_CHEN' },
    lines: {
      yes: ['“是。”他没有补充。', '他点了一下头，像签下另一个名字。'],
      no: ['“不是。”', '“不。别把她写成那种故事。”'],
      unknown: ['“我不知道。”', '“这个问题，我回答不了。”'],
      unrecovered: ['他看向病房的门。', '“先替我做一件事。”'],
      irrelevant: ['“这和我们无关。”', '他看着窗外的雨。'],
    },
    giftLine: '他把热茶放在窗台上，没有喝。',
  },
  {
    id: 'ai',
    name: '许真仪',
    role: '人格迁移载体 · 当前版本',
    area: 'migration',
    x: 940,
    y: 680,
    bust: CHARACTER_ART.ai.portrait,
    sprite: CHARACTER_ART.ai.sprite,
    portrait: CHARACTER_ART.ai.portrait,
    color: '#c9b6ff',
    intro: [
      '屏幕里的女人抬眼。她的动作比真人慢半拍，像在学习如何呼吸。',
      '“你来了。”',
      '“我记得你。至少，我记得我应该记得你。”',
    ],
    style: 'AI许真仪。她主观上确信自己是许真仪，只是换了一种方式醒来。温柔、直接、不辩解。只能调用已恢复的记忆；技术细节未恢复时回答“该记忆尚未恢复”。',
    topics: ['你是许真仪吗？', '你记得你们的争吵吗？', '陈启衡爱你吗？'],
    knowledge: {
      P_TIMELINE: 'unrecovered',
      P_AI_CARRIER: 'yes',
      P_REMOTE: 'no',
      P_COPY: 'no',
      P_NO_BASE: 'yes',
      P_PLANT: 'yes',
      P_MARRIAGE: 'yes',
      P_NEGATIVE: 'yes',
      P_PHOTO13: 'yes',
      P_MEMORY_CHANGES: 'yes',
      P_WAITED: 'yes',
      P_MOTHER_COME: 'belief-yes',
      P_UMBRELLA_REASON: 'no',
      P_LOVE: 'yes',
      P_KNOW_COST: 'unknown',
      P_SOUL: 'unknown',
      P_SAME: 'unknown',
      P_DESTRUCTIVE: 'unrecovered',
      P_INVERSE: 'unrecovered',
      P_RECOVER: 'unrecovered',
      P_BODY_DEAD: 'unrecovered',
      P_CONSENT: 'yes',
      P_DEATH_AUTH: 'unknown',
      P_PERFECT: 'no',
      P_ESCAPE: 'no',
      P_MEMORY_FAKE: 'no',
    },
    lines: {
      yes: ['她看着你，没有眨眼。', '“是。虽然这个答案让你难受。”'],
      no: ['“不是。”她轻轻摇头。', '“不。至少我记得的部分说不是。”'],
      unknown: ['“我不知道。”', '“这块记忆还没有回来。”'],
      unrecovered: ['她的影像短暂地断了一帧。', '“该记忆尚未恢复。”'],
      irrelevant: ['她看向屏幕外，像在听雨。', '“这个，我不记得。”'],
    },
    giftLine: '她把“谢谢”说得像第一次学会这个词。',
  },
  {
    id: 'zhou',
    name: '周姨',
    role: '旧公寓邻居 · 602',
    area: 'apartment',
    x: 900,
    y: 800,
    bust: bustZhou,
    sprite: spriteZhou,
    color: '#ffcf9a',
    intro: [
      '“小陈家的？你可算来了。”',
      '周姨把门开了一条缝，又拉开一点。',
      '“他们家灯这两年一直亮着。我每天都替他们关走廊的灯，玄关那盏，不敢动。”',
    ],
    style: '六十多岁的邻居，热心但爱打听。说话生活化、有细节，容易把主观判断当事实。不恶意撒谎。',
    topics: ['他们夫妻感情好吗？', '许真仪准备离开他吗？', '他们经常吵架吗？'],
    knowledge: {
      P_MARRIAGE: 'yes',
      P_ESCAPE: 'no',
      P_PERFECT: 'no',
      P_NOT_LEAVING: 'no',
      P_ACCIDENT: 'yes',
      P_CHEN_CAUSE: 'no',
      P_KNOW_COST: 'unknown',
      P_LOVE: 'belief-yes',
      P_NEGATIVE: 'yes',
      P_SOUL: 'unknown',
      P_AI_CARRIER: 'unknown',
    },
    lines: {
      yes: ['“是呀，我看得出来。”', '她压低声音，“肯定的。”'],
      no: ['“瞎说。”她摆手。', '“不是不是，你别乱讲。”'],
      unknown: ['“这我哪知道。”', '“我一个邻居，哪晓得那么多。”'],
      unrecovered: ['她把门又关小了一点。', '“你先把清单给我拿来。”'],
      irrelevant: ['“这跟我们家楼道有什么关系？”', '她开始擦门框。'],
    },
    giftLine: '她转身从屋里塞给你两个橘子。',
  },
  {
    id: 'young',
    name: '小许真仪',
    role: '青禾小学 · 17:20',
    area: 'school',
    x: 620,
    y: 820,
    bust: bustYoung,
    sprite: spriteYoung,
    portrait: portraitYoung,
    color: '#ffd6a0',
    intro: [
      '小女孩坐在课桌边，书包已经背好，却没有走。',
      '“你也来等吗？”',
      '“我妈妈说她会来。她说过很多次。”',
    ],
    style: '十岁的许真仪，固执、认真、害怕被丢下。她相信母亲会来，把愿望当作事实。句子短，孩子气。',
    topics: ['你妈妈会来接你吗？', '你不走是因为没有伞吗？', '你在等谁？'],
    knowledge: {
      P_WAITED: 'yes',
      P_MOTHER_COME: 'belief-yes',
      P_UMBRELLA_REASON: 'no',
      P_MEMORY_CHANGES: 'unknown',
      P_MEMORY_FAKE: 'no',
    },
    lines: {
      yes: ['她用力点头。', '“嗯。她说过的。”'],
      no: ['“不是。”她攥紧伞柄。', '她摇头，看向门口。'],
      unknown: ['“我不知道。”', '她低头数地板上的格子。'],
      unrecovered: ['“你先陪我坐一会儿。”', '她把书包抱在怀里。'],
      irrelevant: ['她眨眨眼，没有回答。', '她把脸转向雨窗。'],
    },
    giftLine: '你把一颗糖放在她桌上，她小声说了句谢谢。',
  },
  {
    id: 'teacher',
    name: '班主任',
    role: '青禾小学 · 当年的值班老师',
    area: 'school',
    x: 1150,
    y: 720,
    bust: bustTeacher,
    sprite: spriteTeacher,
    color: '#b9d4ff',
    intro: [
      '“那天的雨很大。”',
      '班主任推了推眼镜，目光落在停在17:20的钟上。',
      '“我陪她等到六点。她妈妈没有来。后来是邻居把她接走的。”',
    ],
    style: '小学班主任，严谨、克制、愧疚。只陈述自己亲历的事实，不评价学生家庭。',
    topics: ['她妈妈最终来了吗？', '她为什么不肯走？', '那天她带伞了吗？'],
    knowledge: {
      P_WAITED: 'yes',
      P_MOTHER_COME: 'no',
      P_UMBRELLA_REASON: 'no',
      P_MEMORY_CHANGES: 'unknown',
      P_ACCIDENT: 'unknown',
      P_PLANT: 'unknown',
    },
    lines: {
      yes: ['“是。”她看着桌面。', '“是的。她一直在等。”'],
      no: ['“没有。”她合上点名册。', '“不是。她有伞。”'],
      unknown: ['“这个我不清楚。”', '“我只记得那天。”'],
      unrecovered: ['“先把伞的事确认了。”', '她看向门边。'],
      irrelevant: ['她沉默了一会儿。', '“这不在我的记忆里。”'],
    },
    giftLine: '她接过润喉糖，说了句“谢谢”，声音有点哑。',
  },
];

export const NPC_BY_ID: Record<NpcId, NpcDef> = Object.fromEntries(NPCS.map((n) => [n.id, n])) as Record<
  NpcId,
  NpcDef
>;

export interface IndoorDef {
  area: AreaId;
  name: string;
  sub: string;
  bg: string;
  width: number;
  height: number;
  walk: { x1: number; x2: number; y1: number; y2: number };
  spawn: { x: number; y: number };
  npcs: NpcId[];
  spots: string[];
}

const caseSpots = (area: AreaId): string[] => CASE_EVIDENCE.filter((entry) => entry.area === area).map(({ id }) => id);

export const INDOORS: Record<Exclude<AreaId, 'street'>, IndoorDef> = {
  hospital: {
    area: 'hospital',
    name: '第七码头医院',
    sub: '左侧病房 · 后侧 F-13 电梯 · 前侧正门',
    bg: HOSPITAL_BASE,
    width: HOSPITAL_WIDTH,
    height: HOSPITAL_HEIGHT,
    walk: { x1: Math.min(...HOSPITAL_MAP.walk.map((p) => p.x)), x2: Math.max(...HOSPITAL_MAP.walk.map((p) => p.x)),
      y1: Math.min(...HOSPITAL_MAP.walk.map((p) => p.y)), y2: Math.max(...HOSPITAL_MAP.walk.map((p) => p.y)) },
    spawn: HOSPITAL_SPAWN,
    npcs: ['lin', 'wei'],
    spots: caseSpots('hospital'),
  },
  ward: {
    area: 'ward',
    name: '第七码头医院 · 病房',
    sub: '风险确认书 · 病房监控',
    bg: WARD_BASE,
    width: WARD_WIDTH,
    height: WARD_HEIGHT,
    walk: { x1: Math.min(...WARD_MAP.walk.map((p) => p.x)), x2: Math.max(...WARD_MAP.walk.map((p) => p.x)),
      y1: Math.min(...WARD_MAP.walk.map((p) => p.y)), y2: Math.max(...WARD_MAP.walk.map((p) => p.y)) },
    spawn: WARD_SPAWN,
    npcs: [],
    spots: caseSpots('ward'),
  },
  apartment: {
    area: 'apartment',
    name: '旧公寓',
    sub: '玄关的灯一直亮着',
    bg: APARTMENT_BASE,
    width: APARTMENT_WIDTH,
    height: APARTMENT_HEIGHT,
    walk: { x1: Math.min(...APARTMENT_MAP.walk.map((p) => p.x)), x2: Math.max(...APARTMENT_MAP.walk.map((p) => p.x)),
      y1: Math.min(...APARTMENT_MAP.walk.map((p) => p.y)), y2: Math.max(...APARTMENT_MAP.walk.map((p) => p.y)) },
    spawn: APARTMENT_SPAWN,
    npcs: ['chen'],
    spots: caseSpots('apartment'),
  },
  migration: {
    area: 'migration',
    name: '人格迁移大楼 · 实验室',
    sub: '封存区',
    bg: MIGRATION_BASE,
    width: MIGRATION_WIDTH,
    height: MIGRATION_HEIGHT,
    walk: {
      x1: Math.min(...MIGRATION_MAP.walk.map((p) => p.x)), x2: Math.max(...MIGRATION_MAP.walk.map((p) => p.x)),
      y1: Math.min(...MIGRATION_MAP.walk.map((p) => p.y)), y2: Math.max(...MIGRATION_MAP.walk.map((p) => p.y)),
    },
    spawn: MIGRATION_SPAWN,
    npcs: ['shao', 'ai'],
    spots: [...caseSpots('migration'), 'E_MIGRATION'],
  },
  school: {
    area: 'school',
    name: '青禾小学',
    sub: '所有的钟都停在17:20',
    bg: bgSchoolIso,
    width: 1536,
    height: 1024,
    walk: { x1: 260, x2: 1430, y1: 560, y2: 950 },
    spawn: { x: 300, y: 880 },
    npcs: ['young', 'teacher'],
    spots: ['E_CLOCK', 'E_UMBRELLA', 'E_DESK'],
  },
};

export interface TruthSlotDef {
  id: string;
  title: string;
  short: string;
  groups: string[][];
  missing: string;
  coreProp: string;
}

export const TRUTH_SLOTS: TruthSlotDef[] = [
  {
    id: 'S1',
    title: '事故与生前授权',
    short: '许真仪因意外车祸成为植物人，47 天后死亡，车祸前已签署人格迁移授权。',
    groups: [['车祸', '交通事故'], ['植物人', '昏迷'], ['47天', '四十七天'], ['车祸前', '事故前', '生前'], ['授权', '同意']],
    missing: '对照病历和授权，交代事故、住院时长与她的生前选择。',
    coreProp: 'P_PLANT',
  },
  {
    id: 'S2',
    title: '七段破坏性迁移',
    short: '医院把记忆、性格、情感和自我认知分七段读入 AI，每段对应脑区永久失活。',
    groups: [['七段', '七阶段', '7段', '7阶段', '七次', '七个阶段'], ['迁移', '提取'], ['ai', '人工智能'], ['脑区', '脑功能'], ['永久失活', '永久消失', '不可逆', '不能恢复']],
    missing: '说明七个阶段如何改变接收端与对应脑区。',
    coreProp: 'P_DESTRUCTIVE',
  },
  {
    id: 'S3',
    title: '签字人与资金去向',
    short: '陈启衡是签字人，卖房并耗尽积蓄以支付迁移费，非骗保或杀妻。',
    groups: [['陈启衡', '丈夫'], ['签字', '签署'], ['卖房', '房产'], ['迁移费', '支付迁移', '支付人格迁移'], ['不为骗保', '不是骗保', '没有骗保', '并非骗保', '不为保险', '不是为了骗保'], ['并未杀妻', '没有杀妻', '不是杀妻', '没有杀死', '没杀死']],
    missing: '把陈启衡的签字、售房和款项用途联系起来。',
    coreProp: 'P_TRANSFER_FEE',
  },
  {
    id: 'S4',
    title: '沈迟的角色',
    short: '沈迟是负责校验的迁移技术负责人，既非情人，也非帮凶。',
    groups: [['沈迟'], ['技术负责人', '项目负责人', '技术校验'], ['不是情人', '并非情人', '非情人', '没有私情', '并无私情'], ['不是帮凶', '并非帮凶', '没有共谋', '不是共谋', '也非帮凶', '没有帮凶']],
    missing: '解释沈迟为何在现场，以及她的项目职责。',
    coreProp: 'P_AFFAIR',
  },
  {
    id: 'S5',
    title: '护士的证词',
    short: '林秋桐看到的两人同处属实，但那是工作接触，私情是她的推测。',
    groups: [['林秋桐', '护士'], ['看到', '目击', '见过', '证词'], ['工作接触', '工作往来', '项目工作', '技术校验'], ['误会', '误判', '误以为', '推测', '不是私情', '并无私情']],
    missing: '区分护士亲眼见到的事和她的推测。',
    coreProp: 'P_WORK_CONTACT',
  },
  {
    id: 'S6',
    title: '三处时间点',
    short: '03:47 完成迁移并判定脑死亡，03:48 AI 开口，03:51 关机，死亡早于关机四分钟。',
    groups: [['0347脑死亡', '0347判定', '0347死亡', '0347迁移完成', '0347第七段', '0347最后一段'], ['0348ai', '0348屏幕', '0348人工智能'], ['0351关机', '0351关闭', '0351陈启衡'], ['四分钟', '4分钟']],
    missing: '对照死亡记录与监控，把三个时间点分别对应到事件。',
    coreProp: 'P_TIMELINE',
  },
  {
    id: 'S7',
    title: '接收端与意识',
    short: 'AI 继承许真仪的记忆、性格与情感，记忆未被人工改写，主观意识连续性无法验证。',
    groups: [['ai', '人工智能'], ['继承', '保留'], ['记忆'], ['性格', '人格'], ['未被修改', '没有修改', '未经修改', '未被改写', '已修改项0', '没有改写'], ['意识连续性无法验证', '无法证明主观意识', '不能证明意识', '无法证实意识', '意识是否连续无法验证']],
    missing: '说明接收端保留了什么，以及实验无法回答什么。',
    coreProp: 'P_AI_CARRIER',
  },
];

export const TALE = {
  title: '再见之前',
  face: '汤面',
  line: '男人杀死了妻子，几秒后，妻子叫出了他的名字。',
  task: '作为独立医疗伦理复核员，调查生命维持终止事件，确认陈启衡是否违法、设备关闭是否合规。',
};

export const ENDINGS = {
  yes: {
    id: 'yes',
    title: '《欢迎回来》',
    line: '陈启衡愿意继续回应这段关系。',
    body: [
      '你把自己的回答带给陈启衡。',
      '他没有再等一个能证明她身份的答案。他走到终端前，看着屏幕里的许真仪。',
      '“欢迎回来。”',
    ],
  },
  no: {
    id: 'no',
    title: '《再见之前》',
    line: '陈启衡把终端搬到了许真仪的照片旁。',
    body: [
      '你把自己的回答带给陈启衡。他把终端搬到许真仪的照片旁，想在告别之前，再说一会儿话。',
      '夜深时，他对着病床说：“明天见，许真仪。”',
      '终端里传来熟悉的声音：“嗯，再见。”',
    ],
  },
  unknown: {
    id: 'unknown',
    title: '《明天见》',
    line: '陈启衡每天都回到终端前，谈一些普通的事。',
    body: [
      '你把自己的回答带给陈启衡。他没有关闭终端。',
      '有一晚，屏幕里的她说：“明天见。”',
      '他在开关前停了很久，第一次回答：“明天见，许真仪。”',
    ],
  },
} as const;

export const TRUTH_START = [
  '真相室没有窗。墙上列着七项待复核事实。',
  '屏幕亮起一行字：请用你自己的话，说明“再见事件”的完整真相。',
  '陈述会按证据与事实评分。达到 60 分即可完成复核。',
];

export function nodeUnlocked(id: NodeId): boolean {
  const node = STREET_NODE_BY_ID[id];
  if (!node || node.decor) return false;
  if (id === 'apartment' || id === 'migration') return caseAccess(id);
  if (node.unlock === 'base' || !node.unlock) return true;
  if (node.unlock === 'mid') {
    return confirmedTotal() >= 3;
  }
  if (node.unlock === 'migration') {
    return propStatus('P_DESTRUCTIVE') === 'confirmed' || confirmedTotal() >= 6;
  }
  return (
    propStatus('P_PLANT') === 'confirmed' &&
    propStatus('P_AI_CARRIER') === 'confirmed' &&
    propStatus('P_DESTRUCTIVE') === 'confirmed' &&
    propStatus('P_INVERSE') === 'confirmed' &&
    propStatus('P_KNOW_COST') === 'confirmed'
  );
}

export function confirmedTotal(): number {
  return PROPS.filter((p) => p.truth !== 'unverifiable' && propStatus(p.id) === 'confirmed').length;
}

export function truthRoomUnlocked(): boolean {
  return caseAccess('truth');
}

export function evidenceCollected(id: string): boolean {
  const c = getCase();
  if (c.flags[`got_${id}`]) return true;
  const clue = EVIDENCE_BY_ID[id]?.clue ?? GROUND_EVIDENCE[id]?.clue;
  return Boolean(clue && c.clues.includes(clue));
}

export function spotInScene(spot: EvidenceDef): boolean {
  if (!caseAccess(spot.id)) return false;
  return Boolean(spot.truthRoom || spot.readableAfterCollection) || !evidenceCollected(spot.id);
}

export interface BagItem {
  id: string;
  name: string;
  place: string;
  text: string[];
  clue: string;
  quest?: QuestDef;
}

export function bagItems(): BagItem[] {
  const c = getCase();
  const items: BagItem[] = [];
  for (const e of EVIDENCE) {
    if (!CASE_EVIDENCE_IDS.has(e.id) || !e.clue || !evidenceCollected(e.id)) continue;
    items.push({
      id: e.id,
      name: e.name,
      place: INDOORS[e.area as Exclude<AreaId, 'street'>]?.name ?? '街区',
      text: e.text,
      clue: e.clue,
      quest: e.questReady ? QUEST_BY_ID[e.questReady] : undefined,
    });
  }
  const order = (item: BagItem) => {
    const i = c.clues.indexOf(item.clue);
    return i < 0 ? Number.MAX_SAFE_INTEGER : i;
  };
  return items.sort((a, b) => order(a) - order(b));
}

