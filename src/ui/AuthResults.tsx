import { useState } from 'react';
import { outcomes } from '../simulation/phase2/model';
import type { AuthAttempt } from '../simulation/phase2/session';
import { changeLabels, sampleLabels, type AuthRun, type Probe } from '../simulation/phase3/auth';
import { DeviceIcon } from './Network';
import { PhaseTwoTrace } from './PhaseTwoTrace';
import { CapturePanel } from './PhaseTwoPanels';

export const dispositions = { inbox: '受信トレイ', quarantine: '隔離', reject: '拒否' };

export function AuthResult({ attempt, onObserve }: { attempt: AuthAttempt; onObserve: () => void }) {
  const { run } = attempt;
  const [step, setStep] = useState(0);
  const [details, setDetails] = useState(false);
  const result = run.dmarc ? dispositions[run.dmarc.disposition] : outcomes[run.transport.outcome];
  const steps = ['送信', 'SPF参照・照合', 'DKIM鍵参照・検証', 'DMARC・整合', '配送判断・集計'];
  const limit = run.dmarc ? 4 : 0;
  function reveal() {
    setDetails(true);
    onObserve();
  }

  return <section className="card auth-result" aria-label="受信側の認証結果">
    <div className="panel-heading"><h2>認証試験 #{attempt.id}</h2><span className={`status ${run.dmarc?.disposition === 'inbox' ? 'success' : 'neutral'}`}>{result}</span></div>
    <p>{sampleLabels[run.sample]} · {changeLabels[run.change]}</p>
    <div className="auth-network">
      <AuthNode kind="mail" title="送信サービス" line="送信元IP・署名付与" />
      <span aria-hidden="true">→</span>
      <AuthNode kind="gateway" title="受信サーバ" line="認証と配送判断" />
      <span aria-hidden="true">↔</span>
      <AuthNode kind="dns" title="Sサービスの仮想DNS" line="TXTレコードを返す" />
    </div>
    <nav className="phase-tabs" aria-label="受信サーバが行う処理">
      {steps.map((name, i) => <button key={name} className="secondary" aria-pressed={step === i} disabled={i > limit} onClick={() => setStep(i)}>{name}</button>)}
    </nav>
    {step === 0 && <Identity run={run} />}
    {step === 1 && run.spf && <CheckCard label="SPF" status={run.spf.status} reason={run.spf.reason} probes={run.spf.probes}>
      <p>受信サーバが見た接続元IPは <strong>{run.ip}</strong>。参照に使うのはMAIL FROMのドメイン <strong>{run.spf.domain}</strong> です。</p>
    </CheckCard>}
    {step === 2 && run.dkim && <CheckCard label="DKIM" status={run.dkim.status} reason={run.dkim.reason} probes={run.dkim.probes}>
      <SignatureFields run={run} />
    </CheckCard>}
    {step === 3 && run.dmarc && <CheckCard label="DMARC" status={run.dmarc.status} reason={run.dmarc.reason} probes={run.dmarc.probes}>
      <AlignmentRows run={run} />
    </CheckCard>}
    {step === 4 && run.dmarc && <div className="card"><h3>受信側の判断</h3>
      <p>認証結果は <strong>{run.dmarc.status}</strong>。ポリシーは <strong>{run.dmarc.policy ?? '未適用'}</strong>。受信側の処理は <strong>{result}</strong> です。</p>
      <p>{run.dmarc.rua ? `${run.dmarc.rua} 宛の仮想集計に反映しました。` : 'この通信について集計できるruaはありません。'}</p>
    </div>}
    <div className="actions">
      {step < limit && <button className="secondary" onClick={() => setStep(step + 1)}>次の処理を見る</button>}
      {run.dmarc && <button className="primary" onClick={details ? () => setDetails(false) : reveal}>{details ? '判定根拠を閉じる' : '判定根拠を確認'}</button>}
    </div>
    {details && <div className="auth-detail-grid">
      {run.spf && <CheckCard label="SPF" status={run.spf.status} reason={run.spf.reason} probes={run.spf.probes} />}
      {run.dkim && <CheckCard label="DKIM" status={run.dkim.status} reason={run.dkim.reason} probes={run.dkim.probes}><SignatureFields run={run} /></CheckCard>}
      {run.dmarc && <CheckCard label="DMARC" status={run.dmarc.status} reason={run.dmarc.reason} probes={run.dmarc.probes}><AlignmentRows run={run} /></CheckCard>}
    </div>}
    <details className="phase-help">
      <summary>メールヘッダーを分析</summary>
      <Identity run={run} /><SignatureFields run={run} />
    </details>
    <details className="phase-help">
      <summary>既存の配送経路と仮想パケット</summary>
      <p className="muted">配送経路図は宛先までの通信を示します。認証後の処理は上の受信側の判断を確認してください。</p>
      <PhaseTwoTrace run={run.transport} label={run.dmarc ? '受信サーバに到達' : undefined} onPlayback={() => undefined} />
      <CapturePanel run={run.transport} onObserve={() => undefined} />
    </details>
  </section>;
}

