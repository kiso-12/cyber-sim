import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';

const { chromium } = await import(process.env.CYBERSIM_PLAYWRIGHT_MODULE || '@playwright/test');
const base = process.env.CYBERSIM_BASE_URL || 'http://127.0.0.1:5187/';
const output = process.env.CYBERSIM_QA_OUTPUT || '/tmp/cybersim-phase3';
const widths = (process.env.CYBERSIM_QA_WIDTHS || '1280,1440,1920').split(',').map(Number);
const phase1 = 'cybersim:r06-autumn-q2:phase1:v1';
const phase2 = 'cybersim:r06-autumn-q2:phase2:v1';
const at = '2026-12-03T04:00:00.000Z';
const zone = 'z-sha.co.jp';
const practice = 'practice.' + zone;
const normal = 'v=spf1 ip4:192.0.2.40 -all';
const repaired = 'v=spf1 ip4:192.0.2.40 ip4:192.0.2.41 -all';
const policy = (p, domain = zone) => `v=DMARC1; p=${p}; rua=mailto:summary@${domain}`;
const draft = (origin, from, to) => ({ type: 'send', at, draft: { origin, from, to } });
const configure = scope => ({ type: 'configure', origin: 'business', scope, at });
const business = draft('business', 'system@a-sha.co.jp', 'partner@customer.example');
const oldJournal = { version: 1, actions: [
  configure('all'), business, configure('company'), business,
  draft('pc', 'staff@a-sha.co.jp', 'partner@customer.example'),
  draft('internet', 'partner@customer.example', 'staff@a-sha.co.jp'),
  draft('internet', 'visitor@outside.example', 'partner@customer.example'),
] };
const transportJournal = { version: 1, entries: [{ type: 'test', mission: 'dns', at }] };
await mkdir(output, { recursive: true });
const browser = await chromium.launch();

