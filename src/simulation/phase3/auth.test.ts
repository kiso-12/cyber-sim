import { describe, expect, it } from 'vitest';
import { initialRecords, initialSettings, zone, type DnsRecord } from '../phase2/model';
import { applyEntry, freshJournal, loadJournal, type Entry, type LabAction } from '../phase2/session';
import {
  aligned, checkSpf, forwardingIp, initialSigner, normalIp, partnerDomain, practiceDomain, publicRecord,
  secondaryIp, signingName, testAuth, type AuthTask, type Change, type Policy, type Sample,
} from './auth';
import { aggregate, authEvidence } from './progress';

const at = '2026-12-03T04:00:00.000Z';
const record = (name: string, value: string, id = 70): DnsRecord => ({ name, value, id, type: 'TXT', ttl: 300, priority: 0 });
const policy = (p: Policy, extra = '') => record('_dmarc.' + zone, `v=DMARC1; p=${p}; rua=mailto:summary@${zone}${extra}`, 71);
const spf = record(zone, `v=spf1 ip4:${normalIp} -all`);
const signer = { ...initialSigner, enabled: true };
const keyRecord = record(signingName(signer.selector, signer.domain), publicRecord('A'), 72);
const test = (records: DnsRecord[], sample: Sample = 'normal', change: Change = 'none', signing = signer) =>
  testAuth([...initialRecords, ...records], initialSettings, signing, sample, change, zone, at);

describe('SPF', () => {
  it('先に一致するip4/CIDRとallの修飾子を使う', () => {
    const records = [record(zone, 'v=spf1 ?ip4:192.0.2.40 +ip4:192.0.2.0/24 ~all')];
    expect(checkSpf(records, zone, normalIp).status).toBe('neutral');
    expect(checkSpf(records, zone, secondaryIp).status).toBe('pass');
    expect(checkSpf(records, zone, forwardingIp).status).toBe('softfail');
    expect(checkSpf([spf], zone, forwardingIp).status).toBe('fail');
  });
  it('SPFが参照するのはヘッダーFromではなくMAIL FROM', () => {
    const run = test([spf], 'unrelated', 'subject');
    expect(run.received.from).toContain(zone);
    expect(run.spf).toMatchObject({ status: 'pass', domain: partnerDomain, probes: [expect.objectContaining({ name: partnerDomain })] });
  });
  it('対象なしと誤った・未対応の構文を区別する', () => {
    expect(checkSpf([], zone, normalIp).status).toBe('none');
    expect(checkSpf([spf, spf], zone, normalIp).status).toBe('permerror');
    for (const value of ['v=spf1 include:other.example -all', 'v=spf1 a -all', 'v=spf1 ip4:192.0.2.0/33 -all', 'v=spf1 ip4:192.0.2.900 -all']) {
      expect(checkSpf([record(zone, value)], zone, normalIp).status).toBe('permerror');
    }
  });
});

describe('DKIM', () => {
  it('s・dの正しい参照名で公開鍵を探す', () => {
    expect(signingName('LABKEY', practiceDomain)).toBe('labkey._domainkey.' + practiceDomain);
    const run = test([keyRecord]);
    expect(run.signature).toMatchObject({ d: zone, s: 'cutover', a: 'rsa-sha256', v: '1', h: 'From:Subject' });
    expect(run.dkim).toMatchObject({ status: 'pass', probes: [{ name: 'cutover._domainkey.' + zone, values: [publicRecord('A')] }] });
    expect(test([], 'normal').dkim?.reason).toMatch(/公開鍵がありません/);
    expect(test([keyRecord], 'normal', 'none', { ...signer, selector: 'alternate' }).dkim?.reason).toMatch(/公開鍵がありません/);
    expect(test([{ ...keyRecord, value: publicRecord('B') }]).dkim?.reason).toMatch(/一致しません/);
  });
  it.each([['subject', 'fail'], ['body', 'fail'], ['extra', 'pass']] as const)('変更が %s なら %s', (change, status) => {
    const run = test([keyRecord], 'normal', change);
    expect(run.dkim?.status).toBe(status);
    if (change === 'body') {
      expect(run.transport.packets.some(packet => packet.section === 'submission' && packet.content.includes('（追記あり）'))).toBe(false);
      expect(run.transport.packets.some(packet => packet.section === 'delivery' && packet.content.includes('（追記あり）'))).toBe(true);
    }
  });
  it('Subjectを署名範囲から外した比較では件名変更で失敗しない', () => {
    expect(test([keyRecord], 'normal', 'subject', { ...signer, subject: false }).dkim?.status).toBe('pass');
  });
});

