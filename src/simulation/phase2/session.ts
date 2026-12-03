import {
  initialRecords, initialSettings, primaryIp, saveRecord, traceMail,
  type DnsRecord, type Run, type Settings,
} from './model';

import {
  changeLabels, initialSigner, practiceDomain, sampleLabels, testAuth, validateSigner,
  type AuthRun, type AuthTask, type Change, type Sample, type Signer,
} from '../phase3/auth';

export type Mission = 'dns' | 'tls';
type HistoryItem = { at: string; description: string };
export type Attempt = { id: number; mission: Mission; run: Run; observed: ('clear' | 'secure')[] };
export type AuthAttempt = { id: number; at: string; task: AuthTask; run: AuthRun; observed: boolean };
export type Lab = {
  signer: Signer; auth: AuthAttempt[]; reportsViewed: string[];
  records: DnsRecord[]; nextRecordId: number; settings: Settings; history: HistoryItem[]; attempts: Attempt[];
};
export type LabAction =
  | { type: 'save-record'; record: DnsRecord }
  | { type: 'delete-record'; id: number }
  | { type: 'restore-zone' }
  | { type: 'settings'; settings: Settings }
  | { type: 'test'; mission: Mission }
  | { type: 'observe'; id: number; packetIndex: number }
  | { type: 'auth-signer'; signer: Signer }
  | { type: 'auth-test'; task: AuthTask; sample: Sample; change: Change; practice?: boolean }
  | { type: 'auth-observe'; id: number }
  | { type: 'auth-report' }
  | { type: 'auth-reset' }
  | { type: 'transport-reset' };

export const storageKey = 'cybersim:r06-autumn-q2:phase2:v1';
export const freshLab = (): Lab => ({
  records: initialRecords, nextRecordId: 6, settings: initialSettings, history: [], attempts: [], signer: initialSigner, auth: [], reportsViewed: [],
});
export type Entry = LabAction & { at: string };
export type Journal = { lab: Lab; entries: Entry[] };
export const freshJournal = (): Journal => ({ lab: freshLab(), entries: [] });

