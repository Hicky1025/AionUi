# Per-model local context budget

Settings → Models → model gear → **Context limit (tokens)** sets
`model_settings[model_id].context_limit`, a positive integer. Empty means the
runtime's existing default. The setting applies when the embedded agent runtime
is next created (new chat or runtime restart); it does not interrupt active work.

This is a local history compaction and limit-check budget, not an API parameter.
It is independent of the generation-settings protocol gate, and is never added
to requests to GenAI or other providers. It cannot increase the server's context
window or configure an external Codex/Claude CLI. Choose a value at or below the
actual deployment limit, which can differ from a model's advertised maximum.
Token counting is estimated locally until usage is reported by the provider.
This does not impose a response `max_tokens` limit.

For explicit budgets, the embedded runtime enables compaction and uses its
normal reserves, capped at 25% (output), 10% (compaction buffer), and 5%
(emergency buffer) of the configured window so small windows remain usable.
The previous provider-wide `context_limit` storage field is unchanged.

Build the custom app, then run the packaged Japanese-UI regression:

```sh
node tests/e2e/cases/models/packaged-context-limit.cjs
```

It uses an isolated temporary profile and a loopback mock API. It verifies GUI
persistence, isolation from another model's budget, absence of context fields
in the actual model request, and the effective window reported by `/context`.
The existing generation-settings request assertions also run. No real API key
or hosted inference is used.

## GenAI web-search skill (opt-in live test)

`genai-search-live.cjs` uses the existing GLM provider in the Custom profile and
makes two real searches of public OpenAI documentation. It requires explicit
opt-in and Node.js with `node:sqlite`:

```sh
AIONUI_GENAI_LIVE_TEST=1 node tests/e2e/cases/models/genai-search-live.cjs
```

The credential is copied in memory into an isolated temporary app profile,
never printed, and the profile is removed after the test. Only `WebSearch`
confirmation requests are approved. The test verifies citations in GLM's answer,
search availability after runtime restart, and that the normal profile aliases
are not modified. It does not change the user's provider or conversations.

## Claude Code / CyCloud profile

`AIONUI_GENAI_LIVE_TEST=1 node tests/e2e/cases/models/claude-cycloud-live.cjs` explicitly opts into real GenAI calls. It registers credentials through the packaged GUI in an isolated temporary profile, verifies profile editing and regular-Claude isolation, then exercises GLM text generation and a real WebFetch after runtime restart. Only WebFetch permissions are approved. Existing API keys stay in memory and are never printed. The production profile and aliases are preserved.
