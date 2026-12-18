# v0.3 追加：独立 Table Editor

- `experiment.html` → 「テーブル実験」から起動。表をクリックして選択、ダブルクリック / F2 / Enter でセル編集、Enter / Tab / Shift+Tab で確定・移動、Escape でキャンセル。
- Shift+矢印 / マウスドラッグで範囲選択、Ctrl+C/X/V で TSV 操作。複数セル貼り付けは必要に応じて行・列を拡張。右クリックで行列追加・削除・移動・列単位揃え・クリア。
- `原文` ボタンで Markdown ソースを編集。表の編集は CodeMirror の一回の変更として反映され、Ctrl+Z/Y で原文に戻せる。閲覧・選択では原文を変更しない。
- `../table_editor/` に独立実装。Markdown Editor は行列への変換と変更反映を担当する。ホストは table_editor.css / table_editor.js を先に読み込む。Generic Editor・既存 Studio/Launch には未接続。
- 一般的な整形済みの矩形パイプ表が対象。構造変更では対象表内の空白や区切りを再整形する場合がある。セルは単一行の Markdown 原文、リッチな装飾表示・セル結合・引用符付き複数行 TSV は未対応。全列削除は不可、ヘッダー行は保持。
- Windows実機・ExcelとのOSクリップボード・日本語IME未確認。ブラウザのクリップボード権限によって右クリック貼り付けが拒否される場合は Ctrl+V を使う。Chromium のローカルファイル直接アクセスは環境ポリシーで禁止のため、テストはローカル資産をHTMLへインライン化して実行。

# FRB Markdown Editor — 実験 v0.2

## 起動
`experiment.html` を Chrome / Edge で開く。HTML / JS / CSS / vendor を同じフォルダー構成で配置する。npm、Node、CDN、サーバーは不要。既存 Generic Editor や Studio、Launch とは未接続。保存処理はない。編集した内容は閉じると失われるので必要なら右側の原文をコピーする。

## 主文脈・判断軸・制約
- 複数行テキストボックスの標準編集コンポーネントを目指す。普通の文章もそのまま扱う。
- Obsidian の再現そのものではなく、自然な編集操作感を優先する。文字位置の変化は必要最小限にするがゼロを強制しない。
- 表示・フォーカス・カーソル・テーマ・モードの変更では原文を変更しない。
- 正本は Markdown 文字列。ViewDef / FieldDef / JSON保存 / 呼出元固有の仕様は扱わない。
- 実験 HTML は呼出元のサンプル。コンポーネント本体は markdown_editor.js / css に分離する。

## 実験用インターフェース（確定前）
```js
const editor = new FRBMarkdownEditor({ value: '# 見出し\n本文' });
editor.mount(document.getElementById('editor'));
const unsubscribe = editor.on('change', value => console.log(value));
const raw = editor.getValue();
editor.setValue(raw);  // ユーザー変更イベントを出さない
editor.setReadOnly(true);
unsubscribe();
editor.destroy();
```
共通候補: mount, destroy, getValue, setValue, setReadOnly, setEnabled, focus, blur, resize, setTheme, on/off (change/focus/blur)。固有候補: setMode('live-preview' | 'source')。Field Contract、Validation、Registry、Factory は未実装。共通契約の確定は Text Editor との比較後に行う。内部 cm は試験からのみ使用し、ホストの契約には含めない。

