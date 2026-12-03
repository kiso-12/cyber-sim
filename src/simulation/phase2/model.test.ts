import { describe, expect, it } from 'vitest';
import { backupIp, initialRecords, initialSettings, primaryHost, primaryIp, saveRecord, traceMail, zone, type Mode } from './model';
import { applyEntry, evidence, freshJournal, loadJournal, type LabAction } from './session';

const at = '2026-12-03T05:00:00.000Z';
const dispatch = (journal: ReturnType<typeof freshJournal>, action: LabAction) => applyEntry(journal, { ...action, at });
const plain = () => traceMail(initialRecords, initialSettings, at);

describe('仮想DNS', () => {
  it('宛先ドメインのMXと選択されたホストのAを順に解決する', () => {
    const run = plain();
    expect(run).toMatchObject({ outcome: 'delivered', host: primaryHost, ip: primaryIp, mxPriority: 10 });
    const dns = run.packets.filter(packet => packet.section === 'dns');
    expect(dns.map(packet => packet.content)).toEqual([
      `MX ${zone} を問い合わせ`, expect.stringContaining('10 mail.'), `A ${primaryHost} を問い合わせ`, primaryIp,
    ]);
    expect(dns.map(packet => [packet.fromPort, packet.toPort])).toEqual([[52001, 53], [53, 52001], [52001, 53], [53, 52001]]);
    expect(dns.every(packet => !packet.encrypted)).toBe(true);
  });

  it('優先度の変更、優先レコードの削除、新規MXの追加が配送先に反映される', () => {
    let journal = dispatch(freshJournal(), { type: 'save-record', record: { ...initialRecords[1], priority: 5 } });
    expect(traceMail(journal.lab.records, initialSettings, at).ip).toBe(backupIp);
    journal = dispatch(journal, { type: 'delete-record', id: 2 });
    expect(traceMail(journal.lab.records, initialSettings, at).ip).toBe(primaryIp);
    journal = dispatch(journal, { type: 'save-record', record: { ...initialRecords[1], id: 6, priority: 5 } });
    expect(traceMail(journal.lab.records, initialSettings, at).ip).toBe(backupIp);
  });

  it('MXなし、Aなし、受信サービスのないアドレスを区別する', () => {
    const test = (records: typeof initialRecords) => traceMail(records, initialSettings, at);
    expect(test(initialRecords.filter(record => record.type !== 'MX')).outcome).toBe('missing-mx');
    expect(test(initialRecords.filter(record => record.id !== 3)).outcome).toBe('missing-a');
    const wrong = test(saveRecord(initialRecords, { ...initialRecords[2], value: '203.0.113.90' }));
    expect(wrong.outcome).toBe('wrong-host');
    expect(wrong.hops.at(-1)).toMatchObject({ status: 'failed', to: '203.0.113.90' });
    expect(wrong.packets.filter(packet => packet.section === 'delivery')).toHaveLength(1);
  });

  it.each([
    { ...initialRecords[0], name: 'other.example' },
    { ...initialRecords[0], priority: -1 },
    { ...initialRecords[0], value: '203.0.113.300' },
    { ...initialRecords[0], ttl: 1.1 },
    { ...initialRecords[2], value: '256.1.1.1' },
    { ...initialRecords[4], value: '文'.repeat(86) },
  ])('不正なレコードを拒否する %#', record => {
    expect(() => saveRecord(initialRecords, record)).toThrow();
  });

  it('TXTを登録し、メール認証に適用しない', () => {
    const records = saveRecord(initialRecords, { id: 6, name: 'sel._domainkey.' + zone, type: 'TXT', value: 'training only', ttl: 60, priority: 0 });
    expect(records.at(-1)?.ttl).toBe(60);
    expect(traceMail(records, initialSettings, at)).toEqual(plain());
  });
});

