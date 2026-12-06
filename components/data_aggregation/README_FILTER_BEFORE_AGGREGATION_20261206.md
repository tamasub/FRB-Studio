# 超わがまま集計 UI v0.2 — 集計母体の抽出条件

基準資材: FRB_Apps_AI_components_20261206_204617_384218.zip

## 判断・仕様

- 検索条件は集計母体の素データに適用する。集計結果への検索は行わない。
- 一覧から遷移する際は、その階層の全素データと元の検索条件を引き継ぐ。条件を変えたり解除したりできる。ただし深掘り先では親の選択集計行の根拠データが母体の上限となり、元の全データに勝手に戻らない。
- 検索欄は集計条件エリアの上に配置し「集計母体の抽出条件」と明示する。母体の抽出件数 / 全件数と、集計結果行数を区別して表示する。
- 検索欄の項目・値補完は素データの定義と全素データを参照する。集計軸にない項目も条件に指定可能。現在の検索構文・デバウンスはそのまま利用する。
- 検索変更により再集計。集計軸・メトリクス変更時も検索条件を保持する。集計結果が変化したときは選択を解除し、ソート項目が残っていればソートを保持する。
- 入力途中の未確定条件は既存の検索UIと同じ挙動（最後の正常表示を保持しコピー・深掘りを無効化）。確定した不正条件はエラー表示。再集計前の古い行のインデックスで別の行を掘らない。
- 深掘りは抽出後の集計根拠データのみ。戻る際は元の検索条件、集計条件、選択、ソート、ページ、スクロールを復元。

## 責務・変更対象

- data_explorer.js: 検索・補完の参照元を同じ接続点に集約。既存検索エンジンを一度実行し、集計モードでは抽出結果を集計側に渡す。集計結果は既存グリッドに表示。通常一覧の挙動は維持。
- aggregation_explorer.js / .css: 母体保持・集計接続・画面配置・件数表示・根拠行抽出・状態復元。
- aggregation_explorer_smoke.py: ブラウザ実操作の回帰・新規検証。
- 集計Core、GridAggregator、超わがままサーチ Core、ViewDef組み立て、DB、UserData、Launch本体は変更しない。

## 検証

Node: 集計Core・ViewDef・宝箱バックエンド 22/22 PASS。
Chromium/Playwright: aggregation_explorer_smoke.py 全4シナリオPASS（軸変更/DnD、検索の前置・補完・0件・未確定条件・古い行の保護、抽出後深掘り・再集計・状態復元、出力）。既存 treasure_search_draft_smoke.py と common_explorer_layout_smoke.py もPASS。

```powershell
cd F:\FRB_Apps\FRB_Studio
node --test components/data_aggregation/tests/aggregation_core.test.mjs components/data_aggregation/tests/aggregation_view.test.mjs tests/option_settings/treasure_box_explorer.test.mjs
python components/data_aggregation/tests/aggregation_explorer_smoke.py
```

Windows Qt WebEngine・実DBでの動作と大規模性能は未確認。集計結果を別途絞り込む機能は追加しない。今回の資材にインシデント正本/phase指定はないため正本更新なし。
