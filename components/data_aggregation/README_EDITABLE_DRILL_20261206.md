# 超わがまま集計 UI v0.3 — 検索条件で深掘り

基準資材: `FRB_Apps_AI_components_20261206_211418_109422.zip`。
v0.2 の「親集計行の根拠データに母体を固定する」仕様を撤回する。探索自由度を優先する今回の判断を最新版とする。

## Context / 判断軸

- 深掘りはデータの範囲を固定することではなく、探索条件を具体化すること。
- 元のDataと元の項目定義を共通参照する。抽出済みデータを次の画面の母体として渡さない。階層ごとに検索・集計条件と画面状態を保持する。
- DataとViewの分離が、品質保証の分離になる。既存の集計Core・GridAggregator・ViewDef組み立て・一覧表示を再利用する。
- 巨大データ用の絞り込み済みキャッシュ、SQLプッシュダウン、固定条件ラベルは性能上の必要性が発生してから検討する。

## 責務・仕様

1. 集計結果の → または「選択行の素データを掘る」で、親の検索条件 AND 選択集計行の条件を検索欄に表示する。元Dataへの参照を渡し、既存検索エンジンで抽出する。
2. 集計軸が複数ならAND、集計行が複数ならタプル単位のOR。親のOR条件は括弧で保護する。軸なし総計では親条件のみ。集計結果の表示順・ソートに依存せず元の行IDを使う。
3. 通常の項目値は `==` を優先する（`=` は文字列の部分一致）。既存の項目名・値の引用処理を利用する。元Data全件に対して、集計キーの一致と検索条件の一致が同じになるかを検証する。
4. 既存 `==` が集計キーと一致しない場合だけ、新しい `===`（JSONスカラーの厳密一致）を使う。例: `国==="Japan"`、`項目===null`、`項目===""`。文字列の大小・型を区別する。欠損とNULLは集計Coreと同様に同一扱い。数値は有限値。特殊文字はJSONエスケープする。既存の `=` / `==` / `!=` などの意味は維持。従来未定義だった `===` を予約するため、`==` で先頭が等号の文字列を検索する際は `項目=="=値"` と引用する。
5. 遷移前に共通検索エンジンで条件を実行し、既存Coreの根拠レコードと件数・順序・参照が一致することを確認する。不一致時はエラー表示し、集計画面を維持する。隠れた追加条件は設けない。
6. 次の一覧の検索条件は自由に編集・全解除可能。全解除時は元の全Dataを表示し、別方向への再集計も可能。戻る操作では親画面の状態を復元する。
7. `===` の値補完も既存検索エディター内で対応し、実データの型を保持したJSONスカラー候補を表示する。

## 変更対象

- `aggregation_explorer.js`: 検索条件の合成・一致検証・元Dataの参照を渡す深掘り。
- `smart_search_engine.js`: 既存の検索構文では表現できないキー用の厳密一致を追加。
- `studio_smart_search_editor.js`: 厳密一致の値補完。既存の通常補完は変更しない。
- `aggregation_drill_query.test.mjs`: 新規8テスト。
- `aggregation_explorer_smoke.py`: 既存テストの母体固定仕様を変更し、複数行・OR・厳密一致の実画面テスト追加。
- 本README。

集計Core、GridAggregator、ViewDef組み立て、一覧コンポーネント、CSS、DB、UserData、Launch本体は変更なし。

## 検証

Node: 30/30 PASS（集計Core 16、ViewDef 3、条件合成と厳密一致 8、宝箱バックエンド 3）。
Chromium/Playwright: 集計画面の5シナリオ全PASS。既存 `treasure_search_draft_smoke.py` と `common_explorer_layout_smoke.py` もPASS。

```powershell
cd F:\FRB_Apps\FRB_Studio
node --test components/data_aggregation/tests/aggregation_core.test.mjs components/data_aggregation/tests/aggregation_view.test.mjs components/data_aggregation/tests/aggregation_drill_query.test.mjs tests/option_settings/treasure_box_explorer.test.mjs
python components/data_aggregation/tests/aggregation_explorer_smoke.py
python components/generic_editor/tests/treasure_search_draft_smoke.py
python components/generic_editor/tests/common_explorer_layout_smoke.py
```

Windows Qt WebEngine・実GAデータ・大規模性能は未確認。元Data全件に対する一致検証を行うため、非常に多い行や集計行選択時の性能改善は別途検討。今回の資材にインシデント正本/phase指定なし、正本更新なし。
