# Per-model generation settings (fork)

Base: AionUi v2.2.2 (GitHub Latest when this change was started), AionCore v0.2.2, aionrs v0.2.11.

This page records the generation-settings implementation and its initial verification. For the current fork revisions, installed custom app, later context/fork/search features, and current verification results, see the [custom extension handoff](custom-extension-handoff.md).

## Use

Open Settings → Models → configure a model → Generation settings.
Numeric fields can be cleared to omit them. Thinking controls have separate unspecified,
on, and off values. Only use values documented by your API service.
Setting any override explicitly selects Chat Completions. Responses and non-OpenAI
protocols do not support this feature. Settings apply when a chat runtime is created
or restarted; active runtimes retain their existing configuration.

Unset values preserve the existing runtime behavior, including session controls.
Explicit model generation overrides take precedence over the session reasoning/thinking controls.
For `enable_thinking`, choose one of the three wire formats supported by the editor:
`chat_template_kwargs.enable_thinking`, top-level `enable_thinking`, or `thinking.type`.
`clear_thinking` is sent inside `chat_template_kwargs`.
Additional template JSON is restricted to that object; it cannot overwrite the request's
model, messages, authentication, tools, or streaming settings. The dedicated thinking
keys cannot be duplicated inside the additional JSON. The limit is 16 KiB.

This does not add server capabilities. CyCloud-specific generation-parameter semantics
have not been fully verified; its documentation returned HTTP 403. Later work tested
GLM connectivity and GenAI native web search against the real API, which does not
certify these generation overrides. See the handoff for those separate results.
The health-check button checks connectivity; it does not certify generation overrides.

## Build and run the matching backend

The UI alone is insufficient. Keep the three modified repositories side by side:
`AionUi`, `AionCore`, and `aionrs`. The initial work used `codex/model-generation-settings`;
use the current matching branches and revisions in the handoff for subsequent work.
The Core fork deliberately uses relative SDK dependencies under `../aionrs` so a normal
Cargo build uses the matching modified SDK, rather than silently building the upstream release.
The SDK change is recorded in commit `a41b017`.

If Rustup was installed via Homebrew, first run
`export PATH="$(brew --prefix rustup)/bin:$PATH"` in the build shell.

From AionCore:

```sh
cargo build --bin aioncore
```

From AionUi:

```sh
bun install --frozen-lockfile
bun run package
AIONUI_BACKEND_BIN="$(cd ../AionCore && pwd)/target/debug/aioncore" bun run start
```

For an isolated browser preview without reusing the desktop profile:

```sh
AIONUI_BACKEND_BIN="$(cd ../AionCore && pwd)/target/debug/aioncore" \
  AIONUI_DATA_DIR="$(mktemp -d)" bun run webui -- --no-build
```

The stock distribution packaging still downloads the upstream backend. Do not package
this fork with that binary: build a complete local backend bundle and supply
`AIONUI_BACKEND_LOCAL_BUNDLE_DIR` when packaging. Later work installed a separate
`AionUi Custom.app`; follow the handoff's staging and replacement procedure to update it.

## Verification

- Renderer tests cover editing, zero, clearing, malformed JSON, and model isolation.
- Backend service tests cover persistence and rejecting invalid settings.
- Provider integration tests record an HTTP request at a local mock endpoint and verify
  explicit generation fields while preserving ordinary request fields.
- Japanese and English copy is provided; other locales currently use English for these new controls.

## Local verification record

The browser preview was exercised against the modified native backend with an isolated
profile and a loopback-only mock API. Editing and saving the model, opening a new chat,
and receiving its answer preserved temperature=0, top_p=0.95, top_k=20,
presence_penalty=0, reasoning_effort=high, enable_thinking=false, clear_thinking=true, and custom template JSON
in the HTTP request observed by the mock endpoint.

The first broad Rust test run encountered an Anthropic authentication failure in the
upstream opt-in live tests. Subsequent runs unset ANTHROPIC_API_KEY and OPENAI_API_KEY;
those live tests return early and are not evidence of real-provider compatibility.
Timing-sensitive upstream tests were rerun with four test threads after failures under
concurrent compilation and test load. The measured results are listed below.

### Measured checks (2026-12-03)

| Check                                          | Result                                                                                          |
| ---------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| AionUi full Vitest run                         | 4,988 passed, 5 skipped                                                                         |
| AionUi TypeScript, lint, formatting, i18n      | Passed (existing lint warnings remain)                                                          |
| AionUi production bundle                       | Passed                                                                                          |
| aionrs workspace tests                         | Harness reported 2,281 passed, 3 ignored; 7 live-provider tests returned early without API keys |
| aionrs workspace Clippy                        | Passed with warnings denied                                                                     |
| AionCore unit/integration tests                | 9,386 passed, 52 ignored                                                                        |
| AionCore documentation checks (separate rerun) | Passed; 0 runnable examples, 1 ignored                                                          |
| AionCore affected-crate Clippy and formatting  | Passed                                                                                          |
| AionCore native binary build                   | Passed                                                                                          |
| Desktop smoke test                             | Isolated Electron profile loaded model settings                                                 |
| Browser → persistence → chat → HTTP mock       | All requested generation fields observed, including explicit zero and false                     |
| Invalid configuration through the HTTP API     | Returned 400 and preserved previously saved settings                                            |

The first AionCore workspace invocation reached the documentation-test phase but failed
with E0463 while resolving compiled libraries. Documentation tests were therefore rerun
separately after the dependency graph was finalized; this is not represented as a clean
exit from that original combined command.

## Side-by-side macOS build

Set `AIONUI_CUSTOM_BUILD=1` when running `node scripts/build-with-builder.js arm64 --mac`.
Supply a complete modified backend bundle via `AIONUI_BACKEND_LOCAL_BUNDLE_DIR`.
This creates **AionUi Custom.app**, bundle ID `com.hicky1025.aionui.custom`, with its own
Application Support directory and `~/.aionui-custom` / `~/.aionui-config-custom` aliases.
Official AionUi/AionPro data is not migrated automatically. Configure providers in the
custom app. In-app automatic updates are disabled for this artifact; install subsequent
custom builds manually. The custom bundle registers only the `aionui-custom` URL scheme.
