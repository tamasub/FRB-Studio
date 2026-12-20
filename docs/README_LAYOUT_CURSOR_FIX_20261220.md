# Layout Cursor Fix (2026-12-20)

差分ZIPを `F:\FRB_Apps` に上書きしてアプリ再起動。削除なし。
boolean toggle直修正38x22・承認済み資産・Trial文書は含めていない。
PC現行ベース: LayoutMarkdownDeleteFix適用済み
（component_layout_manager.js / markdown_editor.js はPC現行と
バイト一致を確認してから変更）。

## tamasub要望3つへの対応

### 1. カーソルにフォーカスで背景が青くなる
原因は特定済み: ホストの汎用 `button:hover{background:var(--hover)}`
（generic_editor/editor.css、詳細度0-1-1）が、ハンドル自身の
`background:transparent`（0-1-0）に勝っていた。
配置管理CSSに状態規則を追加し、hover/focus/focus-visible/active
すべて背景透明にした。他のコントロール（表等）と揃う。

### 2. カーソル位置を少し右へ
実測: ハンドルは右端から8px内側始まり（right:-6px, width:14px）。
旧 left:6px はバーが右端の -2px..0（枠に密着）。
新 left:10px はバーが右端の +2px..+4px。枠とカーソルの間に
小さな隙間ができた。掴む領域14pxは不変。

### 3. カーソルの後ろに文字入力
縦バー（ハンドル）にフォーカスがある状態でスペース／通常文字を
打つと、コンポーネントの後ろに文章要素（contenteditable）が
配置フロー内に現れ、そのまま入力を続けられる。

- 配置順序: コンポーネント → 文章（text_after） → 改行スペーサー
  → 次のコンポーネント。文章は入力欄の行に下揃え、打ったスペースは保持。
- 保存形式: 配置関係として `text_after` 文字列。
  Form側は項目定義へ（commonConfigKeysに追加、プロパティ行は無し。
  size/break_afterと同じ流儀）、Markdown側はフェンスspec JSONへ。
  両側とも同じ配置管理機構 bind 経由なので姿は共通。
- 入力は手元で先に進み、500msアイドル／フォーカス外れで保存パッチを
  送る。Markdown側はパッチごとにフェンス書き換え＋グループ再構築が
  起きるため、1文字ごとに送ると文字落ちとIME変換破壊が起きる。
  再構築後は文章要素へフォーカス復帰（末尾カーソル）。
- 文章内でEnter: 文章保存と改行を1パッチで送る。
  空の文章でBackspace/Delete: 文章要素を消してカーソルへ戻る。
- 制限: ハンドル自体はボタンなので、IME変換は最初の1文字
  （ローマ字等）で文章要素ができてから。その後は通常のIME入力。

## 変更ファイル
- FRB_Studio/components/component_layout_manager/component_layout_manager.js
- FRB_Studio/components/component_layout_manager/component_layout_manager.css
- FRB_Studio/components/component_layout_manager/tests/component_layout_manager_contract.test.mjs
- FRB_Studio/components/markdown_editor/markdown_editor.js
  （文章要素へのフォーカス復帰のみ）
- FRB_Studio/components/markdown_editor/tests/layout_flow_contract.test.mjs
- FRB_Studio/components/editor_contract/field_registry.js
  （text_afterを共通配置キー化、文字列検証、空なら除去）
- FRB_Studio/docs/README_LAYOUT_CURSOR_FIX_20261220.md（本書）

## 検証
- 契約テスト29/29 PASS
  （配置管理25: 背景透明・バー位置・文字キー判定・text_after配置順序・
   bind入力→パッチ、Markdown 4: フェンス保存とフォーカス復帰含む）
- 変更JS node --check PASS
- Windows実機未確認: 背景が変わらないこと、バー位置の見え方、
  Form/Markdown両側での文字入力・保存→再読込の再現、IME入力。
  旧表示のままならWebViewキャッシュを疑うこと。
