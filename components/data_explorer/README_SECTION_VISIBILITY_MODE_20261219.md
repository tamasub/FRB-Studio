# 動作モード（編集/表示）＋セクション表示・非表示（目） 2026-12-19

設定画面とView画面に分けず、超わがままセットコンポーネント一つに
動作モードを二つ持たせる。

## 仕様

- **編集モード**（鉛筆）: 全セクションが見えて編集できる。目オフの
  セクションは薄表示＋破線で残り、「表示モードでは隠れる」ことが分かる。
- **表示モード**（本）: 目オフのセクションは消える。保存された姿そのまま。
- モード切替ボタンはセットバー（超わがままセット定義のバー）にあり、
  宝箱でもForgerでも同じ場所で押せる。セットバーは両モード・両ホストで
  常に表示されるので、全部消えても戻れる。Forgerでは保存系の＋▼は隠す。
- 既定モード: 宝箱=編集、Forger=表示（`initialMode` オプション。
  Forger側マウント `wagamama_asset.js` が `'view'` を渡す）。
- モード自体は保存しない（セッション状態）。
- 検索条件・集計・グラフの各セクションに目アイコン（表示=目、
  非表示=目に斜線）。検索は検索ツールバー、集計は集計枠ヘッダー、
  グラフはグラフ枠ヘッダー。
- 目の状態はセット定義の `view` に保存:
  `search_visible` / `aggregate_visible` / `graph_visible`（boolean）。
  サーバ側 `wagamama_definitions.mjs` の view 検証にも追加。
  旧セット（キー無し）は全表示で再現。
- Forgerで編集モードにしても定義保存はしない
  （`definitionPersistence:false` のまま。保存は宝箱から）。
- グラフ枠ヘッダーの内枠線を削除（集計ヘッダーと同じ文法:
  ヘッダートグル自体に枠を付けない）。

## 変更ファイル

- `components/data_explorer/data_explorer.js`（モード/目状態、目ボタン生成、
  セットバー常時表示、captureSet/applyNamedSet の view 拡張）
- `components/data_explorer/data_explorer.css`（モード/目ボタン、ゴースト、
  表示モードの非表示、検索入力の右余白）
- `components/data_explorer/wagamama_asset.js`（既定モード=表示）
- `components/data_aggregation/aggregation_explorer.js`（集計ヘッダーに目）
- `components/wagamama_graph/list_set_graph.js`（グラフヘッダーに目）
- `components/wagamama_graph/wagamama_graph.css`（内枠線削除）
- `tools/option_settings/wagamama_definitions.mjs`（view 新キー検証）
- `components/data_explorer/tests/wagamama_set_contract.test.mjs`

## 検証

- `node --check` 全変更JS PASS
- 契約テスト 20/21 PASS。残り1件は検証環境に `python` が無い既存の
  環境依存失敗（Forger history）で本変更と無関係。
- Windows実機の見た目・操作は未検証。