## 今回の対応範囲
- v0.1 の機能（見出し・太字・斜体・箇条書き・引用・インラインコード・フェンスコードブロック、原文表示・Source・Undo/Redo・読み取り専用・テーマ）を維持。
- 取り消し線の判定ミスを修正。`__太字__` / `_斜体_` と、記号そのものを説明する文章も試験。
- リンクはラベルを表示して編集時に原文を露出。安全な絶対HTTP(S) URLのみ、明示的なCtrl＋クリックで外部ブラウザを開く。通常クリック・閲覧・編集だけでは遷移しない。
- タスクリストは非編集中にチェックボックスを表示。クリックは原文の `[ ]` / `[x]` のみを変更し、通常の change イベントと Undo に対応。読み取り専用では変更不可。
- 水平線、番号付きリスト、インラインコード内の CSS 色見本（HEX/RGB/RGBA/HSL/HSLA）。
- 単純な Qiita `:::note info/warn/alert` を色付き表示（閉じられたブロックのみ）。
- GFM風テーブル：非編集中は表を表示、セルクリックで対応する原文位置を開き、その場で原文編集。列数が揃った単純な表、配置指定、エスケープされたパイプに対応。セル内のMarkdown装飾、直接セル編集、行列の編集操作は未実装。
- 限定された `<details><summary>…</summary>` / `<details open>` と `<dl>`（各行に dt/dd、単純な strong）の安全な表示。details の開閉は表示状態だけを変更する。三角マークで開閉、タイトル・本文をクリックして局所編集。dt/dd もクリックで値編集。原文ボタンも維持。任意の HTML は実行せずテキストとして扱う。`fieldset` + `legend` は Layout Core による選択的な表示と部分編集に対応。
- 実験HTMLに「Qiita構文サンプル」「基本サンプル」を追加。ユーザー提示の例を元に、コードフェンスの改行を整え、表・Mermaidの例を追加した試験データ。現在のサンプルへの復元が可能。

## 未確定・制限
- CodeMirror 5.58.3 は手元の既存ライブラリを用いたオフライン実験用。6 系は未取得（ネットワーク不可）。製品採用の判断は未実施。
- 構文処理は限定的で完全な CommonMark パーサーではない。複雑な入れ子・完全な GFM / CommonMark / Qiita 互換、一般的なHTML描画、言語別コードハイライト、Mermaid描画は未対応。Mermaidは通常のフェンスブロックとして編集・保持する。長文性能・IME実機・WebView2/Qt WebEngine は未検証。
- 表示更新で全文の装飾を再構築する。長文最適化、厳密なマーカー単位の露出、スクロール位置保証は今後。
- 改行が混在する原文は無編集なら完全保持するが、実際に編集すると LF に正規化する。均一な CRLF/LF/CR は維持する設計。実運用前に混在改行方針を確定する。
- 外部ライブラリを含むため配布時は vendor のライセンス表示を維持する。実験用 HTML は既存の保存/配布動作を変更しない。

## 検証
`python tests/browser_smoke.py` および `python tests/extended_smoke.py`（Python Playwright + Chromium が別途必要。環境変数 CHROMIUM_PATH でブラウザを指定可能）。検証環境のブラウザは file:// および localhost ナビゲーションを制限していたため、同一の HTML とローカル資産をインライン化して実行した。実際の Windows ファイル直接起動は未検証。

## v0.4 実験：リッチ表
- 標準Markdown表を読み込んだだけでは原文を変換しない。既存の単純な値編集も従来形式を保持。書式を設定した時点で、その表だけを `frb-table` フェンス（バージョン1のJSON）に変換する。変換後は書式を解除しても同じブロック形式を維持。一般的なHTML表の編集は今回の範囲外。
- 保存形式は暫定。`getValue()` は書式込みの正本文字列。リッチ表を `setValue()` に渡せば再現できる。未知・不正な構造は原文のコードブロックとして残し、任意HTML/JavaScriptは実行しない。表示時には文字列と許可済み書式属性だけを使う。
- `exportStandardMarkdown()` は正本を変更せず、リッチ表だけを通常のGFM風パイプ表へ変換する。色、背景、セル固有の揃えなど標準表で表現できない情報は出力時に省略。列全体で揃えが一致するときは反映し、太字等は簡易Markdown装飾へ変換。他のQiita拡張やHTMLは今回変換対象外。実験HTMLの「標準Markdownをコピー」で取得できる（権限に依存）。
- 共通契約、既存Studio/Launch連携、正式なFRB Markdown規格は未確定。

