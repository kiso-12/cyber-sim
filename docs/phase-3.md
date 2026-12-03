# CyberSim Phase 3

中継、DNS、TLSの学習に続き、Z社への移行試行を担当する。Uサービスで送信し、SサービスのDNSに認証レコードを公開するのは公式の計画に基づく。業務依頼文、試験メール、予備の通知経路、仮想IPと鍵、時間を待たずに切り替える手順は教材独自。IPA 令和6年度 秋期 情報処理安全確保支援士試験 午後 問2の冊子14〜16・20ページ（表3、図3、表6、図4、設問3）を参照した。問題・図表・解答群は転載せず、公式冊子・解答例へリンクする。画面は自作。[公式資料](https://www.ipa.go.jp/shiken/mondai-kaiotu/2024r06.html)・[IPAの過去問題使用条件](https://www.ipa.go.jp/shiken/faq.html)

## 操作

1. DNS・TLS業務の振り返りから「主任からの認証業務依頼を読む」へ進む。各業務はガイドから始められる。ガイドは `practice.z-sha.co.jp` と教材用セレクタ `labkey` を使う。自力実践は共有DNSのZ社ドメインを使い、ガイドの結果を完了には数えない。
2. **SPF**では、共有DNSのTXTに通常の業務メールのIPを許可するレコードを用意する。Uサービスと別経路の試験メールで、受信側が見た送信元IP、MAIL FROMのドメイン、表示上のFromを区別する。「判定根拠を確認」で参照名と最初に一致した項目を比べる。
3. **DKIM**では、メールサービス管理で署名設定を行う。試験送信からDKIM-Signatureのs・dと取得先を読み、公開鍵をTXTに登録する。未変更のメール、件名変更、本文変更を比較する。対象外のX-Note、セレクタや鍵ペアの変更も試せる。
4. **DMARC**では、TXTに方針と集計先を登録する。監視で社内通知の失敗を確認して集計を開く。正規の社内通知の認証設定を修正し、監視のまま再送して回復を確認してから、未認証の試験メールを隔離する。拒否段階では社内通知が到達し、未認証メールが拒否されることを確認する。受信トレイ・隔離・拒否の表示を切り替えて比較できる。
5. 振り返り後、公式冊子の解答群から設問3(1)(2)の記号を記録する。入力後に公式解答例との比較と公式資料へのリンクを表示。相違した場合はDKIMまたはDMARCの体験に戻れる。実務の完了と解答記録は別で、一致の表示はIPAの公式採点から独立している。

## 判定の根拠と範囲

| 機能 | 実装範囲 |
| --- | --- |
| SPF | 受信接続のIPv4とMAIL FROMのドメインでTXTを参照。ip4（CIDRを含む）とallを記載順で評価する。+ はpass、- はfail、~ はsoftfail、? はneutral。レコードがなければnone。重複・不正・対応外構文はpermerrorとして表示。これは対応外構文に対する教材の扱い。HELO、空のMAIL FROM、include・a・mx・ip6、DNS一時障害は対象外。件名や本文、ヘッダーFromは直接評価しない。[RFC 7208](https://www.rfc-editor.org/rfc/rfc7208.html) |
| DKIM | sとdから参照名を作り、TXTのpを教材の鍵ペアと照合。From、設定に応じたSubject、本文を変更前と比較する。v・a・d・s・h・bh・bを表示。aは実用タグの例として表示し、bh・bは模擬トークン。暗号処理、正規化、鍵長・RSA/Ed25519検証、複数署名は対象外。[RFC 6376](https://www.rfc-editor.org/rfc/rfc6376.html)・[RFC 8301](https://www.rfc-editor.org/rfc/rfc8301.html) |
| DMARC | FromとのSPF整合・DKIM整合を別々に計算し、同じ経路で認証passと整合が成立すればpass。p=noneでも認証し、fail時の受信処理は受信トレイ。仮想受信側が公開方針に従う場合の隔離・拒否を再現。aspf/adkimはsとrを実装。relaxedの組織は明示した仮想ドメイン表を使う。直接一致の方針を先に探し、なければ表で指定した親組織だけを照会。sp・np・psd・pctなどは対象外で、対応外タグがある方針は適用せず理由を表示。 |
| 集計 | 同一組織の単一mailtoのruaを使い、受信結果をIP・From・方針・認証・配送処理ごとにブラウザ内で即時集計する。XML、送達、期間集計、外部宛許可確認は対象外。[RFC 9990](https://www.rfc-editor.org/rfc/rfc9990.html) |

試験時のDMARCはRFC 7489に基づき、組織ドメインを公開サフィックスリストで求める想定。現行RFC 9989はDNS Tree Walkに変更し、集計レポートをRFC 9990に分けている。教材は明示的な組織ドメイン表で両者のアライメントの考え方を再現し、完全な探索や両版の互換性は対象外。[RFC 7489](https://www.rfc-editor.org/rfc/rfc7489.html)・[RFC 9989](https://www.rfc-editor.org/rfc/rfc9989.html)

既存のA・MX・TXT管理、名前解決、SMTP/TLS、パケット、操作ジャーナルを利用する。共有DNSを変えると次回の認証試験に反映し、過去の結果は試験当時の内容を保持する。Phase 1とPhase 2の保存形式を読み込める。認証試験の初期化では共有DNSと前の業務を保持し、認証の試験・署名設定・解答を初期化する。実ネットワーク、実メール、実鍵へのアクセスはない。設問4(3)と設問5の認証基盤を実装し、旧ドメインの契約管理・外部サービス専用の連携は今後の範囲。

## 画面

| 場面 | スクリーンショット |
| --- | --- |
| 導入・ガイド | [主任の依頼](screenshots/phase-3/01-auth-brief-1440.png)・[SPF](screenshots/phase-3/02-spf-guide-1440.png)・[DKIM](screenshots/phase-3/03-dkim-guide-1440.png) |
| 設定・照合 | [署名設定](screenshots/phase-3/04-signer-1440.png)・[共有DNS](screenshots/phase-3/05-auth-dns-1440.png)・[個別整合](screenshots/phase-3/07-alignment-1440.png) |
| 記録・演習 | [集計](screenshots/phase-3/06-monitor-report-1440.png)・[履歴](screenshots/phase-3/08-history-1440.png)・[振り返り](screenshots/phase-3/09-review-1440.png)・[設問3](screenshots/phase-3/10-exam-1440.png) |

個別整合の別サイズ [1280px](screenshots/phase-3/07-alignment-1280.png)・[1920px](screenshots/phase-3/07-alignment-1920.png)

## 検証

Vitest既存48件・追加19件。Chromiumで1280・1440・1920pxのガイド、自力実践、認証の差、設定とログ、旧記録の復元、設問3の解答記録・初期化を確認する。新しい操作は `scripts/phase3-browser-check.mjs`、既存の操作は `scripts/browser-check.mjs` と `scripts/phase2-browser-check.mjs` で再現できる。[Playwrightの準備](verification.md)

実際の初心者による学習効果の評価は未実施。次の実装候補は、旧ドメインで送信を廃止する設定、外部サービスによる配送の変化と認証への影響。
