// Opt-in live test. Uses the existing GenAI credential in memory, never logs it.
if (process.env.AIONUI_GENAI_LIVE_TEST !== '1')
  throw new Error('Set AIONUI_GENAI_LIVE_TEST=1 to authorize live GenAI Claude profile testing');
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
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'aion-claude-cycloud-'));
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
    async function api(route, body) {
      return page.evaluate(
        async ({ route, body }) => {
          const r = await fetch(
            `http://127.0.0.1:${window.__backendPort}${route}`,
            body === undefined
              ? {}
              : {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify(body),
                }
          );
          if (!r.ok) throw new Error(`Local API ${route} status ${r.status}`);
          return (await r.json()).data;
        },
        { route, body }
      );
    }
    const beforeClaude = (await api('/api/agents/management')).find(
      (a) => a.backend === 'claude' && a.agent_source === 'builtin'
    );
    await page.getByText('設定', { exact: true }).click();
    await page.getByText('エージェント', { exact: true }).first().click();
    await page.getByTestId('btn-add-claude-cycloud').click();
    await page.getByTestId('cycloud-api-key').fill(apiKey);
    await page.getByTestId('cycloud-context').fill('1048576');
    await page.getByTestId('cycloud-save').click();
    await page.getByTestId('claude-cycloud-editor').waitFor({ state: 'hidden', timeout: 60000 });
    let rows = await api('/api/agents/management');
    const agent = rows.find((a) => a.agent_source_info?.claude_cycloud);
    assert(agent?.backend === 'claude' && agent.agent_source === 'custom', 'Profile must route to direct Claude CLI');
    assert(agent.agent_source_info.claude_cycloud.context_limit === 1048576, 'GUI must persist context');
    assert(
      agent.agent_source_info.claude_cycloud.disable_web_search === true,
      'Requested WebSearch restriction must be set'
    );
    assert(!JSON.stringify(agent).includes(apiKey), 'Agent metadata must not contain the credential');
    const afterClaude = rows.find((a) => a.id === beforeClaude.id);
    assert(
      afterClaude.command === beforeClaude.command &&
        afterClaude.env_override_key_count === beforeClaude.env_override_key_count,
      'Regular Claude settings must remain unchanged'
    );
    await page.getByTestId(`agent-row-edit-${agent.id}`).click();
    await page.getByTestId('claude-cycloud-editor').waitFor();
    assert((await page.getByTestId('cycloud-api-key').inputValue()) === '', 'Editor must not reveal stored key');
    assert((await page.getByTestId('cycloud-context').inputValue()) === '1048576', 'Editor must restore context');
    await page.getByTestId('cycloud-save').click();
    await page.getByTestId('claude-cycloud-editor').waitFor({ state: 'hidden', timeout: 60000 });
    await api(`/api/agents/${agent.id}/health-check`, {});
    const assistants = await api('/api/assistants');
    const assistant = (Array.isArray(assistants) ? assistants : assistants.items).find((a) => a.agent_id === agent.id);
    assert(assistant, 'Profile must generate a selectable assistant');
    await page.getByText('チャットに戻る', { exact: true }).click();
    const pill = page.locator(`[data-assistant-id="${assistant.id}"]`);
    if (!(await pill.isVisible())) await page.getByTestId('assistant-more-btn').click();
    await pill.click();
    const input = page.locator('textarea:visible').first();
    let conversationId;
    async function turn(prompt, expectFetch) {
      await input.fill(prompt);
      await input.press('Enter');
      await page.waitForURL(/\/conversation\//, { timeout: 60000 });
      conversationId = page.url().match(/\/conversation\/([^/?#]+)/)[1];
      const started = Date.now();
      while (Date.now() - started < 180000) {
        for (const confirmation of await api(`/api/conversations/${conversationId}/confirmations`)) {
          assert(confirmation.title === 'WebFetch', 'Live test authorizes only WebFetch approval');
          await api(
            `/api/conversations/${conversationId}/confirmations/${encodeURIComponent(confirmation.call_id)}/confirm`,
            {
              msg_id: '',
              data: { value: 'allow' },
              always_allow: false,
            }
          );
        }
        const detail = await api(`/api/conversations/${conversationId}`);
        const messages = (await api(`/api/conversations/${conversationId}/messages?limit=100`)).items;
        const errors = messages.filter((m) => m.type === 'error');
        assert(!errors.length, 'Claude CyCloud turn must not emit an error message');
        const text = messages
          .filter((m) => m.type === 'text' && m.position === 'left')
          .map((m) => m.content?.content || '')
          .join('\n');
        if (detail.runtime?.state === 'idle' && text.includes(expectFetch ? 'Example Domain' : 'CYCLOUD_CLAUDE_OK')) {
          assert(!JSON.stringify(messages).includes(apiKey), 'Messages must not expose credentials');
          if (expectFetch) {
            const fetches = messages.filter((m) => JSON.stringify(m.content).includes('WebFetch'));
            assert(fetches.length > 0, 'Must exercise a real WebFetch tool call');
          }
          return;
        }
        if (detail.runtime?.state === 'error') throw new Error('Claude CyCloud runtime entered error state');
        await page.waitForTimeout(750);
      }
      throw new Error('Claude CyCloud live turn did not finish');
    }
    await turn('Reply with exactly CYCLOUD_CLAUDE_OK. Do not use tools or read files.', false);
    await api(`/api/conversations/${conversationId}/runtime/restart`, {});
    await turn(
      'Use only the WebFetch tool to read https://example.com/ and report its page heading. Do not use Bash, WebSearch, or file tools. Include the exact heading from the fetched page in your answer.',
      true
    );
    for (const [alias, target] of aliases)
      assert(fs.readlinkSync(alias) === target, 'User aliases must remain unchanged');
    await page.screenshot({ path: path.join(project, 'out/claude-cycloud-live.png') });
    console.log(
      JSON.stringify({
        passed: true,
        guiCreatedProfile: true,
        regularClaudeUnchanged: true,
        realGlmResponse: true,
        runtimeRestart: true,
        webFetchExercised: true,
      })
    );
  } finally {
    if (app) await app.close();
    fs.rmSync(profile, { recursive: true, force: true });
  }
})().catch((e) => {
  console.error(String(e.message).split(apiKey).join('[redacted]'));
  process.exitCode = 1;
});
