import { useEffect, useReducer, useRef, useState } from 'react';
import type { Dispatch, FormEvent } from 'react';
import scenario from '../scenarios/domain-change.json';
import {
  initialState, reducer, domain, progress, isSafe, originLabels, scopeLabels,
  type Action, type Draft, type Origin, type Scope, type State, type Transaction,
} from '../simulation/engine';
import { DeviceIcon, Network } from './Network';

const now = () => new Date().toISOString();
const clock = (iso: string) => new Date(iso).toLocaleTimeString('ja-JP', { hour12: false });
const presets: { label: string; draft: Draft }[] = [
  { label: '従業員PC → 社外', draft: { origin: 'pc', from: 'staff@a-sha.co.jp', to: 'partner@customer.example' } },
  { label: '業務サーバ → 社外', draft: { origin: 'business', from: 'system@a-sha.co.jp', to: 'partner@customer.example' } },
  { label: '社外 → 自社', draft: { origin: 'internet', from: 'partner@customer.example', to: 'staff@a-sha.co.jp' } },
  { label: '社外 → 社外', draft: { origin: 'internet', from: 'visitor@outside.example', to: 'partner@customer.example' } },
];
const lessons = [
  ['正常なメールを送る', '「仮想送信」を押して、従業員PCから取引先へ送ります。'],
  ['メールサーバを選ぶ', '取引先まで届きました。構成図の「メールサーバ」を選び、途中で配送の判断をした機器を確認します。'],
  ['PCの配送範囲を変える', '練習として、右の「PC-LANの中継条件」を「自社ドメインのみ」に変更します。'],
  ['同じメールをもう一度送る', '設定を変えたので、前と同じ入力で「仮想送信」を押し、結果を比較します。'],
  ['練習で変更した設定を戻す', '宛先は同じでも、設定が変わるとメールサーバで配送が止まります。PC-LANの中継条件を「全ドメイン」に戻します。'],
  ['実務体験へ進む', '設定を元に戻しました。今度は自分で接続元・宛先・設定を選び、業務依頼の観察を進めます。'],
];
const checkpointLabels = [
  '業務サーバから社外へ、許可範囲を変えて届くか確認',
  '同じメールを、制限を戻して再送し結果を比較',
  '従業員PCから社外へ送信',
  '社外から自社宛の受信を確認',
  '社外から社外への中継が拒否されるか確認',
];

type WorkspaceProps = {
  onFinish: () => void;
  onBrief: () => void;
} & (
  { training: true; state?: never; dispatch?: never; onGuide?: never } |
  { training?: false; state: State; dispatch: Dispatch<Action>; onGuide: () => void }
);

