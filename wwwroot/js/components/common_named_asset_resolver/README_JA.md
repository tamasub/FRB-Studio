# 共通名前資産解決基盤 — common_named_asset_resolver

2026-12-20 / 初期実装

## 責務

- 名前資産IDと受領済みの定義・スコープ／優先順位から資産を解決する。
- 名前空間の解決、明示された別名の解決、名前付き定義の重複判定を一箇所に集約する。
- Nodeホストの固定的な資産IDから実ファイルへの対応は `asset_sources.json` に定め、`asset_sources.mjs` が解決する。
- 解決基盤は項目の意味、制約チェック、書込権限、値の描画、レイアウト、Data Pathに責務を広げない。解決不能時の業務的な扱いは各呼出契約が決める。

## 配置と利用

```text
共通名前資産解決基盤 (common_named_asset_resolver)
  common_named_asset_resolver.js   ブラウザ・Node・Node VM共通の定義探索
  asset_sources.json              論理資産ID → 配置ルート＋相対パス＋旧URL
  asset_sources.mjs               Node側のファイル解決・読取アダプター
  tests/                          期待値と実際値を比較するテスト
```

例: ForgerのUIは `/frb-named-assets/studio.format.registry` を要求する。サーバーは登録資産IDを受け取り、設定済みの候補を探索する。
直接のファイルパスをUIに記述しない。FRB_Assetsの配置が変わっても設定の変更で解決する。

| 資産ID | 配置 | 互換 |
|---|---|---|
| studio.validation_type.registry | studio/data/json/config/validation_type_registry_v0_1.json | 旧URL |
| studio.format.registry | launch/FRB_Assets/format_definitions/format_def.json | 存在しない場合だけsystem/format_def.json、旧URL |
| studio.rules.forger_constitution | launch/FRB_Assets/_rules_docs/forger_constitution_doc.json | 旧URL互換。正本は読む文書（view_def + body Markdown文字列 + boolean_value承認トグル）で、旧構造化資産の rules[] は持たない |
| studio.view_def.defaults | system/view_def_defaults.json | Nodeホスト内限定 |

`studio` = Studioのルート、`system` = Launch/config、`launch` = systemの親。資産の物理位置は設定だけで変更できる。未登録IDを任意のファイルパスとして扱わない。破損した正本や権限エラーは別ファイルで隠さない。

## 今回吸収した名前探索

- 項目定義: 明示された common./studio. は共通、その他は文書内。共通定義が渡されていない場合は UNRESOLVED_COMMON。新たな共通項目定義カタログを作成したわけではない。
- Format: 明示ID・宣言済みの別名、文書→アプリ→共通、層ごとの型既定値。未知のFormatに対するRAW表示は既存表示契約の責務。
- FieldType、FieldGroup、Enum: Studioの名前空間探索と旧短縮名の先着順。明示名前空間が異なる名前空間にフォールバックしない。従来の /api/defs・/api/data に対する相対名→basename互換探索を一箇所に集約。
- ViewDef: Forger文書内のフラットな view_def_id 探索。参照ID、既存ガード、Data Pathは変更しない。
- Validation Type: 定義配列から一意IDを解決。重複・未登録時の診断はFieldContractResolverとSearchCapabilityResolverが引き続き担う。
- Forger Nodeホスト、探索ViewDef、わがままセット、Logos Nodeサービス、ChangeSetの資産読取を設定ベースに変更。
- FieldType／FieldGroup／Enumのキャッシュキーに文書内定義を含め、異なる文書で同じ外部参照を使う場合の定義混入を防ぐ。
- Studio本体、Forger、Logos Consoleのブラウザスクリプト、Node VM/CLI、Portable ChangeSet、次回AIワークスペースZIPに共通部品を組み込む。

## 段階移行の残り

今回の変更は名前探索の共通化と、Forger/Nodeホストの固定資産ファイル配置の設定化。
Studioの旧Native API URLや既存ViewDefの物理ファイル参照、Python単独で動作するLogos ConsoleのFormat設定ファイル読込、資産承認ツールの書込先の権限解決は別段階。PythonホストにNode必須という新たな実行条件を付けないため現状維持した。
ViewDefのGrid/Editor定義、Field ID単位のサイズ分類・算出基準、共有ViewDefカタログの新規設計・データ移行は未実装。

## 確認

Studioルートで実行:

```sh
node --test wwwroot/js/components/common_named_asset_resolver/tests/common_named_asset_resolver.test.mjs
```

新規9件: 全PASS。名前空間・プロトタイプ継承除外・旧別名・優先順位・名前重複・未知ID・正本破損・旧URL互換・文書キャッシュ分離・探索ViewDefの旧名保存を確認。
既存回帰: Option Settings 70/75、Editor/Definition/FieldGroup 63/66、Search 13/19。元ZIPも同じ失敗件数・同じ失敗項目であり、新規回帰は確認されなかった。
既存失敗は元からの静的CSS/起動診断等の期待差分、ZIPに含まれないテスト用データ等。Format/資産承認の実資産を必要とするテストはFRB_Assets未同梱のため完走できない。Windows/WebView実画面は未確認。
インシデント正本 data/json/01_main/_studio_work_incident_data_v2.json が添付ZIPに含まれないため直接更新していない。

適用: FRB_Apps配下に差分ZIPを展開・上書き。既存のFRB_Assetsやユーザー文書を上書きする資産JSONは含めない。
