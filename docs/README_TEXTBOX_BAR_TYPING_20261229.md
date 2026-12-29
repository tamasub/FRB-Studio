# TextBox バー直後への文字入力復活（2026-12-29）

## 症状
TextBox（Markdown）の緑バー（layout handle）をクリックした直後、文字入力できないケースがあった。入力できるのは境界越えキー（→／改行済みEnter）か既存文章クリックで draft が開いたときだけ。

## 原因
text_after 廃止（TextBoxClean）で、バーで打った文字を受け取る入口が消えていた。handle は非 editable な span で、通常文字キーはどこにも入らず消えていた。ClickFix で平クリック境界越えを止めたため、クリック後はこの行き止まりに留まるようになった。もともとはできていた機能の入口欠落。

## 修正
- component_layout_manager: ホストの文章ポート `onDocumentText` を追加。handle/frame フォーカス中の通常文字キー（空白含む）は最初の1文字をポートへ渡す。IME開始（Process/229/composing）は空文字で渡し、preventDefault しないので変換は draft 側で続く。ポートの無いホスト（Form：部品の後ろに文章オブジェクトが無い）では従来通り何も起きず、次項目へも飛ばない。
- markdown_editor: 部品フェンスと文章オブジェクトの両 bind に `onDocumentText` を接続。バー直後（同じ行、改行の前）に draft を開き、最初の文字を入れた状態でフォーカスする。`_openFlowMarkdown` に initialText を追加（draft はその文字入りで開き、確定で frb-markdown-flow になる。空のまま離れれば保存されない）。
- Enter改行（改行済みEnterは境界越え）、Shift+Enter切替、平クリックはフォーカスのみ、は従来通り。

## 検証
- 契約テスト 27/27（バーで打つとポートへ渡る／IME開始は空で preventDefault なし／Ctrl付きとEnterは文章を開始しない／ポート無しでは無反応、を追加）。
- node --check 通過。
- Windows実機（WebView2/IME変換の最初の1文字目）は未検証。特にIMEで打ち始めたとき変換が draft に入るか確認してほしい。