export function Workspace(props: WorkspaceProps) {
  const { training, onFinish, onBrief, onGuide } = props;
  const [practice, practiceDispatch] = useReducer(reducer, undefined, initialState);
  const state = training ? practice : props.state;
  const dispatch = training ? practiceDispatch : props.dispatch;
  const [step, setStep] = useState(0);
  const [selected, setSelected] = useState(training ? '' : 'mail');
  const [showSettings, setShowSettings] = useState(false);
  const [draft, setDraft] = useState<Draft>(presets[0].draft);
  const [txId, setTxId] = useState<number>();
  const [error, setError] = useState('');
  const [resetPrompt, setResetPrompt] = useState(false);
  const [graphKey, setGraphKey] = useState(0);
  const tx = state.transactions.find(t => t.id === txId) ?? state.transactions.at(-1);
  const checked = progress(state);
  const count = Object.values(checked).filter(Boolean).length;
  const complete = count === scenario.checkpoints.length && isSafe(state.rules);
  const device = scenario.devices.find(d => d.id === selected);
  const canSend = !training || step === 0 || step === 3;
  const sendButton = useRef<HTMLButtonElement>(null);
  const graphButton = useRef<HTMLButtonElement>(null);
  const condition = useRef<HTMLSelectElement>(null);
  const doneButton = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!training || step === 0) return;
    const next = step === 1 ? graphButton : step === 3 ? sendButton : step === 5 ? doneButton : condition;
    next.current?.focus({ preventScroll: true });
    next.current?.scrollIntoView({ block: 'nearest' });
  }, [step, training]);

  function selectDevice(id: string) {
    if (training && (step !== 1 || id !== 'mail')) return;
    setSelected(id);
    setShowSettings(Boolean(training));
    if (training) setStep(2);
  }

  function configure(origin: Origin, scope: Scope) {
    dispatch({ type: 'configure', origin, scope, at: now() });
    if (training) setStep(step === 2 ? 3 : 5);
  }

  function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canSend) return;
    if (!domain(draft.from) || !domain(draft.to)) {
      setError('送信元と宛先を user@example.net の形式で入力してください。');
      return;
    }
    dispatch({ type: 'send', draft, at: now() });
    setTxId(state.nextId);
    setError('');
    if (training) setStep(step + 1);
  }

  function reset() {
    dispatch({ type: 'reset' });
    setSelected('mail');
    setShowSettings(false);
    setDraft(presets[0].draft);
    setTxId(undefined);
    setError('');
    setResetPrompt(false);
    setGraphKey(graphKey + 1);
  }

  return (
    <section className="workspace">
      <div className="work-title">
        <div><p className="eyebrow">{training ? '練習用の環境' : 'A社 情報システム部 · 自由操作'}</p>
          <h1>{training ? '操作ガイド' : scenario.mission}</h1></div>
        <div className="actions">
          <button className="quiet" onClick={onBrief}>業務依頼を読む</button>
          {training
            ? <button className="secondary" onClick={onFinish}>ガイドをスキップ</button>
            : <button className="secondary" onClick={onGuide}>操作ガイドを再表示</button>}
        </div>
      </div>
      <section className="objective" aria-label="現在の作業目標" aria-live="polite">
        <div>
          <p className="eyebrow">{training ? `現在の作業 · ${step + 1} / ${lessons.length}` : `現在の業務目標 · 観察 ${count} / 5`}</p>
          <h2>{training ? lessons[step][0] : complete ? '必要な観察がそろいました' : '許可・拒否されるメールを比較する'}</h2>
          <p>{training ? lessons[step][1] : '接続元・宛先・中継条件の違いを調べ、変更した設定を初期条件に戻します。'}</p>
        </div>
        {training && step === 5 && <button ref={doneButton} className="primary work-target" onClick={onFinish}>実務体験を始める</button>}
        {!training && <button className="primary" onClick={onFinish}>{complete ? '振り返りへ進む' : '途中の観察を振り返る'}</button>}
      </section>
      {!training && <details className="card observation">
        <summary>業務ミッションの観察項目</summary>
        <ul className="checklist">{scenario.checkpoints.map((point, i) => (
          <li key={point.id}><span className={checked[point.id] ? 'status success' : 'status neutral'}>{checked[point.id] ? '観察済み' : '未観察'}</span>{checkpointLabels[i]}</li>
        ))}<li><span className={isSafe(state.rules) ? 'status success' : 'status neutral'}>{isSafe(state.rules) ? '一致' : '変更中'}</span>終了時の設定が初期条件に一致</li></ul>
        <details><summary>観察のヒント</summary><p>設定変更の前後で接続元・送信元・宛先を固定し、通信ログの適用ルールと受信イベントを比べましょう。</p></details>
      </details>}
      <div className="work-columns">
        <div className="work-main">
          <form className="card composer" onSubmit={send}>
            <h2>仮想メールを送る</h2>
            {training
              ? <p>従業員PCから取引先へ <strong>{draft.to}</strong></p>
              : <>
                <div className="presets" aria-label="通信例">{presets.map(p => <button type="button" key={p.label}
                  className="secondary" onClick={() => { setDraft(p.draft); setError(''); }}>{p.label}</button>)}</div>
                <div className="form-grid">
                  <label>接続元<select value={draft.origin} onChange={e => setDraft({ ...draft, origin: e.target.value as Origin })}>
                    {Object.entries(originLabels).map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select></label>
                  <label>送信元メールアドレス<input value={draft.from} maxLength={254} onChange={e => setDraft({ ...draft, from: e.target.value })} /></label>
                  <label>宛先メールアドレス<input value={draft.to} maxLength={254} onChange={e => setDraft({ ...draft, to: e.target.value })} /></label>
                </div>
              </>}
            <div className="actions"><button ref={sendButton} className={training && canSend ? 'primary work-target' : 'primary'} disabled={!canSend} type="submit">仮想送信</button>
              <span className="muted">実際のメールは送信されません</span></div>
            {error && <p role="alert" className="error">{error}</p>}
            {!training && <details><summary>操作のヒント</summary><p>通信例を押すと入力欄が埋まります。接続元は通信を始める場所です。送信元アドレスを書き換えても変わりません。</p></details>}
          </form>
          {tx && <Result tx={tx} />}
          <section className="card graph-card">
            <div className="panel-heading"><h2>ネットワーク構成図</h2>
              {training && step === 1 && <button ref={graphButton} className="secondary" onClick={() => selectDevice('mail')}>メールサーバを選ぶ</button>}
            </div>
            <div className="network-canvas"><Network key={`${graphKey}-${training && step >= 2}`} selected={selected} onSelect={selectDevice} tx={tx} training={training} highlight={training && step === 1 ? 'mail' : undefined} /></div>
            <div className="graph-legend">
              <span className="legend-allowed">許可された経路</span><span className="legend-refused">拒否までの経路</span>
              <span>矢印は通信の方向</span>
            </div>
            <p className="muted graph-tip">＋／−で拡大・縮小、空白部分のドラッグで移動できます。</p>
          </section>
        </div>
        {(!training || step >= 2) && <aside className="card inspector">
          <p className="eyebrow">機器の詳細</p>
          {device && <>
            <h2><DeviceIcon kind={device.kind} />{device.label}</h2>
            {!training && <><p className="muted">{device.zone}</p><p>{device.description}</p></>}
          </>}
          {selected !== 'mail' && !training && <button className="secondary" onClick={() => selectDevice('mail')}>メールサーバの詳細を開く</button>}
          {selected === 'mail' && <>
            {!training && <button className="secondary" aria-expanded={showSettings} onClick={() => setShowSettings(!showSettings)}>{showSettings ? '中継設定を閉じる' : '中継設定を開く'}</button>}
            {showSettings && <div className="rules">
              <h3>メールの中継条件</h3>
              {!training && <p className="muted">接続元と宛先ドメインを上から照合し、最初に一致した条件で判定します。</p>}
              {(training ? ['pc'] : ['internet', 'pc', 'business']).map((id) => {
                const origin = id as Origin;
                const active = training && (step === 2 || step === 4);
                const scopes: Scope[] = training ? ['all', 'company'] : ['company', 'all', 'none'];
                return <label key={id} className={active ? 'rule work-target' : 'rule'}>
                  {originLabels[origin]}の中継条件
                  <select ref={training ? condition : undefined} value={state.rules[origin]} disabled={training && !active}
                    onChange={e => configure(origin, e.target.value as Scope)}>
                    {scopes.map(scope => <option key={scope} value={scope}>{scopeLabels[scope]}</option>)}
                  </select>
                </label>;
              })}
              {!training && <>
                <p className="muted">どの許可条件にも一致しなければ拒否。自社ドメインは {scenario.domain} です。</p>
                <p className={isSafe(state.rules) ? 'status success' : 'status neutral'}>{isSafe(state.rules) ? '表2に対応する初期設定' : '初期条件から変更中'}</p>
              </>}
            </div>}
          </>}
          {training && <p className="muted">この練習の通信と設定は、実務体験の進捗には含まれません。</p>}
        </aside>}
      </div>
      <Logs key={graphKey} state={state} tx={tx} onSelect={setTxId} />
      {!training && <div className="actions end-actions">
        {resetPrompt ? <div className="card reset-prompt">
          <p><strong>初期状態に戻しますか？</strong> 設定・通信・操作履歴・観察記録が消去されます。</p>
          <div className="actions"><button className="secondary" onClick={() => setResetPrompt(false)}>キャンセル</button>
            <button className="danger" onClick={reset}>リセットする</button></div>
        </div> : <button className="quiet" onClick={() => setResetPrompt(true)}>初期状態に戻す</button>}
      </div>}
    </section>
  );
}