describe('DMARC', () => {
  it.each([
    ['normal', [spf], 'pass', 'fail', 'pass'],
    ['relay', [spf, keyRecord], 'fail', 'pass', 'pass'],
    ['outsider', [spf], 'fail', 'none', 'fail'],
    ['unrelated', [spf], 'pass', 'none', 'fail'],
  ] as const)('%s の認証と独立整合', (sample, records, spfStatus, dkimStatus, dmarcStatus) => {
    const run = test([...records, policy('reject')], sample);
    expect([run.spf?.status, run.dkim?.status, run.dmarc?.status]).toEqual([spfStatus, dkimStatus, dmarcStatus]);
    if (sample === 'unrelated') expect(run.dmarc?.spfAligned).toBe(false);
  });
  it('strictとrelaxedの組織範囲を個別に評価する', () => {
    const sub = { ...signer, domain: 'notify.' + zone };
    const key = { ...keyRecord, name: signingName(sub.selector, sub.domain) };
    const strict = test([spf, key, policy('reject', '; aspf=r; adkim=s')], 'normal', 'none', sub);
    expect(strict.dmarc).toMatchObject({ spfAligned: true, dkimAligned: false, status: 'pass' });
    expect(test([key, policy('reject')], 'normal', 'none', sub).dmarc).toMatchObject({ dkimAligned: true, status: 'pass' });
    expect(test([key, policy('reject', '; adkim=s')], 'normal', 'none', sub).dmarc).toMatchObject({ dkimAligned: false, status: 'fail' });
    expect(aligned('unlisted.' + zone, zone, 'r')).toBe(false);
    expect(aligned('unrelated-' + zone, zone, 'r')).toBe(false);
  });
  it.each([['none', 'inbox'], ['quarantine', 'quarantine'], ['reject', 'reject']] as const)('公開方針 %s でも認証結果はfail、処理は %s', (p, disposition) => {
    const run = test([spf, policy(p)], 'outsider');
    expect(run.dmarc).toMatchObject({ status: 'fail', disposition, rua: 'mailto:summary@' + zone });
    expect(run.transport.packets.at(-1)?.content).toContain(p === 'reject' ? '550' : '250');
    expect(test([spf, policy(p)]).dmarc?.disposition).toBe('inbox');
  });
  it('公開方針が見つからないときと不正な方針を区別し、未認可の外部宛に集計しない', () => {
    expect(test([spf]).dmarc?.status).toBe('none');
    expect(test([spf, policy('reject', '; pct=25')]).dmarc?.status).toBe('invalid');
    expect(test([spf, record('_dmarc.' + zone, 'v=DMARC1; p=none; rua=mailto:unexpected@elsewhere.example')]).dmarc?.rua).toBeUndefined();
  });
});

describe('共有DNS・操作ジャーナル', () => {
  const send = (task: AuthTask, sample: Sample = 'normal'): LabAction => ({ type: 'auth-test', task, sample, change: 'none' });
  it('旧形式の記録を保持し、編集前後の結果を再生できる', () => {
    const old: Entry[] = [{ type: 'test', mission: 'dns', at }];
    let journal = loadJournal(JSON.stringify({ version: 1, entries: old }));
    const recordAction = (action: LabAction) => { journal = applyEntry(journal, { ...action, at }); };
    recordAction(send('spf'));
    recordAction({ type: 'save-record', record: { ...spf, id: 6 } });
    recordAction(send('spf'));
    recordAction({ type: 'auth-observe', id: 2 });
    recordAction({ type: 'save-record', record: { ...policy('none'), id: 7 } });
    recordAction(send('dmarc', 'secondary'));
    recordAction(send('dmarc', 'secondary'));
    expect(journal.lab.attempts).toHaveLength(1);
    expect(journal.lab.auth.map(item => item.run.spf?.status)).toEqual(['none', 'pass', 'fail', 'fail']);
    expect(aggregate(journal.lab)).toMatchObject([{ count: 2, status: 'fail', disposition: 'inbox' }]);
    expect(loadJournal(JSON.stringify({ version: 1, entries: journal.entries }))).toEqual(journal);
    recordAction({ type: 'auth-reset' });
    expect(journal.lab.auth).toEqual([]);
    expect(journal.lab.attempts).toHaveLength(1);
    expect(journal.lab.records.at(-1)?.value).toContain('p=none');
  });
  it('自力実践の判定には実際の観察と段階的な改善が必要', () => {
    let journal = freshJournal();
    const act = (action: LabAction) => { journal = applyEntry(journal, { ...action, at }); };
    const observe = () => act({ type: 'auth-observe', id: journal.lab.auth.length });
    act({ type: 'save-record', record: { ...spf, id: 6 } });
    act({ type: 'save-record', record: { ...policy('none'), id: 7 } });
    act(send('dmarc', 'secondary')); observe();
    act({ type: 'auth-report' });
    act({ type: 'save-record', record: { ...policy('quarantine'), id: 7 } });
    act(send('dmarc', 'outsider')); observe();
    expect(authEvidence(journal.lab).quarantine).toBe(false);
    act({ type: 'save-record', record: { ...policy('none'), id: 7 } });
    act({ type: 'save-record', record: { ...spf, id: 6, value: `v=spf1 ip4:${normalIp} ip4:${secondaryIp} -all` } });
    act(send('dmarc', 'secondary')); observe();
    act({ type: 'save-record', record: { ...policy('quarantine'), id: 7 } });
    act(send('dmarc', 'outsider')); observe();
    act({ type: 'save-record', record: { ...policy('reject'), id: 7 } });
    act(send('dmarc', 'outsider')); observe();
    expect(authEvidence(journal.lab).dmarc).toBe(false);
    act(send('dmarc', 'secondary')); observe();
    expect(authEvidence(journal.lab).dmarc).toBe(true);
  });
});
