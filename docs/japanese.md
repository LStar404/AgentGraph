<p align="center">
  <img src="../plugins/agentgraph/assets/icon.svg" width="64" height="64" alt="">
</p>
<h1 align="center">AgentGraph</h1>
<p align="center"><strong>Codex、Antigravity、DeepSeek Harness でプロジェクトの進捗を追跡</strong></p>
<p align="center">
  <a href="../README.md">简体中文</a> · <a href="english.md">English</a> · <strong>日本語</strong>
</p>
<p align="center">
  <a href="https://makery666.github.io/AgentGraph/?lang=en#demo">デモ（英語）</a> ·
  <a href="#インストール">インストール</a> ·
  <a href="https://github.com/makerY666/AgentGraph/releases/latest">ダウンロード</a> ·
  <a href="../VALIDATION.md">動作確認（中国語）</a> ·
  <a href="../LICENSE">MIT</a>
</p>

**コミットが 3 件増えたのに、完了数が変わらない。** 記録を更新し忘れたのか、まだテストが通っていないのか。AgentGraph は、タスクの依存関係と完了時の検証記録をローカルのグラフにまとめます。

```mermaid
flowchart LR
    A["観測データの取り込み済み"] --> B["過去データの再生<br/>時刻の欠損で中断"]
    A --> C["潮位の補正済み"]
    B --> D["予報誤差の評価<br/>再生の完了待ち"]
    C --> D
```

## インストール

利用する環境に合ったパッケージを選び、[リリースページ](https://github.com/makerY666/AgentGraph/releases/latest)の `.sha256` ファイルと照合してください。画面はビルド済みです。同じ作業フォルダーを開いても、タスクはアプリごとに別々に保存されます。

| 対応環境 | ダウンロード | 進捗の確認方法 |
| :--- | :--- | :--- |
| Codex デスクトップ版 | [汎用パッケージ](https://github.com/makerY666/AgentGraph/releases/latest/download/AgentGraph-Codex.tar.gz) | 固定した会話を開き、プロジェクトを選択 |
| Antigravity 2.34 以降 | [プラグイン](https://github.com/makerY666/AgentGraph/releases/latest/download/AgentGraph-Antigravity.tar.gz) | サイドパネル、または会話内の進捗カードを開く |
| DeepSeek Harness 0.3 系 | [プラグイン一式](https://github.com/makerY666/AgentGraph/releases/latest/download/AgentGraph-DeepSeek.tgz) | サイドバー、または既存の会話の入力欄下にある進捗表示をクリック |

<details>
<summary><strong>Codex でダッシュボードを固定する</strong></summary>

Git、Node.js 24 以降、プラグインに対応した Codex CLI が必要です。

```sh
codex plugin marketplace add makerY666/AgentGraph
codex plugin add agentgraph@agentgraph-local
```

汎用パッケージを使う場合は、上のコマンドの代わりに、隠しフォルダー `.agents` を含めて展開し、ルートで `node install.mjs` を実行します。展開したフォルダーは残してください。

デスクトップ版で一度だけ「AgentGraph のプロジェクト一覧を作成し、会話を固定してください」と依頼します。固定には会話管理ツールが必要です。パネルを閉じても、固定した会話のリンクから開き直せます。

</details>

<details>
<summary><strong>Antigravity に追加する</strong></summary>

パッケージを展開し、`plugin.json` があるフォルダーで Node.js 24 以降を使って `node install.mjs` を実行します。必要に応じてプラグインの MCP サーバーを再起動してください。常に進捗を表示するにはサイドパネルを使います。CLI と IDE ではテキスト形式のツールのみ利用できます。

</details>

<details>
<summary><strong>DeepSeek Harness のデスクトップ版とウェブ版</strong></summary>

デスクトップ版のプラグイン追加メニューでサードパーティー製プラグインのインストールを選択します。`.tgz` ファイルを展開せずに絶対パスを入力し、インストール後に有効にしてください。旧版 1.5.3 で `{}` しか表示されない場合は、旧版を削除してから 1.5.4 をインストールします。新規の空の会話には進捗が表示されない場合があります。

ウェブ版は別のプロファイルを使います。ダウンロード先で次のコマンドを実行してください。

```sh
dsh plugin --profile web add ./AgentGraph-DeepSeek.tgz
```

</details>

### 最初のタスクを登録する

プロジェクトの会話で次のように依頼してください。パネルから直接編集することもできます。

```text
AgentGraph に現在の計画を登録してください。既存のタスク ID を再利用し、並行して進められる作業と前提条件のある作業を整理してください。節目ごとにテスト結果、作業を妨げている要因、次の手順を記録してください。
```

## 進捗の読み方

架空の海岸観測プロジェクトでは、12 地点のうち 2 地点で時刻の記録が欠けています。潮位の補正は先に進められますが、予報誤差の評価には過去データの再生も必要です。[英語のデモ](https://makery666.github.io/AgentGraph/?lang=en#demo)でコミットを模擬しても、完了数は **1/4** のままです。

- **集計方法**　末端のタスクだけを数えます。親タスクとの二重計上を避け、中止した項目やアーカイブした計画は除外します。
- **検証記録**　完了時にはテスト結果などの記録が必要です。受け入れ条件を満たすかどうかは利用者が判断します。
- **更新の遅れ**　Codex の一覧では、タスクの最終更新後にリポジトリに変更があると確認を促します。コミットだけでタスクが完了になることはありません。

## 更新の停止とデータの扱い

ユーザーまたはアシスタントがタスクを更新すると、一覧とグラフは約 2 秒ごとに変更を確認します。インストール前の会話でツールが使えない場合は、新しい会話で試してください。

パネルを閉じても更新は続きます。停止するには各アプリのプラグイン管理画面で無効にしてください。DeepSeek Harness での表示名は `dsh-agentgraph` です。再び有効にすると記録を引き継げます。

ローカルのデータベースやエクスポートには平文の情報が含まれます。ツールの出力がモデルに渡る場合があるため、機密情報は入力しないでください。

[不具合の報告](https://github.com/makerY666/AgentGraph/issues) · [非公開での報告](../SECURITY.md) · [MIT ライセンス](../LICENSE)