function resultLabel(tx: Transaction) {
  return tx.accepted ? (tx.local ? '受信・格納完了' : '中継・受信完了') : '中継拒否';
}

function Result({ tx }: { tx: Transaction }) {
  return <section className="card result" aria-live="polite" aria-label="通信結果">
    <div className="result-heading"><h2>通信結果 <small>#{tx.id}</small></h2><strong className={tx.accepted ? 'status success' : 'status refused'}>{resultLabel(tx)}</strong></div>
    <p>{tx.accepted
      ? tx.local ? 'メールサーバが受け取り、自社メールボックスに格納しました。' : 'メールサーバを経由し、社外のメールサーバが受け取りました。'
      : 'メールサーバが中継を拒否したため、宛先に届きませんでした。'}</p>
    <ol className="result-path" aria-label="通信の順序">
      {tx.route.map((id, i) => <li key={i}>{scenario.devices.find(d => d.id === id)?.label}</li>)}
      {tx.accepted && tx.local && <li>自社メールボックス</li>}
    </ol>
  </section>;
}

function Logs({ state, tx, onSelect }: {
  state: State; tx?: Transaction; onSelect: (id: number) => void;
}) {
  const [view, setView] = useState<'events' | 'history'>('events');
  return <details className="card logs">
    <summary>通信ログ・操作履歴 <span className="muted">通信 {state.transactions.length} 件</span></summary>
    <div className="log-toolbar">
      <div className="actions"><button className="secondary" aria-pressed={view === 'events'} onClick={() => setView('events')}>通信イベント</button>
        <button className="secondary" aria-pressed={view === 'history'} onClick={() => setView('history')}>操作履歴</button></div>
      {view === 'events' && tx && <label>表示する通信<select value={tx.id} onChange={e => onSelect(Number(e.target.value))}>
        {[...state.transactions].reverse().map(t => <option key={t.id} value={t.id}>#{t.id} {originLabels[t.origin]} / {resultLabel(t)}</option>)}
      </select></label>}
    </div>
    {view === 'events' ? tx ? <>
      <p><strong>#{tx.id} {resultLabel(tx)}</strong>　{tx.from} → {tx.to}</p>
      <p className="muted">送信時設定：{originLabels[tx.origin]} / {scopeLabels[tx.rules[tx.origin]]}</p>
      <ol className="records">{tx.events.map((event, i) => <li key={i}>
        <small>{clock(tx.at)} #{tx.id}.{i + 1}</small>
        <div><strong>{event.phase} · {event.device}</strong><p>{event.message}</p></div></li>)}</ol>
    </> : <p>通信待機中。仮想送信すると結果を確認できます。</p> : state.history.length > 0 ?
      <ol className="records">{[...state.history].reverse().map(h => <li key={h.id}><small>{clock(h.at)} #{h.id}</small>
        <div>{h.kind === 'config' ? '設定変更' : '仮想送信'}　{h.text}
          {h.transactionId !== undefined && <button className="quiet" onClick={() => { onSelect(h.transactionId!); setView('events'); }}>通信ログ</button>}</div>
      </li>)}</ol> : <p>設定変更と送信操作がここに記録されます。</p>}
  </details>;
}
