const { createRequire } = require('module');
const req = createRequire(require('path').resolve(__dirname, '../../../../package.json'));
const { _electron: electron } = req('playwright');
const fs = require('fs'),
  os = require('os'),
  path = require('path'),
  http = require('http'),
  assert = require('assert/strict');
const project = path.resolve(__dirname, '../../../..');
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'aion-fork-e2e-'));
const captures = [];
const server = http.createServer((request, response) => {
  if (request.method === 'GET') {
    response.setHeader('content-type', 'application/json');
    response.end(JSON.stringify({ object: 'list', data: [{ id: 'glm-fork-test', object: 'model' }] }));
    return;
  }
  let raw = '';
  request.on('data', (c) => (raw += c));
  request.on('end', () => {
    const body = JSON.parse(raw);
    captures.push(body);
    const text = JSON.stringify(body.messages?.filter((m) => m.role === 'user').at(-1)?.content || '');
    const token = (text.match(/FORK_(SEED_1|SEED_2|CHILD_3|HEAD_4)/) || [])[1];
    const reply = token ? 'REPLY_' + token : 'TEST_TITLE';
    response.setHeader('content-type', 'text/event-stream');
    response.end(
      'data: ' +
        JSON.stringify({
          id: 'mock',
          object: 'chat.completion.chunk',
          choices: [{ index: 0, delta: { content: reply }, finish_reason: 'stop' }],
        }) +
        '\n\ndata: [DONE]\n\n'
    );
  });
});
(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  let app;
  try {
    const env = { ...process.env, AIONUI_E2E_TEST: '1', AIONUI_E2E_USER_DATA_DIR: profile };
    delete env.ELECTRON_RUN_AS_NODE;
    delete env.AIONUI_BACKEND_BIN;
    app = await electron.launch({
      executablePath:
        process.env.AIONUI_FORK_TEST_APP ||
        path.join(project, 'out/mac-arm64/AionUi Custom.app/Contents/MacOS/AionUi Custom'),
      env,
      timeout: 60000,
    });
    const page = await app.firstWindow();
    page.setDefaultTimeout(20000);
    await page.getByText('設定', { exact: true }).waitFor({ timeout: 60000 });
    async function api(route, body) {
      return page.evaluate(
        async ({ route, body }) => {
          const r = await fetch(
            `http://127.0.0.1:${window.__backendPort}${route}`,
            body === undefined
              ? {}
              : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }
          );
          const data = await r.json();
          if (!r.ok) throw new Error('API ' + r.status);
          return data.data;
        },
        { route, body }
      );
    }
    await api('/api/providers', {
      id: 'fork-test-provider',
      platform: 'custom',
      name: 'Fork test',
      base_url: `http://127.0.0.1:${server.address().port}/v1`,
      api_key: 'local-mock',
      models: ['glm-fork-test'],
      enabled: true,
      model_settings: { 'glm-fork-test': { openai_api_mode: 'chat_completions' } },
    });
    await page.getByText('設定', { exact: true }).click();
    await page.getByText('モデル', { exact: true }).click();
    await page.getByText('チャットに戻る', { exact: true }).click();
    await page.locator('#root').getByText('glm-fork-test', { exact: true }).first().waitFor();
    await page.waitForTimeout(500);
    async function send(token) {
      const input = page.locator('textarea:visible').first();
      await input.fill('Reply to ' + token + ' only. Do not use tools.');
      await input.press('Enter');
      await page.getByText('REPLY_' + token.slice(5), { exact: true }).waitFor({ timeout: 45000 });
      await page.waitForTimeout(600);
    }
    const id = () => page.url().match(/\/conversation\/([^/?#]+)/)?.[1];
    await send('FORK_SEED_1');
    const parent = id();
    assert(parent);
    await send('FORK_SEED_2');
    const parentMessages = await api(`/api/conversations/${parent}/messages?limit=100`);
    const row = page.getByTestId('message-text-left').filter({ hasText: 'REPLY_SEED_1' });
    await row.getByTestId('message-fork-button').click();
    await page.waitForURL((url) => url.toString().includes('/conversation/') && !url.toString().includes(parent));
    const child = id();
    assert.notEqual(child, parent);
    await page.getByText('REPLY_SEED_1', { exact: true }).waitFor();
    assert.equal(await page.getByText('REPLY_SEED_2', { exact: true }).count(), 0);
    await send('FORK_CHILD_3');
    const childRequest = captures.findLast((b) =>
      JSON.stringify(b.messages?.filter((m) => m.role === 'user').at(-1)?.content || '').includes('FORK_CHILD_3')
    );
    assert(childRequest);
    const history = JSON.stringify(childRequest.messages);
    assert(history.includes('FORK_SEED_1'));
    assert(history.includes('REPLY_SEED_1'));
    assert(!history.includes('FORK_SEED_2'));
    assert(!history.includes('REPLY_SEED_2'));
    assert.deepEqual(await api(`/api/conversations/${parent}/messages?limit=100`), parentMessages);
    await page.getByRole('button', { name: '会話のメニュー', exact: true }).click();
    await page.getByText('セッションIDをコピー', { exact: true }).click();
    await page.getByText('コピーしました', { exact: true }).waitFor();
    assert(
      await app.evaluate(({ clipboard }, expected) => clipboard.readText() === expected, child),
      'Clipboard must contain the child conversation ID'
    );
    await page.getByRole('button', { name: '会話のメニュー', exact: true }).click();
    await page.getByText('最新の状態から分岐', { exact: true }).click();
    await page.waitForURL((url) => url.toString().includes('/conversation/') && !url.toString().includes(child));
    const head = id();
    assert.notEqual(head, parent);
    await page.getByText('REPLY_CHILD_3', { exact: true }).waitFor();
    await send('FORK_HEAD_4');
    const headRequest = captures.findLast((b) =>
      JSON.stringify(b.messages?.filter((m) => m.role === 'user').at(-1)?.content || '').includes('FORK_HEAD_4')
    );
    assert(JSON.stringify(headRequest.messages).includes('REPLY_CHILD_3'));
    assert(!JSON.stringify(headRequest.messages).includes('FORK_SEED_2'));
    await page.screenshot({ path: project + '/out/conversation-fork-e2e.png' });
    console.log(
      JSON.stringify({
        passed: true,
        parent,
        child,
        head,
        clipboardVerified: true,
        midHistoryContextVerified: true,
        parentUnchanged: true,
        profile,
      })
    );
  } finally {
    if (app) await app.close();
    await new Promise((r) => server.close(r));
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
