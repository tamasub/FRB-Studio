# 文章テキストのズレ修正（2026-12-30）

## 症状

ただのテキストボックス（コントロール間の文章オブジェクト）にカーソルが来ると、
中の文字がほんの少し（下へ）ズレる。枠線を消した後も残っていた。

## 原因（実測）

プレビュー表示と編集中（子エディター）で、文字の箱が違っていた。

- `generic_editor/editor.css` の外側文書用ルール
  `.forge-document-body .ge-markdown-content>.frb-markdown-editor>.CodeMirror .CodeMirror-lines{padding-top:4px}`
  は子孫セレクタのため、文書の中にネストされた compact 子エディター
  （文章オブジェクト、グリッドセル等）の `.CodeMirror-lines` にも一致し、
  詳細度（クラス5つ）で compact 側の `padding:0`（クラス3つ）に勝っていた。
- プレビュー側にはこの padding が無いので、カーソルが入って子エディターが
  mount した瞬間に文字だけ 4px 下へ動いていた。
- 実CSS＋実CodeMirrorのヘッドレス再現で preview→editing の dy=+4px を再現し、
  修正後は dy=0 / dx=0 を確認した。

## 修正

1. `generic_editor/editor.css`: 外側文書の行だけに効くよう子チェーンに変更。
   `>.CodeMirror>.CodeMirror-scroll>.CodeMirror-sizer>div>.CodeMirror-lines`
   （ネストされた compact エディター全般への漏れが止まる）
2. `markdown_editor/markdown_editor.css`: 文章オブジェクト側にもガード追加。
   ホスト側シートが子孫ルールを再導入しても文章の文字がズレないよう、
   上記ホストルールより高い詳細度で `padding:0` を固定。
3. 契約テスト追加（`layout_flow_contract.test.mjs`）:
   ホスト側に子孫セレクタの漏れが無いこと、子チェーンであること、
   文章側ガードがあることを固定。修正前CSSでは落ちることを確認済み。

## 検証

- ヘッドレス再現（実CSS＋実CodeMirror、forge-document-body 構造）:
  修正前 dy=+4px → 修正後 dy=0px / dx=0px。
- 契約テスト: layout_flow 32/35 pass（失敗3件は変更前と同一の既存分、
  最小ツリー実行）。新規テスト pass。
- Windows実機は未検証。ZIPを `F:\FRB_Apps` に上書き展開して再起動し、
  Trial v2 で文章（111…等）にカーソルを入れたとき文字がズレないか確認してほしい。
  あわせて文書本文の先頭行の上余白（4px）が従来通りかも見てほしい。
