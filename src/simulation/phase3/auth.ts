import { lookupRecords, traceMail, zone, type DnsRecord, type Settings } from '../phase2/model';

export const practiceDomain = 'practice.' + zone;
export const partnerDomain = 'relay.partner.example';
export const normalIp = '192.0.2.40';
export const secondaryIp = '192.0.2.41';
export const forwardingIp = '198.51.100.40';
const unrelatedIp = '198.51.100.90';
export const sampleLabels = {
  normal: 'Uサービス · 通常の業務メール',
  secondary: '社内通知 · 登録を確認する業務メール',
  relay: '転送済み · 送信元IPだけが変わったメール',
  outsider: '無署名 · 認証を確認する模擬メール',
  unrelated: '別組織認証 · Fromと一致しない模擬メール',
} as const;
export const changeLabels = { none: '変更なし', subject: '件名を変更', body: '本文を変更', extra: '署名対象外のX-Noteを変更' } as const;
export type Sample = keyof typeof sampleLabels;
export type Change = keyof typeof changeLabels;
export type AuthTask = 'spf' | 'dkim' | 'dmarc';
export type Policy = 'none' | 'quarantine' | 'reject';
type Alignment = 'r' | 's';

export type Signer = { enabled: boolean; domain: string; selector: string; key: 'A' | 'B'; subject: boolean };
export const initialSigner: Signer = { enabled: false, domain: zone, selector: 'cutover', key: 'A', subject: true };
export const practiceSigner: Signer = { ...initialSigner, domain: practiceDomain, selector: 'labkey' };
const keys = { A: 'Q1lCRVJTSU0tQQ==', B: 'Q1lCRVJTSU0tQg==' };
export const signingName = (selector: string, domain: string) => `${selector.toLowerCase()}._domainkey.${domain.toLowerCase()}`;
export const publicRecord = (key: Signer['key']) => `v=DKIM1; k=rsa; p=${keys[key]}`;
export type Probe = { name: string; values: string[] };
type Check<Result extends string> = { status: Result; reason: string; domain: string; probes: Probe[] };
export type Spf = Check<'pass' | 'fail' | 'softfail' | 'neutral' | 'none' | 'permerror'>;
export type Dkim = Check<'pass' | 'fail' | 'none'>;
type Header = { from: string; subject: string; note: string; body: string };
export type Signature = { v: '1'; a: 'rsa-sha256'; d: string; s: string; h: string; bh: string; b: string };
export type Dmarc = Check<'pass' | 'fail' | 'none' | 'invalid'> & {
  policy?: Policy; aspf?: Alignment; adkim?: Alignment; rua?: string;
  spfAligned?: boolean; dkimAligned?: boolean; disposition: 'inbox' | 'quarantine' | 'reject';
};

const orgDomains: Record<string, string> = {
  [zone]: zone, [practiceDomain]: zone, ['notify.' + zone]: zone,
  [partnerDomain]: 'partner.example', 'partner.example': 'partner.example',
};
const organization = (name: string) => Object.hasOwn(orgDomains, name) ? orgDomains[name] : undefined;

export function aligned(identity: string, from: string, mode: Alignment) {
  if (!identity || !from) return false;
  const a = identity.toLowerCase();
  const b = from.toLowerCase();
  if (a === b) return true;
  return mode === 'r' && Boolean(organization(a)) && organization(a) === organization(b);
}

function txt(records: DnsRecord[], name: string): Probe {
  const values = lookupRecords(records, name, 'TXT').map(record => record.value);
  if (name === partnerDomain) values.push(`v=spf1 ip4:${unrelatedIp} -all`);
  return { name, values };
}

function ipNumber(value: string) {
  const octets = value.split('.');
  if (octets.length !== 4 || octets.some(part => !/^(0|[1-9]\d{0,2})$/.test(part) || Number(part) > 255)) return undefined;
  return octets.reduce((sum, item) => sum * 256 + Number(item), 0);
}

