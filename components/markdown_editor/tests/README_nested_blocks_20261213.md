# Forger 階層内文書ブロックの共通化（2026-12-13）

基準: FRB_Apps_AI_components_20261213_063320_734650(1).zip。
FRB_Studio / FRB_Launch の親フォルダーで差分ZIPを展開。製品コード5ファイル。

## 変更内容

- markdown_core.js: リスト解析にブロック認識コールバックを追加。ブロックを原文範囲ごとに確保し、親リストを保持する。静的セルプレビューにも構造情報を渡せるようにした。
- markdown_editor.js: `documentStructure` が親リスト基準の構造解析を集約。表・引用・コード・注記・対応済みHTML・画像等を所属階層に配置する。コードと注記の二重判定を防止。表の原文編集・行追加・セル変更・標準Markdown出力時に階層を維持。右クリックの階層移動は、移動先で種別と所属が成立するかを再解析して判断。配下のブロックを含むリストのTab操作は空行で分断しない。
- markdown_document.css: 表・引用・コード・注記の階層に応じた左端調整。Noto Sans JP、既存の見出しウェイト、記号の設定は変更していない。
- table_editor.js: 文書側から供給される任意の階層操作コマンドを表のコンテキストメニューへ追加。既存のセル移動用Tabは変更なし。
- slash_menu.js: リスト本文末尾または明示的な階層内空行での対象ブロック挿入に所属階層を反映。

## 使い方

表のセルを右クリック → インデントを増やす / 減らす。文書側でもブロックを右クリックして同じコマンドを利用できる。標準Markdownとして該当する親が成立しないときは無効。表・引用・コード・注記の範囲をまとめて移動する。原文モードでは文字単位の編集を維持。階層変更や行列構造変更では必要な半角空白を再生成する場合がある（Tab・余分な空白の表記が変わり得る）。閲覧だけでは原文を書き換えない。

## テスト結果

Linux Chromium / Playwright、ローカル experiment.html を使用。以下7本は最終コードで終了コード0を確認した。

- forger_nested_blocks_20261213_smoke.py: 混在構造、2/4スペース・Tab、表/引用/コード/Alertの左端座標一致、表のセル編集・行追加・コンテキストメニューの増減・Undo、挿入時の所属継承、引用・Alertの一括移動、Shift+Tabで子ブロックも移動、見出し・横線、frb-tableの標準出力、HTML画像、ルートBox内の表の出力、コード内の誤判定防止。
- forger_nested_rule_20261212_smoke.py: PASS。旧テストではネストしたフェンスをインデントコードとみなしていた期待値を、今回のフェンス解釈（6行fenced、1行indented-code）へ更新。横線等の検証は維持。
- forger_indent_20261212_smoke.py: 7観点 PASS。
- forger_list_structure_bs_20261212_smoke.py: PASS。
- forger_empty_list_input_20261212_smoke.py: PASS。
- forger_table_input_20261212_smoke.py: 14/14 PASS（Chromium CDP IME模擬）。
- document_find_table_layout_smoke.py: PASS。

例: `python tests/forger_nested_blocks_20261213_smoke.py` （markdown_editor ディレクトリから。Playwright Chromium または CHROMIUM_PATH が必要）。比較用Markdownは fixtures/forger_nested_blocks_20261213.md。

## 未保証・残課題

- Windows WebView2実機、日本語IME実機、実ファイル保存・再読込のホスト統合、Qiita/SharePoint/Boxでの実表示は未検証。
- CommonMark/GFMの完全なパーサーではない。引用の暗黙継続・複雑なタブ混在・HTML内の任意Markdown・独自レイアウトの多重入れ子など全構文を保証しない。一般的な連続引用、標準表、フェンス、対応済み注記/HTMLを対象とする。独自Box/Row/Column/Fieldset/Diagramの階層移動は対象外、リスト内のMermaidは通常のフェンスとして扱う。静的セルプレビューでの注記等の完全再現も未確認。
- Qiitaの :::note は標準Markdownではなく、frb-table はForger拡張。標準出力時にfrb-tableを通常表へ変換するが、注記の他環境での表示一致は保証しない。
- layout_smoke.py は添付ZIPにMermaid本体（wwwroot/js/lib/mermaid/mermaid.min.js）がなく、図のready待ちでタイムアウト。ルートBoxの表示と標準表出力は新テストで別途確認。全既存テストは未実行。
- 文書サイズが非常に大きい場合の性能は未測定。
