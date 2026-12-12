# Forger 空リスト入力時の区切り保持（2026-12-12）

## 適用対象
ユーザー提供 `FRB_Apps_AI_components_20261212_224705_833935.zip` に直前の `Forger_list_marker_alignment_20261212_diff.zip` を適用した状態を基準とする。今回の製品変更は markdown_editor.js のみ。親フォルダーに上書き展開する。CSSやフォント設定は変更しない。

## 再現・原因
空白のない空リスト（例 `  -`）は表示上は子リストとして正当だが、入力時に区切りの空白がないと `  -e` となり、リストでなくなる。Chromiumで再現。ユーザーの実ファイルの空白文字数は未確認。また、リストの置換ウィジェットの端をクリックすると CodeMirror の入力フォーカスが外れるケースを再現した。

## 修正方針
- 文書Live Previewでリストとして描画済みの空項目の末尾に本文を挿入する場合、欠落している半角スペースを同一入力トランザクションで補う。通常入力、貼り付け、IMEの *compose を対象とする。既存スペースは増やさない。
- 描画やカーソル移動のみではMarkdown原文を変更しない。原文モード、compactセル編集、コード等の非リスト行は対象外。
- 表示済みのリスト記号領域の通常左クリックは本文先頭へフォーカス。チェックボックスおよび修飾キー操作は従来の動作を維持する。
- 以前保存された `-e` 等の文字列を一括修復しない（意図された文字列と区別できないため）。必要な箇所は原文で `- e` に修正する。

## テスト
Chromium / Playwright、`CHROMIUM_PATH=/usr/bin/chromium` で以下を実行、全て終了コード0。
- `tests/forger_empty_list_input_20261212_smoke.py`：空リスト8種類、既存区切り、実キー操作、貼り付け、マウス、IME変換途中更新と確定、Undo/Redo、Backspace、原文モード・コードの不変。
- `tests/forger_empty_list_caret_20261212_smoke.py`：18ケース＋操作。
- `tests/forger_list_marker_alignment_20261212_smoke.py`：3フォントサイズ×3字下げ方法＋クリック・記号変更等。
- `tests/forger_indent_20261212_smoke.py`：7項目。
- `tests/forger_table_input_20261212_smoke.py`：14件。
- `node --check markdown_editor.js`。

Windows WebView2と実際のWindows IME、全既存テスト、実ファイル保存の追加E2Eは今回未実施。IMEはChromium CDPのイベントで模擬した。
