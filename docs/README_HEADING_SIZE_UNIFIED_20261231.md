# 見出しサイズ統一 / カーソル控え目（2026-12-31）

tamasub報告（Trial v13適用後）:
見出し編集中のカーソルが巨大（行高51.7px級）で控え目にしてほしい。
さらに本丸として、フォーカス（セグメント編集）で見出し文字自体が
でかくなるのがおかしい。プレビュー時のフォントサイズを維持してほしい。
#の数分右にズレるのは分かる。
決定: 同じ#なら同じサイズに統一する。Box内と外で同じ#数でも
サイズが違う現状を直し、プレビュー側の大きさを正にする。

## 正寸法の根拠

プレビュー（セグメント／文章オブジェクトの描画、markdown_core.css）が
tamasubの指した「プレビュー時のサイズ」なので、これを正にした。

- h1 1.45em / h2 1.27em / h3 1.12em / h4〜h6 1em
- line-height 1.4、font-weight 750、margin .12em 0 .18em

現状はこれ以外に3つの尺度があった。

1. 文書タイポグラフィ（Body直行・readme HTML）:
   h1 1.923 / h2 1.769 / h3 1.462 / h4 1.231 / h5 1.154 / h6 1.077em、
   line-height 1.5、padding .45/.3em。13px基準で h2=23px。
2. compact単独編集: h1 1.65 / h2 1.36 / h3 1.18em。h2=17.68px。
3. Box内セグメント編集: 入れ子compactなのに、文書規則
   （`:not(.frb-markdown-compact) > .CodeMirror pre.frb-heading-*`）が
   子孫セレクタで漏れて尺度1が効き、h2がプレビュー16.51pxから
   23pxへ、行高51.7px（padding込み）へ跳ねていた。カーソルも51.7px。

統一の帰結として、Body直行の見出しは文書尺度からプレビュー尺度へ
小さくなる（h1 25px→18.85px、h2 23px→16.51px）。プレビューを正にし、
内／外・プレビュー／編集すべて同じ#は同じサイズ、という決定の
直接の帰結である。Box内プレビューの大きさ自体は変わっていない。

## 修正（汎用）

- 見出し尺度を1つに: markdown_core.css（プレビュー、h4〜h6を明示）、
  markdown_document.css（compact・文書・readme HTML・見出しクラス）を
  すべてプレビュー尺度に揃えた。readme見出しの既定margin
  （h2で上下19px級）もプレビューと同じ .12/.18em にした。
- 文書規則を自エディタの行だけに限定: markdown_document.css の
  文書規則（見出し・引用・フェンス・罫線・箇条書き・Details・表・
  readme等）を子チェーン
  （`>.CodeMirror>.CodeMirror-scroll>.CodeMirror-sizer>div>
  .CodeMirror-lines>div>.CodeMirror-code>pre`）に書き換え、
  入れ子compactエディタへ漏れないようにした。行内要素は
  `:not(.frb-markdown-compact *)` で入れ子側を除外する。
  Box個別の特別扱いは増やしていない。
- 編集行の占有高＝プレビュー占有高: プレビューは
  min-height 1.55em＋margin .12/.18em＝1.85em。編集行は
  line-height 1.4＋padding .12/.33em＝1.85em。文字の位置も同じで、
  フォーカスで下の行が跳ねない。layout-widgetプレビューだけ
  marginを0にしていた例外（layout_core.css）も廃止した。
- カーソル控え目: CodeMirrorはカーソルを行ボックス全体の高さで
  描くため、全エディタ共通で自エディタのカーソルに
  max-height 1.85em（本文13pxで24px、コントロール横の低い
  カーソル24px級と同格）の上限を付けた。見出しの文字は跨ぎ、
  行のpaddingまでは伸びない。本文行カーソル（文書22.1px／
  compact 20.1px）は上限未満で不変。ウィジェット行の低い
  カーソル上限1.7emはそのまま下位に残る。
  markdown_editor.js はその旨のコメント更新のみ。

## 実測（headless Chromium、実CSS＋実CodeMirror、13px基準）

