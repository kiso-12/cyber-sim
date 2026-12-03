import { lazy, Suspense, useEffect, useState } from 'react';
import scenario from '../scenarios/domain-change.json';
import { modeLabels, outcomes, recipient } from '../simulation/phase2/model';
import { applyEntry, evidence, freshJournal, loadJournal, storageKey, type LabAction, type Mission } from '../simulation/phase2/session';
import { PhaseTwoTrace } from './PhaseTwoTrace';
import { CapturePanel, DnsPanel, TransportPanel } from './PhaseTwoPanels';

const PhaseThree = lazy(() => import('./PhaseThree').then(module => ({ default: module.PhaseThree })));

type View = 'brief' | 'guide' | 'practice' | 'review' | 'exam' | 'auth';
type Panel = 'trace' | 'dns' | 'settings' | 'capture' | 'history';
const missionTitles = { dns: 'A · メールの配送先を調査する', tls: 'B · メール通信を安全にする' };
const panels: { id: Panel; label: string }[] = [
  { id: 'trace', label: '配送経路' }, { id: 'dns', label: 'DNS管理' }, { id: 'settings', label: '接続設定' },
  { id: 'capture', label: 'パケット観察' }, { id: 'history', label: '操作履歴' },
];
const answerKey = storageKey + ':answer';
const notesKey = storageKey + ':notes';

function read(key: string) {
  try { return localStorage.getItem(key); } catch { return null; }
}

