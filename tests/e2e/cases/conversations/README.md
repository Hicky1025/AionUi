# Conversation actions (custom build)

The chat header's conversation menu offers **Copy session ID** and, for agents
with fork support, **Fork from latest**. The sidebar conversation menu also
copies the session ID. The ID is AionUi's conversation ID (the ID in its route),
not an external CLI's independently assigned session ID.

On desktop, eligible messages have a labeled **Fork from here** button. Forks
reuse the existing backend capability gate and turn boundaries. Unsupported
agents do not show the fork action; agents supporting only HEAD cannot fork
older turns. The current reply must finish before forking. Empty conversations
cannot be forked. A created branch with a runtime initialization failure reports
an error and remains available to reopen/retry.

Forks receive their own conversation and session history. They retain the source
workspace; forking does not snapshot or isolate files in that workspace.

## Packaged application regression

Build the custom application first, then run with the UI in Japanese:

```sh
node tests/e2e/cases/conversations/packaged-fork.cjs
```

The default executable is `out/mac-arm64/AionUi Custom.app/Contents/MacOS/AionUi Custom`.
Override it with `AIONUI_FORK_TEST_APP`. The test launches a separate temporary
profile and a loopback mock Chat Completions server; it needs no real API key.
It checks:

- Two turns in a parent conversation, followed by a fork at the first reply.
- The fork's next model request contains the first turn but not the second.
- The parent's stored messages remain unchanged.
- The header copies the child conversation ID to the system clipboard.
- A second fork from the latest state inherits the child's complete history.

The test writes `out/conversation-fork-e2e.png` and prints the temporary profile
path for debugging. It uses the system clipboard for the copy assertion.
