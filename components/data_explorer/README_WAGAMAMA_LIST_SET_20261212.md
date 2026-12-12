# FRB わがままリストセット v0.1 — 2026-12-12

## 目的・適用範囲

宝箱の探索（Launch単体／Forger）とちょい掘り！のデータ一覧・集計を同じ操作体験にする。既存 `DataExplorer` を唯一の実装として維持し、標準名 `FRBWagamamaListSet.ListSet` を公開する（旧 `FRBDataExplorer.DataExplorer` と同一コンストラクタ）。既存SmartSearch、補完、ヘルプ、DataAggregation Core、ValueFormatter、ViewDefを再利用する。外側のウィンドウ、パンくず、探索ナビゲーション、挿入／コピー等は利用元の責務。

## 操作契約

- 一覧と集計母体の検索欄は同一DOM。検索枠内の右端に `Σ ＋ ▼ ?`。旧「/ 項目」ボタンと枠外の集計ボタンを廃止。`/` 入力による補完は維持。
- 初期検索欄は1行、高さをマウスで変更可能（26〜150px）。複数行は Shift+Enter、Enter は既存の検索／補完確定。改行は既存検索構文の空白として評価。スクロールバー幅に応じてツール群を左へ移動。
- `Σ` は集計へ入る。集計中は同じ位置で無効（集計値の再集計を禁止し、素データへの深掘り後に再集計可能）。
- `selectionMode: 'multiple'`（既定）は丸型チェック＋選択行背景、全件選択／解除。`'single'` はチェック列なし・一行選択、`'none'` は選択列なし。ソート・書式・列幅変更・ページング・行アクション・コピー／挿入等を維持。ページャーは1ページでも表示する。
- 明示検索条件の項目を元一覧へ追加表示。全文検索はヒット行の実際の一致項目を追加。検索条件解除で初期表示項目に戻る（深掘りの根拠列は維持）。元ViewDefを変更しない。集計結果は集計軸・集計値を表示、元の検索条件と軸／集計元項目は深掘り後の明細一覧で確認可能。集計粒度を壊すような生値の追加は行わない。
- 集計軸候補は全スカラー項目（非表示項目を含む）。初期軸0、初期指標はCOUNTとSUM可能な数値項目。SUMの意味上の妥当性（ID等）は利用者が選択。既存Coreの数値型・NULL・深掘り契約は維持。
- 集計軸・順序、集計対象、各結果列の表示形式を `＋` で名前付き保存し `▼` で復元。検索欄の `＋` `▼` は検索条件専用。互いに条件を変更しない。同名は上書き（保存ダイアログに表示）。
- 書式の変更は既存列ヘッダーのFormatDef選択を使用。新しいパラメータ設定画面は作らない。コピー／挿入は従来どおり生値を返す。

## 接続・保存

`new FRBWagamamaListSet.ListSet(registry, {surface, selectionMode, definitionRequest, ...既存オプション})`。`definitionRequest` は任意のホスト提供関数。未指定時は既存Adapterの `request(endpoint, params, options)` を利用。`mountArray(snapshot, callback, {profileAdapter, definitionScope, ...既存オプション})` でデータを渡す。既存のホストは新しい標準名で呼び出す。データソースIDはSQLiteの場合、既存ViewDefの正規化DBパス＋テーブル。その他はデータソースURL／ファイルと階層パス。別データソースの定義は混ぜない。

既存オプションホストの認証済み `/api/data/explorer/definitions` GET/POSTを追加。保存先はLaunchの既存UserDataの `WagamamaListSet/<scope hash>/search|aggregate/<name hash>.json`。JSONをUTF-8で保存し、名前・データソースごとに分離。テンポラリファイルから置換する。元DB／JSON／宝箱設定には書き込まない。

SearchDef保存例:

```json
{"name":"日本だけ","query":"国=Japan"}
```

AggregateDef保存例（実際の項目IDに依存）:

```json
{
  "name": "サービス別アクセス集計",
  "dimensions": ["service"],
  "metrics": [
    {"operator":"count","as":"__frb_count"},
    {"operator":"sum","field":"userEngagementDuration","as":"userEngagementDuration"}
  ],
  "formats": {"service":"raw","__frb_count":"decimal","userEngagementDuration":"duration_hms"}
}
```

