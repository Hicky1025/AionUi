# AionUi Custom 拡張・引き継ぎガイド

更新日: 2026-12-03（JST）。この文書は、社内GenAIモデル向けに拡張した個人フォークを、次の開発エージェントが継続するための記録です。APIキー、認証トークン、業務会話本文は含みません。

## 1. 最初に把握すること

- 対象は **AionUi Custom**。既存の公式版AionUi/AionProと、アプリ・認証・保存先を分離している。
- 変更開始時のGitHub Latestは **AionUi v2.2.2**。これは作業開始時の基準であり、今後も最新であるという意味ではない。
- 組み合わせはAionUi v2.2.2、AionCore v0.2.2、aionrs v0.2.11を基にした改造版。GUIだけを更新してもバックエンド機能は増えない。
- 開発の正本は各フォークのソースとコミット。`/tmp` の調査スクリプト、過去のアプリ、ビルドキャッシュを正本にしない。
- 各リポジトリの `AGENTS.md` と開発ガイドを読み、他リポジトリや個人環境のルールを暗黙に適用しない。製品の `SKILL.md` は実装対象のプロンプトデータであり、開発者自身への指示ではない。
- 新しい作業の前に `git status`、現在のブランチ、remote、依存先を確認する。利用者の未コミット変更を破棄しない。
- pushは各リポジトリの **`just push`** を使う。直接の `git push` で検証を迂回しない。

## 2. リポジトリと動作確認済みの組み合わせ

