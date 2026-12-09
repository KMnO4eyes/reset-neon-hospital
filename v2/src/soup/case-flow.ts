import type { EvidenceDef } from './content';
import { getCase } from './model';
import type { NpcIntent } from './npc-ai.mjs';

export const LOCKED_LOCATION_MESSAGE = '此处暂未开放，请去别处找找新的线索';

const dossier = (id: string, name: string, area: EvidenceDef['area'], text: string[], grants?: EvidenceDef['grants']): EvidenceDef => ({
  id, name, area, x: 0, y: 0, text, clue: `${id} · ${name}`, grants, readableAfterCollection: true,
});

export const CASE_EVIDENCE = [
  dossier('D1', '许真仪的寿险保单', 'apartment', ['保额一百万元，受益人陈启衡。理赔状态：待决。', '投保理由栏写着“房贷”，许真仪的签名旁画着一盏小灯。']),
  dossier('D2', '银行汇款记录', 'ward', ['四十七天里，陈启衡持续向一家不在公开名录中的机构汇款。', '末笔汇款后，账户余额归零。实验室档案可以核对收款方。']),
  dossier('D3', '卖房凭证', 'apartment', ['陈启衡一年前开始出售婚前房产。', '售房款进入用于汇款的同一账户。']),
  dossier('D4', '探视登记表', 'hospital', ['沈迟连续四十七天进入病区。', '出入记录注明“封闭观察室”，用途栏为“项目数据记录”。'], [{ prop: 'P_WORK_CONTACT', verdict: 'yes' }, { prop: 'P_VISITS', verdict: 'yes' }]),
  { ...dossier('D5', '陈启衡的记录本', 'migration', ['第三段校验之后，沈迟说：“我们还有一次反悔的机会。”', '程序暂停十一天。记录下方是陈启衡的笔迹：“继续。”', '附页列出沈迟的技术校验签名和迁移费用，收款账户与汇款记录一致。'], [{ prop: 'P_WORK_CONTACT', verdict: 'yes' }, { prop: 'P_TRANSFER_FEE', verdict: 'yes' }]), questReady: 'Q_SHAO' },
  dossier('D6', '风险确认书 ×7', 'ward', ['七份风险确认书均由代理人陈启衡签署。', '每一份对应人格迁移的一个阶段。读取完成后，对应脑区永久失活。', '病历附件载有许真仪车祸前签订的生前人格迁移授权。'], [{ prop: 'P_CONSENT', verdict: 'yes' }, { prop: 'P_DESTRUCTIVE', verdict: 'yes' }, { prop: 'P_KNOW_COST', verdict: 'yes' }]),
  dossier('D7', '保险金捐赠协议书', 'apartment', ['陈启衡签署协议，约定将获得的保险金全额捐给慈善机构。', '理赔没有完成，他也从未催问过。'], [{ prop: 'P_TRANSFER_FEE', verdict: 'yes' }]),
  dossier('D8', '死亡判定书', 'ward', ['患者许真仪因意外车祸陷入植物人状态，住院四十七天。', '03:47，第七段迁移完成。魏平川签署脑死亡判定。', '生命维持设备仍使心脏继续跳动。心跳停止时间为 03:51。'], [{ prop: 'P_PLANT', verdict: 'yes' }, { prop: 'P_TIMELINE', verdict: 'yes' }]),
  dossier('D9', '病房监控录像', 'ward', ['监控没有室内音轨。03:48，陈启衡突然抬头看向终端。', '03:51，他关闭生命维持设备。沈迟站在一旁。', '这段录像显示了设备关闭的时刻，死亡时刻需要比对医疗记录。']),
  { ...dossier('D10', '被删的语音记录', 'apartment', ['手机中的录音已经恢复。', '每天的录音都很短，陈启衡对病床上的许真仪说：“明天见。”'], [{ prop: 'P_LOVE', verdict: 'yes' }]), questDone: 'Q_CHEN' },
];

export const CASE_EVIDENCE_IDS = new Set(CASE_EVIDENCE.map(({ id }) => id));

export function hasEvidence(...ids: string[]): boolean {
  const { flags } = getCase();
  return ids.every((id) => Boolean(flags[`got_${id}`]));
}

export function caseAccess(id: string): boolean {
  const { flags } = getCase();
  switch (id) {
    case 'ward': return Boolean(flags.case_ward);
    case 'apartment': return hasEvidence('D4', 'D6', 'D9') && Boolean(flags.case_apartment);
    case 'migration': return caseAccess('apartment') && hasEvidence('D1', 'D2', 'D3') && Boolean(flags.case_migration);
    case 'D7':
    case 'D10': return hasEvidence('D5');
    case 'D8': return hasEvidence('D7', 'D10');
    case 'ai': return hasEvidence('D8');
    case 'truth': return hasEvidence(...CASE_EVIDENCE_IDS) && Boolean(flags.case_receiver);
    default: return true;
  }
}

export function caseObjective(): string {
  if (!caseAccess('ward')) return '向林秋桐或魏平川询问死亡记录，取得病房调查许可。';
  if (!hasEvidence('D4', 'D6', 'D9')) return '查看医院前台的探视表，以及病房的汇款记录、风险确认书和监控。';
  if (!hasEvidence('D2')) return '去医院病房的资料柜查看银行汇款记录。';
  if (!caseAccess('apartment')) return '向医院证人询问经济状况，或沈迟与陈启衡是否有私情。';
  if (!hasEvidence('D1', 'D3')) return '去旧公寓调查保单和卖房凭证。';
  if (!caseAccess('migration')) return '问陈启衡汇款是否与人格迁移实验有关。';
  if (!hasEvidence('D5')) return '进入实验室，调查陈启衡的记录本。';
  if (!hasEvidence('D7', 'D10')) return '回公寓核查保险金捐赠协议，以及手机里被删的录音。';
  if (!hasEvidence('D8')) return '回病房核对死亡判定书与监控的时间。';
  if (!caseAccess('truth')) return '回到实验室，查看接收端并与 AI 许真仪交谈。';
  return '回医院乘 F-13 电梯，提交完整汤底。';
}

export function advanceFromQuestion(npc: string, intent: NpcIntent | null): void {
  const { flags } = getCase();
  if (npc === 'lin' || npc === 'wei') {
    if (intent === 'death_inquiry') flags.case_ward = true;
    if (intent === 'motive_inquiry' && caseAccess('ward') && hasEvidence('D4', 'D6', 'D9')) {
      flags.case_apartment = true;
    }
  }
  if (npc === 'chen' && intent === 'migration_inquiry' && caseAccess('apartment') && hasEvidence('D1', 'D2', 'D3')) {
    flags.case_migration = true;
  }
}
