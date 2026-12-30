# 空行から下矢印で降りられない問題の修正（2026-12-30）

## 症状

TextBox Component Trial v2.json で、bbbb から下矢印で空行（cccc を
削除した後に残った空の文章オブジェクトの行）に降りた後、もう一度
下矢印を押しても下に降りられなかった。

## 原因

index は行ではなく、文書行グループ内のオブジェクトの並び順で管理
されている。`markdown_editor.js` の `nav()` は移動前に着地 index を
補正していた。

- draft に文字がある場合: 確定でオブジェクトが1つ挿入されるため `+1`
- 文章を空にした場合: 確定でオブジェクトが消え、後ろの index が
  1つ繰り上がるため `-1`

ところが `-1` 補正は「最初から空で未変更」の文章オブジェクトにも
無条件で効いていた。その場合、確定処理は
`if(!operation&&value===original)return null` で何も書き換えず、
オブジェクトは消えない。それでも補正だけが効くため、着地先が
「次の行」から「空行自身」に巻き戻り、カーソルが同じ行に残って
いた。ゾンビ cccc 修正で空の文章オブジェクトが空白行として残る
ようになり、この経路が表に出てきた。

## 修正

最小手として、補正条件を絞っただけ。行概念での index 管理への
作り直しはしていない。

```js
// 変更前
const delta=isDraft&&value!==''?1:!isDraft&&value===''?-1:0;
// 変更後
const delta=isDraft&&value!==''?1:!isDraft&&value===''&&original!==''?-1:0;
```

- 最初から空・未変更: 補正なし（オブジェクトが残るため）
- 編集中に文字を消して空にした: 従来通り `-1`
  （確定でオブジェクトが実際に消えるため。補正を無くすと
  着地先が1つずれて次のオブジェクトを飛ばす）
- draft に文字あり: 従来通り `+1`

保存形式・Form 側・部品側・幾何判定（verticalRowTarget）は不変。
同じ `nav()` を通る左右移動にも同じ条件が効く。

## ZIP 内（3件）

- `FRB_Studio/components/markdown_editor/markdown_editor.js`
- `FRB_Studio/components/markdown_editor/tests/layout_flow_contract.test.mjs`
- `FRB_Studio/docs/README_EMPTY_PROSE_ROW_DOWN_20261230.md`（本書）

ベースは PC 現行直読（ゾンビ cccc 修正適用済み）。

## 検証

- 回帰テスト追加1件
  `ArrowDown leaves an originally-empty prose row; deleted-in-session still shifts`
  - bbbb → 下で空行 → 下で次の部品（Keyboarder 相当）の先頭に着地し、
    ソースは無変更であること
  - 逆側のガード: cccc を編集中に消して空にしてから下で、
    cccc は復活せず、次の部品を飛ばさずに着地すること
  - 修正前は前半が失敗（空行に巻き戻る）して症状を再現、修正後 pass
- `layout_flow_contract.test.mjs` 全体は最小ツリー実行で 26/30 pass。
  失敗4件は変更前と同一の既存分（field input ArrowRight /
  legacy migration remap / empty cursor overlay / Form arrows）で、
  本変更による新規失敗なし
- `node --check` 通過

## 実機確認のお願い（未検証）

ZIP を `F:\FRB_Apps` に上書き展開して再起動し、Trial v2 で
bbbb から下矢印で空行へ、もう一度下矢印で Keyboarder Ex の行へ
降りられるか確認してほしい。あわせて、文章を選択削除してから
下矢印でも次の行へ降りられること（飛ばさないこと）も見てほしい。
Windows 実機・IME は未検証。
