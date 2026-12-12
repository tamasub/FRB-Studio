# Forger 文書表示調整（770） — 2026-12-12

ベース: FRB_Apps_AI_components_20261212_215440_502925.zip

## 適用
差分 ZIP を FRB_Studio / FRB_Launch がある親フォルダーに展開し、上書きする。新規 CSS も必ず配置する。Forger を再起動して確認する。既存のユーザー文書・設定ファイルは同梱しない。

## 判断と変更
- 文書の外観（見出し、引用、コード、注記、HTMLプレビュー等）を `markdown_document.css` に移動。`markdown_editor.css` は編集操作、選択、カーソル、ウィジェット・インデントの編集幾何等を維持。Markdown Core の静的セル表示 CSS は従来どおり。共通 asset manifest と実験ページで新 CSS を読み込む。独立した汎用HTMLレンダラーやテーマ選択は追加しない。
- 本文13px時に H1〜H6 = 25/23/19/16/15/14px、太さ770。相対値は CSS変数で定義。本文の太字も770。本文と見出しはニュートラルな黒（ライトモード #222）。ダークモードを別定義。本文・コードのフォントサイズやフォントファミリーは維持。実フォントのウェイト対応によっては770が700/800等に丸められる。
- 引用の縦棒はライト時 #ddd / 4px、文字 #666。ダーク時は視認性のため別色。
- READMEのHTML画像ブロックを枠なし・余白なしに。単独HTML img の親リスト文脈を維持して、所属リストの本文開始位置に合わせる。画像の既存幅・高さ指定、source編集、コピー、画像安全化、マークダウン原文は維持。編集操作用のホバー/フォーカス表示は残す。
- 文書直下のテーブルは内側の横スクロールのみ（自然高さ、外側の二重overflowを解消）。挿入レール、セル編集、明示的なrich tableサイズは維持。標準Markdown表の罫線を薄いグレーにする。コンパクトなセル内部の編集部品は変更対象外。
- READMEの対象コードは `bat` フェンスだった。既存Prism 1.30.0と同一バージョンの公式MIT batch componentを同梱済みvendorに追加し、bat/batch/cmdを対応。コマンド名=黄、数値=紫、引数=緑のQiita風配色。Prismのトークン分類に従うためQiitaの全トークン・色との完全一致ではない。JSON/Python色分けも維持。外部通信・追加インストール不要。
- 箇条書き記号と記号サイズ・設定UIを維持。原文の自動書換なし。

## テスト（Linux Chromium / Playwright）
実行済み:
- `forger_document_style_20261212_smoke.py`: 6見出しのサイズ・weight770・太字・引用色と4px・記号維持・原文モード、通常/親/子の画像X座標一致（69/100.84375/121.640625px）、枠・余白0、36行テーブルの自然高さ（scrollHeight=clientHeight=1149px）、450px viewportで横方向のみoverflow、BAT/JSON/Python色と原文不変。
- `forger_qiita_polish_20261212_smoke.py`: 全確認PASS。
- `forger_indent_20261212_smoke.py`: 7グループPASS。
- `forger_table_input_20261212_smoke.py`: 14件PASS（Chromium IMEイベント模擬）。
- `document_find_table_layout_smoke.py`: PASS（狭い幅、テーブル位置、引用位置、検索）。
- `github_pages_style_smoke.py`: PASS（ダークモード・原文/コンパクトモード等）。
- `reading_polish_smoke.py`: PASS（折返し・太字リンク・セル選択・原文・位置）。
- `generic_editor/tests/forger_table_ime_save_20261212_smoke.py`: PASS（Node実サーバーから配布されるCSS、IME入力、Ctrl+S・ディスクJSON保存と再読込、記号設定変更/標準復帰）。

新規テストの実行例（FRB_Studio/componentsから）:
`python markdown_editor/tests/forger_document_style_20261212_smoke.py`
Chromiumの場所を指定する場合は CHROMIUM_PATH を設定する。

制約・未検証: Windows WebView2と実際の日本語IME、Qiita/SharePointとの実サイト比較、全既存テスト、極端なサイズや複合部品すべては未検証。Qiita画像を基準にした近似調整であり、実サイトのCSSの複製ではない。HTML画像の所属補正は単独の img ブロックに限定し、任意HTMLの完全なMarkdown解析は追加しない。
