# 編集モードを本物にする（2026-12-19）

## 問題
Forgerで編集モードにしても検索・集計の＋▼（登録・選択）が出ず、触れるけど保存できない中途半端な状態だった。原因はForger側が `definitionPersistence:false` で保存経路（ポート）を渡していなかったこと。一覧モードも同様に、列選択・出力・行選択が宝箱専用になっていた。

## 原則
- ホストが渡すのは保存先への経路（ポート）だけ。能力の有無は動作モードが決める。
- 編集モード: 場所によらず同じ能力。検索・集計・グラフ・セットの＋▼、列選択、出力、行選択、Σ（集計入口）が使える。
- 表示モード: 保存系（＋▼・列選択・出力・全件選択・Σ）は消え、目の状態通りの姿とモード切替ボタンだけが残る。宝箱で表示モードにしても同じ。
- ポートが渡されていないホストでは、編集モードでも＋▼は出ない（従来通り）。

## 変更
- `data_explorer.js`
  - `syncEditCapabilities()`: モード＋ポート有無で＋▼（検索/集計/グラフ/セット）・列選択・全件選択/解除・セットバーの表示を一括制御。`syncSectionVisibility` / `connectDefinitions` / `setOutputPolicy` / グラフsyncから呼ばれる。
  - `effectiveSelectionMode()`: 表示モードでは行選択なし（すっきりした一覧の姿を維持）、編集モードではホスト指定の選択方式。
  - 出力（OutputControl）は表示モードで隠れ、実行もしない。
  - 一覧のコンパクトコントロールは編集モードでは常時表示（検索＋件数/出力行）、⋯トグルは表示モードの一覧でのみ。
  - `mountArray` に `source` / `registrationRef` を追加。宝箱の一覧と同じ出力ポリシー（テンプレート有無で列選択の有無が決まる）と、セット保存時の `source_ref` 束縛を引き継ぐ。
  - モード切替時に一覧を再描画し、選択チェックボックスの出し入れを即時反映。
- `wagamama_asset.js`（Forgerマウント）
  - 宝箱と同じポートを渡す: `definitionRequest` / `outputRequest`（既存の `explorer/definitions`・`explorer/outputs` エンドポイント。サーバ側はホストで制限されていないことを確認済み）、`profileAdapter`（宝箱アダプタ、ViewDefの列幅・表示形式保存用）。
  - `selectionMode:'multiple'`、`copyMode:true`（出力はクリップボードへコピー。挿入先が文書内に無いため）。
  - `definitionPersistence:false, output:false, columns:false` を廃止。既定は表示モードのまま。
- `aggregation_explorer.js`: Σ入口は表示モードで隠す。
- `list_set_graph.js`: グラフの＋▼表示制御を `syncEditCapabilities` に統一（従来は `definitionPersistence` フラグ直接参照）。
- 契約テスト追加: モードで能力が決まること（保存/選択/出力/列/行選択）、Forgerマウントが宝箱と同じポートを渡すこと。一覧コンパクトの既存テストに編集モード常時表示を追加。

## 保存経路について
- 定義の登録・選択・削除・セット選択は宝箱と同一の `explorer/definitions`（GET/POST）。サーバ側の検証・排他作成・スコープ一致・`source_ref` 束縛チェックはそのまま効く。
- セット保存時は解決済みセットの `source_ref`（無ければソースの `registration_ref`）を渡すので、Forgerから同名再保存しても束縛は維持される。別名で保存すれば新しいセットとして登録される（宝箱と同じ）。
- 列幅・表示形式のViewDef保存は宝箱アダプタの `saveProfile` 経由（`explorer/viewdef`、プロファイルハンドルでスコープ制限済み）。

## 検証
- `node --check` 全変更JS PASS。
- 契約テスト 22/23 PASS。残り1件は検証環境に `python` が無い既存の環境依存失敗（Forger history）で本変更と無関係。

## 未検証
- Windows実機: Forger編集モードでの＋▼保存ダイアログ表示位置、保存後の再現、表示モードの一覧の姿が従来通りか、宝箱で表示モードにしたときの対称性。
- 出力コピーの実機動作（クリップボード権限まわり）。

## 適用
`F:\FRB_Apps` 直下に上書き展開して再起動。削除ファイルなし。
