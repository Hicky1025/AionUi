const { createRequire } = require('module');
const req = createRequire(require('path').resolve(__dirname, '../../../../package.json'));
const { _electron: electron } = req('playwright');
const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');
const assert = require('assert/strict');
const project = path.resolve(__dirname, '../../../..');
const executablePath = path.join(project, 'out/mac-arm64/AionUi Custom.app/Contents/MacOS/AionUi Custom');
let captured;
const originalAlias = path.join(os.homedir(), '.aionui');
const beforeAlias = fs.readlinkSync(originalAlias);
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'aion-custom-packaged-'));
const server = http.createServer((request, response) => {
  if (request.method === 'GET') {
    response.setHeader('content-type', 'application/json');
    response.end(JSON.stringify({ object: 'list', data: [{ id: 'glm-custom-smoke', object: 'model' }] }));
    return;
  }
  let raw = '';
  request.on('data', (chunk) => (raw += chunk));
  request.on('end', () => {
    const body = JSON.parse(raw);
    assert(!Object.hasOwn(body, 'context_limit'));
    assert(!Object.hasOwn(body, 'context_window'));
    const fields = [
      'model',
      'temperature',
      'top_p',
      'top_k',
      'presence_penalty',
      'reasoning_effort',
      'chat_template_kwargs',
    ];
    captured = Object.fromEntries(fields.filter((k) => k in body).map((k) => [k, body[k]]));
    response.setHeader('content-type', 'text/event-stream');
    response.end(
      'data: ' +
        JSON.stringify({
          id: 'smoke',
          object: 'chat.completion.chunk',
          choices: [{ index: 0, delta: { content: 'PACKAGED_CUSTOM_OK' }, finish_reason: 'stop' }],
        }) +
        '\n\ndata: [DONE]\n\n'
    );
  });
});
(async () => {
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  let app;
  try {
    const env = { ...process.env, AIONUI_E2E_TEST: '1', AIONUI_E2E_USER_DATA_DIR: profile };
    delete env.ELECTRON_RUN_AS_NODE;
    delete env.AIONUI_BACKEND_BIN;
    delete env.AIONUI_CUSTOM_BUILD;
    app = await electron.launch({ executablePath, env, timeout: 60000 });
    const info = await app.evaluate(({ app }) => ({
      name: app.getName(),
      packaged: app.isPackaged,
      userData: app.getPath('userData'),
      appPath: app.getAppPath(),
    }));
    assert.equal(info.packaged, true);
    assert.equal(info.name, 'AionUi Custom');
    assert.equal(info.userData, profile);
    const page = await app.firstWindow();
    await page.getByText('設定', { exact: true }).waitFor({ timeout: 60000 });
    const status = await page.evaluate(
      async (provider) => {
        const result = await fetch(`http://127.0.0.1:${window.__backendPort}/api/providers`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(provider),
        });
        return result.status;
      },
      {
        id: 'custom-smoke',
        platform: 'custom',
        name: 'Packaged smoke',
        base_url: `http://127.0.0.1:${server.address().port}/v1`,
        api_key: 'local-mock-only',
        models: ['glm-custom-smoke', 'qwen-custom-smoke'],
        enabled: true,
        model_settings: { 'qwen-custom-smoke': { context_limit: 32768 } },
      }
    );
    assert.equal(status, 201);
    await page.getByText('設定', { exact: true }).click();
    await page.getByText('モデル', { exact: true }).click();
    await page.getByRole('button', { name: /Packaged smoke/ }).click();
    await page.locator('button:has(.i-icon-setting-two)').first().click();
    await page.getByLabel('コンテキスト上限（トークン）', { exact: true }).fill('65536');
    await page.getByText('生成の詳細設定', { exact: true }).click();
    for (const [label, value] of [
      ['Temperature', '0'],
      ['Top P', '0.95'],
      ['Top K', '20'],
      ['繰り返し抑制（Presence Penalty）', '0'],
    ])
      await page.getByLabel(label, { exact: true }).fill(value);
    await page.getByLabel('推論量（APIが対応する値を選択）', { exact: true }).click();
    await page.getByRole('option', { name: 'high', exact: true }).click();
    await page.getByRole('option', { name: 'high', exact: true }).waitFor({ state: 'hidden' });
    await page.getByLabel('推論モード', { exact: true }).click();
    await page.getByRole('option', { name: 'OFF', exact: true }).click();
    await page.getByRole('option', { name: 'OFF', exact: true }).waitFor({ state: 'hidden' });
    await page.getByLabel('過去の推論履歴を除去', { exact: true }).click();
    await page.getByRole('option', { name: 'ON', exact: true }).click();
    await page
      .getByLabel('追加のチャットテンプレート設定（JSONオブジェクト）', { exact: true })
      .fill('{"preserve_thinking":false}');
    await Promise.all([
      page.waitForResponse((r) => r.url().endsWith('/api/providers/custom-smoke') && r.request().method() === 'PUT'),
      page.getByRole('button', { name: '確認', exact: true }).click(),
    ]);
    await page.getByText('生成の詳細設定', { exact: true }).waitFor({ state: 'hidden' });
    const saved = await page.evaluate(async () => {
      const r = await fetch(`http://127.0.0.1:${window.__backendPort}/api/providers`);
      const d = await r.json();
      return d.data.find((provider) => provider.id === 'custom-smoke').model_settings;
    });
    assert.equal(saved['glm-custom-smoke'].context_limit, 65536);
    assert.equal(saved['qwen-custom-smoke'].context_limit, 32768);
    await page.getByText('チャットに戻る', { exact: true }).click();
    await page.locator('#root').getByText('glm-custom-smoke', { exact: true }).first().waitFor();
    await page.waitForTimeout(500);
    const input = page.locator('textarea:visible').first();
    await input.fill('Reply OK for a local packaging test. Do not use tools.');
    await input.press('Enter');
    await page.getByText('PACKAGED_CUSTOM_OK', { exact: true }).waitFor({ timeout: 45000 });
    assert.deepEqual(captured, {
      model: 'glm-custom-smoke',
      temperature: 0,
      top_p: 0.95,
      top_k: 20,
      presence_penalty: 0,
      reasoning_effort: 'high',
      chat_template_kwargs: { enable_thinking: false, clear_thinking: true, preserve_thinking: false },
    });
    await page.waitForTimeout(1000);
    await input.fill('/context');
    await input.press('Escape');
    await input.press('Enter');
    await page
      .getByText(/Context Usage/)
      .first()
      .waitFor({ timeout: 20000 });
    const contextText = await page
      .getByText(/Context Usage/)
      .first()
      .innerText();
    assert(contextText.includes('/65.5k tokens'), 'Runtime must use the configured 65536-token window');
    assert.equal(fs.readlinkSync(originalAlias), beforeAlias);
    await page.screenshot({ path: path.join(project, 'out/context-limit-packaged-smoke.png') });
    fs.writeFileSync(
      '/tmp/aion-custom-packaged-result.json',
      JSON.stringify({ success: true, info, captured, originalProfileUnchanged: true }, null, 2)
    );
    console.log('CONTEXT_LIMIT_PACKAGED_PASSED', JSON.stringify({ info, captured }));
  } finally {
    if (app) await app.close();
    await new Promise((resolve) => server.close(resolve));
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
