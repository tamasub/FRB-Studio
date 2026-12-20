# Forger 文書行・Markdownオブジェクト実験 v0.1（2026-12-20）

## 基準と目的

基準: FRB_Apps_AI_components_20261220_224752_472331.zip。
文書モデルとしての行・オブジェクト間の入力位置を扱う。TextBoxの後ろの文章はTextBoxの値や属性ではなくMarkdown Editorオブジェクト。単一行/複数行は直前のオブジェクトから生成時に継承する。生成後は独立。

## 責務・持続化

- 各Field strategy: `layout.lineMode`（`single_line` / `multi_line`）を宣言する。登録されていない場合の既定は単一行。実際の入力形式で判断し、Validation Typeから表示属性を推測しない。
- Document Cursor Manager（markdown_editor.js内のFRBDocumentCursorManager）: 論理的に部品間を移動する。改行前・改行後を区別し、隣接Fieldの値入力へフォーカスを勝手に移さない。左右移動、上下移動（同一グループの見た目の行とX位置）、文書範囲への出入りを実装。巨大な親CodeMirrorカーソルは高さを制限し、編集時は子Markdown Editorの実カーソルを利用。
- Component Layout Manager: 同じ行の値領域を基準に文章の開始位置を合わせる。値領域を公開するdata-frb-flow-value-anchorは共通StringField/BooleanBoxに付与。既存のViewSizeDef・サイズ解決・ドラッグ幅調整を再利用。本文の初期幅は暫定S。空のカーソル位置は小さな編集領域であり保存しない。
- Markdown Editor: 実際の文章・IME・選択。単一行は折り返しなし。Enterは文書行を分け、途中なら前後の文字列を分割して保持。複数行の既存オブジェクト内部ではEnterは本文改行。単一行への複数行ペーストは拒否（改行を黙って失わない）。一度生成されたオブジェクトは共通Property Gridの行モード設定で変更可能。複数行の文字がある状態で単一行へ変更する操作は拒否。
- 文書保存は既存のMarkdown fence方式を継続。例:

````markdown
```frb-markdown-flow mode=single_line size=S
aaa
```
```frb-markdown-flow break-after mode=multi_line size=M
bbb
ccc
```
````

  既存のbreak_after/break-afterを文書行境界として使用する。連続する明示改行は空本文の行境界オブジェクトで表現し、解除時は削除。旧frb-markdown-flowは本文の改行有無からモードを推定し、旧表示の複数行後の境界を維持。text_afterからの旧移行、標準Markdown書き出し、既存ドキュメント範囲リマップを保持。Fieldの値は変更しない。

## 受入観点（Windows / WebView2）

1. TextBox Component Trial.jsonをコピーして開く。年齢111の右端をクリックしaaaと入力。入力行の位置で並び、保存・再読込で独立オブジェクトが残る。TextBox値は不変。
2. aaaのホバーで幅をドラッグ。共通サイズクラスにスナップ。歯車→行モードを複数行にして、内部Enterで複数行を入力。
3. 単一行オブジェクトの末尾や途中でEnterすると文書行が分かれる。両側の文章を失わない。
4. 部品間で左右移動、上下移動、Enter、Backspace/Delete。Fieldの値を操作せず、改行のみを変更。既存Field値を意図せず削除しない。連続Enterで空行、Backspaceで解除。
5. 複数行Markdownオブジェクトの右端から入力すると、新規Markdownも複数行モード。単一行からは単一行。
6. 旧文書を開き、既存の文章・サイズ・改行を確認。Forger保存後の再読込と標準Markdown出力を確認。

## 検証と既知の限界

- 関連契約テスト: 41/41 PASS（Node、DOMとCodeMirrorのテストダブル）。
- 全コンポーネント契約テスト: 基準224/233 PASS、変更後231/240 PASS。失敗9件のテスト名は変更前後で一致。今回追加した失敗はない。
- 実ブラウザ用Playwright smokeを更新。実行試行したが、この環境のChromium実体 /usr/lib/chromium/chromium がなく、ブラウザ起動前に終了した。実際の画面、IME・クリック・ドラッグ・上下移動・WebView2での動作は未検証。今回の段階は実験版。
- 独立した行配列形式への文書JSON全面移行は未実施。既存の連続field/flow fenceグループに限定して実験し、通常Markdown本文や表の結合問題、Form側の旧text_after仕様は対象外。
- 正式なインシデント正本・phaseは今回未指定かつ添付元に対象正本なし。捏造せず本READMEを変更記録として同梱。憲法・共通ViewSizeDef資産そのものは変更しない。
- 旧ファイルの削除は不要。FRB_Apps相対パスで上書き展開する。実行時生成物は同梱しない。
