# Layout Manager キー受け取り修正（2026-12-20）

## 症状
- Form上コントロールにフォーカスを当ててEnterで改行しようとすると、
  Markdownエディター側で改行が行われる。改行（break_after）ができない。
- プロパティグリッドの「幅サイズ（空=共通ViewDef）」「後で改行」が
  ややこしいので要らない。

## 原因
- 配置操作のキーは右端ハンドルにフォーカスがある時だけ効く形だったが、
  ハンドルの pointerdown が preventDefault するため、クリック/ドラッグ
  してもハンドルにフォーカスが移らなかった。実フォーカスは直前の場所
  （Markdown文書ではCodeMirrorの隠しtextarea）に残り、Enterが
  Markdownの改行として処理されていた。
- 入力欄（単一行）にフォーカスがある時のEnterには配置操作が無かった。

## 修正（配置管理機構のみ、汎用）
キー操作のフォーカス位置を2つに明確化した。
- 単一行入力欄：Enterで後ろに改行（break_after）。
  Delete/Backspace/←→は文字編集のまま。IME変換中のEnter、Shift/Ctrl/
  Alt付きEnterでは改行しない。
- 右端ハンドル：Enterで改行、Delete/Backspaceで改行解除、←→で幅分類。
  クリック/ドラッグでハンドル自体にフォーカスが移る。
- それ以外（歯車ボタン、Booleanトグル、checkbox/radio、textarea、
  select）は従来通りのキー動作。

実装は wrap の keydown キャプチャ。入力欄自身の stopPropagation より先、
祖先のCodeMirrorより先に配置キーを消費し、Markdown側へ届かせない。
ハンドル（button）のclickも握りつぶし、ホストへ伝播させない。

## プロパティグリッド
- 「幅サイズ」「後で改行」の行を外した（field_registry の
  commonProperties はラベルのみ）。
- 保存済み size / break_after は維持される。永続化キー
  （commonConfigKeys）には残してあり、プロパティ適用で消えない。
- 注意：文書内サイズを外して共通ViewDefを確認する操作は歯車からは
  できなくなった。当面は文書JSONの size を外して確認する。

## 変更ファイル
- FRB_Studio/components/component_layout_manager/component_layout_manager.js
- FRB_Studio/components/component_layout_manager/tests/component_layout_manager_contract.test.mjs
- FRB_Studio/components/editor_contract/field_registry.js
- FRB_Studio/docs/README_LAYOUT_MANAGER_KEY_FIX_20261220.md

boolean toggle直修正38x22、承認済み資産、Trial文書は含めていない。

## 検証・未確認
- 契約テスト19/19 PASS（キー分類、入力欄Enter、ハンドル操作、
  キャプチャ消費、プロパティ行削除と保存値維持、fake DOMでのbind）。
- node --check PASS（変更JS 2件）。
- Windows実機未確認：TextBox Component Trial.jsonで、Form入力欄Enterで
  改行が付きMarkdown側に改行が入らないこと、ハンドルクリック後の
  Enter/Delete/←→、歯車プロパティに幅/改行行が無いこと、保存→再読込。
