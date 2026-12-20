# Keyboarder Ex 共通パス入力部品

- `path_field.js / path_field.css`: ラベル、パス入力、選択ボタン、起動・終了・値通知を共通化。選択ダイアログ本体は既存の `FRBKeyboarderExWeb`、ボタン群は `FRBMarkdownCore.componentControls`、設定は既存の `FRBPropertyGrid.dialog` を利用。
- Form: 従来の `type: "file-select"` を使用。右上に設定ボタンのみ。開いている DataJSON 内の直接定義 `view_def` のみ編集可能。外部/ID参照ViewDef、読取専用項目は参照表示。データソースは既存の Form 定義で固定。
- Markdown: Forger JSON の最上位 body で「コンポーネント → Keyboarder Ex」。右上は原文コピー・原文表示・設定ボタン。データソースを設定可能。設定は Markdown のフェンス、値は同一 JSON の指定文字列パスに保持。
- Form保持項目、予約キー、配列、数値・オブジェクトの上書きは禁止。未存在のオブジェクト階層・文字列項目は作成可能。部品の削除・接続先変更では旧データを削除しない。複数のMarkdown部品が同一パスを共有する場合は画面内で同期。
- 設定を適用しても保存まではファイルを変更しない。従来の外部変更検出に従う。既存のパス選択（ドライブ、Files Expルート、現在値、指定パス、選択モード、コンテキストメニュー、/、検索キー）を再利用。
- 本文部品は最上位の閉じたフェンスのみ。通常の .md、ネストした Markdown、他ファイルのデータ接続は今回対象外。Markdownへの形式変換はJSON接続の喪失を警告する。
- フォルダパスの保存形式は従来の file-select と同じ（ユーザープロファイル配下はポータブル表記）。実際の forger_image_roots.json は変更せず、試用用のコピーを同梱。既存設定ファイルをそのまま開く仕組み・画像ルートの増減・絶対パス保存の要否は次段階。

## 試用

FRB Launch → Forger で `examples/forge/Keyboarder Ex Component Trial.json` を開く。
1. Form、Markdownの入力部品を比べる。マウスオーバーで共通ボタン群が見える。
2. Markdown本文の空行で右クリック → コンポーネント → Keyboarder Ex。
3. 挿入した部品の歯車でデータソース・ラベル・選択モード・開始位置などを設定し、保存する。
4. Formの歯車でも同じProperty Gridが開く。設定を適用し、保存、再読込する。
5. 選択アイコンにフォーカスし、/ で開く。矢印・検索入力でフォルダーを選択する。

## テスト

Node: `node --test FRB_Studio/tests/option_settings/keyboarder_ex_component.test.mjs FRB_Studio/components/keyboarder_ex_web/tests/*.test.mjs FRB_Studio/components/property_grid/tests/property_grid.test.mjs FRB_Studio/tests/option_settings/document_core.test.mjs FRB_Studio/tests/option_settings/forge_action.test.mjs`

ブラウザ確認は実行環境に Chromium 実体がなく未実施。Windows Qt 上の外観・キー配送を要確認。

対象テスト45件 PASS。周辺回帰98件中92件 PASS、6件は添付ZIPの未変更状態でも同じ失敗（Logos旧CSS期待値1件、DOMスタブ不足1件、添付ZIPに存在しないフィクスチャ4件）。今回新規の失敗なし。

実ブラウザ確認用: `node FRB_Studio/components/keyboarder_ex_web/tests/path_field_browser_smoke.mjs`（Chromium実体が必要）。
