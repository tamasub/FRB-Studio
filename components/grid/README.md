# FRB Grid — 先行移行 v0.1（2026-12-13）

## Context / Orientation / Restrictions

FRB EnjoySpiral Modelの実証に向け、再利用可能な小さな責務を先行して育てる。共通化＝カプセル化（憲法第37条改定案）、永続化・復元の呼び出しをGridに持たせる。既存ViewDef／Dataの正本を変更せず、既存の永続化能力を再利用する。

この版は超わがままセット系Webグリッドの先行移行であり、FRB Family全グリッドの移行完了版ではない。

## 公開契約（実行時）

`new FRBGrid.Grid(root, {navigation, onBack, onDrill, onSelection, onError})` によりDOMルートを所有する。`render(options)` に表示列 `columns`（id, caption, width, sortable, numeric, align, formats, format, resize, persist）、全検索結果 `rows`（id, values）、現在ページ `pageRows`、`selected`（Set）、`selectionMode`、`columnWidthPersistence`（boolean）、`saveWidth`（有効時必須）、`onWidth`、`onFormat`、`onSort`、`onDrill`、`cell`（値の表示・アクション指定）、`total`（合計行の表示値）、`table` 等を渡す。ページング、条件評価、集計、業務Actionは利用側の責務。GridはStudioのViewDef構造を参照しない。

Gridが列幅変更操作・変更後の永続化ポート呼び出しを所有する。既存の `FRBExplorerViewDef.presentationStore` は保存・復元を一つの経路で提供する。SQLiteのViewDefは従来と同じAPI／同じファイルを利用する。`columnWidthPersistence` がfalseの場合は保存しない。既存の保存先がない列についてはセッション内だけの変更に留まる。今回、この残存差異を制約適合と判定しない。Gridの初期列解決に使う `restoreColumns` は既存ストアへ委譲する。保存なしの列は既存の定義幅または標準幅から開始する。

`Ctrl+C` で選択行をタブ区切り、CRLF改行で出力する。選択セルはCtrl+クリックで切り替え、選択セルがある場合はその選択を優先する（非連続選択は選択行・列の交差する未選択位置を空欄にする）。行コピーは現在の検索結果内で選択済みの全ページを対象とし、表示列の順序、ソート済みの行順序、元データ値を維持する。ヘッダー、チェックボックス、操作列、合計行は含めない。タブ、改行、二重引用符を含むセルは引用符で囲み、内部の引用符を二重化する。コピー処理は既存 `FRBMarkdownCore.copyText` を使用する。通常のテキスト編集・ブラウザ文字列選択は横取りしない。文字列をExcelに貼る際の数式解釈はExcel側の仕様であり、今回のTSVは元データを保持する。信頼できない文字列の貼り付けには注意する。

## 資産配置・制約の残件

- Web系グリッドのDOM描画、行・セル選択、列幅ドラッグ、グリッド固有CSS、合計行描画、TSV出力を移動。DataExplorerとAggregationExplorerに旧グリッド描画を残さない。
- `grid.css` のスコープは `.frb-grid`。既存のKeyboarder／AirGridのDOMアクセス互換性のためLight DOMを維持した。任意の外部CSSに対する完全隔離は保証していない。利用元は外枠サイズとテーマ変数を与える。今後の厳密な隔離方法は要検討。
- 通常のSQLite探索の幅永続化は既存ViewDefで確認済み。Logosの一時結果、集計結果、一部の保存先なし列は既存時点で永続化先がなく、未完了（制約緩和の承認済み扱いにしない）。
- Studioメイングリッド、詳細／サブグリッドは今回未変更。LaunchのQtネイティブ一覧、Files Exp等の移行は未実施。WebグリッドをQtへそのまま埋め込む判断は行っていない。
- Windows WebView2／Qt実機およびExcel実貼り付けは未検証。

## 検証

`python components/grid/tests/grid_smoke.py` はChromium上で2つのWagamamaインスタンスから同一Gridを使用し、Ctrl+C、セル選択、全件選択、TSVエスケープ、幅保存ポート呼び出しと復元、保存無効時の非保存、不正設定の検出を検証する。クリップボードのOS境界はテストダブルを利用（実クリップボード試験ではない）。
