# BooleanBox

Boolean項目のコンポーネント。1フォルダでBooleanの見せ方全部をサポートする。

- `control: "toggle"` — トグルスイッチ（丸ノブ、OFFグレー / ON色付き）
- `control: "checkbox"` — チェックボックス
- `control: "radio"` — はい / いいえ（表示名は項目定義側）

データと項目定義資産はそのまま、ViewDef側（Form項目定義、またはMarkdownフェンスのプロパティ定義値）の `control` を変えるだけでUIが変わる。値は常に `true` / `false`。

## 責務

- editor_contract登録型（type `boolean`、fence `boolean-box`）。Form / Markdown両対応。
- 単項目チェックは共通ルーチンのみ（憲法21条）。既定のValidation Typeは既存資産 `studio.boolean.standard`。候補値はmountオプションの検証ポート `checkValue` に渡し、REJECTなら変更を受け付けない。チェック内容は知らない。
- 項目定義（表示名 `true_label` / `false_label`、初期値 `default_value`）はホストがインターフェース経由で渡す。外部を見に行かない（憲法20条）。プロパティ定義値の `true_label` / `false_label` は配置ごとの上書き。
- 保存はホストの責務。コンポーネントは保存先を知らない。

## 未選択の扱い

- toggle / checkbox: 未選択は無い。値が無い場合は項目定義の `default_value`、無ければ `false` から始まる。
- radio: 未選択（`null`）があり得る。必須にしたい項目定義は `required: true` と `nullable: false` を併記する（`required` 単独ではStudio共通ルーチンがnullable未解決としてUNRESOLVEDを返すため）。未選択のまま保存しようとすると単項目チェックで弾かれる。
- `false` は必須でも合格する。「必須」は「答えたこと」であって「trueであること」ではない。

## 既存boolean項目との関係

`control` を書いていない既存のboolean項目は、従来の有効/無効セレクトのまま変わらない。`control: toggle / checkbox / radio` を書いた項目だけがBooleanBoxになる。

## フォント

string_fieldと同一（12px/1.35 'Yu Gothic UI'系、ラベル600）。Markdown内では本文フォントを継承する。
