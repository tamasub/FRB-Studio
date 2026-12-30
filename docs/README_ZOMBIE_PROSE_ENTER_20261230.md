# 選択削除→Enterで文章が復活する不具合の修正（2026-12-30）

## 症状

TextBox Component Trial v2.json で、文章オブジェクト「cccc」を選択して
Deleteキーで削除し、Enterを押すと、消えたはずの cccc が復活する。

## 原因

文章オブジェクトの編集は子Markdown Editorの中で行われ、確定までは
文書ソースに書き戻されない。

空になった状態でEnterを押すと、確定処理は「改行（break）操作」として
扱われる。その確定処理は、

- すでに改行があった場合: 「変更なし」として何も書き戻さない
- 改行がなかった場合: 元の文章に改行を付けて書き戻す

のどちらかだったため、子エディタの中で削除したことが確定に含まれず、
元の cccc がそのまま残った（＝ゾンビ復活）。

## 修正

`FRB_Studio/components/markdown_editor/markdown_editor.js` の
`_openFlowMarkdown` 確定処理（operation kind='break'）に、
「既存の文章オブジェクトで、元の文章が空でなく、現在値が空」の場合は
空の文章オブジェクト＋改行として書き戻す分岐を追加した。

- 削除した文章は復活しない
- 空になった行は空白行として残り、Enterでその次の行へ移動する
  （もともと空の行でEnterを押したときと同じ見え方）
- 保存形式・Form側・部品側は変更なし

## 検証

- 契約テスト追加:
  `layout_flow_contract.test.mjs` に
  「select-delete then Enter does not resurrect deleted prose (zombie cccc)」
  を追加。改行あり／なしの両方で、修正前は cccc が残ることを再現し、
  修正後は消えたまま・空白行＋改行・カーソルは改行の後ろ、を確認。
- 契約テスト全体（PC現行依存の最小ツリー）: 26/29 pass。
  失敗3件（field input ArrowRight／empty cursor overlay／Form arrows）は
  修正前と同一の既存分で、新規失敗なし。
- `node --check` 通過。ベースはPC現行直読
  （VerticalRowMove適用済み・VerticalRowCurrent適用済みと一致確認）。

## 実機確認のお願い

ZIPを `F:\FRB_Apps` に上書き展開して再起動し、Trial v2で
ccccを選択→Delete→Enterで、ccccが復活せず空白行になることと、
そのまま次の行で入力できることを確認してほしい。
Windows実機は未検証。
