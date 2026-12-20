# BooleanBox 2026-12-20

Boolean項目コンポーネント `components/boolean_box/`（js/css/README三点セット＋契約テスト）を追加した差分。F:\FRB_Apps に上書きしてアプリ再起動。削除なし。

## 意識合わせ

- 1フォルダでBooleanのUI全部: `control: toggle`（トグルスイッチ、丸ノブ）/ `checkbox` / `radio`（はい・いいえ）。toggleはその中の1つの見せ方。
- 既存ViewDef流儀の継承: 項目Type `boolean` は既存、見せ方切り替え口 `control` も既存（combobox/listbox/radio）。boolean項目に `control: toggle / checkbox / radio` を足す形。データと項目定義資産はそのまま、controlを変えたらUIが変わる。値は `true`/`false` 不変。
- `control` 無しの既存boolean項目は従来の有効/無効セレクトのまま（勝手に姿を変えない）。
- 表示名（`true_label`/`false_label`）と初期値（`default_value`）は項目定義側。ホストがmountインターフェース経由で渡す（憲法20条）。プロパティ定義値での配置ごと上書きも可。
- 単項目チェックは共通ルーチンのみ（憲法21条）。Boolean用Validation Typeは既存資産 `studio.boolean.standard` があったので新規資産は作っていない。候補値は検証ポート `checkValue` 経由、REJECTは受け付けない。
- 未選択: toggle/checkboxは無し（初期値は項目定義の `default_value`、無ければfalse）。radioは未選択（null）があり得て、必須チェックが意味を持つ。必須の項目定義は `required: true`＋`nullable: false` 併記（required単独ではnullable未解決でUNRESOLVEDになることを実測確認）。`false` は必須でも合格。
- フォントはstring_fieldと実測一致（12px/1.35 'Yu Gothic UI'系、ラベル600、Markdown内は本文継承）。

## 変更

- 新規 `components/boolean_box/boolean_box.js` / `boolean_box.css` / `README.md` / `tests/boolean_box_contract.test.mjs`
  - editor_contract登録型（type `boolean`、fence `boolean-box`、valueKind `boolean`、emptyValue `false`）。Property Gridに「見せ方 (control)」「true/falseの表示名」「項目定義」行。
- `components/editor_contract/field_registry.js`
  - 接続カタログがBoolean葉も扱う。戦略の `valueKind` と違う種類の葉には接続できない（TextBoxがBoolean葉へ書く事故を防ぐ）。
  - `control` の形チェック、`validateItemValue` へ既定制約の受け渡し。
- `components/editor_contract/single_item_check.js`
  - 項目定義解決が表示名・初期値も一緒に運ぶ。既定制約（Booleanの `nullable:false` 等）を項目定義の下に敷く。
- `components/generic_editor/editor.js`
  - 戦略が `handlesField` で対象を絞れる（control無しbooleanは従来UI）。項目定義をmountへ渡す。接続の読み書きが値の種類を見る。保存時のboolean変換が真偽値をそのまま受ける。
- `components/generic_editor/markdown_assets.mjs` — boolean_boxのjs/cssを資産一覧へ。
- `components/generic_editor/document_core.mjs` — 保存ゲートが値の種類と既定制約を見る。
- `components/markdown_editor/markdown_editor.js` — 接続の読み書き・設定・原文検証が値の種類を見る。未保存の新規接続は戦略のemptyValueから始まる。
- 試用文書 `FRB_Launch/examples/forge/TextBox Component Trial.json`
  - 項目定義 `published`（公開する、studio.boolean.standard、必須、表示名 公開/非公開、初期値false）を追加。
  - Formに toggle/checkbox/radio の3欄、Markdownにも同じ3欄。control違いで見比べられる。
  - 注意: 試用文書は上書きされる。既存欄の値は取り込み時点のものを保持した。

## 試し方

1. ZIPを F:\FRB_Apps に上書きしてアプリ再起動。
2. TextBox Component Trial.json を開く。Form側とMarkdown側に 公開する の toggle/checkbox/radio が並ぶ。
3. 歯車（プロパティ）で「見せ方 (control)」を変えると、その場でUIが変わる。値は変わらない。
4. radioを未選択のまま保存できる状態は作れない（選択済みの値しか無いため）。必須の弾きは契約テストで確認済み。

## 検証

- 契約テスト `components/boolean_box/tests/boolean_box_contract.test.mjs`（登録、control検証、フェンス解析、Boolean葉カタログと種類違い接続の拒否、studio.boolean.standardの必須・未選択判定、表示名・初期値の受け渡し）。
- 既存の単項目チェック契約テストも再実行。
- 変更JS全て `node --check`。
- Windows実機（見た目、クリック、Property Gridでのcontrol切替、保存）は未確認。
