# FRB Table Editor — experimental v0.5

## 責務
矩形の文字列行列と列揃えの編集操作を担当する。Markdown、ViewDef、FieldDef、JSON保存、CodeMirror、Studio/Launchには依存しない。先頭行はヘッダー。全列削除は不可。ホストは変更の永続化と履歴を担当する。

## 実験
`experiment.html` は単体実験。`../markdown_editor/experiment.html` は接続実験。ブラウザーで開く。外部ライブラリ・ネットワーク不要（Markdown側は既存同梱CodeMirror使用）。

## 暫定API
`new FRBTableEditor({model:{rows:string[][], align:string[]}, onChange, onSource, onUndo, onExit, onFocus, displayValue, readOnly, disabled, selection})` → `mount(host)`。`getValue()` と `getSelection()` はコピーを返す。`onChange(model,selection,restoreFocus)` は編集確定時のみ。`onUndo(redo,selection)` はホストの履歴処理へ委譲。`displayValue` は表示および並べ替え用の変換（任意）。共通editor_contractは未確定のため本APIは暫定。v0.4では矩形・複数行文字列に対応。セル移動は単独行・列、選択範囲の削除・クリア・揃えに対応。

## テスト
`python tests/browser_smoke.py` (Python Playwright + Chromium; `CHROMIUM_PATH` で実行ファイルを指定)。単体とMarkdown連携を検証。ClipboardEventのTSVを検証するがWindows実機・Excel実機・IMEは未確認。実環境のclipboard権限によって右クリック貼り付けはCtrl+Vへフォールバックする。

## v0.2 書式と端の追加ボタン
- `model.styles` は省略可能。`{table: Style, rows: Style[], cells: Style[][]}`。Style は `align` (left/center/right), `bold`, `italic`, `strike` (boolean), `color`, `background` (6桁HEX)。空オブジェクトは継承。従来の列揃えは基底値とし、表全体 → 行 → セルの順で上書きする。OFF は false、継承は属性削除。適用範囲を変更してもデータは変更しない。
- 選択によって書式対象を決める（v0.3で旧スコープ切替UIを廃止）。行列の追加・移動・削除に書式が追従。新しいセルは上位書式を継承。クリアは値のみ。
- 表の右端の＋は末尾に列追加、下端の＋は末尾に行追加。従来の選択位置前後の操作も維持。
- ポップアップはスクロール領域の外側に表示する。ホストがDOMを破棄する前に `closeMenu()` を呼ぶ。
- `tests/style_smoke.py` でスコープ・継承・移動・端ボタン・原文往復・読み取り専用・不正入力を検証。Windowsのネイティブ色選択、IME、Excel連携は未確認。書式付きコピー・セル内改行・セル結合・列幅・行高は未実装。

## v0.3 — コンテキストメニュー Draft
- 右クリックで独立したメインメニューとミニ書式バーを表示。行・列・並べ替え・選択・書式の継承はサブメニュー。既存の原文アクセス、切り取り/コピー/貼り付け、内容クリアを維持。
- 書式の対象は事前選択で決定する。Ctrl+A は表、Shift+Space は行、Ctrl+Space は列（セル範囲）。通常のクリック・ドラッグ・Shift+矢印はセル範囲。右クリック内の「選択」からも選択可能。書式バーはアクティブセルの実効書式を示し、太字等はその反転を選択対象に適用する。継承は対象階層の属性を削除する。
- 行/列の複製を追加。行の並べ替えはアクティブ列、ヘッダー除外、空文字末尾、数値らしい文字列を考慮する日本語ロケール比較、同値は元の順序を保持。書式も行と共に移動する。日付型・セル内Markdownの意味的ソートは未実装。
- 独立した `context_menu`、`format_toolbar`、`color_palette` を利用する。HTMLホストは各CSSとJSを先に読み込む（実験HTML 2種類に反映済み）。`closeMenu()` でDOMとイベントを解放。
- オーバーレイ拡張は未実装。現時点ではメニュー表示と操作の責務を分離し、コマンドIDを明示した。外部登録/競合解決/権限/バージョンは別途設計する。
- 行列境界のホバー挿入・表選択ハンドル、文字選択メニュー、リンク挿入、セルの複数行Markdown、ViewDef/FieldDef連携は今後。既存の末尾＋と上部ボタンは残す。
- `tests/context_menu_smoke.py` はメニュー分離、境界、複製、ソート、継承、読み取り専用、暗色テーマ、キーボード・外部クリックを確認。既存のテストもUI経路を変更して維持。

## v0.4 — 複数行・Markdownセル Draft
- 値は引き続き文字列行列（`rows: string[][]`）。改行を含む文字列を保持し、行高を内容に合わせて自動調整、セルを上揃え。セル内編集は textarea（Shift+Enter=改行、Enter=確定・下へ、Tab=確定・次へ、Esc=取消）。外側をクリックすると確定。変更がなければ元の改行表現を保持する。
- `renderValue(value, {readOnly,onChange})` を任意で注入可能。DOMノードを返す。表はMarkdownを解析しない。実験HTMLから `FRBMarkdownCore.render` を注入する。チェックリスト操作は `onChange` で値を返す。値と表示は分離する。完全なセルクラス化・共通コンポーネント契約は後続。
- コピーはMarkdown原文の文字列を引用符付きTSVで表現（セル内のタブ、改行、引用符を保持）。Pasteは同形式を解釈する。既存の単純なTSVにも対応。Windows版Excel実機との相互運用は未検証。
- 今回は編集時に原文をセル内で表示し、確定後に整形表示する方式。編集しながらの行単位Live Preview、リンク遷移・挿入、入れ子表、Mermaid描画、ホバー挿入、ViewDef連携は未実装。最大幅420pxは暫定値。
- `tests/multiline_smoke.py` は複数行、表示、チェック、Undo/Redo、TSV、保存形式、読取専用、HTML安全性、ホストによる置換を確認。実験HTMLは `markdown_core` のCSS・JSを追加で読み込む。

## v0.5 — セル内行単位Live Preview
- `createCellEditor(host, {value, initial, point, label})` を任意注入。返却契約は `getValue()`, `focus()`, `destroy()`。Table EditorはMarkdownもCodeMirrorも参照しない。未指定時は従来textarea。
- 編集中のセル1個だけに既存FRBMarkdownEditorをマウント。非編集中はMarkdown Coreの軽量表示。Enter/Tabで確定、Shift+Enterで改行、Escで取消。Ctrl+Z/Yは編集中はローカル、確定後はホストの履歴。カーソル移動だけでは値・履歴を更新しない。
- `dispose()` は編集中のコンポーネントとメニューを破棄する。ホストによる置換時は未確定値を破棄。編集確定で表ウィジェットが再生成された場合、上部ツールバーの操作は再クリックが必要な場合がある。
- 単体実験では「セル内Markdownサンプル」でLive Previewを有効化。通常サンプルは従来のtextarea。
- `tests/live_cell_smoke.py` で実ブラウザー検証。IMEは合成イベントでEnter誤確定の防止のみ確認。Windows実機・日本語IME・入れ子表・正式な共通コンポーネント契約・列幅調整は未対応/未検証。

### v0.6 — 再帰的な利用

`previewOnly` で操作UIを持たない表示専用の表を生成可能。Markdownの解析と再帰的な生成は呼び出し元アダプターの責務。アクティブセルのコンポーネント契約に任意の `ownsFocus(node)` と `commitPendingEdits()` を追加し、子のポップアップおよび編集中の子孫データを扱う。通常のセル編集や永続化の責務は変わらない。
