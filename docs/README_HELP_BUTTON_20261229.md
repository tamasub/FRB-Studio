# HelpButton + 検索対象の方式combo標準化（2026-12-29）

## 設計（tamasub）

- ヘルプボタンだけのコンポーネントとしてカプセル化する。後で表示方式を変えたくなっても修正は一か所で終わる。
- `guidance` プロパティに値が入っていたら、コンボの右横に「？」ボタンが出る。横に置く責務はcombobox側。
- マウスオーバーでガイダンス表示。？ボタンとガイダンスウィンドウからマウスが離れたら閉じる。
- クリック固定しない方式がデフォルト（クリックしても開いたままにならない）。
- ガイダンスはMarkdownエディターのReadonly表示（`FRBMarkdownCore.render(..., {readOnly:true})`）。

## 変更

- 新規 `FRB_Studio/components/help_button/`（js/css/契約テスト）
  - `FRBHelpButton.mount(host, {guidance, title})` → `{button, popup, isOpen, close, update, destroy}`
  - ホバーで開き、ボタンとポップアップの両方から離れたら閉じる（隙間を渡るための猶予250ms）。
  - キーボードフォーカスでも開き、Escape/blurで閉じる。guidanceが空ならボタン自体を隠す。
- `combo_box.js`: `spec.guidance`（Markdown文字列）対応。値がある時だけ右横にHelpButtonを置く。プロパティ画面にガイダンス行。`updateSpec` で表示追従。
- `markdown_assets.mjs`: help_buttonをcombo_boxより前に読み込む（Form/Markdown両ホスト共通のmanifest経由）。
- `enum_definitions/enum_def.json`: `studio.enum.option_search_scope` 登録
  （registered=登録フォルダー（標準）/ configured=指定フォルダーのみ / off=索引を使用しない、承認は未承認）。
- Launchオプション設定 `file_index_options_view_def_v0_1.json`:
  - `index_mode`（検索対象の方式）を旧 `select` から標準 `combobox` へ。`enumRef: studio.enum.option_search_scope`、optionsは互換スナップショット（{cd,name}）、`guidance` にMarkdown説明。
  - 旧 `_index_mode_help` 情報フィールド（readonly textarea＋クリックで開閉）は削除。保存値（registered/configured/off）は不変。
- `name_dictionary/component_types.json`: `help_button` 名前登録、combobox note更新。

## 使い方（フェンス例）

```combo-box
{
  "type": "combobox",
  "dataPath": "$.data",
  "field": "index_mode",
  "caption": "検索対象の方式",
  "enumRef": "studio.enum.option_search_scope",
  "guidance": "- **登録フォルダー（registered）**：Launchに登録したフォルダーを検索対象にします。",
  "size": "M"
}
```

## 検証

- 契約テスト26/26 pass（help_button 6件＋combo_box 20件、PC現行依存を取得した最小ツリーで実行）。
  - ホバー開閉、クリックで固定されない、ボタン→ポップアップ移動で開いたまま、Readonly Markdown描画、空guidanceでボタン非表示、focus/Escape。
  - guidance付きcomboboxで右横に？ボタン、guidance無しでは出ない、updateSpecで消える。
  - `studio.enum.option_search_scope` のCD/名称解決、名称は値にならない、オプション設定ViewDefの標準化（旧ヘルプフィールド無し）。
- 全JS `node --check`、JSON妥当性確認済み。
- 未検証: Windows実機（WebView2）でのホバー表示位置・閉じ方、オプション設定画面（ファイル検索タブ）の見た目と保存ラウンドトリップ。

## 適用

ZIPを `F:\FRB_Apps` に上書き展開してアプリ再起動。
