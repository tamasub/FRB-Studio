# 超わがまま集計 Core v0.1 — 2026-12-06

基準資材: `FRB_Apps_AI_components_20261206_202335_967885.zip`
対象: Phase 3 / UI非依存の集計責務。Phase 1 (GA取得) と Phase 2 (宝箱登録・既存検索) はユーザー実機確認済み。今回の作業は既存画面にボタンを追加する前の単独品質保証。

## Context / Orientation

- 目的は任意の一覧から自由に集計し、集計結果の根拠を掘り、再び集計する汎用能力を育てること。GAは実験材料の一つ。
- 集計結果は Data。View に依存させない。DataとViewの分離が、品質保証の分離になる。
- 外から（横から）つまめ原則。既存部品を変更・複製せず、既存の数値集計責務 `GridAggregator.build` を外から呼ぶ。検索は `StudioSmartSearch`、表示は `DataExplorer` が担当する。新 Core は検索しない・描画しない・保存しない。
- 選択された集計結果の数値を再集計するのではなく、その根拠となる今回の入力レコードを再び渡す。深さはCoreの契約に含めない。

## Accountability / Interface

`FRB_Studio/wwwroot/js/responsibilities/grid_aggregator.js`（既存）と `FRB_Studio/components/data_aggregation/aggregation_core.js`（新規）を通常scriptとしてロードする。NodeテストではVMへ同じJSをロード。SUM実行時までにGridAggregatorがロードされていればよい。COUNTのみなら依存なし。

```js
const result = FRBDataAggregation.aggregate({
  rows: [{ kind: 'A', region: 'X', value: 5 },
         { kind: 'A', region: 'Y', value: 3 },
         { kind: 'B', region: 'X', value: 2 }],
  fields: [{field:'kind',type:'text'}, {field:'region',type:'text'},
           {field:'value',type:'number'}],
  dimensions: ['kind'],
  metrics: [{operator:'count',as:'count'},
            {operator:'sum',field:'value',as:'total'}]
});
// result.rows:
// [{kind:'A',count:2,total:8}, {kind:'B',count:1,total:2}]
// result.sourceIndexes: [[0,1],[2]]
const detail = result.drill([0]);
// 元の kind=A の2レコードを元の入力順で取得
const next = FRBDataAggregation.aggregate({
  rows: detail,
  fields: [{field:'kind',type:'text'}, {field:'region',type:'text'},
           {field:'value',type:'number'}],
  dimensions: ['region'],
  metrics: [{operator:'count',as:'count'},
            {operator:'sum',field:'value',as:'total'}]
});
// next.rows: [{region:'X',count:1,total:5}, {region:'Y',count:1,total:3}]
```

| 入出力 | 契約 |
|---|---|
| rows | 一覧の読取専用スナップショット。呼び出し側が対象範囲（検索結果など）を確定し、全対象レコードを渡す。ページ単位ではない。 |
| fields | 既存DataSourceの `{field,type,...}`。幅・表示名などは参照不要。元定義は変更しない。 |
| dimensions | 項目IDの順序付き配列。0個以上。 |
| metrics | 順序付き配列。COUNT / SUM の指定と結果項目ID (`as`)。1個以上。 |
| result.rows | 集計結果の純粋なJSON互換Data。各行に探索用IDや元データを混ぜない。 |
| result.sourceIndexes | 結果行インデックスごとの入力行インデックス一覧。Dataとは別に保持。 |
| result.drill(indexes) | 選択した結果行の根拠データを和集合で抽出。重複選択は二重計上しない。元の入力順。 |

## Restrictions / v0.1 の暫定判断