const qualifiers = { '+': 'pass', '-': 'fail', '~': 'softfail', '?': 'neutral' } as const;
export function checkSpf(records: DnsRecord[], domain: string, ip: string): Spf {
  const probe = txt(records, domain);
  const base = { domain, probes: [probe] };
  const candidates = probe.values.filter(value => /^v=spf1(?:\s|$)/i.test(value));
  if (!candidates.length) return { ...base, status: 'none', reason: '対象のSPFレコードがありません。' };
  if (candidates.length > 1) return { ...base, status: 'permerror', reason: 'SPFレコードが複数あります。' };
  const sender = ipNumber(ip);
  const terms = candidates[0].trim().split(/\s+/).slice(1);
  const parsed = [];
  for (const term of terms) {
    const match = /^([+~?-]?)(?:all|ip4:([^/]+)(?:\/(\d{1,2}))?)$/i.exec(term);
    const address = match?.[2] === undefined ? undefined : ipNumber(match[2]);
    const width = match?.[3] === undefined ? 32 : Number(match[3]);
    if (!match || (match[2] !== undefined && address === undefined) || width > 32 || sender === undefined) {
      return { ...base, status: 'permerror', reason: `対応外または不正な項目「${term}」。この教材はip4とallのみ評価します。` };
    }
    const factor = 2 ** (32 - width);
    parsed.push({ term, match: address === undefined || Math.floor(sender / factor) === Math.floor(address / factor), qualifier: (match[1] || '+') as keyof typeof qualifiers });
  }
  const first = parsed.find(item => item.match);
  return first
    ? { ...base, status: qualifiers[first.qualifier], reason: `接続元IP ${ip} に最初に一致した項目は ${first.term} です。` }
    : { ...base, status: 'neutral', reason: '一致する項目がありません。' };
}

function demoDigest(input: string) {
  // A reproducible display token for the model, never a cryptographic hash or signature.
  let value = 2166136261;
  for (const char of input) value = Math.imul(value ^ char.codePointAt(0)!, 16777619);
  return 'demo-' + (value >>> 0).toString(16);
}

function signedValues(header: Header, coversSubject: boolean) {
  return coversSubject ? [header.from, header.subject] : [header.from];
}

export function validateSigner(signer: Signer) {
  if (typeof signer.enabled !== 'boolean' || typeof signer.subject !== 'boolean' || !['A', 'B'].includes(signer.key) ||
      ![zone, practiceDomain, 'notify.' + zone].includes(signer.domain) ||
      !/^[a-z0-9](?:[a-z0-9-]{0,31})$/.test(signer.selector)) {
    throw Error('署名ドメインと、英小文字・数字で始まる32文字以内のセレクタを確認してください。');
  }
}

function sign(header: Header, signer: Signer): Signature {
  return {
    v: '1', a: 'rsa-sha256', d: signer.domain, s: signer.selector,
    h: signer.subject ? 'From:Subject' : 'From',
    bh: demoDigest(header.body),
    b: demoDigest(JSON.stringify([signer.key, signer.domain, signer.selector, signedValues(header, signer.subject), header.body])),
  };
}

function tagMap(raw: string) {
  const entries = raw.split(';').map(item => item.trim()).filter(Boolean);
  const tags = new Map<string, string>();
  for (const entry of entries) {
    const match = /^([a-z]+)\s*=\s*(.*)$/i.exec(entry);
    if (!match || tags.has(match[1].toLowerCase())) return undefined;
    tags.set(match[1].toLowerCase(), match[2].trim());
  }
  return tags;
}

function checkDkim(records: DnsRecord[], before: Header, received: Header, signer: Signer, signature?: Signature): Dkim {
  if (!signature) return { domain: '', status: 'none', probes: [], reason: 'DKIM署名が付いていません。' };
  const probe = txt(records, signingName(signature.s, signature.d));
  const base = { domain: signature.d, probes: [probe] };
  if (!probe.values.length) return { ...base, status: 'fail', reason: '公開鍵がありません。署名のs・dと登録名を比べます。' };
  const key = probe.values.length === 1 ? tagMap(probe.values[0]) : undefined;
  if (!key || (key.has('v') && key.get('v') !== 'DKIM1') || (key.has('k') && key.get('k') !== 'rsa') || !key.has('p')) {
    return { ...base, status: 'fail', reason: 'このモデルで扱える公開鍵TXTが1件必要です。' };
  }
  if (key.get('p') !== keys[signer.key]) return { ...base, status: 'fail', reason: '公開鍵が署名時の教材用の鍵ペアと一致しません。' };
  if (before.body !== received.body) return { ...base, status: 'fail', reason: '受信時の本文が署名時と異なります。bhの照合に失敗しました。' };
  if (signedValues(before, signer.subject).some((value, i) => signedValues(received, signer.subject)[i] !== value)) {
    return { ...base, status: 'fail', reason: 'hに含まれるヘッダーが署名後に変わりました。' };
  }
  return { ...base, status: 'pass', reason: '公開鍵・本文・署名対象ヘッダーを照合できました。' };
}

