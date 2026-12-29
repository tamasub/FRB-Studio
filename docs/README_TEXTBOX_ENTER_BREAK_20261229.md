# TextBox（Markdown）Enter改行修正（2026-12-29）

## 原因
TextBox（Markdown）は既に `break_after:true` だった。Enterは
`{break_after:true}` という同値patchを出し、Markdownホスト
`_applyFlowLayout` が「変化なし」で早期returnするため、何も起きなかった。
Shift+Enterはトグルなので効き、改行が解除されてユーザIDが横に来た。
Form側も同じ同値patch早期returnを持つが、改行済み項目で試す場面が
なかったため不具合に見えなかった。

## 修正
- component_layout_manager.js: 既に改行済みの単一行入力／ハンドルで
  Enterを押したら、同値patchではなく境界越え（onDocumentBoundary
  'after'）にする。未改行なら従来通り `break_after:true`。
  Shift+Enterトグル、Delete解除は従来通り。
- markdown_editor.js: `_fieldBoundary` の前進は、改行がある場合
  改行の先（after-break）に文書カーソルを開く。そこでもう一度
  Enterを押すと空行が挿入される（既存の文書カーソル仕様）。
- Form側は境界越え＝次フィールドへフォーカス（既存ポート）。

## 検証
契約テスト26/26（既改行Enterが境界越えになり同値patchを出さない
テスト追加）、node --check通過。Windows実機は未検証。

## 適用
ZIPを F:\FRB_Apps に上書き展開してアプリ再起動。
