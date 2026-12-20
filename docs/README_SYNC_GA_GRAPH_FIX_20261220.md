# sync_ga 後にグラフが出ない件の修正（2026-12-20）

## 症状

`sync_ga.bat` 実行後、マークダウンエディターテスト00_free.json の
超わがままセット「スナップショット別（明石以外）」でグラフが出ず、
「集計定義の表示形式または項目が一致しません: snapshot_id」と表示された。

## 調査結果（実ファイル確認）

- `F:\FRB\FRB_Blogs\sync_ga.bat` は `scripts\ga_sync.py` を呼ぶだけ。
  GAスナップショットを `frb_articles.db` の `ga_access_detail` へ追記する。
  ログ（2026-12-20 22:09）でも snapshot_id=10 の追記のみで、
  スキーマ変更・上書き・削除はしていない。同期自体は原因ではない。
- 保存済み集計定義「スナップショット別」の表示形式は旧IDのまま:
  `snapshot_id: integer`、`__frb_count: decimal`、
  `screenPageViews: integer`、`userEngagementDuration: duration_hours`。
- 本日 FRB_Assets へ移した表示形式資産
  （`FRB_Launch/FRB_Assets/format_definitions/format_def.json`、承認済み）の
  キーは名前空間ID（`studio.format.integer` 等）で、旧IDは `legacy_id` として
  互換解決される約束になっている。
- ところが集計定義の適用（`aggregation_explorer.js` の `applyDefinition`）だけが
  共通解決ルーチンを通さず、形式IDを資産のキーへ直接照合していた。
  そのため旧ID `integer` が一致せず、最初の項目 `snapshot_id` で失敗していた。
  グラフは集計結果の上に乗るため、集計が適用できずグラフも出なかった。

## 修正

- `FRB_Studio/components/data_aggregation/aggregation_explorer.js`:
  表示形式の照合を共通の `FRBValueFormatter.lookup` 経由に変更。
  旧IDは名前空間IDへ解決され、`format_ref` には解決後のIDが入る。
  次に集計定義を保存し直すと名前空間IDで保存される。
  未知の形式ID・存在しない項目は従来通り不一致エラー。
- データ・保存済み定義・承認済み表示形式資産は変更していない。

## 検証

- 契約テスト追加:
  `FRB_Studio/components/data_aggregation/tests/aggregation_legacy_format.test.mjs`
  （旧ID解決／名前空間IDそのまま／未知IDは不一致、3件PASS。
  修正前コードでは実機と同じ `snapshot_id` エラーで失敗することを確認）
- `node --check` PASS。
- Windows実機未確認: 差分ZIPを `F:\FRB_Apps` に上書き→アプリ再起動→
  マークダウンエディターテスト00_free.json を開き直し、
  「スナップショット別（明石以外）」のグラフ表示を確認すること。
  旧表示のままなら WebView キャッシュを疑うこと。
