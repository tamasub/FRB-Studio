# FRB_Assets と表示形式定義資産の正式化（2026-12-20）

## 意識合わせ
- FRB_AssetsフォルダーをLaunch配下に置く。運用上入口は必ずLaunch。
- 構造は師匠案＋format_definitions:
  `FRB_Launch/FRB_Assets/{dictionary,validation_types,property_definitions,event_definitions,exception_definitions,interface_contracts,guarantees,format_definitions}`
  空フォルダはREADMEで保持する。
- 名前空間が住所、解決基盤が実場所を知る。解決は下から上（文書内→アプリ固有→共通資産）。
- 言葉はプロパティ定義値・項目定義資産。

## 変更
- 新規 `FRB_Launch/FRB_Assets/` 一式。表示形式定義資産の正本は
  `FRB_Assets/format_definitions/format_def.json`（15形式）。
  IDは名前空間付き（`studio.format.integer` 等）、各形式と資産全体に
  承認フィールド（未承認から開始、`approved_by`/`approved_at` 空）。
- 旧 `FRB_Launch/config/format_def.json` は互換として残す（削除しない）。
  物理移動で既存参照を壊さないため、新住所を正本にし旧場所は
  互換フォールバックとして扱う判断:
  - サーバ `wagamamaDefinitions`（explorer/definitions の formats）は
    FRB_Assets側を先に読み、無ければ旧configへ落ちる。
  - `value_formatter.resolve` は旧ID（`integer`）を名前空間付き資産へ、
    名前空間付きIDを旧形状configへ、双方向に互換解決する。
    ViewDef `format_ref`・集計定義 `formats` の既存値はそのまま使える。
  - `value_formatter.resolveInLayers` が下から上への解決口
    （文書内→アプリ固有→共通資産）。
- ホスト（editor.js）が表示形式資産を取得し、mountで
  `formatDefinitions` として渡す。コンポーネントは外部を見に行かない
  （憲法20条）。サーバ静的配信に
  `/frb-assets/format_definitions/format_def.json` を追加。
  取得失敗時は素の数字表示に落ちる（値は壊れない）。
- カンマ編集の実証: 試用文書の金額項目定義 `amount` が
  `format: "studio.format.integer"` を参照。NumberBoxは表示/確定時に
  カンマ付き（130,000,000）、編集中（フォーカス時）は素の数字。
  保存値は数値のまま。カンマ付き貼り付け・全角カンマも受ける。
- 単位unitとsuffixの二重管理: 表示形式定義がsuffixを持つ場合は
  単位spanを隠す。金額はinteger（suffixなし）＋単位「円」のまま。
  unit自体の資産側への一本化は要確認事項。
- 項目定義の `format` 参照は単項目チェック共通ルーチンの
  `itemDefinitionFor` 経由でコンポーネントへ届く。
  NumberBoxのプロパティ定義に「表示形式」行を追加。

## 試し方
ZIPを `F:\FRB_Apps` に上書き→アプリ再起動→
`FRB_Launch/examples/forge/TextBox Component Trial.json` を開く。
金額欄（Form/Markdown）が 130,000,000 と見え、クリックで素の数字に
なり、離れるとカンマ付きに戻る。値は数値のまま。

## 検証
- 契約テスト24/24 PASS（value_formatter 9件＋NumberBox 15件。
  名前空間・承認・旧ID互換・下から上解決・カンマ表示を含む）。
- fake DOMスモーク: 表示 130,000,000 → フォーカスで素の数字 →
  入力 → blurでカンマ付き、値130000001を確認。
- 変更JS全て node --check PASS。

## 未確認・要確認
- Windows実機（表示、フォーカス/blur、貼り付け、保存、集計側formats）。
- unit（項目定義側）とsuffix（表示形式資産側）の一本化先。
- Validation Type Registry等の他資産のFRB_Assets移行時期。
- 表示形式資産の承認（現在は未承認）。