export function PhaseTwo({ onBack }: { onBack: () => void }) {
  const [journal, setJournal] = useState(() => loadJournal(read(storageKey)));
  const [practice, setPractice] = useState(freshJournal);
  const [view, setView] = useState<View>('brief');
  const [mission, setMission] = useState<Mission>('dns');
  const [panel, setPanel] = useState<Panel>('trace');
  const [selected, setSelected] = useState<number>();
  const [error, setError] = useState('');
  const [storageError, setStorageError] = useState(false);
  const [reset, setReset] = useState(false);
  const [playedDns, setPlayedDns] = useState(false);
  const [notes, setNotes] = useState(() => read(notesKey) ?? '');
  const [answer, setAnswer] = useState(() => read(answerKey) ?? '');
  const [submitted, setSubmitted] = useState(() => Boolean(read(answerKey)));

  const guide = view === 'guide';
  const active = guide ? practice : journal;
  const { lab } = active;
  const runs = lab.attempts.filter(attempt => attempt.mission === mission);
  const attempt = runs.find(item => item.id === selected) ?? runs.at(-1);
  const observed = evidence(lab);
  const done = evidence(journal.lab);
  const hasAuthWork = journal.entries.some(entry => entry.type.startsWith('auth-'));
  const currentDone = mission === 'dns' ? observed.restored : observed.mixed;

  useEffect(() => {
    try {
      localStorage.setItem(storageKey, JSON.stringify({ version: 1, entries: journal.entries }));
      setStorageError(false);
    } catch { setStorageError(true); }
  }, [journal]);
  useEffect(() => {
    try { localStorage.setItem(notesKey, notes); } catch { /* Notes remain available in this tab. */ }
  }, [notes]);

  function go(next: View) {
    setView(next);
    setError('');
    window.scrollTo({ top: 0 });
  }
  function start(next: 'guide' | 'practice', target = mission) {
    if (next === 'guide') { setPractice(freshJournal()); setPlayedDns(false); }
    setMission(target);
    setPanel('trace');
    setSelected(undefined);
    go(next);
  }
  function record(action: LabAction) {
    try {
      const updated = applyEntry(active, { ...action, at: new Date().toISOString() });
      (guide ? setPractice : setJournal)(updated);
      setError('');
      return true;
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '操作を記録できませんでした。');
      return false;
    }
  }
  function send() {
    if (!record({ type: 'test', mission })) return;
    setSelected(undefined);
    setPanel('trace');
  }

  let instruction: string;
  if (mission === 'dns') {
    instruction = !observed.baseline
      ? 'テストメールを送信し、配送経路でDNSの問い合わせを再生します。'
      : !playedDns
        ? '「DNSをアニメーションで再生」で、問い合わせと応答の向きを確認します。'
        : !observed.difference
        ? 'DNS管理で予備サーバのMXを編集し、優先度を 5 にします。保存後に再送してください。'
        : !observed.restored
          ? 'DNSゾーンを初期状態に戻し、同じ宛先へ再送して配送先を確かめます。'
          : '配送先が元に戻りました。今度は業務の目標だけを見て再現しましょう。';
  } else {
    instruction = !observed.plain
      ? '初期設定で送信します。パケット観察で本文「定期点検のテスト通知」が見える行の詳細を開いてください。'
      : !observed.mixed
        ? '接続設定で送信方式を SMTP + STARTTLS に変更し、ポート25と配送区間の平文はそのまま保存します。再送し、TLSで保護されたアプリケーションデータ行の詳細を開きます。'
        : '本文は暗号化された区間だけで読めなくなりました。自力で条件を選び、別の区間も比べましょう。';
  }

  if (view === 'auth') return <>
    {storageError && <p className="notice" role="alert">ブラウザに業務記録を保存できません。</p>}
    <Suspense fallback={<p role="status">認証業務を読み込んでいます。</p>}>
      <PhaseThree journal={journal} onChange={setJournal} onBack={() => go('review')} />
    </Suspense>
  </>;

  return <section className="phase-two">
    <nav aria-label="第2業務の流れ"><ol className="journey">
      {(['brief', 'guide', 'practice', 'review', 'exam'] as const).map((item, index) =>
        <li key={item} aria-current={item === view ? 'step' : undefined}>{['業務依頼', '操作ガイド', '自力実践', '振り返り', '過去問'][index]}</li>)}
    </ol></nav>
    {storageError && <p className="notice" role="alert">ブラウザに実務記録を保存できません。</p>}
    {error && view === 'exam' && <p className="notice" role="alert">{error}</p>}
    {view === 'brief' && <>
      <p className="eyebrow">移行準備 · 教材独自の業務依頼</p>
      <h1>次の依頼は、配送先と通信の安全性の確認です</h1>
      <article className="card briefing">
        <div className="mail-meta"><dl><dt>差出人</dt><dd>情報システム部 主任</dd><dt>宛先</dt><dd>メール運用担当（あなた）</dd></dl></div>
        <p>中継の確認に続き、Z社の新ドメイン宛のメールを試験しましょう。移行時にDNSの設定を誤ると、意図したサーバに届きません。平文で渡す区間があると、その区間ではメールの内容が見えます。</p>
        <p>切替前に、配送先を選ぶ仕組みと、通信のどこをTLSが保護するかを確認し、結果を報告してください。</p>
        <p className="muted">公式問題にあるのは新ドメインへの移行とUサービスの通信機能です。以下の構成・試験設定・依頼文は学習用に追加しました。</p>
      </article>
      <div className="story-grid phase-missions">
        <article className="card"><h2>{missionTitles.dns}</h2><p>設定変更の前後で配送を比較し、元の配送先に戻ることを確認します。</p>
          <button className="primary" onClick={() => start('guide', 'dns')}>配送先のガイドを始める</button></article>
        <article className="card"><h2>{missionTitles.tls}</h2><p>平文とTLSのパケットを観察し、保護された区間と平文の区間を区別します。</p>
          <button className="primary" onClick={() => start('guide', 'tls')}>暗号化のガイドを始める</button></article>
      </div>
      <div className="actions"><button className="secondary" onClick={onBack}>中継ミッションに戻る</button>
        {journal.entries.length > 0 && <button className="secondary" onClick={() => start('practice')}>自力実践を再開</button>}
        {journal.lab.auth.length > 0 && <button className="secondary" onClick={() => go('auth')}>認証業務を再開</button>}</div>
    </>}
    {(view === 'guide' || view === 'practice') && <>
      <div className="work-title"><div><p className="eyebrow">{guide ? '操作ガイド · 練習の結果は実務記録に含まれません' : '自力実践 · 記録はこのブラウザに保存'}</p>
        <h1>{missionTitles[mission]}</h1></div><button className="quiet" onClick={() => go('brief')}>業務依頼に戻る</button></div>
      <div className="objective" aria-live="polite"><div><h2>{guide ? '次の操作' : '現在の業務目標'}</h2>
        <p>{guide ? instruction : mission === 'dns'
          ? '通常時と変更時の配送先を比較し、初期条件に戻ったことを再送で確かめる。'
          : '平文の通信と、TLS区間と平文区間が混在する通信を送り、両方のメールデータの詳細を観察する。'}</p></div>
        <div className="actions">{guide
          ? <button className={currentDone ? 'primary' : 'secondary'} onClick={() => start('practice')}>{currentDone ? '自力実践へ進む' : 'ガイドをスキップ'}</button>
          : <button className="secondary" onClick={() => start('guide')}>操作ガイドを再表示</button>}</div>
      </div>
      {!guide && <p className="phase-progress" role="status">
        {done.restored ? '✓ 配送先の観察完了' : '○ 配送先の観察が未完了'}　{done.mixed ? '✓ 暗号化の観察完了' : '○ 暗号化の観察が未完了'}
      </p>}
      <section className="card phase-send"><div><h2>テストメール</h2><p>宛先 <strong>{recipient}</strong> · 架空の点検通知</p>
        {mission === 'tls' && <p className="muted">保存中の設定は {modeLabels[lab.settings.mode]} / ポート {lab.settings.port}。配送区間は {lab.settings.outbound === 'plain' ? '平文' : 'STARTTLS必須'}。</p>}</div>
        <button className="primary" onClick={send}>テストメールを送信</button></section>
      <nav className="phase-tabs" aria-label="仮想業務ツール">{panels.filter(tab => tab.id !== 'settings' || mission === 'tls').map(tab => (
        <button key={tab.id} className="secondary" aria-pressed={tab.id === panel} onClick={() => { setPanel(tab.id); setError(''); }}>{tab.label}</button>
      ))}</nav>
      {attempt && <label className="run-choice">表示する試験通信<select value={attempt.id} onChange={event => setSelected(Number(event.target.value))}>
        {[...runs].reverse().map(item => <option key={item.id} value={item.id}>#{item.id} · {outcomes[item.run.outcome]}{item.run.ip ? ` · ${item.run.ip}` : ''}</option>)}
      </select></label>}
      {error && <p className="notice phase-error" role="alert">{error}</p>}
      {panel === 'trace' && (attempt ? <PhaseTwoTrace key={attempt.id} run={attempt.run} onPlayback={() => setPlayedDns(true)} /> : <p className="card">テストメールを送信すると、ここで配送先と接続結果を確認できます。</p>)}
      {panel === 'dns' && <DnsPanel lab={lab}
        onSave={item => record({ type: 'save-record', record: item })}
        onDelete={id => record({ type: 'delete-record', id })}
        onRestore={() => record({ type: 'restore-zone' })} />}
      {panel === 'settings' && <TransportPanel settings={lab.settings} onSave={settings => record({ type: 'settings', settings })} />}
      {panel === 'capture' && <CapturePanel key={attempt?.id} run={attempt?.run} onObserve={packetIndex => attempt && record({ type: 'observe', id: attempt.id, packetIndex })} />}
      {panel === 'history' && <section className="card"><h2>操作履歴</h2>{lab.history.length
        ? <ol className="records">{[...lab.history].reverse().map((item, index) =>
          <li key={index}><time>{new Date(item.at).toLocaleTimeString('ja-JP')}</time>{item.description}</li>)}</ol>
        : <p>操作を行うとここに記録します。</p>}</section>}
      {!guide && <div className="actions">
        <button className="secondary" onClick={() => start('practice', mission === 'dns' ? 'tls' : 'dns')}>{mission === 'dns' ? '暗号化の業務へ' : '配送先の業務へ'}</button>
        <button className="primary" onClick={() => go('review')}>{done.restored && done.mixed ? '振り返りへ' : '途中の記録を振り返る'}</button>
        <button className="quiet" onClick={() => setReset(!reset)}>第2業務を初期化</button>
        {reset && <div className="notice" role="group" aria-label="第2業務の初期化確認">
          <p>{hasAuthWork ? 'DNS・TLS業務の接続設定、通信、振り返りメモと解答を初期化します。共有DNSゾーン、操作履歴と認証業務の記録は保持します。' : '第2業務の設定、通信、履歴、振り返りメモと解答が消去されます。'}</p>
          <button className="secondary" onClick={() => setReset(false)}>キャンセル</button>{' '}
          <button className="danger" onClick={() => {
            if (hasAuthWork) record({ type: 'transport-reset' });
            else setJournal(freshJournal());
            setNotes(''); setAnswer(''); setSubmitted(false);
            try { localStorage.removeItem(answerKey); } catch { /* This tab is still reset. */ }
            setReset(false); start('practice');
          }}>第2業務をリセットする</button>
        </div>}
      </div>}
    </>}
    {view === 'review' && <>
      <p className="eyebrow">実務体験の記録</p><h1>配送先と保護区間を振り返る</h1>
      <section className="card">
        <h2>自力実践の結果</h2>
        <p>配送先の比較と復元は {done.restored ? '観察済み' : '未完了'}。平文と保護区間の比較は {done.mixed ? '観察済み' : '未完了'}。</p>
        <div className="table-scroll"><table><thead><tr><th>試験</th><th>配送の結論</th><th>配送先</th><th>送信受付・配送の順</th><th>本文の観察</th></tr></thead>
          <tbody>{journal.lab.attempts.map(({ id, mission: task, run, observed }) => <tr key={id}>
            <td>#{id} {task === 'dns' ? '配送先' : '暗号化'}</td><td>{outcomes[run.outcome]}</td><td>{run.host ?? '未確定'}{run.ip ? ` · ${run.ip}` : ''}</td>
            <td>{run.hops.map(hop => ({ clear: '平文', secure: 'TLS', failed: '失敗' })[hop.status]).join(' → ')}</td>
            <td>{observed.length ? observed.map(kind => kind === 'clear' ? '平文' : 'TLS').join('・') : '未確認'}</td></tr>)}</tbody></table></div>
        {!journal.lab.attempts.length && <p>自力実践で送信すると結果が並びます。</p>}
        <details className="phase-help"><summary>操作履歴を確認</summary>
          <ol className="records">{journal.lab.history.map((item, index) => <li key={index}>{item.description}</li>)}</ol></details>
      </section>
      <section className="card phase-help"><h2>説明できること・まだ分からないこと</h2>
        <ul><li>MXの優先度を変えた前後で、どのホストを選びましたか。</li>
          <li>同じメールで、区間によって本文が読める場合と読めない場合があるのはなぜですか。</li>
          <li>TLSを利用した区間でも観測できる情報は何ですか。まだ説明できない点はどこですか。</li></ul>
        <label>振り返りメモ<textarea maxLength={2000} value={notes} onChange={event => setNotes(event.target.value)} rows={4} /></label>
      </section>
      <div className="actions"><button className="secondary" onClick={() => start('practice')}>自力実践に戻る</button>
        <button className="primary" onClick={() => go('exam')}>公式の設問2に挑戦</button>
        <button className="secondary" onClick={() => go('auth')}>主任からの認証業務依頼を読む</button></div>
    </>}
    {view === 'exam' && <>
      <p className="eyebrow">令和6年度秋期 午後 問2</p><h1>公式問題の設問2を自力で解く</h1>
      <section className="card"><p>公式冊子の15ページの表5と20ページの設問2を読んで、答えを記録してください。</p>
        <div className="actions"><a className="secondary" href={scenario.sources[1].url} target="_blank" rel="noreferrer">IPA公式問題冊子を開く</a></div>
        <form className="phase-form" onSubmit={event => {
          event.preventDefault();
          if (!answer.trim()) { setError('先に自分の答えを記入してください。'); return; }
          try { localStorage.setItem(answerKey, answer.trim()); }
          catch { setError('ブラウザへの保存に失敗しました。この画面では解答例を確認できます。'); }
          setSubmitted(true);
        }}>
          <label>自分の解答<input maxLength={80} value={answer} required onChange={event => { setAnswer(event.target.value); setSubmitted(false); setError(''); }} /></label>
          <div className="actions"><button className="primary">自分の解答を記録する</button></div>
        </form>
        <p className="muted">答えはこのブラウザに保存します。自動採点はありません。</p>
        {submitted && <div className="actions"><a className="secondary" href={scenario.sources[2].url} target="_blank" rel="noreferrer">IPA公式解答例を開く</a></div>}
      </section>
      <div className="actions"><button className="secondary" onClick={() => go('review')}>振り返りに戻る</button>
        <button className="secondary" onClick={() => go('auth')}>主任からの認証業務依頼を読む</button></div>
    </>}
  </section>;
}