## v0.5 — Table Editor メニュー Draft
Table Editor v0.3と共通ポップアップ3部品を実験HTMLから読み込む。Markdown解析・正本形式は変更していない。リンク挿入やセル内Markdownは次の開発対象。

## v0.6 — セル内複数行Markdown Draft
- `markdown_core` に共通のインライン構文トークン化・フェンス判定を移設。既存のLive Previewと、独立したセル向け静的表示を共有する。実験HTMLは新しいCSS・JSを先に読み込む。
- Table Editor v0.4に描画関数を注入。セルの値は原文文字列。改行や前後の空白が必要なセルを含む通常のパイプ表は、確定時にその表だけを既存の `frb-table` version 1 JSON に変換する。表示・選択だけでは変換しない。書式と複数行を同一の正本で保持する。
- 標準Markdownへのエクスポートは改行を `<br>` に簡易変換（リストや見出しのブロック構造は完全には再現されない）。正本を変更しない。
- `setValue` 時、古い表の未確定編集を取消し、ウィジェットのフォーカス・DOM選択を解除してから文書を置換する。これによりCodeMirrorが古いDOM選択を復元しようとして例外になる問題を回避。
- セル内の編集中Live Previewは後続。今回はセル内原文編集→確定後整形表示。Windows/IME、Qt/WebView2、実Excelは未検証。

## v0.7 — セル内行単位Live Preview
- `FRBMarkdownEditor.mountCell(host, options)` は既存エディターをcompactモード（高さ自動、余白最小、入れ子表のウィジェット生成なし）でマウントする。Table Editorにファクトリとして注入。
- カーソルの行はMarkdown記号を表示し、それ以外は整形。ブロック構文は既存エディターの表示仕様に従う。非編集セルは既存Markdown Coreの表示。保存形式（frb-table v1）は変更なし。
- 実験HTMLの「セル内Markdown実験」で確認。F2/ダブルクリックで編集、上下で行移動、Shift+Enterで改行、Enter/Tabで確定、Escで取消。編集中は原文ペインに反映せず、確定時に1変更として反映。
- セル内の表の再帰編集、文字選択専用書式メニュー、正式なコンポーネント契約は今回対象外。

### v0.8 — 入れ子テーブル実験

- 親セルのMarkdown文字列内に標準pipe table / frb-table v1を保持。保存形式は変更しない。
- 親セルを開くと、同じTable Editorを再帰的に生成する。非編集中の子表はプレビューのみ。
- セル編集中の「＋ 表」でセル末尾に空の2列・1データ行の表を挿入。子表のEnterで子セルを確定、子表からEscで親Markdownへ戻り、Enterで親セルを確定する。親セルのEscは子表を含むドラフトを破棄。
- 表の最大深さは実験上3階層（外側を含む）。それ以上の原文は削除しないが、表ウィジェットとして展開しない。
- 標準Markdownコピーでは入れ子表を行ごとのテキスト（区切り `/`）へ平坦化する。正本は変更しない。
- テスト: `table_editor/tests/nested_smoke.py`。Windows IME、Studio連携、巨大な入れ子は未検証。

## v0.9 部品組み合わせ実験

Box / Row / Column / Diagramを追加。詳細は `../layout_core/README.md`。`experiment.html` の「部品組み合わせ実験」を開く。

## v0.10 — Mermaid連携実験

- 既存Studioの `wwwroot/js/lib/mermaid/mermaid.min.js` を再利用。差分ZIPにライブラリを含めない。標準コードフェンス・`<diagram>`・Box内・表セル内の図を共通のDiagram Componentで描画する。
- 実験HTMLの「Mermaid実験」でフローチャート、シーケンス図、状態遷移図、クラス図を確認できる。描画後も原文は不変。設定・外部資源の制限、構文エラー時の原文表示を行う。
- `tests/mermaid_smoke.py` は4検証グループ。Windows実機・WebView2・IME、全Mermaid図種・セキュリティの網羅検証は未実施。実ファイルのナビゲーションは検証環境でERR_BLOCKED_BY_ADMINISTRATORとなったため同一資産をインラインで検証した。

