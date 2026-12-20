# NumberBox

数値入力コンポーネント。`components/number_box/` 三点セット
（`number_box.js` / `number_box.css` / `README.md`）＋契約テスト。

- editor_contract 登録型（type `number`、fence `number-box`）。
  Form / Markdown 両対応。既存 ViewDef の項目 Type `number` は
  そのまま NumberBox で表示される（従来の素の `<input type=number>` 置き換え）。
- 保存値は JSON の数値。既存 `type:'number'` の契約
  （options_core が有限の数値を要求、Registry の暗黙変換禁止）に合わせた。
  文字列では保存しない。
- 制約は項目定義資産（Validation Type 含む）側。
  既定は `studio.number.standard`（整数・小数可、必須）。
  年齢なら `studio.integer.non_negative` ＋ minimum 0 / maximum 150 のように、
  整数/小数・最小/最大は項目定義で決める。桁数（小数桁の固定）は
  `studio.decimal.fixed_scale` が draft・保存方式未確定のため今回は対象外。
- チェック内容はコンポーネントが知らない。mount の検証ポート
  `checkValue`（Logos 単項目チェック共通ルーチン）へ数値候補を渡すだけ。
- 入力途中: 空・`-`・`-.`・`.` は未完成として入力でき、値はまだ無い（null）。
  `1.` は値 1。数字・先頭の `-`・小数点 1 つ以外は入力時点で入らない。
  最大超過・整数定義への小数・非負定義への負数は入力時点で弾く。
  最小未満だけは入力途中（INCOMPLETE）として通し、最終判定
  （checkValidity / 保存）で弾く。最小値 10 の 1 文字目 `1` を
  打てなくしないため。
- 全角数字・全角マイナス・全角小数点は IME / 貼り付け時に半角へ正規化。
  IME 変換中は止めず、確定時に判定して不合格なら戻す。削除は止めない。
- 表示単位（歳・円など）は項目定義の `unit`、配置ごとの
  プロパティ定義値でも上書き可。桁区切り等の表示形式は入れていない
  （要確認事項）。
- 接続カタログは数値の葉を `valueKind:'number'` として扱い、
  種類の違うコンポーネントへの接続を拒否する。
- フォント・枠は string_field と同一（12px/1.35 Yu Gothic UI、
  ラベル 600、Markdown 内は本文継承）。
