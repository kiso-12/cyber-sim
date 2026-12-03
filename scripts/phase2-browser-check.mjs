import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';

const { chromium } = await import(process.env.CYBERSIM_PLAYWRIGHT_MODULE || '@playwright/test');
const base = process.env.CYBERSIM_BASE_URL || 'http://127.0.0.1:5187/';
const output = process.env.CYBERSIM_QA_OUTPUT || '/tmp/cybersim-phase2';
await mkdir(output, { recursive: true });
const origin = new URL(base).origin;
const widths = (process.env.CYBERSIM_QA_WIDTHS || '1280,1440,1920').split(',').map(Number);
const browser = await chromium.launch();
const legacyKey = 'cybersim:r06-autumn-q2:phase1:v1';
const phase2Key = 'cybersim:r06-autumn-q2:phase2:v1';

try {
  for (const width of widths) {
    const page = await browser.newPage({ viewport: { width, height: 1050 } });
    page.setDefaultTimeout(9000);
    const errors = [];
    const external = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('request', request => {
      const url = new URL(request.url());
      if (url.protocol.startsWith('http') && url.origin !== origin) external.push(url.origin);
    });
    const button = name => page.getByRole('button', { name, exact: true });
    const click = name => button(name).click();
    const text = name => page.getByText(name, { exact: true }).waitFor();
    const combo = name => page.getByRole('combobox', { name, exact: true });
    const input = name => page.getByRole('textbox', { name, exact: true });
    const number = name => page.getByRole('spinbutton', { name, exact: true });
    const screenshot = async (label, all = false) => {
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${label} overflow at ${width}`);
      if (width === 1440 || all) {
        await page.evaluate(() => window.scrollTo(0, 0));
        await page.screenshot({ path: join(output, `${label}-${width}.png`), fullPage: true });
      }
    };
    const testMail = () => click('テストメールを送信');
    const route = async address => {
      await page.locator('.trace-route').getByText(address, { exact: true }).waitFor();
    };
    const observeBody = async (encrypted) => {
      await click('パケット観察');
      await combo('表示区間').selectOption('submission');
      const row = page.getByRole('row').filter({ hasText: encrypted ? '暗号化されたアプリケーションデータ' : '定期点検のテスト通知' });
      await row.getByRole('button', { name: '詳細', exact: false }).click();
      const detail = page.locator('.phase-two aside[aria-live]');
      assert.match(await detail.innerText(), /192\.0\.2\.10:51001 → 192\.0\.2\.25:/);
      assert.equal((await detail.innerText()).includes('定期点検のテスト通知'), !encrypted);
    };
    const priority = async value => {
      await click('DNS管理');
      await click('MX backup.z-sha.co.jp を編集');
      await number('MX優先度').fill(String(value));
      await click('レコードを保存');
    };
    const setTransport = async (mode, port, outbound = 'plain') => {
      await click('接続設定');
      await combo('送信方式').selectOption(mode);
      await number('送信先ポート').fill(String(port));
      await combo('配送区間のTLS設定（ポート25）').selectOption(outbound);
      await click('接続設定を保存');
    };

    assert.equal((await page.goto(base)).status(), 200);
    const at = '2026-12-03T04:00:00.000Z';
    const draft = (origin, from, to) => ({ type: 'send', at, draft: { origin, from, to } });
    const configure = (origin, scope) => ({ type: 'configure', origin, scope, at });
    const business = draft('business', 'system@a-sha.co.jp', 'partner@customer.example');
    const oldJournal = { version: 1, actions: [
      configure('business', 'all'), business, configure('business', 'company'), business,
      draft('pc', 'staff@a-sha.co.jp', 'partner@customer.example'),
      draft('internet', 'partner@customer.example', 'staff@a-sha.co.jp'),
      draft('internet', 'visitor@outside.example', 'partner@customer.example'),
    ] };
    await page.evaluate(([key, data]) => localStorage.setItem(key, JSON.stringify(data)), [legacyKey, oldJournal]);
    await page.reload();
    await click('保存した実務体験を再開');
    await text('必要な観察がそろいました');
    await click('振り返りへ進む');
    await click('主任からの次の業務依頼を読む');
    await screenshot('01-brief');
    await click('配送先のガイドを始める');
    await testMail();
    await route('203.0.113.25');
    await click('DNSをアニメーションで再生');
    await page.locator('.trace-transfer').getByText('← 応答', { exact: true }).waitFor();
    await screenshot('02-dns-guide');
    await priority(5);
    await testMail();
    await route('203.0.113.26');
    await click('DNS管理');
    await click('DNSゾーンを初期状態に戻す');
    await testMail();
    await route('203.0.113.25');
    await click('自力実践へ進む');
    await text('○ 配送先の観察が未完了　○ 暗号化の観察が未完了');
    await testMail();

    await click('DNS管理');
    await click('レコードを追加');
    await combo('種類').selectOption('TXT');
    await input('名前').fill('unrelated.example');
    await input('値').fill('QA original sample');
    await click('レコードを保存');
    await page.getByRole('alert').filter({ hasText: 'ゾーン内' }).waitFor();
    await input('名前').fill('_test.z-sha.co.jp');
    await number('TTL（秒）').fill('120');
    await click('レコードを保存');
    await text('QA original sample');
    await click('TXT QA original sample を編集');
    await input('値').fill('QA updated sample');
    await click('レコードを保存');
    await text('QA updated sample');
    await screenshot('03-dns-zone');
    await click('TXT QA updated sample を削除');
    await click('削除を確定');
    assert.equal(await page.getByText('QA updated sample', { exact: true }).count(), 0);

    await click('A 203.0.113.25 を編集');
    await input('値').fill('203.0.113.99');
    await click('レコードを保存');
    await testMail();
    await text('このIPに仮想メール受信サービスがありません');
    await route('203.0.113.99');
    await screenshot('04-dns-error');
    await click('DNS管理');
    await click('MX mail.z-sha.co.jp を削除');
    await click('削除を確定');
    await click('MX backup.z-sha.co.jp を削除');
    await click('削除を確定');
    await testMail();
    await text('MXが見つかりません');
    await click('DNS管理');
    await click('DNSゾーンを初期状態に戻す');
    await testMail();
    await route('203.0.113.25');
    await page.getByRole('status').filter({ hasText: '配送先の観察完了' }).waitFor();
    await click('操作履歴');
    await page.getByText(/DNS 復元|DNSゾーンを初期状態に復元/).waitFor();
    await screenshot('05-history');

    await click('暗号化の業務へ');
    await click('操作ガイドを再表示');
    await testMail();
    await observeBody(false);
    await setTransport('starttls', 25);
    await testMail();
    await observeBody(true);
    await click('自力実践へ進む');
    await page.getByRole('status').filter({ hasText: '暗号化の観察が未完了' }).waitFor();
    await click('操作ガイドを再表示');
    await click('ガイドをスキップ');
    await testMail();
    await observeBody(false);
    await screenshot('06-plaintext');
    await setTransport('plain', 465);
    await testMail();
    await text('送信方式・ポートの組み合わせを受け付けません');
    await setTransport('implicit', 465);
    await screenshot('07-transport');
    await testMail();
    await text('TLSで保護');
    await text('平文');
    await screenshot('08-protection', true);
    await observeBody(true);
    await screenshot('09-tls-capture');
    await click('振り返りへ');
    await text('配送先と保護区間を振り返る');
    await page.getByRole('textbox', { name: '振り返りメモ' }).fill('どの区間の本文が読めるかを確認した。');
    await screenshot('10-review');
    await click('公式の設問2に挑戦');
    assert.equal(await page.getByRole('link', { name: 'IPA公式解答例を開く' }).count(), 0);
    await screenshot('11-exam');
    await input('自分の解答').fill('ブラウザ検証用の解答');
    await click('自分の解答を記録する');
    await page.getByRole('link', { name: 'IPA公式解答例を開く' }).waitFor();
    await page.reload();
    await click('次の業務依頼を読む');
    await click('自力実践を再開');
    await page.getByRole('status').filter({ hasText: '暗号化の観察完了' }).waitFor();
    await click('振り返りへ');
    assert.equal(await page.getByRole('textbox', { name: '振り返りメモ' }).inputValue(), 'どの区間の本文が読めるかを確認した。');
    await click('公式の設問2に挑戦');
    assert.equal(await input('自分の解答').inputValue(), 'ブラウザ検証用の解答');
    await click('振り返りに戻る');
    await click('自力実践に戻る');
    await click('第2業務を初期化');
    await click('第2業務をリセットする');
    await page.getByRole('status').filter({ hasText: '暗号化の観察が未完了' }).waitFor();
    const persisted = await page.evaluate(([oldKey, newKey]) => [localStorage.getItem(oldKey), localStorage.getItem(newKey)], [legacyKey, phase2Key]);
    assert.deepEqual(JSON.parse(persisted[0]), oldJournal);
    assert.deepEqual(JSON.parse(persisted[1]).entries, []);
    assert.deepEqual(errors, []);
    assert.deepEqual(external, []);
    console.log(`PASS ${width}px: Phase 1 restore, DNS guide and CRUD, routing and DNS failures, TLS guide and evidence, capture, exam, restore and reset`);
    await page.close();
  }
} finally {
  await browser.close();
}
