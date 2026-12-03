export const zone = 'z-sha.co.jp';
export const primaryHost = 'mail.' + zone;
export const backupHost = 'backup.' + zone;
export const clientIp = '192.0.2.10';
export const relayIp = '192.0.2.25';
export const dnsIp = '198.51.100.53';
export const primaryIp = '203.0.113.25';
export const backupIp = '203.0.113.26';
export const recipient = 'lab@' + zone;

type RecordType = 'A' | 'MX' | 'TXT';
export type DnsRecord = { id: number; type: RecordType; name: string; ttl: number; value: string; priority: number };
export type Mode = 'plain' | 'starttls' | 'implicit';
export type Settings = { mode: Mode; port: number; outbound: 'plain' | 'starttls' };
export const initialSettings: Settings = { mode: 'plain', port: 25, outbound: 'plain' };
export const modeLabels: Record<Mode, string> = {
  plain: 'SMTP（平文）', starttls: 'SMTP + STARTTLS', implicit: 'SMTPS（接続直後にTLS）',
};

export const initialRecords: DnsRecord[] = [
  { id: 1, name: zone, type: 'MX', value: primaryHost, priority: 10, ttl: 300 },
  { id: 2, name: zone, type: 'MX', value: backupHost, priority: 20, ttl: 300 },
  { id: 3, name: primaryHost, type: 'A', value: primaryIp, priority: 0, ttl: 300 },
  { id: 4, name: backupHost, type: 'A', value: backupIp, priority: 0, ttl: 300 },
  { id: 5, name: zone, type: 'TXT', value: 'CyberSim training zone', priority: 0, ttl: 300 },
];

const label = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
function hostname(value: string) {
  const parts = value.split('.');
  return value.length <= 253 && parts.length > 1 &&
    parts.every(part => label.test(part)) && /[a-z]/.test(parts[parts.length - 1]);
}
const ipv4 = (value: string) => /^\d{1,3}(\.\d{1,3}){3}$/.test(value) &&
  value.split('.').every(octet => String(Number(octet)) === octet && Number(octet) <= 255);
const integer = (value: number, min: number, max: number) => Number.isInteger(value) && value >= min && value <= max;

export function saveRecord(records: DnsRecord[], input: DnsRecord): DnsRecord[] {
  const name = input.name.trim().toLowerCase().replace(/\.$/, '').replace(/^@$/, zone);
  const value = input.type === 'MX' ? input.value.trim().toLowerCase().replace(/\.$/, '') : input.value.trim();
  const priority = input.type === 'MX' ? input.priority : 0;
  const validOwner = name.length <= 253 && name.split('.').every(part => label.test(part) ||
    (input.type === 'TXT' && /^_[a-z0-9_-]{1,62}$/.test(part)));
  if (!integer(input.id, 1, Number.MAX_SAFE_INTEGER) || !['A', 'MX', 'TXT'].includes(input.type)) throw Error('レコードの種類を確認してください。');
  if (!validOwner || (name !== zone && !name.endsWith('.' + zone))) throw Error('名前は @ またはゾーン内の完全修飾名を入力してください。');
  if (!integer(input.ttl, 0, 2147483647)) throw Error('TTLは0〜2147483647秒の整数です。');
  if (input.type === 'A' && !ipv4(value)) throw Error('Aの値にはIPv4アドレスを入力してください。');
  if (input.type === 'MX' && (!hostname(value) || !integer(priority, 0, 65535))) throw Error('MXにはホスト名と0〜65535の優先度が必要です。');
  if (input.type === 'TXT' && (!value || new TextEncoder().encode(value).length > 255)) throw Error('TXTは1〜255バイトで入力してください。');
  const other = records.filter(record => record.id !== input.id);
  if (other.some(record => record.name === name && record.type === input.type && record.value === value)) throw Error('同じ名前・種類・値のレコードが既にあります。');
  return [...other, { ...input, name, value, priority }].sort((a, b) => a.id - b.id);
}

type Section = 'submission' | 'delivery' | 'dns';
export type Packet = {
  time: string; section: Section; source: string; destination: string;
  protocol: string; fromPort: number; toPort: number; content: string; encrypted: boolean; detail: string;
};
export type Hop = { section: Exclude<Section, 'dns'>; status: 'clear' | 'secure' | 'failed'; from: string; to: string };
type Outcome = 'delivered' | 'missing-mx' | 'missing-a' | 'wrong-host' | 'connection-failed';
export type Run = {
  settings: Settings; packets: Packet[]; hops: Hop[]; outcome: Outcome; host?: string; ip?: string; mxPriority?: number;
};
export const outcomes: Record<Outcome, string> = {
  delivered: '配送完了', 'missing-mx': 'MXが見つかりません', 'missing-a': '配送先のAが見つかりません',
  'wrong-host': 'このIPに仮想メール受信サービスがありません', 'connection-failed': '送信方式・ポートの組み合わせを受け付けません',
};

export function lookupRecords(records: DnsRecord[], name: string, type: RecordType) {
  return records.filter(record => record.type === type && record.name === name.toLowerCase());
}