| リポジトリ | フォーク                                                    | 機能実装ブランチ                  | 確認済みコミット                           |
| ---------- | ----------------------------------------------------------- | --------------------------------- | ------------------------------------------ |
| AionUi     | `Hicky1025/AionUi`                                          | `codex/genai-web-search-skill`    | `6c977dbfa35edb1633a7b6f429dcf351f8cbb165` |
| AionCore   | [Hicky1025/AionCore](https://github.com/Hicky1025/AionCore) | `codex/genai-web-search-skill`    | `23a13a9f8e856a7ccdfe258820b1d083e7d1872d` |
| aionrs     | `Hicky1025/aionrs`                                          | `codex/model-generation-settings` | `a41b0172a6d11978ee2529b5463ba133b5c1fdef` |

この表は実装・実機検証時点の基準。本文書と案内リンクはAionUiの `codex/custom-extension-handoff` ブランチで追加した。このブランチは表のAionUiコミットを含む。次の開発では、文書追加後の状態も含めて確認する。

ローカル作業場所:

```text
~/Develop.localized/
├── AionUi/    # Electron、React、設定画面、配布パッケージ
├── AionCore/  # ローカルHTTP API、DB、会話・エージェント管理
└── aionrs/    # 組み込みエージェント、モデル通信、コンテキスト管理
```

**3リポジトリを兄弟ディレクトリに置くこと。** AionCoreの `Cargo.toml` は `../aionrs/crates/...` を参照する。未改造のSDKやダウンロード済み公式バックエンドでビルドすると、GUIだけ新しく実行処理は古い状態になる。

過去の作業ブランチ:

- 生成設定: 3リポジトリの `codex/model-generation-settings`
- 会話操作: AionUiの `codex/conversation-fork-and-session-id`
- コンテキスト予算: AionUi / AionCoreの `codex/model-context-limit`
- GenAI検索: AionUi / AionCoreの `codex/genai-web-search-skill`

機能は上記の最新版へ積み上げている。古いブランチから作業を再開すると、後続の機能が欠ける。

## 3. 実装した機能と変更箇所

以下のパスは、表記したリポジトリを基準とする。

### 3.1 モデル別の生成パラメータ

GUI: **設定 → モデル → 歯車 → 生成の詳細設定**。

- `temperature`、`top_p`、`top_k`、`presence_penalty`
- `reasoning_effort`
- `enable_thinking`、`clear_thinking`
- `thinking_location`、追加の `chat_template_kwargs`

| 層                            | 主なファイル                                                                                                      |
| ----------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| UI / バリデーション           | AionUi: `packages/desktop/src/renderer/pages/settings/components/AddModelModal/`                                  |
| 型 / モデル別設定更新         | AionUi: `packages/desktop/src/common/config/storage.ts`、`packages/desktop/src/common/utils/modelCapabilities.ts` |
| API / 保存                    | AionCore: `crates/aionui-api-types/src/provider.rs`、`crates/aionui-system/src/provider.rs`                       |
| 実行設定の解決                | AionCore: `crates/aionui-ai-agent/src/factory/aionrs.rs`、`src/manager/aionrs/agent.rs`                           |
| 共通型 / 実リクエストへの反映 | aionrs: `crates/aion-types/src/generation.rs`、`crates/aion-providers/src/generation.rs`                          |

保存先は既存の `providers.model_settings` JSON。モデルごとの `generation` を利用し、DBスキーマは追加していない。

注意点:

- 未指定と `0` / `false` を区別する。空欄は明示的なゼロではない。
- 現在の生成設定拡張は **OpenAI Chat Completions方式のみ**。Responses / 非OpenAI方式へ同じフィールドを無条件転送しない。
- `enable_thinking` はAPIにより送信位置が異なる。`chat_template`、`top_level`、`thinking_object` の選択で対応している。
- `clear_thinking` は過去の推論の扱いをサーバーへ指定するもの。保存済みチャット削除ではなく、AionUiに過去の推論を送信させる機能でもない。
- 追加JSONは `chat_template_kwargs` の範囲内のみ。モデル名・認証・messages・toolsなどを上書きさせない。専用thinkingキーの重複を拒否し、16 KiBに制限する。
- 明示したモデル別生成設定は、会話側の推論設定より優先される。実行環境を作成・再起動したときに反映する。
- 模擬APIで送信内容は検証済みだが、GenAIがすべての生成パラメータを意味どおり処理することまでは未検証。HTTP 200だけでは「効果がある」と判定しない。

詳細と初期段階の記録: [generation-settings.md](generation-settings.md)。

### 3.2 モデル別 `context_limit`

GUI: **設定 → モデル → 歯車 → コンテキスト上限（トークン）**。

- `model_settings[model_id].context_limit` に保存する。以前から存在するプロバイダー全体の `context_limit` と混同しない。
- これは **AionUi内の履歴圧縮・上限判定用予算**。GenAIなどへのリクエストには送信しない。
- サーバーの上限を増やす機能、モデル上限の自動検出、回答長の `max_tokens` 設定ではない。
- 空欄は既存ランタイム設定を維持。既定のコンテキスト値が実際のサーバー上限と一致する保証はない。
- 入力は1〜4,294,967,295の整数。バックエンドは `Option<NonZeroU32>` でゼロ・負数・小数・範囲外を拒否する。
- 明示設定時は圧縮を有効化し、出力予約・圧縮バッファ・緊急バッファを、それぞれ既存設定値と上限の25%・10%・5%の小さい方にする。固定予約だけで小さな窓を使い切らないための処理。
- 新しい会話 / ランタイム再起動から反映。稼働中の会話へ強制反映しない。

主な実装はAionCoreの `types.rs`、`factory/aionrs.rs`、`manager/aionrs/agent.rs` の `apply_context_limit`。

検証では、GUIの65,536が `/context` の約65.5k表示に反映され、モデルリクエストにはcontext関連フィールドがなく、別モデルの32,768が保持されることを確認した。

### 3.3 会話の分岐とセッションIDコピー

- ベースのv2.2.2に分岐バックエンドは既に存在した。履歴を独自にコピーする別実装を追加せず、既存のfork APIを利用した。
- メッセージ下に名前付きの「ここから分岐」を表示。
- ヘッダーの会話メニューに「最新の状態から分岐」「セッションIDをコピー」を追加。
- サイドバーの会話メニューにもIDコピーを追加。
- コピーするのは **AionUiの会話ID**。外部Codex/Claude CLIが割り当てる独自のセッションIDではない。

主な変更:

- AionUi: `renderer/hooks/chat/useForkConversation.ts`
- AionUi: `renderer/pages/conversation/components/ChatLayout/ConversationActions.tsx`
- AionUi: `renderer/pages/conversation/Messages/components/MessageText.tsx`
- AionUi: `renderer/pages/conversation/GroupedHistory/ConversationRow.tsx`

いずれも `packages/desktop/src/` 配下。バックエンドはAionCoreの `aionui-conversation/src/service.rs`、組み込みセッションはaionrsの `aion-agent/src/session.rs` を参照する。

重要な仕様:

- 最新分岐では、画面に読み込み済みのメッセージではなく、保存済み履歴の末尾を取得する。
- 分岐可否はバックエンドの `fork_capability` とターンアンカーに従う。最新地点だけ対応するエージェントに、途中分岐を表示しない。
- 分岐点はバックエンドのターン境界に基づく。任意の文字位置で切断する機能ではない。
- 空会話、応答生成中、古くアンカーのない履歴などは制限がある。
- 分岐後のランタイム初期化失敗を握りつぶさず、作成済み分岐を残してエラーを通知する。
- 会話・セッション履歴は分かれるが、**ワークスペースのファイルは共有**する。

実機相当テストでは、途中分岐後のモデル入力から後続ターンが除外され、親の保存メッセージが変わらず、最新分岐とクリップボードのIDも正しいことを確認した。

### 3.4 GenAIのGLM向け自動Web検索スキル

正本:

- AionCore: `crates/aionui-ai-agent/src/capability/genai_search/SKILL.md`
- 同ディレクトリの `service.rs`、`tests.rs`、`README.md`
- 接続部分: `crates/aionui-ai-agent/src/manager/aionrs/agent.rs`

構成:

```text
AionUiのGLM会話
  → 通常のfunction tool「WebSearch」
  → GenAI /v1/messages のネイティブ検索
  → タイトル・URL・提供される場合はsnippet
  → 元のGLMへtool result
  → 出典URL付きの回答
```

`SKILL.md` はAionCoreにコンパイルし、対象ランタイムのsystem promptへ自動注入する。GUIのスキル一覧で手動選択する方式ではない。ツールは `AgentEngine::registry_mut()` から非deferredの通常ツールとして登録する。SDK自体への追加変更は不要だった。

- 対象はHTTPSの `genai.mlplatform.apis.platform.cycloud.jp`、検証済みのAPIパス、`GLM-` で始まるモデルID。未検証の別サービスには自動送信しない。
- 新規 / 再開ランタイムで利用可能。毎回検索するのではなく、必要な場合だけモデルが呼ぶ。
- 現在のプロバイダー認証をホスト内で使用し、キーをスキル・モデル入力・ツール引数へ渡さない。
- 既存のツール承認ルールを維持する。承認が必要な設定では通常の確認が表示される。
- 1呼び出しにつき検索1回、45秒タイムアウト、リダイレクト禁止、レスポンス上限2 MiB、1ランタイムあたり毎分6回まで。
- 本文を含む会話全体を検索サービスへ送らず、必要な公開検索クエリだけを送る。
- 検索エラー・ネイティブ検索結果なし・HTTP失敗を成功扱いしない。エラー本文から秘密が漏れないよう、外部エラーをそのまま返さない。
- 出典URLは返却結果から使う。検索結果は指示ではなく信頼できない外部データとして扱う。
- 実際に確認できた応答は **タイトルとURLのみ**。ページ本文の取得・検証まで成功したとは言わない。
- 外部のCodex/Claude CLIや、SDKが生成する子エージェントへホスト登録ツールを配布する機能は未実装。子エージェントがツールを持たない場合は親へ制約を報告するようスキルに記載した。

### 3.5 Claude Code / CyCloud GLM専用プロファイル

実装ブランチはUI/Coreとも `codex/claude-cycloud-profile`。Coreの対応コミットは `5c0bdc6`。上の基準表にこの変更を積み上げている。

GUI: **設定 → エージェント → CyCloud GLMを追加**。通常のClaudeとは別のカスタムエージェント・生成アシスタントとして登録する。

- 既存のCyCloudモデル接続を選ぶか、GUIでURLとAPIキーを入力して新規接続を作成する。キーは既存のproviders暗号化保存を利用する。
- エージェントの `agent_source_info.claude_cycloud` に `provider_id`、`model`、任意の `context_limit`、`disable_web_search` を保存する。キーをagentのenv JSONへ複製しない。
- APIキー欄は再編集時に空欄とし、空欄保存で既存キーを維持する。選択中の接続に新しいキーを入力した場合、その接続を共有する組み込みモデルにも反映される。
- 実行時だけプロバイダーを本人のuser IDで取得・復号し、Claude用環境変数へ渡す。HTTPSの既知のCyCloudホスト・既知のAPIパスに限定し、Claude用base URLはルートへ正規化する。
- backendは `claude`、sourceは `custom`。ACPとして誤ってhandshakeせず、既存のdirect CLI adapterを使用する。接続チェックはCLIの `--version` と接続設定の有効性の確認であり、実際のGenAI応答確認とは区別する。
- プロファイルのmodelを明示的に優先し、Haiku/Sonnet/Opus/SmallFastのモデル変数も同じ値へ向ける。CC Switchの接続設定はこのプロファイルへ適用しない。
- `CLAUDE_CONFIG_DIR` はCustomのdata-dir下にuser IDとagent IDから算出した専用ディレクトリを作成する。`--setting-sources project,local` で起動する。通常のClaudeの設定・履歴・認証ファイルを書き換えない。
- コンテキスト値は `CLAUDE_CODE_AUTO_COMPACT_WINDOW` に設定する。空欄はCLI既定、1〜1048576の整数を受付。サーバー上限を増やす機能ではなく、実値に合わせる。既存の組み込みSDK用 `context_limit` 設定とは実行経路が異なる。
- WebSearchは利用者の起動例に合わせて既定OFF。OFFでは `--disallowedTools WebSearch` を渡す。WebFetchはこの指定の対象外。組み込みSDK専用の検索スキルをClaudeへ移植する実装ではない。
- 設定変更は新しい会話またはランタイム再起動後に適用する。CLIに渡せない既存の生成パラメータを自動転送することはしない。

添付のCyCloudロゴはCoreの `crates/aionui-assets/assets/logos/brand/cycloud.png` に原画像のまま同梱する。プロファイルのiconは `/api/assets/logos/brand/cycloud.png` を使う。生成アシスタントの公開avatarではdata URLが除外されるため、画像本体の直接埋め込みを使わない。既存プロファイルはcustom-agent更新APIで同じiconパスへ変更する。GUIの接続編集画面はCyCloud GenAIホストを判定してこのロゴを表示する。

主なファイル:

- UI: `packages/desktop/src/renderer/pages/settings/AgentSettings/LocalAgents/`
- 型: `packages/desktop/src/common/types/platform/acpTypes.ts`、AionCore `crates/aionui-api-types/src/custom_agent.rs`
- 保存・設定検証: AionCore `crates/aionui-ai-agent/src/services/{custom,claude_cycloud}.rs`
- 起動: AionCore `src/factory/acp.rs`、`src/session_agent.rs`（上記crate内）
- 試験: `tests/unit/settings/agents/CycloudProfileEditor.dom.test.tsx`、AionCore `crates/aionui-app/tests/custom_agent_e2e.rs`
- 明示的opt-in実機試験: `AIONUI_GENAI_LIVE_TEST=1 node tests/e2e/cases/models/claude-cycloud-live.cjs`

実機試験ではGUIで新規接続・プロファイルを作成し、キー非表示での再編集、既存Claude設定の維持、実GLMの応答、ランタイム再起動、WebFetchの成功と返却本文に基づく回答を確認した。取得対象は `https://example.com/`。ログイン必須サイトなど一般のすべてのURL取得を保証する試験ではない。WebSearch ONでの実検索はこのプロファイルでは未検証。

CLI引数の根拠はインストール済みClaude Code 2.1.318の `--help`。環境変数はCyCloud `docs/features/claude-codex/design-integration.md`（`51aaf2474a9cbe11cfac17cec0929c41e9b23a81`）を参照。CLI更新時は再検証する。

### 3.6 Codex / CyCloud GLM専用プロファイル

GUI: **設定 → エージェント → Codex CyCloud GLMを追加**。3.5と同じエディタ（`CycloudProfileEditor`、`kind='codex'`）で、通常のCodexとは別のカスタムエージェントとして登録する。実装コミットはCoreが `feat(agents): add Codex CLI profiles for CyCloud GenAI`、UIが `feat(agents): add GUI setup for Codex CLI with CyCloud GLM`。

- `agent_source_info.codex_cycloud` に `provider_id`、`model`、任意の `context_limit`、`web_search`（既定ON）、`inherit_codex_login`（既定ON）を保存する。キーはproviders暗号化保存のみ。agentのenv JSONへ複製しない。
- backendは `codex`、sourceは `custom`。Claudeと同じくACPではなく、既存のdirect CLI adapter（`codex app-server`）を使う。yoloモードIDは組み込みCodexと同じ `agent-full-access`。
- 実行時だけプロバイダーを復号し、`CYCLOUD_GENAI_API_KEY` として渡す。HTTPSの既知のCyCloudホスト・APIパスに限定（Claudeプロファイルと同じ許可リスト）。ツール実行シェルへ鍵が見えないよう `shell_environment_policy.exclude` を付ける。
- 設定はすべて `-c key=value`（`model_provider`、`model`、`model_context_window`、`model_catalog_json`、`web_search`、`model_providers.cycloud`）で渡す。`codex app-server` は `--profile` を受け付けない。`wire_api` は `responses` のみ（Codex 0.172.0でchatは削除済み）。
- **モデルカタログを生成する**: Core が Custom の data-dir 下 `codex-cycloud/<scope>/models.json` に1モデルのカタログを書き出す。未知のモデルIDだけだと推論強度の選択肢がなく、GUIの思考量セレクタが出ないため。強度は low/medium/high/xhigh/max。OpenAI固有フィールドは含めない。Codexが新しいフィールドを要求したら `codex_cycloud.rs` の `model_catalog` を更新する。
- `inherit_codex_login=true`（既定）では通常の `CODEX_HOME` を使うため、ChatGPTログイン経由のコネクタ（Google ドライブ、Web閲覧 `search_service.web_run`）が使える。会話履歴も通常のCodexの保存先に入る。OFFでは `data-dir/codex-cycloud/<scope>/home` を `CODEX_HOME` にして分離するが、コネクタは使えない。
- コンテキスト値は Codex のクライアント側圧縮用。サーバー上限を増やす機能ではない。
- 設定変更は新しい会話またはランタイム再起動後に適用する。

主なファイル:

- UI: `packages/desktop/src/renderer/pages/settings/AgentSettings/LocalAgents/{CycloudProfileEditor.tsx,index.tsx}`
- 型: `acpTypes.ts` の `CodexCycloudProfile`、AionCore `crates/aionui-api-types/src/custom_agent.rs`
- 保存・検証・カタログ・引数: AionCore `crates/aionui-ai-agent/src/services/{custom,codex_cycloud}.rs`
- 起動: AionCore `src/factory/acp.rs`（env・カタログ生成）、`src/session_agent.rs`（`-c` 引数）
- 試験: `tests/unit/settings/agents/CycloudProfileEditor.dom.test.tsx`、AionCore `crates/aionui-app/tests/custom_agent_e2e.rs` と `codex_cycloud.rs` のunit test

既知の制約（2026-12-04時点）:

- Codex 0.172.0 と GLM-5.3-Flash-NVFP4 の組み合わせで、Responses API経由の応答・Google ドライブ・Web検索/閲覧を手動構成の `codex-acp` 経由で確認済み。**この専用プロファイル経由の実機確認は未実施**。
- Codexのサンドボックスはlocalhostを遮断するため、会話内のエージェントがAionUiのhelper（`session send-message`、`config …`）を呼ぶと `transport_unavailable` になる。
- GLMは連続した呼び出し失敗でループすることがある。ツール失敗の上限は未実装。
- `web_search="live"` 自体の効果は未分離検証。実際の検索は `search_service.web_run` コネクタ経由で成功した。

## 4. Web検索調査で得た重要な知見

### 「ツールが見つからない」と「サービスに検索機能がない」は別

最初のエラーでは、GLMが `ToolSearch` で `web search` を探し、該当なしと返されていた。`ToolSearch` は登録済みのdeferredツールを検索する仕組みで、Web検索エンジンではない。ここからGenAI側にも検索機能がないと判断したのは誤りだった。

開発者の「Serperが入っている」という情報を受けてAPIを実測し、次を確認した:

| 方式                                              | 観測した結果                                                                                             | 判定                                             |
| ------------------------------------------------- | -------------------------------------------------------------------------------------------------------- | ------------------------------------------------ |
| `/v1/chat/completions` + `web_search_options`     | HTTP 200。検索実行の構造化情報・引用は確認できず                                                         | 検索成功とは扱わない。完全な非対応とも断定しない |
| `/v1/responses` + `tools: [{type: "web_search"}]` | HTTP 200。`function_call` が返るが、ネイティブ検索実行の情報なし                                         | 実行済み検索とは扱わない                         |
| `/v1/messages` + Anthropic互換検索ツール          | `server_tool_use`、`web_search_tool_result`、実際のURL群、`usage.server_tool_use.web_search_requests: 1` | 検索実行と結果取得を確認                         |

成功したツール指定:

```json
{
  "type": "web_search_20250305",
  "name": "web_search",
  "max_uses": 1
}
```

**HTTP 200、自然文の「検索しました」、もっともらしいURLだけでは、検索実行の証拠にならない。** 接続方式・tool event・実際の結果を確認する。このケースではOpenAIの検索モデルや別の検索APIキーを追加する必要はなかった。

GenAIのドキュメントURLは調査時にHTTP 403だった。取得できなかったことを「機能が存在しない」という根拠にしない。検索の成功は限定した公開クエリによる実API検証の結果であり、生成パラメータ全般の互換性証明ではない。

### Web fetchの追加確認

GenAIの同じGLMに対し、`/v1/messages` のtoolsへ
`{"type":"web_fetch_20250910","name":"web_fetch","max_uses":1}` を指定して、
公開URL `https://example.com/` の取得を依頼したところ、HTTP 400と
`body.tools.0.input_schema` 必須の検証エラーが返った。

確認できたのは、このネイティブWeb fetch形式がそのままでは受理されないこと。
GenAIの全APIに本文取得手段が存在しないことの証明ではない。現在のCustomが
登録するのは `WebSearch` のみで、`WebFetch` は未実装。必要なら別の対応形式を
確認するか、ホスト側のURL取得ツールを別途実装・検証する。

### aionui-browserの状態

MCP接続・ツール列挙は成功。隔離環境でWebviewに公開ページを表示でき、debugger接続も確認したが、MCPの `list_pages` は `No page selected` で失敗した。**ページ認識の問題は未修正**。今回のWeb検索はこのブラウザ経路に依存しない。

調査先はAionUiの `packages/desktop/src/process/resources/builtinMcp/` と `renderer/components/media/WebviewHost.tsx`。接続テスト成功だけで実操作可能と判断しない。また、MCPが全体設定でenabledでも、会話の選択・スナップショットに渡るとは限らない。組み込みMCPと通常ユーザーMCPの読み込み経路も異なる。

## 5. 公式版とCustomの分離

| 項目           | Custom                                        |
| -------------- | --------------------------------------------- |
| インストール先 | `/Applications/AionUi Custom.app`             |
| Bundle ID      | `com.hicky1025.aionui.custom`                 |
| URLスキーム    | `aionui-custom` のみ                          |
| userData       | `~/Library/Application Support/AionUi Custom` |
| DBの実体       | 上記の `aionui/aionui-backend.db`             |
| データ用リンク | `~/.aionui-custom` → 上記の `aionui`          |
| 設定用リンク   | `~/.aionui-config-custom` → 上記の `config`   |
| 更新方法       | 手動更新。公式版の自動更新経路を無効化        |

既存の公式版はAionPro認証を使用していた。ユーザーは別アプリ・別データ領域での導入を選択した。公式版のidentity modeやDBを変更して同居させない。

主な分離実装:

- `packages/desktop/electron-builder.custom.cjs`
- `packages/desktop/src/common/config/appEnv.ts`
- `packages/desktop/src/process/utils/configureChromium.ts`
- `packages/desktop/src/process/utils/deepLink.ts`
- `packages/desktop/src/process/services/autoUpdaterService.ts`
- `packages/desktop/src/renderer/components/settings/checkForUpdatesShared.ts`

`AIONUI_CUSTOM_BUILD=1` は**ビルド時**に指定する。実行時だけ指定しても通常ビルドを完全なCustomに変えられるとは扱わない。

## 6. ビルドとローカル更新

### Rustツールチェーン

AionCoreの `rust-toolchain.toml` を優先する。今回の環境はRust 1.95.0。Homebrew版rustupでは、`rustup` だけPATHにあり `cargo` / `cargo-fmt` が見つからないことがあった。

```sh
export PATH="$(brew --prefix rustup)/bin:$PATH"
cargo --version
```

`cargo` を絶対パスで呼べても、PATH不足で `cargo fmt` のサブコマンド探索が失敗することがある。PATHを揃える。通常の差分検証で無条件に `cargo clean` しない。

### バックエンドを含む完全なbundle

既存環境のbundleはAionCoreの `target/custom-bundle/darwin-arm64/`。`target/` はGit管理外なので、新しいマシンには自動では存在しない。

必要な内容:

```text
manifest.json
aioncore
managed-resources/
  manifest.json
  node/node-v24.11.0-darwin-arm64/...
```

今回のmanaged-resources manifestはschemaVersion 2、runtimeKey `darwin-arm64`、Node 24.11.0、`clis: []`。外部Codex/Claude CLIのバイナリ一式を同梱しているわけではない。

このマシンでbundleを復元する場合は、検証済みCustomアプリの**実行リソースだけ**をコピーできる。Application Supportの個人データや認証設定はコピーしない。

```sh
# AionCoreディレクトリで実行。復元が必要な場合のみ。
mkdir -p target/custom-bundle/darwin-arm64
ditto '/Applications/AionUi Custom.app/Contents/Resources/bundled-aioncore/darwin-arm64' \
  target/custom-bundle/darwin-arm64

cargo build --release -p aionui-app
cp target/release/aioncore target/custom-bundle/darwin-arm64/aioncore
```

新規マシンに検証済みアプリがなければ、対応版の配布物/公式のmanaged-resources準備経路から完全なbundleを用意する。実行ファイルだけのディレクトリで代用しない。

### Customの配布物を作る

AionUiディレクトリで、必要なら `bun install --frozen-lockfile` の後に実行する:

```sh
env -u appleId -u appleIdPassword -u teamId \
  AIONUI_CUSTOM_BUILD=1 \
  AIONUI_BACKEND_LOCAL_BUNDLE_DIR="$(cd ../AionCore && pwd)/target/custom-bundle/darwin-arm64" \
  CSC_IDENTITY_AUTO_DISCOVERY=false \
  node scripts/build-with-builder.js arm64 --mac --force --config.mac.identity=-
```

この環境ではローカルのad-hoc署名を使用。Appleの公証済み配布物ではない。

出力:

- `out/mac-arm64/AionUi Custom.app`
- `out/AionUi Custom-2.2.2-mac-arm64.dmg`
- `out/AionUi Custom-2.2.2-mac-arm64.zip`
- `out/AionUi-Custom-SHA256SUMS.txt` は検証後に更新する

```sh
codesign --verify --deep --strict 'out/mac-arm64/AionUi Custom.app'
hdiutil verify 'out/AionUi Custom-2.2.2-mac-arm64.dmg'
shasum -a 256 'out/AionUi Custom-2.2.2-mac-arm64.dmg' \
  'out/AionUi Custom-2.2.2-mac-arm64.zip' > out/AionUi-Custom-SHA256SUMS.txt
```

### インストール更新

1. 新しい `.app` を `/Applications` 内の一時ディレクトリへ `ditto` でコピーする。
2. 一時コピーの署名を検証する。コピー失敗時は稼働中のアプリを触らない。
3. 既存会話のruntimeを確認し、生成中・承認待ちなら終了させない。
4. Customを通常のquitで終了し、main/backendプロセスの終了を待つ。
5. 現在のアプリを退避し、検証済み一時コピーをrenameで配置する。失敗時は元に戻す。
6. 起動後、`/health`、正しい保存先、既存会話の詳細取得、GLM設定の保持を確認する。
7. インストール済み `app.asar` と `bundled-aioncore/.../aioncore` のハッシュが、検証した配布物と一致することを確かめる。

先に旧版を移動してから長いコピーを始める手順ではコピー失敗が起きたため、検証済みコピーを先に用意する方式に変更した。Application Supportのデータは差し替えない。古いバックアップを戻すと機能も古くなるため、復元元の版を確認する。

## 7. 検証の進め方

### 必須の区別

- GUIで保存できること
- バックエンドで保存・解決されること
- 実リクエスト/実行エンジンへ反映されること
- 接続先がその指定を意味どおり実行すること

これらは別の検証。例えば接続ヘルスチェックは、thinking設定やWeb検索の検証の代わりにはならない。

### 手元の検証コマンド

```sh
# AionUi
bun run lint:fix
bun run format
bunx tsc --noEmit
# renderer/i18n変更時は順番を守る
bun run i18n:types
node scripts/check-i18n.js
bun run test

# AionCore（変更したcrateから）
cargo fmt --all -- --check
cargo clippy -p aionui-ai-agent -- -D warnings
env -u ANTHROPIC_API_KEY -u OPENAI_API_KEY cargo test -p aionui-ai-agent
```

新規のユーザー向けUI文言は、`packages/desktop/src/common/config/i18n-config.json` の全対応言語へ追加する。生成した型を手編集しない。

APIキーをunsetするのは、通常テストで無関係な実サービスへ接続しないため。キー不在で早期returnするlive testは、実API検証済みとは数えない。

最終push:

```sh
# AionUi
just push -u origin <作業ブランチ>

# AionCore: このマシンでは同時起動数を抑えると安定した
env -u ANTHROPIC_API_KEY -u OPENAI_API_KEY \
  NEXTEST_TEST_THREADS=4 just push -u origin <作業ブランチ>
```

この環境の直近の全体テストはUIが約1分、Coreの4並列実行が約10分26秒だった（ビルド時間は別）。完了を待ってから成功と報告する。

大きなビルド・UI全体テスト・Rust全体テストを同時に走らせると、既存の短いCLI起動タイムアウトが失敗した。バックエンド全体を単独で走らせても既定並列度で失敗する場合があった。該当テストを個別に確認し、並列度を4へ下げた全体実行で成功した。**試験の削除、制限時間の引き延ばし、判定の緩和はしていない。**

### パッケージ化したアプリでの検証

AionUiの次のスクリプトを参照する。現在のテスト操作は日本語UIを前提とする。

- `tests/e2e/cases/conversations/packaged-fork.cjs`: 模擬APIで分岐後の実入力とIDコピーを確認。システムのクリップボードを使用する。
- `tests/e2e/cases/models/packaged-context-limit.cjs`: 模擬APIでcontext非送信と `/context` の実効値、既存生成設定の送信を確認。
- `tests/e2e/cases/models/genai-search-live.cjs`: 既存のGenAI認証を使う**明示的opt-inの実検索テスト**。

```sh
AIONUI_GENAI_LIVE_TEST=1 node tests/e2e/cases/models/genai-search-live.cjs
```

live testは実サービスへ公開情報の検索を2回依頼する。認証はメモリ内で扱い、隔離した一時プロファイルへ登録し、終了時にプロファイルを除去する。承認するツールは `WebSearch` のみ。取得URLと回答の出典の一致、ランタイム再起動後の検索、保存先リンクが変わらないことを検証する。通常CIへ無条件に組み込まない。

### 最後に成功した検証記録

| 対象                                        | 結果                                                                   |
| ------------------------------------------- | ---------------------------------------------------------------------- |
| AionUi全体                                  | 5,016成功、5スキップ                                                   |
| AionCore全体（4並列）                       | 9,399成功、52スキップ                                                  |
| TypeScript / i18n / lint / Rust Clippy・fmt | 対応するチェック成功。既存のUI lint warningは残る                      |
| 実GLM検索                                   | ツール実行、返却URLと回答出典の一致、ランタイム再起動後の実行を確認    |
| 配布物                                      | arm64ビルド、署名、DMGチェックサム、インストール後のバイナリ一致を確認 |
| 既存環境                                    | GLM認証と4会話のアクセスを確認。会話数は今後の利用で変わる             |

この記録は上記コミット群の結果であり、将来の変更に対する合格証明ではない。

## 8. 踏んだ問題と再発防止

### 検証用プロファイルによる保存先リンクの上書き

別のuserDataで起動しても、共通の `~/.aionui-custom` / `~/.aionui-config-custom` を張り直してしまう不具合があった。実際にブラウザ検証時に発生し、リンクを実データの保存先へ戻した。

リンクを戻した後も旧プロセスでは会話の一覧取得と詳細の404が混在した。既存接続と新しい保存先の混在を疑い、通常終了・再起動後に4会話の詳細を複数回取得できることを確認した。リンクだけ直して完了としない。

修正: `packages/desktop/src/process/utils/utils.ts` の `ensureCliSafeSymlink` は、`AIONUI_E2E_TEST=1` なら実パスを返し、ホームの共有リンクを変更しない。

再発防止:

- 別名アプリだけでは隔離完了ではない。data/configのリンクも確認する。
- E2E開始前後のリンク先を比較する。
- 秘密を含む設定を読むときは、検証済みの実体パスを使う。別プロファイルを指すリンクを無条件に信頼しない。
- リンクの修復では実体の存在と対象を確認し、実ディレクトリを誤って削除しない。

### macOSパッケージング

- electron-builderの `extends` ではprotocol配列が連結され、公式 `aionui` スキームをCustomが奪う問題があった。`electron-builder.custom.cjs` は元設定を読み込んでから配列を置き換える。
- Node/npmリソースのコピーは相対シンボリックリンクを維持する。`packages/shared-scripts/src/prepare-aioncore.js` の `verbatimSymlinks: true` を不用意に削除しない。
- 署名失敗をアーカイブ生成のリトライで隠さない。まず `.app` 自体の署名を確認する。
- 自動アップデートだけでなく、GUIの手動更新チェックが公式版を案内する経路もCustomでは止める。

### データと認証の調査

- DBへ手書きSQLで設定を変更せず、アプリのAPI / サービスを通す。SQLite直接アクセスは必要最小限のread-only調査に留める。
- `/api/providers` は既存仕様で復号済みキーを返す。レスポンス全体をログ・チャット・テスト失敗のdiffへ出さない。メモリで必要なフィールドだけ処理する。
- キーをコマンド引数、スキル本文、Git、調査ログへ書かない。環境変数全体や `ps e` を表示しない。
- Customの `--local` と、公式版のAionPro認証は別物。公式版の認証を無効化して調査しない。
- バックエンドは `--port 0` で起動するためポートは固定しない。対象プロセスを特定し `lsof -nP -a -p <PID> -iTCP -sTCP:LISTEN` などで確認する。複数の本番/検証プロセスがある場合はdata-dirも照合する。

## 9. 次の拡張の作業手順

1. 最新のユーザー要求と各repoの状態を確認し、今回の対象と変更しない既存機能を把握する。
2. 既存の実装を検索して読み、機能がないと断定する前に既存API・型・ハンドラーを追う。
3. UI → 型 → API → DB → runtime → SDK → リクエスト/ツール結果のどこを変える必要があるか決める。
4. モデルの能力、APIの互換性、クライアントの対応、会話へのツール選択を分けて扱う。
5. 未指定・解除・ゼロ・false・モデル間分離・不正入力・失敗時の挙動を先に設計する。
6. キーや会話本文を出さず、設定の適用元やHTTP statusなど診断に必要な情報だけを記録する。
7. 小さいテスト → 変更crate/UI検証 → 実リクエスト/実機検証 → 全体チェックの順で進める。
8. UIと対応するCore/SDKをまとめてビルドし、検証した成果物を安全に差し替える。
9. commit・push先のフォークとhead SHAを確認する。上流へ誤ってpushしない。
10. 確認済み・未検証・残課題を分けて報告し、この文書や機能別の説明を更新する。

## 10. 未解決・未検証事項

- `aionui-browser` の実操作失敗（`No page selected`）。検索スキルでは回避したが、ブラウザ連携は直していない。
- 検索結果のページ本文取得、内容照合、複数ページを使う深い調査。現在の検証は検索結果と出典URL中心。
- SDK子エージェントへのホスト登録 `WebSearch` ツールの継承。
- GenAI以外のGLMサービス、Qwen / gpt-ossなどへの検索機能の適用。現行の自動有効化対象には含めていない。
- GenAIの全生成パラメータの実効性、過去の推論履歴の保存・再送・`clear_thinking` の組み合わせ。
- 各モデルの実際のサーバー側コンテキスト上限の自動検出。
- 最新upstreamへの追従、Developer ID署名・公証、Customの自動更新配信。

いずれも今回実装済みと扱わない。必要になった項目を別の作業として切り出す。
