import { useEffect, useReducer, useRef, useState } from 'react';
import scenario from '../scenarios/domain-change.json';
import { initialState, reducer, progress, isSafe } from '../simulation/engine';
import { restore, serialize, STORAGE_KEY } from '../simulation/storage';
import { DeviceIcon } from './Network';
import { Workspace } from './Workspace';
import { Reference } from './Reference';
import { PhaseTwo } from './PhaseTwo';

const stages = ['ホーム', 'ミッション選択', '企業の背景', '業務依頼', '操作ガイド', '実務体験', '振り返り', '過去問へ'];
const problem = scenario.sources[1].url;

export default function App() {
  const [state, dispatch] = useReducer(reducer, undefined, () => {
    try { return restore(localStorage.getItem(STORAGE_KEY)); }
    catch { return initialState(); }
  });
  const [stage, setStage] = useState(0);
  const [reference, setReference] = useState<'map' | 'sources'>();
  const [storageError, setStorageError] = useState(false);
  const main = useRef<HTMLElement>(null);
  const count = Object.values(progress(state)).filter(Boolean).length;
  const relayComplete = count === scenario.checkpoints.length && isSafe(state.rules);

  useEffect(() => {
    try { localStorage.setItem(STORAGE_KEY, serialize(state)); setStorageError(false); }
    catch { setStorageError(true); }
  }, [state]);

  function focusMain() {
    requestAnimationFrame(() => {
      window.scrollTo(0, 0);
      main.current?.focus({ preventScroll: true });
    });
  }

  function go(next: number) {
    setReference(undefined);
    setStage(next);
    focusMain();
  }

  function openReference(kind: 'map' | 'sources') {
    setReference(kind);
    focusMain();
  }

  return (
    <>
      <header className="site-header">
        <div className="header-inner">
          <button className="brand" aria-label="CyberSim ホーム" onClick={() => go(0)}>
            <span className="brand-icon"><DeviceIcon kind="gateway" /></span>CyberSim
          </button>
          <span>情報処理安全確保支援士の実務体験</span>
        </div>
      </header>
      <main className={stage === 4 || stage === 5 || stage === 8 ? 'layout wide' : 'layout'} ref={main} tabIndex={-1}>
        {stage > 0 && stage < 8 && <nav aria-label="学習の流れ"><ol className="journey">
          {stages.slice(1).map((name, i) => (
            <li key={name} aria-current={stage === i + 1 ? 'step' : undefined} className={stage > i + 1 ? 'past' : ''}>{name}</li>
          ))}
        </ol></nav>}
        {storageError && <p role="alert" className="notice">ブラウザに保存できません。再読み込みすると操作記録が失われます。</p>}
        {reference && <>
          <button className="quiet" onClick={() => { setReference(undefined); focusMain(); }}>学習画面に戻る</button>
          <Reference kind={reference} />
        </>}
        <div hidden={Boolean(reference)}>
          {stage === 0 && <section className="intro">
            <div className="hero">
              <p className="eyebrow">実務未経験者向け</p>
              <h1>メールの流れを見て、<br />過去問を解く準備をする。</h1>
              <p>架空の会社の情報システム担当として、メールが届くときと、途中で止まるときの違いを調べます。操作で確かめたことを、情報処理安全確保支援士の過去問に持ち帰りましょう。</p>
              <div className="actions">
                <button className="primary" onClick={() => go(1)}>ミッションを選ぶ</button>
                {relayComplete && <button className="secondary" onClick={() => go(8)}>次の業務依頼を読む</button>}
                {state.history.length > 0 && <button className="secondary" onClick={() => go(5)}>保存した実務体験を再開</button>}
              </div>
            </div>
            <div className="hero-side">
              <h2>メールはどこを通る？</h2>
              <div className="mini-flow">
                <DiagramItem kind="client" label="従業員PC" />
                <span aria-hidden="true">→</span>
                <DiagramItem kind="mail" label="メールサーバ" />
                <span aria-hidden="true">→</span>
                <DiagramItem kind="cloud" label="取引先" />
              </div>
              <p>送信から受信までを仮想環境でたどります。実際にメールは送信されません。</p>
            </div>
          </section>}
          {stage === 1 && <section>
            <h1>ミッションを選ぶ</h1>
            <article className="card mission-card">
              <span className="feature-icon"><DeviceIcon kind="mail" /></span>
              <div>
                <p className="eyebrow">令和6年度 秋期 午後 問2「ドメイン名変更」</p>
                <h2>{scenario.mission}</h2>
                <p>A社のメールサーバで、社内・社外の通信を比較します。</p>
                <p className="muted">学習範囲は設問1の前提知識です。</p>
              </div>
              <button className="primary" onClick={() => go(2)}>企業の背景を見る</button>
            </article>
          </section>}
          {stage === 2 && <section>
            <p className="eyebrow">IPA公式問題に基づく背景</p>
            <h1>A社で何が起きているか</h1>
            <div className="story-grid">
              <article className="card"><h2>工作機械メーカー</h2><p>A社の従業員は約1,000人。取引先との見積書や注文書のやり取りにメールを使います。</p></article>
              <article className="card"><h2>顧客からの報告</h2><p>A社のドメイン名をかたるメールが顧客に届いています。情報システム部は、詐欺などの被害を防ぐ対策を検討しています。</p></article>
              <article className="card"><h2>社名変更を機に移行</h2><p>3か月後のZ社への社名変更に合わせ、新しいドメインへ移行し、送信者のなりすまし対策を導入する計画です。</p><p className="domain-change">{scenario.domain} <span>→</span> {scenario.newDomain}</p></article>
            </div>
            <article className="card system-card">
              <h2>いまのメール環境</h2>
              <div className="mini-flow">
                <DiagramItem kind="client" label="従業員PC・業務サーバ" />
                <span aria-hidden="true">↔</span>
                <DiagramItem kind="mail" label="A社メールサーバ" />
                <span aria-hidden="true">↔</span>
                <DiagramItem kind="cloud" label="インターネット" />
              </div>
              <p>社内PCと業務サーバはA社のメールサーバを利用します。A社のWebサイトとドメイン管理には外部サービスも利用しています。</p>
              <p className="muted">図は公式問題の図1をメールの流れに絞って再構成。出典はIPA 令和6年度秋期 午後問2（冊子12〜13ページ）。</p>
            </article>
            <PageActions onBack={() => go(1)} label="業務依頼を読む" onNext={() => go(3)} />
          </section>}
          {stage === 3 && <section>
            <p className="eyebrow">教材独自の業務依頼</p>
            <h1>移行前のメール中継を確認してください</h1>
            <article className="card briefing">
              <div className="mail-meta"><DeviceIcon kind="mail" /><dl><dt>差出人</dt><dd>情報システム部 主任</dd><dt>宛先</dt><dd>情報システム部 メール運用担当（あなた）</dd></dl></div>
              <p>移行後も取引先とのやり取りを続けられるよう、現行サーバでどんなメールが届くか、調べておいてください。外部から届いたメールを無条件に社外へ転送すると、第三者の配送に使われてしまいます。</p>
              <h2>調べてほしいこと</h2>
              <ul>
                <li>従業員PCから取引先に送れるか、社外から自社宛に届くか。</li>
                <li>社外から社外への中継が止まるか。</li>
                <li>業務サーバから社外への同じ通信で、設定変更の前後に何が変わるか。</li>
              </ul>
              <p><strong>完了の目安</strong>　5つの観察を記録し、実験で変えた設定を初期条件へ戻す。</p>
              <p className="muted">担当者としての配役、依頼文、実験手順は学習用です。中継制御は、差出人のなりすましを判定する仕組みとは別です。</p>
            </article>
            <PageActions onBack={() => go(2)} label="操作ガイドを始める" onNext={() => go(4)} />
          </section>}
          {stage === 4 && <Workspace key="tutorial" training onFinish={() => go(5)} onBrief={() => go(3)} />}
          {stage === 5 && <Workspace key="mission" state={state} dispatch={dispatch} onGuide={() => go(4)} onFinish={() => go(6)} onBrief={() => go(3)} />}
          {stage === 6 && <section>
            <p className="eyebrow">観察したことを自分の言葉にする</p>
            <h1>メールが届く条件を振り返る</h1>
            <p className="lead">観察済み {count} / {scenario.checkpoints.length} 件。{isSafe(state.rules) ? '現在の設定は初期条件と一致しています。' : '現在の設定は初期条件から変更されています。'}</p>
            <div className="card reflection">
              <ol>
                <li><strong>経路を説明する</strong><p>送信したメールはどこを通り、許可・拒否はどの機器で決まりましたか。</p></li>
                <li><strong>設定との関係を説明する</strong><p>同じ送信元・宛先でも、結果が変わったのはなぜですか。通信ログのどこを根拠にできますか。</p></li>
                <li><strong>受信と中継を区別する</strong><p>社外から自社宛に届くメールと、社外から社外へ渡すメールでは、サーバの役割がどう違いますか。</p></li>
              </ol>
              <details><summary>学んだ用語を確認</summary><p>接続元は通信を始めるネットワーク上の位置です。宛先ドメインは宛先アドレスの @ より後ろです。中継は、受け取ったメールを別のサーバへ渡すことです。</p></details>
            </div>
            <PageActions onBack={() => go(5)} backLabel="実務体験に戻る" label="過去問へ進む" onNext={() => go(7)} />
            {relayComplete && <div className="actions"><button className="primary" onClick={() => go(8)}>主任からの次の業務依頼を読む</button></div>}
          </section>}
          {stage === 7 && <section>
            <p className="eyebrow">令和6年度 秋期 午後 問2</p>
            <h1>公式問題を自力で解く</h1>
            <article className="card">
              <h2>ドメイン名変更 · 設問1</h2>
              <p>公式問題冊子の12ページから設定を読み、20ページの設問1を解いてみましょう。まずはヒントと解答例を閉じ、操作中に見た通信の違いを思い出してください。</p>
              <p className="notice">アプリ内の過去問演習・採点は未実装です。設問2は次の業務で扱います。設問3は送信者認証の業務で扱います。設問4・5の専用業務は未実装です。</p>
              <div className="actions"><a className="primary" href={problem} target="_blank" rel="noreferrer">IPA公式問題冊子を開く</a>
                <button className="secondary" onClick={() => openReference('map')}>全設問との対応を見る</button></div>
            </article>
            <PageActions onBack={() => go(6)} backLabel="振り返りに戻る" />
            {relayComplete && <div className="actions"><button className="primary" onClick={() => go(8)}>主任からの次の業務依頼を読む</button></div>}
          </section>}
          {stage === 8 && <PhaseTwo onBack={() => go(6)} />}
        </div>
        <footer className="footer">
          <span>CyberSim · ブラウザ内の仮想環境</span>
          <div><button className="quiet" onClick={() => openReference('map')}>設問との対応</button><button className="quiet" onClick={() => openReference('sources')}>出典・仕様</button></div>
        </footer>
      </main>
    </>
  );
}

function DiagramItem({ kind, label }: { kind: string; label: string }) {
  return <div className="diagram-item"><DeviceIcon kind={kind} /><span>{label}</span></div>;
}

function PageActions({ onBack, backLabel = '戻る', label, onNext }: {
  onBack: () => void; backLabel?: string; label?: string; onNext?: () => void;
}) {
  return <div className="actions page-actions"><button className="secondary" onClick={onBack}>{backLabel}</button>
    {onNext && <button className="primary" onClick={onNext}>{label}</button>}</div>;
}