| 経路 | h1 | h2 | h3 | h4〜h6 |
|---|---|---|---|---|
| Box内プレビュー（前＝後） | 18.85px | 16.51px | 14.56px | 13px |
| Box内セグメント編集（前） | 25px／行56.3px | 23px／行51.7px | 19px／行42.7px | 16〜14px |
| Box内セグメント編集（後） | 18.85px／行34.8px | 16.51px／行30.5px | 14.56px／行26.9px | 13px／行24.0px |
| Body直行（前） | 25px／行56.3px | 23px／行51.7px | 19px | 16〜14px |
| Body直行（後） | 18.85px／行34.8px | 16.51px／行30.5px | 14.56px | 13px |
| 単独compact編集（前） | 21.45px | 17.68px | 15.34px | 13px |
| 単独compact編集（後） | 18.85px | 16.51px | 14.56px | 13px |
| readme HTML（前→後） | 25→18.85px | 23→16.51px | 19→14.56px | 16〜14→13px |

- line-heightは全経路で見出しフォントの1.4倍に一致
  （h2: 23.11px）。占有高はプレビュー／編集／Body／readmeとも
  h1 34.85px、h2 30.53px、h3 26.93px、h4〜h6 24.04px
  （編集側は丸めで0.01〜0.02px差）。
- カーソル高さ: 見出し行 51.7px（h2・前）→24.05px（後、h1〜h3）、
  h4〜h6は24.02px。本文行は文書22.09px／compact 20.14pxで不変、
  ウィジェット行も22.09pxで不変。
- Box内編集で h1/h2 の下線背景が漏れていたのも解消
  （プレビューに無い下線は編集でも出ない。Body直行の下線は従来通り）。

## 変更ファイル

- `FRB_Studio/components/markdown_core/markdown_core.css`
  （プレビュー尺度の明示、h4〜h6）
- `FRB_Studio/components/markdown_editor/markdown_document.css`
  （尺度統一、文書規則の自エディタ行限定、編集行padding）
- `FRB_Studio/components/markdown_editor/markdown_editor.css`
  （カーソル上限1.85em）
- `FRB_Studio/components/markdown_editor/markdown_editor.js`
  （カーソル上限のコメント更新のみ）
- `FRB_Studio/components/layout_core/layout_core.css`
  （見出しmargin例外の廃止）
- `FRB_Studio/components/markdown_editor/tests/layout_flow_contract.test.mjs`
  （契約テスト2件追加）
- `TextBox_Component_Trial_v14.json`（ZIPルート、確認用）

boolean toggle CSS（38×22）と choice_combo のインターフェースには
触れていない。属性も増やしていない。

## 検証

- 追加した契約テスト2件（見出し尺度は1つ＋文書規則が漏れない／
  カーソル上限）は修正前に失敗、修正後pass。
- `layout_flow_contract` 85件中83 pass。残り2件
  （field input ArrowRight / Form arrows）は修正前ベースでも
  同じく失敗する既存失敗（ベース83件中81 pass）。
- `component_controls_contract` 6件 pass。
- headless Chromium実測は上表の通り（before/after）。
- `node --check` 変更JS通過。
- ベースはPC現行直読。前回ZIP
  （`FRB_ButtonRowHeadingCaret_20261231_diff.zip`）適用済みを
  `markdown_editor.css` / `markdown_editor.js` のハッシュ一致で確認。
- Windows実機は未検証。特に見出しの見え方（Body直行が小さくなる
  帰結を含む）とカーソルの控え目さは実機確認が要る。

## 確認手順

ZIPを `F:\FRB_Apps` に上書き展開して再起動し、
`TextBox_Component_Trial_v14.json` を開く。末尾「確認 v14」の
手順1（Box外h1/h2、プレビュー→クリック編集でサイズ不変）、
手順2（Box内h1/h2が外と同じ大きさ、編集でも不変）、
手順3（カーソル控え目、低い文書カーソル回帰）、
手順4（保存・再読込）を確認する。

## 未対応境界

- Body直行 h1/h2 の下線と文書色は従来通り残る（Box内プレビュー／
  編集には無い）。統一したのはサイズ・行高・占有高で、装飾の
  有無は文書側の読み物表現として残した。
- 折り返すほど長い見出しでは、編集行のpadding-bottom分
  （.15em、h2で約2.5px）だけ占有高がプレビューより大きい。
  1行見出しでは一致する。
- 原文モード、Details本文・凡例などのプレーン文字編集は
  見出しとして描画されない経路で、従来通り。
- markdown_editor.css 側の文書子孫セレクタ（リスト行の
  padding等）は今回の見出し経路外のため未整理。
