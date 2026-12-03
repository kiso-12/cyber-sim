# CyberSim Phase 2

出典はIPA「令和6年度 秋期 情報処理安全確保支援士試験 午後 問2」。[問題冊子](https://www.ipa.go.jp/shiken/mondai-kaiotu/m42obm000000afqx-att/2024r06a_sc_pm_qs.pdf)の表5、[解答例](https://www.ipa.go.jp/shiken/mondai-kaiotu/m42obm000000afqx-att/2024r06a_sc_pm_ans.pdf)、[採点講評](https://www.ipa.go.jp/shiken/mondai-kaiotu/m42obm000000afqx-att/2024r06a_sc_pm_cmnt.pdf)を参照した。表5の学習焦点はSMTPの通信区間をTLSで保護する方式。ゾーンの内容、予備配送先、模擬ポート設定、観測画面、業務依頼は教材独自。公式の図表・設問文・解答文の転載や第三者の画面素材はなく、出典と変更点を表示する。[IPAの過去問題使用条件](https://www.ipa.go.jp/shiken/faq.html)

## 学習の進め方

中継ミッションの5項目を観察し、設定を戻して振り返りに進む。「主任からの次の業務依頼を読む」から移行準備の二つの業務に進める。

1. 配送先のガイドで送信し、MXとAの問い合わせ・応答を構成図で再生する。予備MXの優先度を5に編集して再送し、配送先が変わることを確認する。ゾーンを復元してもう一度送信する。
2. 配送先の自力実践では通常時、設定の変更時、復元後で結果を比べる。変更時は別の受信サーバへの配送、MXやAの欠落、受信サービスのないIPのいずれかでも比較できる。
3. 暗号化のガイドで平文のテストメールを送信し、パケットに見える架空の本文を開く。クライアント区間をSTARTTLSに変更して再送し、暗号化されたアプリケーションデータの詳細を開く。
4. 暗号化の自力実践では、全区間が平文の試験と、TLS区間と平文区間が混在する試験を比較する。前者で本文が見える行、後者でTLS保護されたメールデータの行をそれぞれ開く。ガイドの記録は自力実践の完了に算入しない。
5. 振り返りで、操作履歴、配送先、保護区間、確認したパケットの種類を見比べる。未理解の項目は振り返りメモに記録できる。公式設問2に自分で答え、記録後に公式解答例を開く。アプリは点数や正誤を判定しない。

## 画面

| 場面 | スクリーンショット |
| --- | --- |
| 導入・操作ガイド | [主任の依頼](screenshots/phase-2/01-brief-1440.png)、[名前解決の再生](screenshots/phase-2/02-dns-guide-1440.png) |
| DNS管理 | [ゾーンとレコード](screenshots/phase-2/03-dns-zone-1440.png)、[配送先を誤った結果](screenshots/phase-2/04-dns-error-1440.png)、[変更履歴](screenshots/phase-2/05-history-1440.png) |
| 通信と観察 | [平文](screenshots/phase-2/06-plaintext-1440.png)、[接続設定](screenshots/phase-2/07-transport-1440.png)、[保護区間](screenshots/phase-2/08-protection-1440.png)、[TLSパケットの詳細](screenshots/phase-2/09-tls-capture-1440.png) |
| 復習 | [振り返り](screenshots/phase-2/10-review-1440.png)、[解答を記録する画面](screenshots/phase-2/11-exam-1440.png) |

保護区間の別サイズ [1280px](screenshots/phase-2/08-protection-1280.png)・[1920px](screenshots/phase-2/08-protection-1920.png)

## モデルと制約

- 仮想権威ゾーンは一つ。A、MX、TXTを編集できる。TXTのアンダースコア付きラベルも扱う。TTLは保存・表示する。キャッシュ、再帰、DNSSEC、CNAME、IPv6は対象外。
- 数値の小さいMXから一件を選ぶ。同順位では登録ID順。複数Aも登録ID順。MXがないときは失敗とし、実際のSMTPにある暗黙のMXや、別MXへの再試行は再現しない。モデル内の受信IPだけが配送を受け付ける。
- 仮想待受は25で平文とSTARTTLS、465で接続直後のTLS、587でSTARTTLSを許可する。ポート番号と接続設定を照合して判定する。25でのクライアント受付は教材用。一般的な用途はサーバ間配送が25、送信受付が465・587。公式問題はポートを指定していない。[RFC 5321](https://www.rfc-editor.org/rfc/rfc5321.html)・[RFC 3207](https://www.rfc-editor.org/rfc/rfc3207.html)・[RFC 8314](https://www.rfc-editor.org/rfc/rfc8314.html)
- 送信受付と配送を別区間として扱う。STARTTLS前のコマンドとTLS確立後のメールデータを分け、平文区間には架空のアドレス・本文を出す。暗号化区間は内容を抽象表示し、IPとポートを表示する。TCPパケットの全交換、暗号演算、証明書、認証、再送、TLSの自動フォールバックは再現しない。
- 記録はブラウザのlocalStorage内に保存。第2業務のゾーン復元は履歴と試験記録を保持し、第2業務全体のリセットは第2業務の記録だけを消す。既存の中継判定とPhase 1の保存形式は同じ。
- 設問3以降はDNSの前提まで。SPF・DKIM・DMARCは判定しない。

## 検証

Vitest既存24件と追加24件が成功。公開用の型検査・ビルドも成功。Chromiumの1280・1440・1920pxで、既存の一連の学習導線と第2業務のガイド・自由操作・DNSの編集と検証・接続失敗とTLS区間・記録の復元と初期化を確認。画面記録には仮想データのみを使用した。実際の初心者による学習効果の評価や、Chromium以外での確認は未実施。

`scripts/browser-check.mjs` と `scripts/phase2-browser-check.mjs` で再現できる。Playwrightの準備は[ブラウザ検証手順](verification.md)を参照。公開サイトの検証では環境変数 `CYBERSIM_BASE_URL=https://kiso-12.github.io/cyber-sim/` を指定する。
