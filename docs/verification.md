# Phase 1 検証結果

実施日：2026年12月3日（日本時間）。Node.js 24.16.0 / npm 11.13.0 / Linux。

## 自動テスト・ビルド

- `npm test`：Vitest **24件成功**、1ファイル。6通りの初期中継条件、送信元詐称、宛先の境界、入力検証、設定変更、過去の結果保持、イベントと操作履歴の対応、ミッション進捗、リセット、保存復元、破損データを検証。
- `npm run build`：TypeScriptの型検査とViteの本番ビルド成功。最終ビルドで警告なし。
- `npm run dev`：127.0.0.1:5187で正常起動し、HTTP 200を確認。`strictPort`により他のサービスを停止したり他のポートへ自動移動したりしない。

## ブラウザ実操作

Playwright + Chromium headlessによる15項目の検証がすべて成功。実行エラーなし。

1. ホームからシナリオ選択・業務画面へ遷移し、10機器を表示。
2. 業務サーバの選択で詳細を表示し、メールサーバ設定へ移動。
3. 構成図のズーム。
4. 構成図のパン。
5. PCから社外への仮想送信・中継・受信。
6. 業務サーバの設定変更による同一宛先への許否変化。拒否時の受信イベントなし。経路アニメーションあり。
7. 社外から自社宛の受信・格納と、社外から社外への中継拒否。
8. 設定変更2件と送信6件、計8件の操作履歴を確認。過去の通信を開き、送信当時の設定を保持。
9. 5観察項目と終了時の設定に基づくミッション完了。
10. 全設問を11行に整理した対応表と詳細を表示。
11. 再読み込み後の状態・ミッション進捗の復元。
12. 不正な宛先の送信を拒否し、画面を維持。
13. 幅390pxでページ全体の横方向のはみ出しなし。構成図・ログ・ナビは必要に応じてパンや内部スクロール。
14. リセット後、初期設定・通信待機・操作履歴なし・保存アクションなし。
15. ブラウザ実行エラーなし。上記操作中の外部HTTPリクエストなし（公式リンクは開かない）。

結果データ：[browser-results.json](./browser-results.json)。

画面記録：[デスクトップ](./screenshots/console-desktop.png)、[モバイル](./screenshots/console-mobile.png)。記録は比較用の操作を実施した状態で、検証終了時にはリセットしている。

## ブラウザ検証の再実行

本体の依存は最小限にし、Playwrightはプロジェクト外に一時取得した。必要なら以下で再実行できる（Chromiumの共有ライブラリは実行環境に必要）。ターミナル1で `npm run dev` を起動したうえで、ターミナル2から実行する。

```bash
npm install --prefix /tmp/cybersim-qa @playwright/test
/tmp/cybersim-qa/node_modules/.bin/playwright install chromium
CYBERSIM_PLAYWRIGHT_MODULE=/tmp/cybersim-qa/node_modules/@playwright/test/index.mjs node scripts/browser-check.mjs
```

出力先は `/tmp/cybersim-qa-output`。`CYBERSIM_QA_OUTPUT` で変更できる。今回の環境で不足した共有ライブラリは `/tmp` に展開して `LD_LIBRARY_PATH` で指定し、OSへのインストールや既存サーバー設定の変更は行わなかった。ブラウザの取得には初回ネットワークアクセスが必要。

## 既存プロジェクトの分離

CyberSim作成前に既存717ファイルのSHA-256を記録し、作業後に全件一致を確認。新規プロジェクトは `cyber-sim/` 内のみ。既存ファイル・DB・Docker・Git・サーバー設定は変更していない。既存アプリの停止・起動・マイグレーションも行っていない。

Phase 1検証時点の状態：新しいGitリポジトリのルートは `/home/hp/graduation-presentation-transfer/cyber-sim`。コミットなし、remoteなし、pushなし。外部公開なし。検証用開発サーバーは終了時に停止。

## 検証の限界

Chromiumでの確認であり、Safari・Firefox・実機スマートフォンは未検証。実ネットワーク・SMTP・DNSは対象外。設定変更の判定は表1・表2の限定モデルであり、実際のメールサーバーやFWの全仕様を再現するものではない。記述式の解答力や教育効果の実証は未実施。
