# Forger：文書編集位置と配置管理の分離（2026-12-20）

基準：FRB_Apps_AI_components_20261220_220614_464675.zip

## 判断・責務

- TextBox/NumberBox 等は値の編集・表示。Markdown本文の入力は行わない。
- Component Layout Manager は幅分類・幅ドラッグ・配置境界を担当する。ベースの共通ViewDefとサイズ解決順序は維持。Markdown文書ホストでは resize edge は非フォーカスの span。クリックは文書ホストへの編集位置要求、ドラッグは幅変更。ボタンを点滅させた疑似カーソルを使わない。
- Markdown文書ホストはコンポーネント間の編集位置とMarkdown編集セッションを担当する。右端クリック、TextBoxなど単一行入力の末尾で右矢印を押すと既存の MarkdownEditor（compact）が自動で起動。
- 本文入力に伴う文章は独立したMarkdown領域。IME、Enter、装飾、カーソル、編集セッション内Undoは既存Markdown Editorに任せる。空の編集位置は保存しない。文章の途中で別の部品の属性を書き換えない。
- 空の編集位置でEnter：コンポーネント後方の改行。既に改行していれば通常のMarkdownの改行入力。空の編集位置でDelete/Backspace：既存のレイアウト改行を解除。値入力欄へのキー操作と文書カーソルを分離。
- 文章を空にして確定するとMarkdown領域を除去。直後に既存領域があればそれを再利用する。画面の別領域への移動、Ctrl+Enter、保存処理で確定。Escで編集中の変更をキャンセル。

## 永続化仕様（今回の設計決定）

文書の body 内の独立した Markdown コンポーネントとして、次の原文を自動生成する。人の手で書く必要はない。

````markdown
```textbox
{
  "type": "text",
  "dataPath": "$.data",
  "field": "title"
}
```

```frb-markdown-flow
こんにちは
次の行
```

```textbox
{
  "type": "text",
  "dataPath": "$.data",
  "field": "user_id"
}
```
````

内部でコードフェンスを含む場合は外側のフェンスを長くする。従来の text_after はファイルを開く時に自動的に独立領域へ移行し、改行文字を保存する。旧 break_after が文章の後にあった場合は frb-markdown-flow break-after という指定へ移す。文書位置に紐づく他の書式資産は範囲をシフトして引き継ぐ。通常のMarkdownへのエクスポートでは独立領域の外枠を除去する。

仕様上、Markdown領域は1つのflex item。複数行は同じMarkdown Editorで編集し、後続の部品は次の行に送る。文書全幅を使うワープロのような流し込み（最初の行だけ部品右、2行目から左端、最終行の末尾に次の部品）は今回の保証対象外。隣接する既存領域の再利用は行うが、任意の独立領域同士の一般的な統合は今後の課題。

## 対象外

- Form側の従来操作とtext_after互換処理。現行フォームデータには変更を加えない。
- 隣接するMarkdown表の結合問題。
- 共通名前資産・ViewDefの解決規則変更。
- 外部統合・プラグイン機能。

## テスト

node --test components/markdown_editor/tests/layout_flow_contract.test.mjs components/component_layout_manager/tests/component_layout_manager_contract.test.mjs

実ブラウザ確認用：components/markdown_editor/tests/forger_document_markdown_flow_20261220_smoke.py
（Playwright PythonおよびChromiumが必要。CHROMIUM_PATHで実行ファイル指定可能。）

今回の実行環境ではChromium実体が存在せず実ブラウザ試験は起動前に停止。契約テスト（DOM/CodeMirrorアダプターのテストダブルを利用）は実行。

実測結果：対象34/34 PASS。全コンポーネント契約テスト230件中221 PASS、9 FAIL。変更前の比較対象でも同じ9件がFAIL。実ブラウザは未実施。インシデント正本は添付ZIPに含まれていないため更新対象外。
