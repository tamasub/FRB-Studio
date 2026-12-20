# 集計の1枠化＋定義ボタンアイコン化（2026-12-19）

## 変更
- 集計をグラフと同じ文法の一つの枠にした。ヘッダーは「▾/▸ 集計結果：N件」＋スライダーアイコンの定義トグル＋合計行＋＋ ▼。
- 定義エリア（集計軸候補/集計軸・順序/集計対象）は枠の中で表示/非表示。旧「集計定義」バーは廃止。
- 結果を畳むと枠全体が1行になる。結果の開閉はヘッダーが所有し、旧・集計結果バーは集計中は出ない（外部グラフ表示時の検索結果トグルは従来通り）。
- グラフ側「グラフ定義」ボタンも同じスライダーアイコンに統一。ツールチップ/aria-labelは「集計定義」「グラフ定義」を維持、オン状態は aria-pressed＋背景色で表示。
- 開閉状態の意味は不変（definition_expanded=定義表示、result_expanded=結果表示）。セットview再現は従来通り。
- 集計定義名はヘッダーのツールチップに表示。コントロール行の件数表示はヘッダーと重複するため集計中は非表示。

## 変更ファイル
- components/data_aggregation/aggregation_explorer.js / .css
- components/wagamama_graph/list_set_graph.js / wagamama_graph.css
- components/data_explorer/tests/wagamama_set_contract.test.mjs（期待値更新）

## 適用
FRB_Apps直下に上書き展開して再起動。

## 検証
- node --check PASS（変更JS）
- 契約テスト 19/20 PASS。残り1件は検証環境にpythonが無い既存の環境依存失敗（Forger history）で本変更と無関係。
- Windows実機の見た目（枠のつながり、アイコン、畳んだ時の1行化）は未検証。
