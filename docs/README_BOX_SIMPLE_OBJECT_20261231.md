# Box単純オブジェクト化 / 入れ子Boxの改行修正（2026-12-31）

tamasub報告（Trial v8）: 入れ子Boxの内側左・内側右が左右に並び、
あいだにカーソルバーが出るのに改行ができない。
再定義: 「Boxタグは単純なMarkdownエディタのオブジェクトとして扱う。
違いは角丸の枠だけ。Bodyの子にBox、その中にBox、と再帰する」

## 原因

入れ子Boxは、どの文書サーフェスのエントリでもなかった。
トップレベルBoxだけが文書オブジェクトで、入れ子Boxは
`layout_core.render` の再帰描画＋専用の `renderBox` バインド
（幅/改行だけ、文書カーソル・文字入力・矢印・選択のポートなし）
という特別扱いだった。そのため:

- 内側左と内側右のあいだに文書カーソルが立てない（バーは
  フォーカス表示だけで、カーソル位置ではなかった）。
- バーでEnterしても、改行スペーサは親が `.frb-layout-flow` の
  ときしか挿入されず、入れ子Boxの親は枠（`.frb-layout-box`）
  だったので、改行が画面に現れなかった。
- ソース書き換え後の再描画でバーのフォーカスも失われ、
  Deleteで戻す操作も続けられなかった。

## 何が変わるか

- **フレーム内部は一つの文書サーフェス**。Box/Fieldsetの内部の子は
  コントロール・文章オブジェクト・子Box（Fieldset/Diagramも）が
  同じエントリとして並ぶ。子Boxは親サーフェスのエントリとして
  同じ `_layoutPreview` で描かれ、その内部が次のサーフェスになる。
  入れ子専用コード（`patchNestedBox` / `renderBox` バインド）は削除。
- 内側左・内側右のあいだの空白クリックで文書カーソルが立ち、
  Enterで改行（内側右が下へ）、Backspace/Deleteで解除。
  右端バーEnter/Delete、枠クリックでBox後ろにカーソル、
  バーで文字を打てば後ろに文章、矢印移動、Shift+矢印で
  オブジェクト選択・Delete・コピー、コピーしたBoxの貼り付けも
  トップレベルと同じ。Fieldset内のBoxも同じ。
- レイアウトパッチ後のフォーカス復帰を一般化: バー/入力の
  フォーカスが再描画後も同じ場所に戻る（入れ子・トップ共通）。
- 内側のキーを外側が奪わないガードを補強:
  内部エディタ（セグメント/原文）の中ではShift+Enterも
  そのエディタの改行。文章チャンク等の編集入口では
  素のEnterはその編集を開き、Boxの改行には化けない
  （Shift+Enterは従来通り改行切替）。
- Boxのバー/カーソルは、内側コントロールの値行ではなく
  Boxの先頭行に立つ。
- 属性は増やしていない。幅/改行は従来通り開き行の
  `size=` / `break-after` トークンだけ、属性管理UIなし。
  Row（上下Box）/ Column（左右Box）は初期挿入定義のまま。
  過去JSON無視方針もそのまま（旧 `<row>` は原文表示）。

## 変更ファイル

- `FRB_Studio/components/markdown_editor/markdown_editor.js`
  （フレーム内部サーフェスに子フレームをエントリ化、描画一本化、
  フォーカス復帰、Box貼り付け、枠クリック）
- `FRB_Studio/components/markdown_editor/tests/layout_flow_contract.test.mjs`
  （入れ子/Fieldset/カーソル/選択/貼り付け/右クリック境界など11件追加）
- `FRB_Studio/components/component_layout_manager/component_layout_manager.js`
  （編集入口のキー譲渡、自前アンカー判定）
- `FRB_Studio/components/component_layout_manager/tests/component_layout_manager_contract.test.mjs`
  （2件追加）
- `FRB_Studio/components/layout_core/layout_core.css`
  （幅操作のないフレームオブジェクトの全幅行、改行後の余白、バーの高さ位置）
- `TextBox_Component_Trial_v9.json`（ZIPルート、確認用）

## 検証

- 追加した再現テストは修正前に全て失敗を確認（入れ子Boxが
  エントリでない）、修正後は全てpass。
- `layout_flow_contract` 72件中70 pass。残り2件は修正前ベースでも
  同じく失敗する既存失敗（field input ArrowRight / Form arrows）。
- `component_layout_manager_contract` + `box_width_contract` +
  `row_column_direction_contract` + `field_registry_contract`
  52件 pass。
- `node --check` 変更JS通過。
- ベースはPC現行直読（前回ZIP適用済みとハッシュ一致を確認）。
  Windows実機は未検証。

## 確認手順

ZIPを `F:\FRB_Apps` に上書き展開して再起動し、
`TextBox_Component_Trial_v9.json` を開く。末尾の「確認 v9」節の
手順1〜5（入れ子のあいだクリック→Enter→Backspace、バーEnter→Delete、
枠クリック→文字入力、Shift選択、トップレベル、Fieldset、三重入れ子、
内側コントロールのEnterが確定のみ）を確認する。

## 未対応境界

- 表セル内・静的プレビューではBoxは従来通り全幅表示
  （幅トークンは効かない）。
- Fieldset/Diagram自体は幅変更オブジェクトにしていない
  （容器はBoxだけ）。ただし文書オブジェクトとしては
  カーソル・選択・削除の対象になる。
- スタンドアロン表示（親サーフェスのないBox）では
  文書カーソルのポートがないため、バー操作のみ。