type MailSample = { from: string; body: string; originalBody: string; peerIp: string; disposition?: string };
export function traceMail(records: DnsRecord[], settings: Settings, at: string, sample?: MailSample): Run {
  const run: Run = { settings: { ...settings }, packets: [], hops: [], outcome: 'delivered' };
  function packet(section: Section, source: string, destination: string, fromPort: number, toPort: number, protocol: string, content: string, detail: string, encrypted = false) {
    const offset = run.packets.length * 12;
    run.packets.push({ time: new Date(Date.parse(at) + offset).toISOString(), section, source, destination, fromPort, toPort, protocol, content, detail, encrypted });
  }
  function smtp(section: Hop['section'], from: string, to: string, port: number, mode: Mode, accepted: boolean) {
    const clientPort = section === 'submission' ? 51001 : 51002;
    const outgoing = (protocol: string, content: string, detail: string, encrypted = false) =>
      packet(section, from, to, clientPort, port, protocol, content, detail, encrypted);
    const incoming = (protocol: string, content: string, detail: string, encrypted = false) =>
      packet(section, to, from, port, clientPort, protocol, content, detail, encrypted);
    const secure = mode !== 'plain';
    run.hops.push({ section, status: accepted ? (secure ? 'secure' : 'clear') : 'failed', from, to });
    outgoing('TCP', '接続要求', '接続先ポートへの接続を試みます。');
    if (!accepted) {
      if (section === 'submission' && [25, 465, 587].includes(port)) {
        outgoing(mode === 'implicit' ? 'TLS' : 'SMTP', mode === 'implicit' ? 'ClientHello' : 'SMTPでの開始を待機', 'この待受が要求する方式と一致しないため、メールデータは送られません。');
      }
      return;
    }
    if (mode !== 'implicit') {
      incoming('SMTP', '220 仮想メールサーバ', 'TLS開始前のサーバ応答はこの観測点で見えます。');
      outgoing('SMTP', 'EHLO client.example', 'SMTPの拡張機能を確認します。');
    }
    if (mode === 'starttls') {
      incoming('SMTP', '250 STARTTLS', 'サーバがSTARTTLSを受け付けることを通知します。');
      outgoing('SMTP', 'STARTTLS', 'ここまでのSMTPコマンドは平文です。');
      incoming('SMTP', '220 TLS開始可能', 'この応答の後にTLS交渉を開始します。');
    }
    if (secure) {
      outgoing('TLS', 'ClientHello', 'TLSの開始を表すイベント。暗号化された本文ではありません。');
      incoming('TLS', 'TLSハンドシェイク（要約）', '教材ではこの区間のTLS確立を抽象化しています。');
    }
    const body = section === 'submission' ? sample?.originalBody : sample?.body;
    outgoing(secure ? 'TLS' : 'SMTP', secure ? '暗号化されたアプリケーションデータ' :
      `MAIL FROM:<${sample?.from ?? 'lab@sender.example'}> · RCPT TO:<${recipient}> · DATA: ${body ?? '定期点検のテスト通知'}`,
      secure ? 'IPとポートは観測できます。メールアドレスや本文はこの観測点では読めません。' :
        'この区間では架空のエンベロープアドレスと本文を観測できます。', secure);
    const rejected = section === 'delivery' && sample?.disposition === 'reject';
    incoming(secure ? 'TLS' : 'SMTP', secure ? '暗号化された応答' : rejected ? '550 仮想ポリシーによる拒否' : '250 仮想受理',
      rejected ? '受信側が公開ポリシーを適用し、メールを拒否しました。' : '受信側がこの区間のメールを受理しました。', secure);
  }

  const submissionOk = (settings.port === 25 && settings.mode !== 'implicit') ||
    (settings.port === 465 && settings.mode === 'implicit') || (settings.port === 587 && settings.mode === 'starttls');
  smtp('submission', clientIp, relayIp, settings.port, settings.mode, submissionOk);
  if (!submissionOk) { run.outcome = 'connection-failed'; return run; }

  const dns = (type: 'MX' | 'A', name: string, answer: string) => {
    packet('dns', relayIp, dnsIp, 52001, 53, 'DNS', `${type} ${name} を問い合わせ`, 'ブラウザ内の仮想ゾーンを参照します。');
    packet('dns', dnsIp, relayIp, 53, 52001, 'DNS', answer, '回答は現在の仮想ゾーンから得た値です。');
  };
  const mx = lookupRecords(records, zone, 'MX')
    .sort((a, b) => a.priority - b.priority || a.id - b.id);
  dns('MX', zone, mx.length ? mx.map(record => `${record.priority} ${record.value}`).join(' ／ ') : '該当MXなし');
  if (!mx.length) { run.outcome = 'missing-mx'; return run; }
  const preferred = mx[0];
  run.host = preferred.value;
  run.mxPriority = preferred.priority;
  const addresses = lookupRecords(records, run.host, 'A').sort((a, b) => a.id - b.id);
  dns('A', run.host, addresses.length ? addresses.map(record => record.value).join(' ／ ') : '該当Aなし');
  if (!addresses.length) { run.outcome = 'missing-a'; return run; }
  run.ip = addresses[0].value;
  const reachable = run.ip === primaryIp || run.ip === backupIp;
  smtp('delivery', sample?.peerIp ?? relayIp, run.ip, 25, settings.outbound, reachable);
  if (!reachable) run.outcome = 'wrong-host';
  return run;
}
