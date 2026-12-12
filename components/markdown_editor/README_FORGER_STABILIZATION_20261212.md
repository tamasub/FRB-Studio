# Forger 安定化（2026-12-12）

対象: FRB_Apps_AI_components_20261212_204949_916605.zip。テーブル編集と Markdown インデントは同じ優先度で修正。差分 ZIP は FRB ルート（FRB_Studio と FRB_Launch の親）に展開する。既存データの上書きは不要。

## 変更と責務

- markdown_core: ASCII space/tab と4桁タブストップを使う共有リスト解析（親子、継続、空リスト、過剰字下げ、独立コード）。全角空白は文字として保持。
- markdown_editor: 解析結果に基づく固定階層幅、編集/非編集で同じ本文開始位置、Enter/Tab/Shift+Tab、空リスト終了、原文の全角スペース表示、Qiita風の注記・dl・details・コード。通常文書の操作に適用。コンパクト表セルの Shift+Enter は従来どおりの改行、Enter/Tab はセル確定を維持。
- table_editor: 選択セルの native IME 入力先、親エディターが子の composition を処理しないように変更、入れ子表のメニュー責務を修正、表の交互背景色。半角/全角データを保持。
- generic_editor: ヘッダーの ⚙ → 箇条書き記号設定。Level 1–6（7以降は6と同じ）。既定 ● ○ ▪ ▪ ▪ ▪。表示設定は Markdown/JSON を変更しない。localStorage（同一オリジン）に保存。ViewDef フィールドの `list_symbols` 配列でも指定可能。ホストの起動ごとにオリジンが変わる場合、localStorage は継承されない可能性あり。
- 既存テストの箇条書き記号とコード背景色の期待値は、意図したデザイン変更に合わせて更新。

## 検証

Python Playwright + Chromium（Linux、CDP による IME 模擬）。実行コマンドは FRB_Studio/components を起点に `python <テスト相対パス>`。環境に合わせて CHROMIUM_PATH を設定。

| テスト | 結果 |
|---|---|
| markdown_editor/tests/forger_table_input_20261212_smoke.py | 14/14 PASS、ページエラーなし |
| markdown_editor/tests/forger_indent_20261212_smoke.py | 7 グループ PASS、ページエラーなし |
| generic_editor/tests/forger_table_ime_save_20261212_smoke.py | Node 実ホスト、添付JSON複製へのIME入力→Ctrl+S→実ファイル保存→再読込、記号設定変更・リセット、PASS |
| table_editor/tests/browser_smoke.py | 主要操作 PASS（実行ログで確認） |
| table_editor/tests/context_menu_smoke.py | PASS |
| table_editor/tests/live_cell_smoke.py | PASS |
| table_editor/tests/multiline_smoke.py | PASS |
| table_editor/tests/nested_smoke.py | PASS |
| markdown_editor/tests/reading_polish_smoke.py | PASS |
| markdown_editor/tests/github_pages_style_smoke.py | PASS（変更後の色） |
| markdown_editor/tests/inline_edit_20261129_smoke.py | 表・原文・レイアウトの3グループ PASS（実行ログで確認） |

未完了: table_editor/tests/style_smoke.py は添付に Mermaid がないため中断。markdown_editor/tests/browser_smoke.py は背景色の既存期待値（透明ではない backgroundColor と現行の gradient）で失敗。generic_editor/tests/markdown_save_smoke.py は時間制限で途中終了。専用の実ホスト保存テストで今回の責務を確認したが、全体スイート合格ではない。

## 残課題と実機確認

1. Windows WebView2 + 実際の日本語 IME で、セル選択→日本語変換→Enter/Tab/別セル/保存を確認。
2. SharePoint/Box/Qiita の実際の再表示は未検証。今回の構造解析は比較で発見した通常リストの範囲に対する改善であり、CommonMark/GFM全仕様の準拠保証ではない（引用・リスト内フェンス・HTML混在等は別途）。Qiita のCSSそのもののコピーではなく画像を参考にした近似。SharePoint には独自 `frb-table` や `:::note` が解釈されないことがあり、標準Markdown出力を使用する。注記など独自拡張はサービスごとの差が残る。
3. 記号の永続化は同一オリジンでのブラウザー設定に依存。ViewDefで固定することも可能。

今回のテスト用JSONは元データを変更しない。テスト中に作る文書は一時ディレクトリのコピー。