function AuthNode({ kind, title, line }: { kind: string; title: string; line: string }) {
  return <div className="trace-node"><DeviceIcon kind={kind} /><strong>{title}</strong><small>{line}</small></div>;
}

function Identity({ run }: { run: AuthRun }) {
  return <dl className="auth-fields">
    <div><dt>送信元IP</dt><dd>{run.ip}</dd></div>
    <div><dt>SMTP MAIL FROM</dt><dd>{run.mailFrom}</dd></div>
    <div><dt>ヘッダーFrom</dt><dd>{run.received.from}</dd></div>
    <div><dt>署名ドメイン（d）</dt><dd>{run.signature?.d ?? '署名なし'}</dd></div>
    <div><dt>件名</dt><dd>{run.received.subject}</dd></div>
    <div><dt>本文</dt><dd>{run.received.body}</dd></div>
    <div><dt>X-Note</dt><dd>{run.received.note}</dd></div>
  </dl>;
}

function SignatureFields({ run }: { run: AuthRun }) {
  const labels = { v: 'バージョン', a: '署名アルゴリズム', d: '署名ドメイン', s: 'セレクタ', h: '署名対象ヘッダー', bh: '本文ハッシュの模擬値', b: '署名の模擬値' };
  if (!run.signature) return <p>DKIM-Signatureはありません。</p>;
  return <>
    <h4>DKIM-Signature（教材用）</h4>
    <dl className="auth-fields">{(Object.keys(labels) as (keyof typeof labels)[]).map(tag => (
      <div key={tag}><dt>{tag} · {labels[tag]}</dt><dd>{run.signature![tag]}</dd></div>
    ))}</dl>
    {run.change !== 'none' && <p>変更前: {run.change === 'subject' ? run.before.subject : run.change === 'body' ? run.before.body : run.before.note}
      <br />変更後: {run.change === 'subject' ? run.received.subject : run.change === 'body' ? run.received.body : run.received.note}</p>}
  </>;
}

function CheckCard({ label, status, reason, probes, children }: {
  label: string; status: string; reason: string; probes: Probe[]; children?: React.ReactNode;
}) {
  return <article className="card auth-check">
    <div className="panel-heading"><h3>{label}</h3><span className={`status ${status === 'pass' ? 'success' : status === 'none' ? 'neutral' : 'refused'}`}>{status}</span></div>
    <p>{reason}</p>
    {probes.map(probe => <div className="auth-probe" key={probe.name}><strong>TXT参照 · {probe.name}</strong>
      <p>{probe.values.length ? probe.values.join(' ／ ') : '該当レコードなし'}</p></div>)}
    {children}
  </article>;
}

function AlignmentRows({ run }: { run: AuthRun }) {
  const { dmarc, spf, dkim } = run;
  if (!dmarc?.policy) return null;
  return <dl className="auth-fields">
    <div><dt>比較基準のFrom</dt><dd>{dmarc.domain}</dd></div>
    <div><dt>SPFの認証と個別整合</dt><dd>{spf?.status} · {spf?.domain} · {dmarc.aspf === 's' ? 'strict' : 'relaxed'} · {dmarc.spfAligned ? '整合' : '不整合'}</dd></div>
    <div><dt>DKIMの認証と個別整合</dt><dd>{dkim?.status} · {dkim?.domain || '署名なし'} · {dmarc.adkim === 's' ? 'strict' : 'relaxed'} · {dmarc.dkimAligned ? '整合' : '不整合'}</dd></div>
    <div><dt>公開ポリシー</dt><dd>{dmarc.policy}　·　受信処理 {dispositions[dmarc.disposition]}</dd></div>
  </dl>;
}