export function applyEntry(journal: Journal, entry: Entry): Journal {
  if (!Number.isFinite(Date.parse(entry.at))) throw Error('日時を確認してください。');
  let lab = journal.lab;
  let description: string;
  switch (entry.type) {
    case 'save-record': {
      const existing = lab.records.some(record => record.id === entry.record.id);
      if (!existing && entry.record.id !== lab.nextRecordId) throw Error('レコードを読み直してください。');
      const records = saveRecord(lab.records, entry.record);
      const saved = records.find(record => record.id === entry.record.id)!;
      lab = { ...lab, records, nextRecordId: existing ? lab.nextRecordId : lab.nextRecordId + 1 };
      description = `DNS ${existing ? '変更' : '追加'} · ${saved.type} ${saved.name} → ${saved.value}${saved.type === 'MX' ? ` / 優先度 ${saved.priority}` : ''} / TTL ${saved.ttl}`;
      break;
    }
    case 'delete-record': {
      const previous = lab.records.find(record => record.id === entry.id);
      if (!previous) throw Error('このレコードは既にありません。');
      lab = { ...lab, records: lab.records.filter(record => record.id !== entry.id) };
      description = `DNS 削除 · ${previous.type} ${previous.name} → ${previous.value}`;
      break;
    }
    case 'restore-zone':
      lab = { ...lab, records: initialRecords, nextRecordId: 6 };
      description = 'DNSゾーンを初期状態に復元';
      break;
    case 'settings': {
      const { mode, port, outbound } = entry.settings;
      if (!['plain', 'starttls', 'implicit'].includes(mode) || !['plain', 'starttls'].includes(outbound) ||
        !Number.isInteger(port) || port < 1 || port > 65535) throw Error('方式と1〜65535のポート番号を確認してください。');
      lab = { ...lab, settings: { mode, port, outbound } };
      description = `接続設定 · ${mode} / ${port} · 配送区間 ${outbound}`;
      break;
    }
    case 'test': {
      if (!['dns', 'tls'].includes(entry.mission)) throw Error('業務を選択してください。');
      const attempt = { id: lab.attempts.length + 1, mission: entry.mission, run: traceMail(lab.records, entry.mission === 'dns' ? initialSettings : lab.settings, entry.at), observed: [] };
      lab = { ...lab, attempts: [...lab.attempts, attempt] };
      description = `テスト送信 #${attempt.id}`;
      break;
    }
    case 'observe': {
      const attempt = lab.attempts.find(item => item.id === entry.id);
      const packet = attempt?.run.packets[entry.packetIndex];
      if (!attempt || !packet) throw Error('通信を選択してください。');
      const kind = packet.content === '暗号化されたアプリケーションデータ' ? 'secure' :
        packet.content.startsWith('MAIL FROM:') ? 'clear' : undefined;
      if (!kind || attempt.observed.includes(kind)) return journal;
      lab = { ...lab, attempts: lab.attempts.map(item => item.id === entry.id ?
        { ...item, observed: [...item.observed, kind] } : item) };
      description = `メールデータの詳細を観察 #${entry.id} · ${kind === 'secure' ? 'TLS区間' : '平文区間'}`;
      break;
    }
    case 'auth-signer':
      validateSigner(entry.signer);
      lab = { ...lab, signer: { ...entry.signer } };
      description = `DKIM送信設定 · ${entry.signer.enabled ? '署名あり' : '署名なし'} · d=${entry.signer.domain} · s=${entry.signer.selector} · 鍵 ${entry.signer.key}`;
      break;
    case 'auth-test': {
      if (!['spf', 'dkim', 'dmarc'].includes(entry.task) || !Object.hasOwn(sampleLabels, entry.sample) ||
          !Object.hasOwn(changeLabels, entry.change)) throw Error('試験条件を選択してください。');
      const run = testAuth(lab.records, lab.settings, lab.signer, entry.sample, entry.change, entry.practice ? practiceDomain : initialSigner.domain, entry.at);
      const id = lab.auth.length + 1;
      lab = { ...lab, auth: [...lab.auth, { id, at: entry.at, task: entry.task, run, observed: false }] };
      description = `認証試験 #${id} · ${sampleLabels[entry.sample]} · ${changeLabels[entry.change]}`;
      break;
    }
    case 'auth-observe': {
      const test = lab.auth.find(item => item.id === entry.id);
      if (!test) throw Error('認証試験を選択してください。');
      if (test.observed) return journal;
      lab = { ...lab, auth: lab.auth.map(item => item.id === entry.id ? { ...item, observed: true } : item) };
      description = `認証の判定根拠を確認 #${entry.id}`;
      break;
    }
    case 'auth-report':
      lab = { ...lab, reportsViewed: [...lab.reportsViewed, entry.at] };
      description = 'DMARC集計レポートを確認';
      break;
    case 'transport-reset':
      lab = { ...lab, settings: initialSettings, attempts: [] };
      description = 'DNS・TLS業務の試験と接続設定を初期化（共有DNSと認証記録は保持）';
      break;
    case 'auth-reset':
      lab = { ...lab, signer: initialSigner, auth: [], reportsViewed: [] };
      description = '送信者認証の試験・署名設定を初期化（DNSゾーンは保持）';
      break;
    default:
      throw Error('不明な操作です。');
  }
  return { lab: { ...lab, history: [...lab.history, { at: entry.at, description }] }, entries: [...journal.entries, entry] };
}

export function loadJournal(raw: string | null): Journal {
  if (!raw) return freshJournal();
  try {
    const { version, entries } = JSON.parse(raw);
    if (version !== 1 || !Array.isArray(entries)) return freshJournal();
    return entries.reduce((value: Journal, entry: Entry) => applyEntry(value, entry), freshJournal());
  } catch { return freshJournal(); }
}

export function zoneRestored(records: DnsRecord[]) {
  const key = (record: DnsRecord) => JSON.stringify([record.type, record.name, record.value, record.priority, record.ttl]);
  return records.map(key).sort().join('\n') === initialRecords.map(key).sort().join('\n');
}

export function evidence(lab: Lab) {
  const dns = lab.attempts.filter(attempt => attempt.mission === 'dns');
  const baselineIndex = dns.findIndex(({ run }) => run.outcome === 'delivered' && run.ip === primaryIp);
  const differenceIndex = baselineIndex === -1 ? -1 : dns.findIndex(({ run }, index) => index > baselineIndex &&
    (['missing-mx', 'missing-a', 'wrong-host'].includes(run.outcome) || (run.outcome === 'delivered' && run.ip !== primaryIp)));
  const restored = differenceIndex !== -1 && zoneRestored(lab.records) &&
    dns.some(({ run }, index) => index > differenceIndex && run.outcome === 'delivered' && run.ip === primaryIp);
  const tls = lab.attempts.filter(({ mission, run }) => mission === 'tls' && run.outcome === 'delivered');
  const plain = tls.some(({ run, observed }) => observed.includes('clear') && run.hops.every(hop => hop.status === 'clear'));
  const mixed = plain && tls.some(({ run, observed }) => observed.includes('secure') && run.hops.some(hop => hop.status === 'secure') && run.hops.some(hop => hop.status === 'clear'));
  return { baseline: baselineIndex !== -1, difference: differenceIndex !== -1, restored, plain, mixed };
}