describe('メール区間と観察内容', () => {
  it.each([
    [25, 'plain', 'clear'], [25, 'starttls', 'secure'], [465, 'implicit', 'secure'],
    [587, 'starttls', 'secure'], [465, 'plain', 'failed'], [25, 'implicit', 'failed'],
    [587, 'plain', 'failed'], [2525, 'plain', 'failed'],
  ] as const)('ポート%sと方式%sを仮想待受で判定', (port, mode, expected) => {
    const run = traceMail(initialRecords, { ...initialSettings, port, mode }, at);
    expect(run.hops[0].status).toBe(expected);
    if (expected === 'failed') {
      expect(run.outcome).toBe('connection-failed');
      expect(run.packets.every(packet => packet.section === 'submission')).toBe(true);
      expect(run.packets.some(packet => packet.content.includes('定期点検'))).toBe(false);
    }
  });

  it.each(['starttls', 'implicit'] as const)('%sでメタデータは観察でき、本文は配送区間にだけ見える', mode => {
    const run = traceMail(initialRecords, { ...initialSettings, mode, port: mode === 'implicit' ? 465 : 587 }, at);
    expect(run.hops.map(hop => hop.status)).toEqual(['secure', 'clear']);
    const submission = run.packets.filter(packet => packet.section === 'submission');
    const secure = submission.find(packet => packet.encrypted);
    expect(secure).toMatchObject({ source: '192.0.2.10', destination: '192.0.2.25', protocol: 'TLS', content: '暗号化されたアプリケーションデータ' });
    expect(submission.some(packet => packet.content.includes('定期点検'))).toBe(false);
    expect(submission.some(packet => packet.content === 'STARTTLS')).toBe(mode === 'starttls');
    expect(submission.some(packet => packet.content.startsWith('EHLO'))).toBe(mode === 'starttls');
    expect(run.packets.find(packet => packet.section === 'delivery' && packet.content.includes('定期点検'))?.encrypted).toBe(false);
  });

  it('両区間でTLSを選んでもIPとポートやDNSは表示される', () => {
    const run = traceMail(initialRecords, { mode: 'implicit', port: 465, outbound: 'starttls' }, at);
    expect(run.hops.map(hop => hop.status)).toEqual(['secure', 'secure']);
    expect(run.packets.some(packet => packet.content.includes('定期点検'))).toBe(false);
    expect(run.packets.filter(packet => packet.encrypted)).toHaveLength(4);
    expect(run.packets.filter(packet => packet.protocol === 'DNS')).toHaveLength(4);
  });
});

describe('実務記録', () => {
  it('配送先を変え、復元後に再送して初めて観察を完了する', () => {
    let journal = dispatch(freshJournal(), { type: 'test', mission: 'dns' });
    journal = dispatch(journal, { type: 'save-record', record: { ...initialRecords[1], priority: 1 } });
    journal = dispatch(journal, { type: 'test', mission: 'dns' });
    journal = dispatch(journal, { type: 'restore-zone' });
    expect(evidence(journal.lab)).toMatchObject({ baseline: true, difference: true, restored: false });
    journal = dispatch(journal, { type: 'test', mission: 'dns' });
    expect(evidence(journal.lab).restored).toBe(true);
    expect(journal.lab.attempts.map(attempt => attempt.run.ip)).toEqual([primaryIp, backupIp, primaryIp]);
    expect(loadJournal(JSON.stringify({ version: 1, entries: journal.entries }))).toEqual(journal);
  });

  it('接続設定を変えただけでは完了せず、両方の目視記録を必要とする', () => {
    let journal = dispatch(freshJournal(), { type: 'test', mission: 'tls' });
    const mode: Mode = 'implicit';
    journal = dispatch(journal, { type: 'settings', settings: { ...initialSettings, mode, port: 465 } });
    journal = dispatch(journal, { type: 'test', mission: 'tls' });
    const clearRow = (index: number) => journal.lab.attempts[index].run.packets.findIndex(packet => packet.content.startsWith('MAIL FROM:'));
    journal = dispatch(journal, { type: 'observe', id: 2, packetIndex: clearRow(1) });
    journal = dispatch(journal, { type: 'observe', id: 1, packetIndex: clearRow(0) });
    expect(evidence(journal.lab).mixed).toBe(false);
    const secureRow = journal.lab.attempts[1].run.packets.findIndex(packet => packet.content === '暗号化されたアプリケーションデータ');
    journal = dispatch(journal, { type: 'observe', id: 2, packetIndex: secureRow });
    expect(evidence(journal.lab).mixed).toBe(true);
  });

  it('破損した記録を初期値で復元できる', () => {
    expect(loadJournal('invalid')).toEqual(freshJournal());
    expect(loadJournal(JSON.stringify({ version: 1, entries: [{ type: 'unknown', at }] }))).toEqual(freshJournal());
  });
});
