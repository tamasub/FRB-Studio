# Generic Editor

ViewDef対応汎用エディターの正本。FRB_Studio/components/generic_editor/ に配置する。

- editor.js: 入力コントロール生成・値収集。現段階では option_settings のDOM/APIに依存する。
- editor.css: 既存UIのスタイル。
- field_contract.mjs: ViewDefフィールド・表示条件の共通解決。Node側からも利用する。

今回の変更は配置整理のみ。独立APIやMarkdownエディターの実装は次段階。
option_settings/web/index.html と server.mjs は利用側に残す。HTTPの /editor.js, /editor.css, /field_contract.mjs は従来どおり。旧web配下の3ファイルは削除する（互換コピーは置かない）。

テスト: Studioルートから `node --test tests/option_settings/*.test.mjs`。

## 次段階の位置づけ

`../editor_contract/` の共通契約を使い、個別コンポーネントを組み合わせる側となる予定。
`../text_editor/` と `../markdown_editor/` はその最初の実装候補。
現時点では既存の内部コントロール生成・値収集を維持する。詳細は `../README.md` を参照。

## Markdown接続 Draft
`textarea`（既存の読取専用ヘルプを除く）と `markdown-editor` は同じ Markdown Editor を使用。Markdown原文をJSON文字列として保存し、保存前に子セルの編集を確定する。既存Option SettingsのAPIと所有範囲・リビジョン検査を再利用。
`start_experiment.bat` で専用ViewDefを展開し、実際のGeneric Editorを起動する。保存先 `%LOCALAPPDATA%/FRBStudio/GenericEditorExperiment/user/markdown_demo.json`。Launch本番設定・DBへの書き込みなし。Python 3.10+、Node が必要。DB探索は実験ホストで明示登録されたLaunch Indexのみ。通常のOption SettingsホストではDB未登録。
