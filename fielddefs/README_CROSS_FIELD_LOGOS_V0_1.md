# FRB FFT測定Dataの関連項目チェック Logos記述 v0.1（Draft）

基準: FRB_Apps_AI_components_20261217_214910_726486.zip / 2026-12-17
対象Data: ユーザー添付 frb_fft_field_definition_sample_data_v0_1(4).json
（手元の登録対象名称 frb_fft_field_definition_sample_data_v0_1.json）

## 対象と責務

- 登録画面: `defs/frb/frb_fft_field_definition_sample_view_def_v0_1.json`。
- 単項目定義: `fielddefs/samples/frb_fft_measurement_field_definitions_v0_2.json`。既存の20項目の明示Field Definition。変更しない。
- 関連項目定義: `fielddefs/samples/frb_fft_measurement_cross_field_logos_v0_1.json`（新規）。対象の登録ViewDef、Data document_type/schema_version、単項目定義を参照。既存の分析開始日と分析終了日の比較制約1件を、意味を変えずに移行するためのDraft。
- 語彙: `fielddefs/catalogs/cross_field_logos_catalog_v0_1.json`。Logos憲法の既存設計例を再現し、「全画面項目」「関連項目チェック」「比較記号」を名前付き候補として登録。内部演算子コードは語彙定義に保持。
- 関連項目管理画面: `defs/fielddefs/cross_field_logos_definitions_view_def_v0_1.json`。既存Logos Editorを使う。参照元と未設定時評価契約は読取専用表示。候補は既存Field Definition APIから読み込み、Contextに相対的な項目名（ルート接頭辞の $. は付けない）を出す。入れ子項目は同名項目が区別できるよう既存の相対パスを維持する。現段階は参照単項目定義に明示された項目のみが補完対象であり、疎な定義のため全ViewDef項目を列挙する仕組みや集合に対する比較スコープは未確定。

## Logos記述

修正前の比較検証用記述:
```text
関連項目.Compare($.left,LTE,$.right,REJECT_IF_EITHER_UNSET)
```

修正後の同じ検証用記述:
```text
全画面項目.関連項目チェック.≦(left,right)
```

実際のFFT登録時チェックの記述:
```text
全画面項目.関連項目チェック.<(analysis_start_date,analysis_end_date)
```

Context配下の名前と比較記号、既存の引数形式だけで記述する。共通Logos Editorの構文/補完実装には変更を加えず、語彙定義とStudio側の候補値投影で対応。未設定時の評価契約は意味を失わないよう各定義に `unset_policy` を維持（読取専用）。将来の共通化は別途判断。

既存Field Definitionでは分析開始日・終了日が必須。添付の実データには両方の値が未登録だが、対象ViewDefに両項目が存在する。添付Dataには値を追加・修正せず、チェック定義だけを作る。

## CVの接続構想（実装ではない）

```text
CV(全画面項目, analysis_start_date_before_end_date, エラー情報生成)
```

既存の比較条件のIDを維持し名前付きCondition参照にする。CV自体に項目名・演算子・評価方針を渡さない。登録時に実行する適用設定・承認・CV変換・Constraint Resolution接続・テスト生成は未実装。対象ViewDef参照は定義の対象を示す情報であり、実行用の自動登録ではない。

## 適用と確認

1. FRB_Apps直下に差分ZIPを上書き展開。削除なし。NativeShell再コンパイル不要（既に前段を適用したNativeShellが前提）。Studioを完全終了して再起動。
2. `FRB_Studio/fielddefs/samples/frb_fft_measurement_cross_field_logos_v0_1.json` を開く。1行のみの関連項目定義を確認する。
3. その行の詳細を開き、Logos欄を全消去後右クリック。「全画面項目」→「関連項目チェック」→「<」→「analysis_start_date」→「analysis_end_date」の順で選択。上記のLogos記述が生成されていることを確認。
4. F12反映、保存、再読込。既存の未設定ならNGの評価契約が保持されていること。
5. 比較6演算子の旧テストは別の `fielddefs/samples/cross_field_logos_compare_v0_1.json` に残す（今回の修正後の文法・評価契約に揃えた）。本体の登録対象Dataとは区別する。

## 検証・制約

- Node 53件PASS（実FFT登録画面・項目定義参照、各候補のContext相対名、比較6演算子と未設定ポリシーの意味保存、既存補完・Studio・キーボード・CrossField関連・Change Coreの回帰）。対象Dataのdocument_typeとschema_version、ViewDef参照一致も確認。
- 既存単項目定義・新規/修正関連項目定義・関連項目ViewDefのSchema確認PASS。変更JS構文・ZIP整合性確認。
- Windows WebView2実機E2E/Qt Console実機は未確認。候補補完は定義編集支援であって、自由入力の妥当性保証／CVコンパイルではない。
- 既存の関連項目定義と実行経路は移行完了まで維持する。添付Dataおよび登録画面ViewDef・既存単項目定義は変更しない。人間承認は付与していない。インシデント指定なしにつき推測による更新はしない。
- 変更製品ファイルの物理行（JS/HTML、JSON・テスト・文書除外）: 639 → 640（+1行）。FRB全体有効Stepは未計測。