## 2026-12-01 追加毛づくろい — Box系シングルクリック

Box / Row / Column / Fieldset（Legend を含む）、dl の dt/dd、details のタイトル・本文を単クリック編集に統一。dt/dd は内部の文字列（strong 等を含む）を編集し、details の本文は従来の安全なテキスト表示を維持する。図はプレビュー直下で定義文を編集する。Ctrl+Enter / 外部フォーカス / 保存で確定、Esc で取消、単行入力は Enter でも確定。既存の原文表示・Undo・読み取り専用・外部リンク契約は維持する。テーブルの選択操作・ダブルクリック編集は対象外。インラインコードのアクセント混合率は共通 CSS 変数で 16% → 11% に変更した。


### 文書内検索と表の表示（2026-12-05）

- Ctrl+F: 文書内検索。Enter / Shift+Enter または上下ボタンで前後の一致へ、Esc で閉じる。F3 / Shift+F3 は検索バー表示中に利用可能。全文の Markdown 原文を大小文字を区別せず文字列検索する。通常の本文は一致文字、標準テーブルは該当セル、HTML・リッチテーブル等の複合部品は該当ブロックを強調する。表示文字だけの検索や置換、複数行検索は対象外。
- 文書直下の標準テーブルはブラウザーの内容ベースの自動レイアウトに委ね、利用可能な幅で折り返す。手動サイズ指定済みのリッチテーブルおよびセル内のコンパクトな編集は従来のレイアウトを維持する。
- 表の左端は本文に揃える。Generic Editor の Markdown フィールド定義に `"table_indent": 12` を指定すると、本文から右へ 12px 移動する（0〜80px、未指定は0）。MarkdownEditor の直接利用では `tableIndent` オプションまたは CSS 変数 `--frb-table-indent` を利用できる。Markdown原文・DataJSONには書き込まない。

### 引用の入力位置と書式ショートカット（2026-12-18）

- Live Preview の引用行では、編集中の原文 `>` と直後の区切りを縦線・余白の幅に収める。非編集中の本文位置を維持し、原文・入れ子のインデント・原文モード・コンパクト引用の表示規約は変更しない。
- Ctrl+B（太字）、Ctrl+I（斜体）。選択文字を既存の右クリックメニューと同じ `**` / `*` で囲む。選択がない場合は書式付きの「文字」を挿入して選択するので、すぐ上書き入力できる。Cmd+B/I も同じ入口。再押下による解除トグル、新しい書式モデル、複数行の書式規則は追加しない。
- CodeMirror のキーイベントから共通 FRBMarkdownSnippets.apply を再利用する。IME 変換中・読み取り専用では変更しない。Generic Editor/Forger・コンパクトセルの編集エンジンは同一で、ホスト固有コードや保存処理は追加しない。
- 検証：JS構文・Pythonテスト構文、Node VMで実際のキーコールバック／共通書式処理と引用の描画分岐（CodeMirror/DOMを模擬）、既存Markdown静的テスト7件を確認。引用の幾何・Undo/Redo・キー操作等の実ブラウザ回帰観点は既存 `tests/browser_smoke.py` に追加したが、環境のChromium実行ファイル欠落によりブラウザ試験は未実施。Windows/WebView2・実IME・他利用元の実機回帰も未確認。
- 適用ベース：FRB_Apps_AI_components_20261218_212838_944447.zip。依頼時にincident_fileが指定されず添付ZIPにインシデント原本もないため、架空のインシデントは作らず、この記録を変更理由・確認結果として残す。