現在の集計母体の検索条件はAggregateDefに含めない。項目や書式が現行データと適合しない定義は適用時にエラーとし、別の集計へ黙って変更しない。

## 未対応・確認事項

- Logos Consoleへの実接続、検索＋集計セット保存、名前付き定義の削除／改名管理画面、ViewState全体の永続化は今回対象外。
- SQLite以外はホストから共通FormatDefを読み込める場合に書式選択を有効化。通常一覧の書式の永続化は従来のSQLite ViewDef連携を維持し、非SQLiteの通常一覧の書式永続化は今回対象外。集計定義内の書式は保存する。
- 保存機能は本番のLaunchオプションホストで接続済み。旧実験用ホストなど、保存APIのない利用元は別途接続が必要。
- Windows/Qtネイティブ実機は未確認。Linux ChromiumとNode、テスト用SQLiteにて検証。ユーザーデータへの実運用変更なし。

## 検証コマンド（FRB_Studio直下）

```powershell
node --test components/data_aggregation/tests/*.test.mjs components/data_explorer/tests/*.test.mjs
python components/data_explorer/tests/wagamama_ui_smoke.py
python components/data_aggregation/tests/aggregation_explorer_smoke.py
python components/generic_editor/tests/explorer_viewdef_smoke.py
python components/data_explorer/tests/search_help_navigation_smoke.py
```

Chromiumを利用するPythonテストはPlaywright環境が必要。`CHROMIUM_PATH` は環境に応じて設定する。


## v0.1.1 履歴ポップアップ修正（2026-12-12）

- 検索履歴・集計定義の `▼` はネイティブ select ではなく、既存 Keyboarder Ex Web `createPopup` を共有するボタンに変更。リスト幅300px（利用可能な画面幅に収める）、長い名称は折返し、項目数が多い場合はスクロール。先頭の疑似選択肢 `▼` は廃止。マウス、上下キー、Enter、Escで操作可能。
- ちょい掘り！の Qt ホストはウィンドウ外クリックで探索を閉じる。ネイティブ select のポップアップが枠外に出ると誤って閉じる可能性があるため、履歴リストは所属ウィンドウ内の DOM に描画し、その枠内に位置を制限する。既存の外クリック終了契約は変更しない。保存JSON・API・スコープ・書式変換と集計演算は変更なし。
- Chromium のモーダル宝箱、画面内AirGrid、実際の別ブラウザウィンドウで実クリック・キー操作と枠内位置を検証。SQLite結合テストで検索と集計定義の保存・復元も検証。Windows/Qt実機は未確認。列ヘッダーの書式選択コンボは今回変更していない。
- 追加回帰テスト: `python components/data_explorer/tests/wagamama_history_popup_smoke.py`。


## v0.1.2 ちょい掘り！の項目名表示切替（2026-12-12）

- SQLiteの直接探索のタイトルバー右端、×の左に `field` / `caption` トグルを追加。テーブルを新しく開くと `field`。切替はその探索ウィンドウの表示状態のみで、永続化しない。宝箱およびJSON/Markdown階層探索には追加しない。
- 同じ実DBパス・テーブルに対応する宝箱の `columns.caption` を参照（テーブル指定優先、DB全体登録は補完）。同じ優先度で異なるcaptionがある場合は選ばない。既存の探索ViewDefのcaptionとアダプタの既定captionをフォールバックとして使用し、最後はfield。宝箱の表示列・派生列・検索条件・ソート等は取り込まない。DBの全実列を探索可能な状態を維持。宝箱定義を読めない場合は既存表示名で探索を継続。
- 共通一覧に表示名の投影を追加。検索候補・列ヘッダー・取込項目・集計候補・集計結果の表示、表出力の見出しを切替。検索は両方の名前で可能（既存の名前衝突エラー契約は維持）。検索式・集計定義の項目ID・選択行・ソート・ページ・書式・列幅・元Dataを変えない。合成COUNT列は従来の件数表示を維持。
- Qtのタイトルドラッグは右端117 CSS pxを除外（全AirGridウィンドウで共通の操作領域）。Windows/Qt実機確認は未実施。
- 回帰検証: `node --test tests/option_settings/treasure_box_explorer.test.mjs`、`python components/generic_editor/tests/explorer_viewdef_smoke.py`、Launchの `python tests/airgrid_resize_state_smoke.py`。既存集計・定義の保存方式は変更しない。
