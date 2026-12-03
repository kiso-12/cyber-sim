import { useState } from 'react';
import scenario from '../scenarios/domain-change.json';
import { zone, type DnsRecord } from '../simulation/phase2/model';
import { applyEntry, freshJournal, type Journal, type LabAction } from '../simulation/phase2/session';
import {
  changeLabels, normalIp, practiceDomain, practiceSigner, publicRecord, sampleLabels, secondaryIp,
  type AuthTask, type Change, type Sample, type Signer,
} from '../simulation/phase3/auth';
import { aggregate, authEvidence } from '../simulation/phase3/progress';
import { AuthResult, dispositions } from './AuthResults';
import { DnsPanel, TransportPanel } from './PhaseTwoPanels';

const titles = { spf: 'A · 送信元を確認する', dkim: 'B · メールの署名を検証する', dmarc: 'C · なりすまし対策を導入する' };
const goals = {
  spf: '通常の業務メールと異なる送信元を受信し、SPFの判定根拠を比較する。',
  dkim: '公開鍵の参照名を調べ、未変更・件名変更・本文変更の結果を比較する。',
  dmarc: '監視の集計で認証に失敗した業務メールを調べる。隔離と拒否を順に試し、業務メールが届く状態にする。',
};
const flow = { brief: '業務依頼', guide: '操作ガイド', practice: '自力実践', review: '振り返り', exam: '過去問' };
type View = keyof typeof flow;
type Panel = 'inbox' | 'dns' | 'service' | 'report' | 'history';
const tabs: Record<Panel, string> = { inbox: '受信トレイ', dns: 'DNS管理', service: 'メールサービス管理', report: 'DMARC集計', history: '操作履歴' };
const answerKey = 'cybersim:r06-autumn-q2:phase3:answers';
type Answer = { keyName: string; policy: string };

function getAnswer(): Answer {
  try {
    const stored = JSON.parse(localStorage.getItem(answerKey) ?? '{}');
    if (typeof stored.keyName === 'string' && typeof stored.policy === 'string') return stored;
  } catch { /* Invalid data can be replaced. */ }
  return { keyName: '', policy: '' };
}

function demo(task: AuthTask) {
  let journal = freshJournal();
  const at = new Date().toISOString();
  if (task === 'dkim') journal = applyEntry(journal, { type: 'auth-signer', signer: { ...practiceSigner, enabled: true }, at });
  if (task === 'dmarc') journal = applyEntry(journal, { type: 'save-record', at,
    record: { id: journal.lab.nextRecordId, type: 'TXT', name: practiceDomain, value: `v=spf1 ip4:${normalIp} -all`, ttl: 300, priority: 0 },
  });
  return journal;
}

