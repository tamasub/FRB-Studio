# Row上下 / Column左右（2026-12-31）

tamasubのイメージに合わせて、RowとColumnの向きを入れ替えた。

- **Row = 上下**（子を縦に積む）
- **Column = 左右**（子を横に並べ、狭い領域では折り返す）

従来は逆（Row=左右、Column=上下）だった。CSSの `flex-direction` の名前（row=横、column=縦）とは逆の命名になるので、契約テストで固定した。

## 変更ファイル

- `FRB_Studio/components/row_component/row_component.css`
  - `.frb-layout-row` を `flex-direction:column` の縦積みに変更（旧Columnの規則）。
- `FRB_Studio/components/column_component/column_component.css`
  - `.frb-layout-column` を横並び＋折り返し、子 `flex:1 1 140px` に変更（旧Rowの規則）。
- `FRB_Studio/components/layout_core/layout_core.js`
  - 挿入テンプレートの文言を交換。Rowは上段/下段、Columnは左側/右側。
- `FRB_Studio/components/layout_core/README.md`
  - 向きの説明を新しい意味に更新。
- `FRB_Studio/components/layout_core/tests/row_column_direction_contract.test.mjs`（新規）
  - CSSの向きとテンプレート文言が名前と一致することを固定。
- `TextBox_Component_Trial_v7.json`（ZIPルート）
  - v6の続き。Row内のBoxが上/下、Column内のコントロールが左/右に並ぶ確認用。

保存形式・タグ名（`<row>` / `<column>`）・部品のマウントや文書カーソルの仕組みは不変。既存文書の `<row>` は上下、`<column>` は左右として表示されるようになる（意味の入れ替えそのものが今回の変更）。

## 検証

- 契約テスト新規3件 pass。変更前のCSS/テンプレートに対しては失敗することを確認済み。
- `node --check` 通過（layout_core.js）。
- ベースはPC現行直読（layout_core.js / row・column CSS / layout_core README）。
- Windows実機は未検証。

## 確認手順

ZIPを `F:\FRB_Apps` に上書き展開して再起動し、`TextBox_Component_Trial_v7.json` を開く。
Row内の上のBox/下のBoxが上下に、Column内の左テキスト/右数値が左右に並ぶこと。
右クリック→コンポーネント→Row / Column の挿入テンプレート文言（上段・下段 / 左側・右側）も確認。
