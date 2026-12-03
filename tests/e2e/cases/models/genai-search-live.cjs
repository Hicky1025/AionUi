// Opt-in live test. Uses the existing GenAI credential in memory, never logs it.
if (process.env.AIONUI_GENAI_LIVE_TEST !== '1')
  throw new Error('Set AIONUI_GENAI_LIVE_TEST=1 to authorize live GenAI searches');
const { createRequire } = require('module');
const path = require('path'),
  fs = require('fs'),
  os = require('os'),
  crypto = require('crypto'),
  assert = require('assert/strict');
const project = path.resolve(__dirname, '../../../..');
const req = createRequire(path.join(project, 'package.json'));
const { _electron: electron } = req('playwright');
const { DatabaseSync } = require('node:sqlite');
const home = os.homedir();
const aliases = ['.aionui', '.aionui-custom', '.aionui-config-custom'].map((n) => [
  path.join(home, n),
  fs.readlinkSync(path.join(home, n)),
]);
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'aion-genai-live-'));
const source = new DatabaseSync(path.join(home, 'Library/Application Support/AionUi Custom/aionui/aionui-backend.db'), {
  readOnly: true,
});
const provider = source
  .prepare('select * from providers')
  .all()
  .find((p) => JSON.parse(p.models).includes('GLM-5.3-Flash-NVFP4'));
assert(provider, 'GLM provider must already be configured');
const secret = source.prepare('select encryption_secret,jwt_secret from users where id=?').get('system_default_user');
const key = crypto
  .createHash('sha256')
  .update('aionui-encryption-key:' + (secret.encryption_secret || secret.jwt_secret))
  .digest();
const encrypted = Buffer.from(provider.api_key_encrypted, 'base64');
const cipher = crypto.createDecipheriv('aes-256-gcm', key, encrypted.subarray(0, 12));
cipher.setAuthTag(encrypted.subarray(-16));
const apiKey = Buffer.concat([cipher.update(encrypted.subarray(12, -16)), cipher.final()]).toString();
source.close();
(async () => {
  let app;
  try {
    const env = { ...process.env, AIONUI_E2E_TEST: '1', AIONUI_E2E_USER_DATA_DIR: profile };
    delete env.ELECTRON_RUN_AS_NODE;
    delete env.AIONUI_BACKEND_BIN;
    app = await electron.launch({
      executablePath: path.join(project, 'out/mac-arm64/AionUi Custom.app/Contents/MacOS/AionUi Custom'),
      env,
      timeout: 60000,
    });
    const page = await app.firstWindow();
    page.setDefaultTimeout(30000);
    await page.getByText('設定', { exact: true }).waitFor({ timeout: 60000 });
    for (const [alias, target] of aliases)
      assert(fs.readlinkSync(alias) === target, 'Test startup must not repoint user aliases');
    async function api(route, body) {
      return page.evaluate(
        async ({ route, body }) => {
          const r = await fetch(
            `http://127.0.0.1:${window.__backendPort}${route}`,
            body === undefined
              ? {}
              : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }
          );
          if (!r.ok) throw new Error('Local API status ' + r.status);
          return (await r.json()).data;
        },
        { route, body }
      );
    }
    await api('/api/providers', {
      id: 'genai-live-test',
      platform: provider.platform,
      name: 'GenAI live test',
      base_url: provider.base_url,
      api_key: apiKey,
      models: ['GLM-5.3-Flash-NVFP4'],
      enabled: true,
      model_settings: { 'GLM-5.3-Flash-NVFP4': { openai_api_mode: 'chat_completions' } },
    });
    await page.getByText('設定', { exact: true }).click();
    await page.getByText('モデル', { exact: true }).click();
    await page.getByText('チャットに戻る', { exact: true }).click();
    await page.locator('#root').getByText('GLM-5.3-Flash-NVFP4', { exact: true }).first().waitFor();
    await page.waitForTimeout(500);
    const input = page.locator('textarea:visible').first();
    let id;
    async function turn(prompt, expectedCalls) {
      await input.fill(prompt);
      await input.press('Enter');
      await page.waitForURL(/\/conversation\//, { timeout: 45000 });
      id = page.url().match(/\/conversation\/([^/?#]+)/)[1];
      const start = Date.now();
      let complete = false;
      while (Date.now() - start < 150000) {
        const confirmations = await api(`/api/conversations/${id}/confirmations`);
        for (const confirmation of confirmations) {
          assert(confirmation.action === 'WebSearch', 'Live test only authorizes WebSearch');
          await api(`/api/conversations/${id}/confirmations/${encodeURIComponent(confirmation.call_id)}/confirm`, {
            msg_id: '',
            data: { value: 'proceed_once' },
            always_allow: false,
          });
        }
        const detail = await api(`/api/conversations/${id}`);
        const messages = (await api(`/api/conversations/${id}/messages?limit=100`)).items;
        const calls = messages.filter((m) => m.type === 'tool_call' && m.content?.name === 'WebSearch');
        if (detail.runtime?.state === 'idle' && calls.length >= expectedCalls) {
          const latest = calls.at(-1);
          assert(latest.content.status === 'completed', 'Search tool must complete');
          const raw =
            typeof latest.content.output === 'string' ? latest.content.output : JSON.stringify(latest.content.output);
          const result = JSON.parse(raw);
          assert(result.status === 'ok' && result.results?.length > 0, 'Search must return native source results');
          assert(!raw.includes(apiKey), 'Credential must not enter tool output');
          const assistantText = messages
            .filter((m) => m.type === 'text' && m.position === 'left')
            .map((m) => m.content?.content || '')
            .join('\n');
          assert(
            result.results.some((source) => assistantText.includes(source.url)),
            'GLM answer must cite a URL actually returned by WebSearch'
          );
          complete = true;
          break;
        }
        await page.waitForTimeout(750);
      }
      assert(complete, 'Live search turn did not finish within timeout');
    }
    await turn(
      'WebSearchツールを1回だけ使ってOpenAI公式のCodex CLIドキュメントを検索してください。公式の出典URLを1つ添え、短い日本語で回答してください。ファイル操作やコマンド実行は不要です。',
      1
    );
    await api(`/api/conversations/${id}/runtime/restart`, {});
    await turn(
      '今度はWebSearchツールを1回だけ使ってOpenAI公式Python SDKのドキュメントを検索してください。出典URLを1つ添え、短く回答してください。ファイル操作やコマンド実行は不要です。',
      2
    );
    for (const [alias, target] of aliases)
      assert(fs.readlinkSync(alias) === target, 'User aliases must remain unchanged');
    await page.screenshot({ path: path.join(project, 'out/genai-search-live.png') });
    console.log(
      JSON.stringify({
        passed: true,
        realGlmToolCalls: 2,
        sourceUrlsPreserved: true,
        availableAfterRuntimeRestart: true,
        profileAliasesUnchanged: true,
      })
    );
  } finally {
    if (app) await app.close();
    fs.rmSync(profile, { recursive: true, force: true });
  }
})().catch((e) => {
  console.error(e.message);
  process.exitCode = 1;
});