try {
  for (const width of widths) {
    const page = await browser.newPage({ viewport: { width, height: 1050 } });
    page.setDefaultTimeout(9000);
    const errors = [];
    const external = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('request', request => {
      const url = new URL(request.url());
      if (url.protocol.startsWith('http') && url.origin !== new URL(base).origin) external.push(url.href);
    });
    const button = name => page.getByRole('button', { name, exact: true });
    const click = name => button(name).click();
    const text = name => page.getByText(name, { exact: true }).waitFor();
    const input = name => page.getByRole('textbox', { name, exact: true });
    const select = name => page.getByRole('combobox', { name, exact: true });
    const observation = name => page.getByRole('status').filter({ hasText: name }).waitFor();
    const screen = async (name, all = false) => {
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name}: overflow at ${width}px`);
      if (width === 1440 || all) {
        await page.evaluate(() => window.scrollTo(0, 0));
        await page.screenshot({ path: join(output, `${name}-${width}.png`), fullPage: true, animations: 'disabled' });
      }
    };
    const addTxt = async (name, value) => {
      await click('DNS管理');
      await click('レコードを追加');
      await select('種類').selectOption('TXT');
      await input('名前').fill(name);
      if (value !== undefined) await input('値').fill(value);
      await click('レコードを保存');
    };
    const editTxt = async (before, value) => {
      await click('DNS管理');
      await click(`TXT ${before} を編集`);
      await input('値').fill(value);
      await click('レコードを保存');
    };
    const proof = () => click('判定根拠を確認');
    const send = async (sample = 'normal', change = 'none') => {
      await select('仮想送信経路').selectOption(sample);
      await select('署名後の変更').selectOption(change);
      await click('認証テストメールを送信');
      await proof();
    };
    const check = async (label, state) => {
      await page.locator('.auth-detail-grid article').filter({ has: page.getByRole('heading', { name: label, exact: true }) })
        .getByText(state, { exact: true }).waitFor();
    };
    const envelope = () => page.getByRole('region', { name: '受信側の認証結果' });

    assert.equal((await page.goto(base)).status(), 200);
    await page.evaluate(({ phase1, phase2, oldJournal, transportJournal }) => {
      localStorage.setItem(phase1, JSON.stringify(oldJournal));
      localStorage.setItem(phase2, JSON.stringify(transportJournal));
    }, { phase1, phase2, oldJournal, transportJournal });
    await page.reload();
    await click('次の業務依頼を読む');
    await click('自力実践を再開');
    await click('途中の記録を振り返る');
    await click('主任からの認証業務依頼を読む');
    await page.getByRole('heading', { name: '送信者認証を導入する' }).waitFor();
    await screen('01-auth-brief');

    await click('SPFのガイドを始める');
    await addTxt(practice);
    await send();
    await check('SPF', 'pass');
    await send('outsider');
    await check('SPF', 'fail');
    await screen('02-spf-guide');
    await click('認証の自力実践へ');
    await observation('SPF 未完了');
    await addTxt(zone, normal);
    await send();
    await check('SPF', 'pass');
    await send('relay');
    await check('SPF', 'fail');
    await observation('SPF 完了');

    await click('DKIMの業務へ');
    await click('認証ガイドを再表示');
    await send();
    await check('DKIM', 'fail');
    await page.getByText(`TXT参照 · labkey._domainkey.${practice}`, { exact: true }).waitFor();
    await addTxt('labkey._domainkey.' + practice);
    await send();
    await check('DKIM', 'pass');
    await send('normal', 'subject');
    await check('DKIM', 'fail');
    await screen('03-dkim-guide');
    await send('normal', 'body');
    await check('DKIM', 'fail');
    await click('認証の自力実践へ');
    await observation('DKIM 未完了');
    await click('メールサービス管理');
    await page.getByRole('checkbox', { name: '署名を付ける' }).check();
    await input('セレクタ').fill('browser-key');
    await click('署名設定を保存');
    const publicValue = await page.locator('.phase-three code').textContent();
    await screen('04-signer');
    await send();
    await text('公開鍵がありません。署名のs・dと登録名を比べます。');
    await addTxt('browser-key._domainkey.' + zone, 'v=DKIM1; k=rsa; p=invalid');
    await send();
    await text('公開鍵が署名時の教材用の鍵ペアと一致しません。');
    await editTxt('v=DKIM1; k=rsa; p=invalid', publicValue);
    await screen('05-auth-dns');
    await send();
    await check('DKIM', 'pass');
    await send('normal', 'extra');
    await check('DKIM', 'pass');
    await send('normal', 'subject');
    await check('DKIM', 'fail');
    await send('normal', 'body');
    await check('DKIM', 'fail');
    await observation('DKIM 完了');

    await click('DMARCの業務へ');
    await click('認証ガイドを再表示');
    await addTxt('_dmarc.' + practice);
    await send('secondary');
    await check('DMARC', 'fail');
    await click('DMARC集計');
    await page.getByRole('cell', { name: '192.0.2.41' }).waitFor();
    await editTxt(normal, repaired);
    await send('secondary');
    await check('DMARC', 'pass');
    await editTxt(policy('none', practice), policy('quarantine', practice));
    await send('outsider');
    await envelope().getByText('隔離', { exact: true }).waitFor();
    await editTxt(policy('quarantine', practice), policy('reject', practice));
    await send('secondary');
    await check('DMARC', 'pass');
    await send('outsider');
    await envelope().getByText('拒否', { exact: true }).waitFor();
    await click('認証の自力実践へ');
    await observation('DMARC 未完了');

    await addTxt('_dmarc.' + zone, policy('none'));
    await send('secondary');
    await check('DMARC', 'fail');
    await envelope().getByText('受信トレイ', { exact: true }).waitFor();
    await click('DMARC集計');
    await page.getByRole('cell', { name: '192.0.2.41' }).waitFor();
    await screen('06-monitor-report');
    await editTxt(normal, repaired);
    await send('secondary');
    await check('DMARC', 'pass');
    await editTxt(policy('none'), policy('quarantine'));
    await send('outsider');
    await envelope().getByText('隔離', { exact: true }).waitFor();
    await editTxt(policy('quarantine'), policy('reject'));
    await send('secondary');
    await check('DMARC', 'pass');
    await send('outsider');
    await envelope().getByText('拒否', { exact: true }).waitFor();
    await observation('DMARC 完了');
    await send('unrelated');
    await check('SPF', 'pass');
    await check('DMARC', 'fail');
    await screen('07-alignment', true);
    await select('表示するフォルダー').selectOption('quarantine');
    assert.equal(await select('認証試験を選ぶ').locator('option').count(), 1);
    await click('操作履歴');
    await page.locator('.records').getByText(/認証の判定根拠を確認/).first().waitFor();
    await screen('08-history');
    await click('認証の振り返りへ');
    await screen('09-review');
    await click('公式の設問3に挑戦');
    assert.equal(await page.getByRole('link', { name: 'IPA公式解答例を開く' }).count(), 0);
    await screen('10-exam');
    await input('設問3(1)の記号').fill('ア');
    await input('設問3(2)の記号').fill('ア');
    await click('設問3の解答を記録する');
    await page.getByRole('link', { name: 'IPA公式解答例を開く' }).waitFor();
    await page.getByRole('button', { name: 'DKIMの体験に戻る' }).waitFor();

    await page.reload();
    await click('次の業務依頼を読む');
    await click('認証業務を再開');
    await click('認証の自力実践を再開');
    await observation('DMARC 完了');
    await click('認証の振り返りへ');
    await click('公式の設問3に挑戦');
    assert.equal(await input('設問3(1)の記号').inputValue(), 'ア');
    await click('認証の振り返りに戻る');
    await click('認証の自力実践に戻る');
    await click('認証試験を初期化');
    await click('認証試験をリセットする');
    await observation('DKIM 未完了');
    await click('DNS管理');
    await page.getByRole('cell', { name: 'browser-key._domainkey.' + zone }).waitFor();
    const old = await page.evaluate(([p1, p2]) => [JSON.parse(localStorage.getItem(p1)), JSON.parse(localStorage.getItem(p2))], [phase1, phase2]);
    assert.deepEqual(old[0], oldJournal);
    assert.deepEqual(old[1].entries[0], transportJournal.entries[0]);
    assert.deepEqual(errors, []);
    assert.deepEqual(external, []);
    console.log(`PASS ${width}px: shared DNS, guided and independent SPF/DKIM/DMARC, policy stages, reports, exam, restore and reset`);
    await page.close();
  }
} finally {
  await browser.close();
}
