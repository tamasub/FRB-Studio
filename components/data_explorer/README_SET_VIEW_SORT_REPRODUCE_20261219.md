# 超わがままセット 開閉・ソート再現（2026-12-19）

契機: 宝箱で閉じて保存したセットが Forger で開いて見える不具合と、ソートが再現されない不具合。判断軸は FRB Logos憲法 第19条「名前で呼び出された資産は、その名前の定義を優先して、どこで呼び出しても保存された姿で再現されなければならない」。

## 変更

- `captureSet()`（data_explorer.js）: セット保存時に表示状態のスナップショットをセット自身に保存する。
  - `view`: `{list_controls_expanded, aggregate_definition_expanded, result_expanded, graph_expanded, graph_definition_expanded}`（集計系は集計モード時のみ）
  - `sort`: `{field, desc}`、ソート無しは `null`（同名再保存で保存済みソートを消せる）
- `applyNamedSet()`: 子定義（検索・集計・グラフ）適用の**最後**に、セットの `view` と `sort` を再主張する。途中の検索・同期で開閉や順序が戻らない。失敗時はソートも含めロールバックする。
  - `view` が無い旧セットは子定義の view にフォールバックする。
  - `sort` キーが無い旧セットは順序に触れない。`sort: null` は明示的にソート無し。
  - 保存した列がもう存在しない場合、ソートは黙って初期順序に落ちる。
- `wagamama_definitions.mjs`: サーバ側 normalize が `view`（booleanキーのみ）と `sort`（field文字列・desc boolean・余分なキー不可）を検証して保持する。不正値は保存を拒否する。旧形式（initial_mode無し）でも保持する。
- 汎用修正のみ。定義名・画面別の分岐は無い。ソートは子定義のキャプチャに含まれないため、子定義の名前照合（matchingName）には影響しない。

## 既存セットについて

既存セットは次回の同名再保存から `view` / `sort` を記録する。それまでは従来通り子定義の view と初期順序で再現される。子定義の同名更新は即時反映されるが、開閉とソートはセット保存時点の状態が優先される。

## 適用手順

1. ZIPを `F:\FRB_Apps` 直下に上書き展開し、Forger／宝箱を再起動する。
2. 宝箱でセットを開き、望む開閉状態とソートにして同名で再保存する。
3. Forger で同じセットを開き、開閉と順序が保存時と同じか確認する。

## 検証記録（2026-12-19、Muse）

- 基準は当日のPC現行ファイル。開閉修正（旧 `FRB_SetView_Reproduce_20261219_diff.zip`）はPCに未反映だったため、本差分に統合した。
- `node --check`: data_explorer.js / wagamama_definitions.mjs / 契約テスト、パス。
- 契約テスト `wagamama_set_contract.test.mjs`: 19件中18件パス。新規テストで view+sort の保存・再主張・不正sort拒否・列消失時のフォールバック・nullクリア・旧セット互換を確認。残り1件（Forger history）は `python` コマンドが無い検証環境依存の既存失敗で、本変更と無関係。
- Windows実機（宝箱／Forger）の見た目・操作は未確認。人間承認は tamasub。
