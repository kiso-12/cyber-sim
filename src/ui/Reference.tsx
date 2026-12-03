import scenario from '../scenarios/domain-change.json';
import questionMap from '../scenarios/question-map.json';

export function Reference({ kind }: { kind: 'map' | 'sources' }) {
  return kind === 'map' ? (
    <section className="document-panel">
      <p className="eyebrow">学習範囲</p>
      <h2>全設問との対応</h2>
      <p>公式の出題趣旨を踏まえ、各設問を考えるための操作と観察を整理しました。</p>
      <p className="coverage-summary">設問1の中継制御、設問2の通信区間の暗号化、設問3の送信者認証を体験できます。設問4(3)・5は認証の前提部分までです。</p>
      {questionMap.map(question => (
        <details className="question-row" key={question.id}>
          <summary><b>設問 {question.id}</b> {question.intent} <em>{question.status}</em></summary>
          <dl>
            {[
              ['出題意図', question.intent], ['前提知識', question.knowledge],
              ['思考過程', question.thinking], ['実務操作', question.operation],
              ['観察できる現象', question.observation], ['期待する理解', question.understanding],
              ['実装方法', question.implementation], ['参照箇所', question.reference],
            ].map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
          </dl>
        </details>
      ))}
    </section>
  ) : (
    <section className="document-panel sources">
      <p className="eyebrow">教材について</p><h2>出典・改変・実装範囲</h2>
      <h3>公式資料</h3>
      <p>出典：独立行政法人情報処理推進機構（IPA）。問題冊子の図1・表1・表2を基に、移行前のネットワークと中継制御を再構成しました。原典の図表・本文は転載していません。</p>
      {scenario.sources.map(s=><p key={s.url}><a href={s.url} target="_blank" rel="noreferrer">{s.label}（公式資料）</a></p>)}
      <h3>本教材で追加・改変したもの</h3>
      <p>機器の位置、PCの表示、社外メールサーバ、架空のアドレス、ログ文面、担当者の配役、業務依頼、操作ガイド、ミッション、設定変更の選択肢と進捗判定は独自の学習用設定です。図1で省略されたPC、外部のメール終端を明示し、配線を概念図として再配置しました。</p>
      <h3>動作する範囲</h3>
      <p>移行前の単一自社ドメイン宛の格納、接続元3区分によるSMTP中継判断、仮想配送、ログ、状態保存。宛先のドメインは大文字・小文字を区別せず完全一致で判定します。送信元の詐称は検出しません。</p>
      <h3>未実装・簡略化</h3>
      <p>移行前の中継ミッションにはDNSやTLSの判定を適用しません。移行準備の第2業務で仮想DNSとTLSの区間を扱います。送信者認証業務ではTXTを使ったSPF・DKIM・DMARCの限定モデルを扱います。POP3、Web移行、U・T・Yサービス、FWのACL・NAT、認証、メール本文・添付・再送・配送障害は未実装です。DNS・Wサービスの機器は役割を確認する表示のみです。</p>
      <p>全メールボックスと外部宛先は到達可能と仮定し、配送は同期的に計算します。アニメーションは最新または選択した通信全体の経路を示し、パケット単位の時系列再現ではありません。表示された設定は現在値、過去のログは送信時点の設定による結果です。</p>
      <h3>第2業務の教材資料</h3>
      <p>公式問題の表5を基にした独自教材です。仮想の接続先・DNSレコード・観測イベントを追加しています。</p>
      <p><a href="https://www.ipa.go.jp/shiken/faq.html" target="_blank" rel="noreferrer">IPA 利用・試験に関するFAQ</a></p>
      <h3>保存・リセット</h3>
      <p>このブラウザのlocalStorageに操作記録を保存します。ユーザー情報やDBは使いません。初期状態へのリセットは設定・履歴・通信・進捗を消去します。</p>
      <h3>公式資料への戻り方</h3>
      <p>設問1の体験後は公式問題を自力で解いてください。第2業務の後は設問2、送信者認証の後は設問3を自力で解いてください。IPAによる作成・監修ではありません。</p>
    </section>
  );
}
