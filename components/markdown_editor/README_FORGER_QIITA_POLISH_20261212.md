# Forger Qiita表示調整 — 2026-12-12

ベース: FRB_Apps_AI_components_20261212_212239_780435.zip。FRB_Studio と FRB_Launch の親フォルダーに差分 ZIP を展開する。既存データは変更しない。

## 変更点
- 09 のようにリスト項目同士の間にある原文空行は、閲覧時に 0.22em の高さで表示する。カーソルが空行に入ると通常の高さに戻り、編集できる。段落間の空行は維持。
- 箇条書き記号のみを小さくする。階層・本文位置・設定文字は維持。
- インデントコードとフェンスコードは共通の黒背景、左右 1em、角丸 7px。インデントコードの上下には .75em を確保。非編集中のインデント構文部分は非表示（原文・編集中には保持）。フェンスの非表示境界行は余白に相当する高さに縮める。
- 見出しの上下余白、水平線 1px、details 内部コードの前後余白を調整。空の details は編集可能なまま残す。
- PrismJS 1.30.0 (MIT、同梱 LICENSE) のローカル配布版を採用。JSON、JavaScript、TypeScript、Python、PowerShell、Bash、HTML/XML、CSS。言語不明・未対応・50000文字超は無着色。通常コードと details 内コードに適用。外部通信なし。HTML は実行せずテキストとして表示する。
- フォントファミリー、本文・コードのフォントサイズ、入力操作、保存形式は変更しない。原文モードとコンパクトセルの既存表示を維持する。

## 検証結果
Linux Chromium + Python Playwright。FRB_Studio/components で以下を実行（必要に応じて CHROMIUM_PATH を設定）。

| テスト | 結果 |
|---|---|
| markdown_editor/tests/forger_qiita_polish_20261212_smoke.py | PASS: 09 行間 24.95px ×3、コード高さ 40.30px、角丸 7px、空行編集・Undo、JSON/Python/詳細コード着色、原文一致、空 details、ソースモード |
| markdown_editor/tests/forger_indent_20261212_smoke.py | 7グループ PASS（2/4スペース/Tab、文字座標、リスト操作など） |
| markdown_editor/tests/forger_table_input_20261212_smoke.py | 14/14 PASS、ページエラーなし |
| markdown_editor/tests/reading_polish_smoke.py | PASS（折り返し・本文位置等） |
| markdown_editor/tests/github_pages_style_smoke.py | PASS（意図した水平線・背景の期待値を更新） |
| generic_editor/tests/forger_table_ime_save_20261212_smoke.py | PASS（実Nodeホストのアセット取得、IME模擬、Ctrl+S、JSON保存・再読込、記号設定） |

Qiita のスクリーンショットを基準に近似調整したもので、Qiita の実 CSS 値や Windows WebView2 のピクセル一致は未確認。Mermaid は元 ZIP に含まれず今回の対象外。全既存テストを実行したわけではない。CommonMark 解析自体の仕様変更は今回の対象外。