export function PhaseThree({ journal, onChange, onBack }: { journal: Journal; onChange: (next: Journal) => void; onBack: () => void }) {
  const [view, setView] = useState<View>('brief');
  const [task, setTask] = useState<AuthTask>('spf');
  const [panel, setPanel] = useState<Panel>('inbox');
  const [sandbox, setSandbox] = useState(() => demo('spf'));
  const [sample, setSample] = useState<Sample>('normal');
  const [change, setMailChange] = useState<Change>('none');
  const [selected, setSelected] = useState<number>();
  const [folder, setFolder] = useState('all');
  const [error, setError] = useState('');
  const [confirm, setConfirm] = useState(false);
  const [answer, setAnswer] = useState(getAnswer);
  const [submitted, setSubmitted] = useState(() => Boolean(getAnswer().keyName));

  const guide = view === 'guide';
  const active = guide ? sandbox : journal;
  const { lab } = active;
  const progress = authEvidence(lab);
  const done = authEvidence(journal.lab);
  const domain = guide ? practiceDomain : zone;
  const tests = lab.auth.filter(item => item.task === task);
  const filtered = folder === 'all' ? tests : tests.filter(item => item.run.dmarc?.disposition === folder);
  const attempt = filtered.find(item => item.id === selected) ?? filtered.at(-1);
  const configTxt = (name: string, value: string): Omit<DnsRecord, 'id'> => ({ name, value, type: 'TXT', ttl: 300, priority: 0 });
  const suggestion = !guide ? undefined : task === 'spf' ? configTxt(domain, `v=spf1 ip4:${normalIp} -all`)
    : task === 'dkim' ? configTxt('', publicRecord(lab.signer.key))
      : configTxt('_dmarc.' + domain, `v=DMARC1; p=none; rua=mailto:summary@${domain}`);
  const guideNote = guidance(task, progress, domain, lab.auth.length > 0);

  function record(action: LabAction) {
    try {
      const next = applyEntry(active, { ...action, at: new Date().toISOString() });
      if (guide) setSandbox(next);
      else onChange(next);
      setError('');
      return true;
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'この操作は記録できません。');
      return false;
    }
  }
  function go(next: View) {
    setView(next);
    setError('');
    window.scrollTo(0, 0);
  }
  function start(next: 'practice' | 'guide', nextTask = task) {
    if (next === 'guide') setSandbox(demo(nextTask));
    setTask(nextTask);
    setPanel('inbox');
    setSample('normal');
    setMailChange('none');
    setFolder('all');
    setSelected(undefined);
    go(next);
  }

  return <section className="phase-three phase-two">
    <nav aria-label="送信者認証業務の流れ"><ol className="journey">{Object.entries(flow).map(([key, label]) =>
      <li key={key} aria-current={key === view ? 'step' : undefined}>{label}</li>)}</ol></nav>
    {view === 'brief' && <>
      <p className="eyebrow">移行試行の準備 · 教材独自の業務依頼</p>
      <h1>送信者認証を導入する</h1>
      <section className="card briefing">
        <div className="mail-meta"><dl><dt>差出人</dt><dd>情報システム部 主任</dd><dt>宛先</dt><dd>メール運用担当（あなた）</dd></dl></div>
        <p>A社をかたるメールが顧客に届いています。いまはA社からZ社への切替準備中です。新ドメイン <strong>{zone}</strong> の試行では、メール送信にUサービス、DNSの公開にSサービスを使う計画です。</p>
        <p>前の業務で確認したTLSは通信区間を保護します。今回は、受信側で送信元・署名・Fromとの関係を確かめます。試行中は集計で影響を調べ、業務メールが届くことを確認してから隔離、拒否の順に試してください。</p>
        <p className="muted">公式の移行計画は図3、送信設定は表3・表6。依頼文と仮想メール、予備の通知経路、試行の時間短縮は教材独自です。</p>
      </section>
      <div className="story-grid auth-missions">{(Object.keys(titles) as AuthTask[]).map(item => <article className="card" key={item}>
        <h2>{titles[item]}</h2><p>{goals[item]}</p><div className="actions">
          <button className="primary" onClick={() => start('guide', item)}>{item.toUpperCase()}のガイドを始める</button>
          {done[item] && <span className="status success">実務観察済み</span>}</div></article>)}</div>
      <div className="actions"><button className="secondary" onClick={onBack}>前の業務に戻る</button>
        {lab.auth.length > 0 && <button className="secondary" onClick={() => start('practice')}>認証の自力実践を再開</button>}</div>
    </>}
    {(view === 'guide' || view === 'practice') && <>
      <div className="work-title">
        <div><p className="eyebrow">{guide ? `操作ガイド · 練習用 ${domain}` : `自力実践 · 新ドメイン ${domain}`}</p><h1>{titles[task]}</h1></div>
        <button className="quiet" onClick={() => go('brief')}>認証の業務依頼を読む</button>
      </div>
      <div className="objective"><div><h2>{guide ? '次の観察' : '業務目標'}</h2><p>{guide ? guideNote : goals[task]}</p></div>
        {guide ? <button className={progress[task] ? 'primary' : 'secondary'} onClick={() => start('practice')}>{progress[task] ? '認証の自力実践へ' : '認証ガイドをスキップ'}</button> :
          <button className="secondary" onClick={() => start('guide')}>認証ガイドを再表示</button>}</div>
      {!guide && <p className="phase-progress" role="status">実務観察 · {(['spf', 'dkim', 'dmarc'] as const).map(item => `${item.toUpperCase()} ${done[item] ? '完了' : '未完了'}`).join(' ／ ')}</p>}
      {guide && <p className="muted">練習中の変更と通信は自力実践の進捗に入りません。</p>}
      <form className="card auth-test" onSubmit={event => {
        event.preventDefault();
        if (record({ type: 'auth-test', task, sample, change, practice: guide })) {
          setFolder('all'); setSelected(undefined); setPanel('inbox');
        }
      }}>
        <h2>試験メールの条件を選ぶ</h2>
        <div className="phase-fields">
          <label>仮想送信経路<select value={sample} onChange={event => setSample(event.target.value as Sample)}>
            {Object.entries(sampleLabels).map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select></label>
          <label>署名後の変更<select value={change} onChange={event => setMailChange(event.target.value as Change)}>
            {Object.entries(changeLabels).map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select></label>
        </div>
        <button className="primary">認証テストメールを送信</button>
      </form>
      <nav className="phase-tabs" aria-label="送信者認証の業務ツール">{(Object.keys(tabs) as Panel[]).map(id =>
        <button key={id} className="secondary" aria-pressed={id === panel} onClick={() => {
          setPanel(id);
          setError('');
          if (id === 'report') record({ type: 'auth-report' });
        }}>{tabs[id]}</button>)}</nav>
      {error && <p role="alert" className="notice">{error}</p>}
      {panel === 'dns' && <DnsPanel lab={lab} suggested={suggestion} onSave={item => record({ type: 'save-record', record: item })}
        onDelete={id => record({ type: 'delete-record', id })} onRestore={() => record({ type: 'restore-zone' })} />}
      {panel === 'service' && <>
        <SignerPanel signer={lab.signer} onSave={value => record({ type: 'auth-signer', signer: value })} />
        <details className="phase-help"><summary>SMTP・TLS接続設定を開く</summary>
          <TransportPanel settings={lab.settings} onSave={settings => record({ type: 'settings', settings })} />
        </details>
      </>}
      {panel === 'inbox' && <>
        <div className="card panel-heading"><h2>受信・隔離・試験履歴</h2>
          <label>表示するフォルダー<select value={folder} onChange={event => { setFolder(event.target.value); setSelected(undefined); }}>
            <option value="all">試験履歴すべて</option>
            {Object.entries(dispositions).map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select></label>
          {attempt && <label>認証試験を選ぶ<select value={attempt.id} onChange={event => setSelected(Number(event.target.value))}>
            {[...filtered].reverse().map(item => <option key={item.id} value={item.id}>#{item.id} · {sampleLabels[item.run.sample]} · {changeLabels[item.run.change]}</option>)}</select></label>}
        </div>
        {attempt ? <AuthResult key={attempt.id} attempt={attempt} onObserve={() => record({ type: 'auth-observe', id: attempt.id })} /> : <p>このフォルダーに試験メールはありません。</p>}
      </>}
      {panel === 'report' && <Report lab={lab} />}
      {panel === 'history' && <section className="card"><h2>操作履歴</h2><ol className="records">
        {[...lab.history].reverse().map((item, i) => <li key={i}><time>{new Date(item.at).toLocaleTimeString('ja-JP')}</time>{item.description}</li>)}</ol>
        {!lab.history.length && <p>操作後に時刻と内容が表示されます。</p>}</section>}
      {!guide && <div className="actions">
        {(Object.keys(titles) as AuthTask[]).filter(item => item !== task).map(item => <button key={item} className="secondary" onClick={() => start('practice', item)}>{item.toUpperCase()}の業務へ</button>)}
        <button className="primary" onClick={() => go('review')}>認証の振り返りへ</button>
        <button className="quiet" onClick={() => setConfirm(!confirm)}>認証試験を初期化</button>
        {confirm && <div className="notice"><p>署名設定と認証の試験・観察・解答を消去します。共有DNSゾーンと前の業務の記録は保持します。</p>
          <button className="secondary" onClick={() => setConfirm(false)}>キャンセル</button>{' '}
          <button className="danger" onClick={() => {
            if (!record({ type: 'auth-reset' })) return;
            try { localStorage.removeItem(answerKey); } catch { /* The current answer is still cleared. */ }
            setAnswer({ keyName: '', policy: '' }); setSubmitted(false); setConfirm(false); start('practice');
          }}>認証試験をリセットする</button></div>}
      </div>}
    </>}
    {view === 'review' && <>
      <h1>送信者認証を振り返る</h1>
      <section className="card">
        <ul>{(Object.keys(titles) as AuthTask[]).map(item => <li key={item}>{titles[item]} · {done[item] ? '観察済み' : '未完了'}</li>)}</ul>
        <ul><li>送信元IPをどのドメインのレコードと照合したか説明できますか。</li>
          <li>公開鍵の参照に使った情報と、件名や本文を変えたときの結果を説明できますか。</li>
          <li>監視で見つかった業務メールへの影響と、隔離・拒否への切り替えの理由を説明できますか。</li></ul>
        <Report lab={journal.lab} />
      </section>
      <div className="actions"><button className="secondary" onClick={() => start('practice')}>認証の自力実践に戻る</button>
        <button className="primary" onClick={() => go('exam')}>公式の設問3に挑戦</button></div>
    </>}
    {view === 'exam' && <>
      <h1>公式問題の設問3を自力で解く</h1>
      <section className="card">
        <p>冊子16ページの設定資料と20ページの設問3・解答群を読み、(1)(2)の記号を記録してください。</p>
        <div className="actions"><a className="secondary" href={scenario.sources[1].url + '#page=20'} target="_blank" rel="noreferrer">IPA公式問題冊子の設問3を開く</a></div>
        <form className="phase-form" onSubmit={event => {
          event.preventDefault();
          try { localStorage.setItem(answerKey, JSON.stringify(answer)); } catch { setError('解答はこのタブ内のみ保持されます。'); }
          setSubmitted(true);
        }}>
          <div className="phase-fields"><label>設問3(1)の記号<input required pattern="[アイウエオ]" maxLength={1} value={answer.keyName}
            onChange={event => { setAnswer({ ...answer, keyName: event.target.value }); setSubmitted(false); }} /></label>
            <label>設問3(2)の記号<input required pattern="[アイウエオ]" maxLength={1} value={answer.policy}
              onChange={event => { setAnswer({ ...answer, policy: event.target.value }); setSubmitted(false); }} /></label></div>
          <p className="muted">ア・イ・ウ・エ・オから各1文字。業務の観察記録とは別に保存します。</p>
          <div className="actions"><button className="primary">設問3の解答を記録する</button></div>
          {error && <p role="alert">{error}</p>}
        </form>
        {submitted && <section className="card phase-help">
          <h2>自分の解答を確認する</h2>
          <p>設問3(1) {answer.keyName === 'エ' ? '解答例と一致' : '解答例と相違'} ／ 設問3(2) {answer.policy === 'イ' ? '解答例と一致' : '解答例と相違'}。この比較はIPAの公式採点とは別です。</p>
          <p>(1)はDKIMで参照した鍵の名前、(2)は配送を変えずに集計した試行段階に対応します。</p>
          <div className="actions"><a className="secondary" href={scenario.sources[2].url + '#page=2'} target="_blank" rel="noreferrer">IPA公式解答例を開く</a>
            <button className="secondary" onClick={() => start('practice', 'dkim')}>DKIMの体験に戻る</button>
            <button className="secondary" onClick={() => start('practice', 'dmarc')}>DMARCの体験に戻る</button></div>
        </section>}
      </section>
      <button className="quiet" onClick={() => go('review')}>認証の振り返りに戻る</button>
    </>}
  </section>;
}

function guidance(task: AuthTask, progress: ReturnType<typeof authEvidence>, domain: string, hasTests: boolean) {
  if (progress[task]) return '練習の観察がそろいました。自力実践で別の条件を試しましょう。';
  if (task === 'spf') return !progress.normal ?
    'DNS管理でSPFのTXTを保存し、Uサービスのメールを試験します。「判定根拠を確認」を開き、照合したIPとドメインを確認します。' :
    '無署名の模擬メールを試験して判定根拠を開き、送信元IPが変わるとSPFがどうなるかを比べます。';
  if (task === 'dkim') {
    if (!hasTests) return '署名付きのUサービスのメールを試験し、DKIMの参照先を確認します。';
    if (!progress.signed) return '判定根拠に表示されたTXT参照名をDNS管理に登録します。再送し、公開鍵が見つかることを確認します。';
    if (!progress.subject) return '署名後の変更を「件名を変更」にして再送し、判定根拠を開きます。';
    return '次は本文を変更して再送し、bhの照合結果を確認します。';
  }
  if (!progress.monitor) return `DNS管理に _dmarc.${domain} の監視レコードを登録します。社内通知のメールを試験し、判定根拠を確認してからDMARC集計を開きます。`;
  if (!progress.healthy) return `SPFのTXTに ip4:${secondaryIp} をallより前に追加します。監視のまま社内通知を再送し、判定根拠を開いて認証の改善を確認します。`;
  if (!progress.quarantine) return 'DMARCのTXTのpをquarantineに変更します。無署名の模擬メールを再送し、隔離された根拠を確認します。';
  return 'DMARCのpをrejectに変更します。社内通知と無署名の両方を再送し、それぞれの根拠を確認します。';
}

function SignerPanel({ signer, onSave }: { signer: Signer; onSave: (next: Signer) => void }) {
  const [draft, setDraft] = useState(signer);
  return <section className="card"><h2>Uサービス · DKIM署名設定</h2>
    <p>送信サービスが秘密鍵の役割を担い、受信サーバはDNSに公開された対応する鍵で照合します。本教材の鍵と署名は模擬値です。</p>
    <form className="phase-form" onSubmit={event => { event.preventDefault(); onSave(draft); }}>
      <label className="auth-checkbox"><input type="checkbox" checked={draft.enabled} onChange={event => setDraft({ ...draft, enabled: event.target.checked })} />署名を付ける</label>
      <div className="phase-fields">
        <label>署名ドメイン<select value={draft.domain} onChange={event => setDraft({ ...draft, domain: event.target.value })}>
          {[zone, practiceDomain, 'notify.' + zone].map(name => <option key={name}>{name}</option>)}</select></label>
        <label>セレクタ<input required maxLength={32} value={draft.selector} onChange={event => setDraft({ ...draft, selector: event.target.value })} /></label>
        <label>鍵ペア<select value={draft.key} onChange={event => setDraft({ ...draft, key: event.target.value as Signer['key'] })}>
          <option value="A">教材鍵 A</option><option value="B">教材鍵 B</option></select></label>
      </div>
      <label className="auth-checkbox"><input type="checkbox" checked={draft.subject} onChange={event => setDraft({ ...draft, subject: event.target.checked })} />Subjectも署名対象にする（Fromと本文は常に対象）</label>
      <div className="actions"><button className="primary">署名設定を保存</button></div>
    </form>
    <p className="phase-help">保存済み設定 · {signer.enabled ? '署名あり' : '署名なし'} · d={signer.domain} · s={signer.selector}</p>
    <p>DNSに登録する公開鍵の値 <code>{publicRecord(signer.key)}</code></p>
    <p className="muted">秘密鍵はサービス内にある想定です。DKIMは完全性と署名ドメインを確認し、メールを暗号化する機能とは別です。</p>
  </section>;
}

function Report({ lab }: { lab: Journal['lab'] }) {
  const rows = aggregate(lab);
  return <section className="card"><h2>仮想DMARC集計レポート</h2>
    <p>試験通信を受信側で集計します。rua宛への実送信はありません。認証の結果と公開ポリシーによる配送処理は別々に記録されます。</p>
    {rows.length ? <div className="table-scroll"><table>
      <thead><tr><th>集計先（rua）</th><th>Fromドメイン</th><th>送信元IP</th><th>SPF</th><th>DKIM</th><th>DMARC</th><th>ポリシー</th><th>処理</th><th>件数</th></tr></thead>
      <tbody>{rows.map((row, index) => <tr key={index}><td>{row.rua}</td><td>{row.name}</td><td>{row.ip}</td>
        <td>{row.spf}</td><td>{row.dkim}</td><td>{row.status}</td><td>{row.policy}</td><td>{dispositions[row.disposition as keyof typeof dispositions]}</td><td>{row.count}</td></tr>)}</tbody>
    </table></div> : <p>集計対象の通信がありません。ruaを設定したドメインの試験メールが受信側に到達すると表示されます。</p>}
  </section>;
}
