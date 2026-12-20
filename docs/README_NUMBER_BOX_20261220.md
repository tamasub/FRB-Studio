# NumberBox 実装記録 2026-12-20

差分ZIP `FRB_NumberBox_20261220_diff.zip`。`F:\FRB_Apps` に上書き→アプリ再起動。
削除なし。BooleanBox の toggle サイズ直修正（38x22 / ノブ16 / left19）は
このZIPに含まれず、上書きされない。

## 変更

- 新規 `FRB_Studio/components/number_box/`（js/css/README三点セット＋契約テスト）。
  editor_contract 登録型（type `number`、fence `number-box`）、Form/Markdown 両対応。
  既存 ViewDef の項目 Type `number` は NumberBox 表示になる
  （従来の素の `<input type=number>` 置き換え。BooleanBox のような
  control 宣言による opt-in ではなく、number 項目全部が対象）。
- 数値系 Validation Type は既存資産を使用、新規資産なし。
  既定 `studio.number.standard`。整数は `studio.integer.signed` /
  `non_negative` / `positive`、計測小数は `studio.float.measurement`。
  `studio.decimal.fixed_scale`（金額等の固定小数桁）は draft・保存方式
  未確定のため対象外。
- 保存値は JSON の数値（既存 type number 契約に合わせた。文字列保存なし）。
  空は保存できない既存契約のため、既定定義は required＋nullable:false。
- 入力途中: 空・`-`・`-.`・`.` は未完成として入力可（値は null）、
  `1.` は値 1。数字・先頭 `-`・小数点1つ以外は入力時点で入らない。
  最大超過・整数定義への小数・非負定義への負数は入力時点で弾く。
  最小未満は INCOMPLETE（入力途中）として通し、最終判定で弾く
  （`single_item_check.js` の incomplete コードに
  `MINIMUM_BOUNDARY_VIOLATION` を追加）。
  全角数字等は半角へ正規化、IME 変換中は止めず確定時に判定、削除は止めない。
  指数表記（1e3）は入力できない。
- 表示単位は項目定義の `unit`（歳・円）、プロパティ定義値で上書き可。
  `single_item_check.js` の項目定義受け渡しに unit / placeholder を追加。
  桁区切り等の表示形式は入れていない（要確認事項）。
- 接続カタログ（`field_registry.js`）が数値の葉を `valueKind:'number'`
  として扱い、種類違い接続を拒否。
- Form ホスト（`editor.js`）: gather が数値/null を受け付けるよう変更
  （従来は文字列前提で `.trim()` していた）。旧来の `edit.min/max/step`
  宣言は項目定義が無い場合に検証ポートへ翻訳し、KEYPRESS 判定と
  保存時判定（options_core）を一致させた。step が整数なら
  `studio.integer.signed` として判定。
- 資産一覧（`markdown_assets.mjs`）に number_box の js/css を追加。
  右クリック→コンポーネント一覧にも自動で並ぶ（slash_menu は登録一覧由来）。
- 試用文書 `TextBox Component Trial.json` に項目定義 age
  （integer.non_negative、0〜150、単位 歳）と amount（同、0〜999999999、
  単位 円）、Form/Markdown 両方の欄、値 36 / 1200 を追加。
  既存欄・既存値は取り込み時点のものを保持。

## 試し方

ZIP上書き→アプリ再起動→TextBox Component Trial.json を開く。
Form 側・Markdown 側に年齢・金額欄が並ぶ。

- 年齢に 151 と打つ: 3文字目が入らない。1.5 の 5 も入らない。
  `-` の後の数字も入らない。
- 空にして保存: 弾かれる。「-」だけでも保存できない。
- 全角で ３６ と打つ/貼る: 36 になる。

## 検証

- 契約テスト新規（登録、フェンス往復、数値葉カタログと種類違い拒否、
  年齢の入力時/最終判定、最小未満 INCOMPLETE、単位・初期値受け渡し、
  入力途中テキスト、全角正規化、フォント、資産一覧、gather）＋
  既存 BooleanBox テストで回帰確認。結果は作業報告に記載。
- 変更 JS 全て node --check。
- Windows 実機（見た目、KEYPRESS、IME、貼り付け、保存、既存 number 項目の
  表示変化）は未確認。

## 要確認事項

- 桁区切り（1,200円表示）を入れるか。入れるなら表示だけ区切り、
  値は数値のまま、編集時は素の数字に戻す形が候補。
- 任意入力（空を保存できる数値項目）は既存 type number 契約では
  表現できない。必要なら null 保存の契約変更が先。
- 小数桁の固定（金額の 2 桁等）は decimal.fixed_scale 資産の
  保存方式確定待ち。
- 既存 number 項目全部が NumberBox 表示になる点（Boolean のような
  opt-in にするか）。