export function checkDmarc(records: DnsRecord[], from: string, spf: Spf, dkim: Dkim): Dmarc {
  const exact = txt(records, '_dmarc.' + from);
  const probes = [exact];
  const select = (probe: Probe) => probe.values.filter(value => /^v\s*=\s*DMARC1(?:\s*;|\s*$)/.test(value));
  let candidates = select(exact);
  const parent = organization(from);
  if (candidates.length === 0 && parent && parent !== from) {
    const fallback = txt(records, '_dmarc.' + parent);
    probes.push(fallback);
    candidates = select(fallback);
  }
  const base = { domain: from, probes, disposition: 'inbox' as const };
  if (!candidates.length) return { ...base, status: 'none', reason: '適用できるDMARCレコードがありません。' };
  const tags = candidates.length === 1 ? tagMap(candidates[0]) : undefined;
  const policy = tags?.get('p') as Policy | undefined;
  const adkim = (tags?.get('adkim') ?? 'r') as Alignment;
  const aspf = (tags?.get('aspf') ?? 'r') as Alignment;
  const known = ['v', 'p', 'adkim', 'aspf', 'rua'];
  if (!tags || !policy || !['none', 'quarantine', 'reject'].includes(policy) ||
      !['r', 's'].includes(adkim) || !['r', 's'].includes(aspf) || [...tags.keys()].some(tag => !known.includes(tag))) {
    return { ...base, status: 'invalid', reason: 'DMARCレコードの重複、不正な値、またはこの教材の対応外のタグがあります。' };
  }
  const spfAligned = aligned(spf.domain, from, aspf);
  const dkimAligned = aligned(dkim.domain, from, adkim);
  const pass = (spf.status === 'pass' && spfAligned) || (dkim.status === 'pass' && dkimAligned);
  const reportUri = tags.get('rua');
  const match = /^mailto:[a-z0-9._+-]+@([a-z0-9.-]+)$/i.exec(reportUri ?? '');
  const rua = match && aligned(match[1], from, 'r') ? reportUri : undefined;
  const disposition = pass || policy === 'none' ? 'inbox' : policy;
  const result = pass ? '認証に成功し、Fromとの整合も成立した経路があります。' : '認証とFromとの整合を同時に満たした経路がありません。';
  return {
    domain: from, probes, status: pass ? 'pass' : 'fail', policy, aspf, adkim, spfAligned, dkimAligned, rua, disposition,
    reason: result + (reportUri && !rua ? ' この教材で集計できるruaは同じ組織の単一mailtoのみです。' : ''),
  };
}

export type AuthRun = ReturnType<typeof testAuth>;
export function testAuth(records: DnsRecord[], settings: Settings, signer: Signer, sample: Sample, change: Change, domain: string, at: string) {
  const from = `notify@${domain}`;
  const mailDomain = sample === 'unrelated' ? partnerDomain : domain;
  const mailFrom = `bounce@${mailDomain}`;
  const ip = { normal: normalIp, secondary: secondaryIp, relay: forwardingIp, outsider: unrelatedIp, unrelated: unrelatedIp }[sample];
  const before: Header = { from, subject: '設備点検の予定', note: '出荷部', body: '来週は定期点検を行います。' };
  const received = { ...before };
  if (change === 'subject') received.subject = '転送: ' + before.subject;
  if (change === 'body') received.body += '（追記あり）';
  if (change === 'extra') received.note = '受付部';
  const signature = signer.enabled && (sample === 'normal' || sample === 'relay') ? sign(before, signer) : undefined;
  const spf = checkSpf(records, mailDomain, ip);
  const dkim = checkDkim(records, before, received, signer, signature);
  const dmarc = checkDmarc(records, domain, spf, dkim);
  const transport = traceMail(records, settings, at, { from: mailFrom, body: received.body, originalBody: before.body, peerIp: ip, disposition: dmarc.disposition });
  const reached = transport.outcome === 'delivered';
  return { sample, change, domain, mailFrom, ip, before, received, signature, transport,
    spf: reached ? spf : undefined, dkim: reached ? dkim : undefined, dmarc: reached ? dmarc : undefined };
}
