# Document Properties UI / Keyboarder Ex AirGrid コンパクト化 (Draft)

## Document Properties
- 既存のFrontmatterが対象。項目名・値をクリックして編集、型は文字列・数値・真偽値・文字列リストから選択。真偽値は通常表示から直接切替可能。
- リストはタグを削除・追加（Enterまたは＋）、行の確定は✓ / Ctrl+Enter、取消はEsc / ×。外側へのフォーカス移動や文書保存で確定。項目削除はホバー／フォーカス時に表示する×。UndoはMarkdown Editorの履歴を利用する。
- datasource 行の … はKeyboarder Ex Webで許可済みフォルダー内のJSONを選ぶ。ホストが選択IDを再検証し、パスをMarkdownに保存する。本文のデータ探索ではファイル選択を行わない。DBパスは文字列で直接編集可能。
- シンプルなYAMLマッピングを対象とする。複雑な構造・重複キー・インラインコメント付き項目などは原文編集に残す。変更対象外の行・本文は維持。新規Frontmatter作成、日付型、並べ替え、過去キーの候補は今回対象外。完全なYAMLパーサーではない。

## AirGrid
- Object一覧は幅300px、件数別高さ（上限350px）。Arrayは列数別幅310〜650px、件数別高さ（上限480px）。これらはCSSピクセルの要求サイズで、実際は画面サイズとホストによって補正される。
- 列幅は先頭100件の値の長さと見出しを参考に制限、余白・行高を縮小。1ページのみならページャー非表示。同じ列名の重複表示・空のナビゲーション領域を除去。
- 検索補完はAirGridでのみインフロー表示。ボタンを押す前に補完が閉じて位置が変わらないようクリックまで閉じる処理を保留。検索エンジン本体とSQLiteダイアログの表示は維持。
- 親ウィンドウの維持、はかなさ、指定済みJSONの直接探索、フレームレスQtホストは従来の契約を維持。

## 検証
- properties_ui_smoke.py / json_explorer_smoke.py / data_explorer_smoke.py / generic_editor/tests/markdown_save_smoke.py / FRB_Launch/tests/airgrid_lifetime_state_smoke.py: PASS (Chromium + loopback host / 状態遷移テスト)。
- Windows Qt WebEngineのネイティブサイズ、座標、IMEは未検証。添付ZIPにMermaid本体がないため対象外。実機で余白・サイズは追加調整可能。