- COUNT は `COUNT(*)` 相当のレコード件数。記事数・ユニーク件数とは異なる。重複除外件数（COUNT DISTINCT）は別の要件として保留。
- SUMは `type:'number'` の宣言がある項目を明示選択する。数値として意味上合算可能な項目であることは呼び出し側の責務。CoreはGA固有の意味を判定しない。NULL/欠損を除き、有限なJS数値のみ許容。文字列数値を暗黙変換せずエラーとする。全値NULL/欠損のSUMはNULL。0は数値として保持。浮動小数点はJS Number精度（厳密十進演算・安全整数上限超の精度保証は対象外）。非有限の合計は拒否。
- 軸は文字列・有限数値・真偽値・NULL/欠損。NULLと欠損を同じ区分にするが、空文字や0は別区分。区分値は型付きタプルで区別し、大文字小文字を変換しない。配列・オブジェクトを軸にした集計は対象外。項目IDは平坦なownプロパティとして扱う。
- 軸0個なら総計1行（空でも件数0/SUM NULL）。軸ありの空データなら0行。結果グループ順は入力初出順（ソートはViewの責務）。軸の指定順は出力列順の意図を表す。整数様の項目IDを含む場合も後続ViewDefではJSONオブジェクトの列挙順に頼らず指定配列を使用する。
- 入力配列を浅くスナップショット化する。行オブジェクトはコピーしないので、呼び出し側は探索中に元の行を変更してはならない。Coreは入力を変更しない。集計結果と逆引き索引は凍結。再取得で別スナップショットに切り替える場合は既存探索状態と混ぜない。
- 表示ソート・絞り込み・ページ変更後は表示位置ではなく元の結果行インデックスを `drill` に渡す。DataExplorerの `{r,i}` と接続する予定。集計行の選択を元データに対して評価し直すための別の検索式は生成しない。
- 未定義・重複する軸や出力ID、未知の演算、不正値は例外。部分的な結果は公開しない。
- ViewDef・個人設定・DB・既存Runtime・既存GridAggregatorは変更なし。今回は集計ボタン・遷移・動的ViewDef・永続化・GA記事DB結合・UserData分離を実装しない。

## Test / Expected

Windows PowerShell（FRB_Apps 配下を想定）:

```powershell
cd F:\FRB_Apps\FRB_Studio
node --test components/data_aggregation/tests/aggregation_core.test.mjs
```

Linux Node v22.16.0: 新規16件PASS。単軸、複数軸、4軸、0軸/空、COUNTのみ、検索後の範囲、4階層再集計/分岐、複数選択と重複防止、索引固定、型の異なるキー/NULL、数値の境界、不正条件、任意列名、既存SUMの利用、実物のTreasureAdapter + SmartSearch（通信モック）との接続を検証。

関連既存テスト7件中6件PASS、1件FAIL。`components/function_registry/tests/function_registry.test.mjs` の `adapter projects computed field ...` で `StudioSmartSearch.inferFieldType` が未ロード。新規Coreをロードしない基準ソースのテストでも同じ失敗を確認したため変更対象外。今回新規テストでは既存検索エンジンもロードしてアダプター接続がPASSすることを確認。

Windows実機、Qt WebEngine、実DBの値、全アプリの回帰、大規模性能は今回未検証。インシデント正本は今回のコンポーネント資材に含まれず、incident_file/phase指定もないため更新していない。

## 次の接続点 / Phase 4–5（未実装）

1. 宝箱の一覧右上に「超わがまま集計」入口を追加。検索結果を対象にするときは入力途中の条件を確定・検証し、`hits.map(h=>h.r)` の全件を渡す。選択範囲のUI契約は未確定。
2. 項目単位の既存幅・表示名・型から、選択順に表示定義を組み立てる。表示定義の生成責務はCoreの外側。集計可能な項目・許容演算を定義側で表現する方法は次に意識合わせ。
3. `result.rows` + 動的な表示定義を既存一覧へ渡す。検索・ソート・コピーを再利用。表示用Dataに根拠索引を混ぜない。
4. 集計行選択から `result.drill([...selected])` で素データを渡し、再び一覧・検索・集計を繰り返す。探索経路・戻る・入力スナップショットのライフサイクルを外側の制御責務として設計する。
5. 別Viewのおねだりは別Viewへ。集計Coreの品質保証を繰り返さない。ただし新しい接続・Viewの保証は必要。
