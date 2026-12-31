# ボタン位置ずれ / 見出しカーソルずれ（2026-12-31）

tamasub報告（Trial v12適用後、スクショ2枚）:
展開ボタン（↗↙）がBox右上のコピー・<>・⚙ の行から浮いて上にずれ、
見出し編集中の緑カーソルが文字位置から大きくずれていた。

## 実測（headless Chromium、実CSS + CodeMirror）

- カーソルの横位置は文字と完全一致（h1/h2とも誤差0px）。
  ずれは縦だった。見出し行の行ボックス（大きなフォント＋
  padding-top .45em）に対して、カーソルは行頭から
  max-height:1.7em（本文行の高さ）で切り取られていた。
  実測（16px基準）: h1文字 top+18.8〜bottom+53.8 に対し
  カーソル top+0〜bottom+27.2。文字の上側に浮いて見える。
- 展開ボタンはクラスタ top+3 に対して top-26 に出ており、
  実測でクラスタより29px上にあった。

## 原因

1. **展開ボタン**: Box内セグメント編集（見出しクリックで開く
   内側エディタ）は展開ボタンの置き場所（controls）を渡して
   おらず、浮動配置（top:-26px）に落ちていた。原文編集
   （<>）はクラスタに渡していたので並んでいた。同じ漏れは
   Fieldsetのタイトル編集・Details本文など、クラスタを持つ
   部品の中で開く編集全般にあった。
2. **カーソル**: 低いカーソルの上限（max-height:1.7em）は
   背の高い置換グループ行でカーソルがリサイズハンドルに
   見えないためのものだが、全行に効いていた。見出し行では
   行ボックスが本文より高いため切り取られ、さらに子孫
   セレクタでBox内の入れ子compactエディタにも漏れていた。

## 修正（汎用）

- `_sourceExpansion`: 明示の置き場所が無く、最も近い囲む
  部品（.frb-source-object）にクラスタがあれば、その先頭に
  [展開][コピー][<>][⚙] として入る。Box個別ではなく、
  セグメント編集・凡例・Details等すべて同じ。クラスタが
  無い場所は従来の浮動配置のまま。
- カーソル上限は「カーソルが置換ウィジェット行にある間」
  だけに限定（`frb-caret-widget-line` を _paint が付け外し。
  対象はフレーム・表・HTML・コメント・フィールド部品
  グループ・プロパティ行）。テキスト行（見出し含む）は
  その行のボックスいっぱいにカーソルが出る。セレクタは
  自エディタ直下のCodeMirrorに限定し、入れ子compactへ
  漏れない。
- クラスタ内の展開ボタンは浮動時の20pxではなく、他の
  ボタンと同じ23pxに揃えた。

## 変更ファイル

- `FRB_Studio/components/markdown_editor/markdown_editor.js`
  （展開ボタンのクラスタ合流、ウィジェット行判定と状態付け）
- `FRB_Studio/components/markdown_editor/markdown_editor.css`
  （カーソル上限の限定、クラスタ内展開ボタンの寸法）
- `FRB_Studio/components/markdown_editor/tests/layout_flow_contract.test.mjs`
  （契約テスト2件追加）
- `TextBox_Component_Trial_v13.json`（ZIPルート、確認用）

## 検証

- 追加した契約テスト2件（展開ボタンのクラスタ合流＋浮動
  フォールバック／カーソル上限はウィジェット行のみ＋CSS限定）
  は修正前に失敗、修正後pass。
- `layout_flow_contract` 83件中81 pass。残り2件
  （field input ArrowRight / Form arrows）は修正前ベースでも
  同じく失敗する既存失敗。
- `component_controls_contract` 6件 pass。
- headless Chromium実測（修正後）: h1カーソルが文字を跨ぐ
  （top+0〜bottom+69.2、文字+18.8〜+53.8）、ウィジェット行
  状態では上限27.2のまま、Box内compact見出しも切り取られ
  ない。クラスタの4ボタンは全て23px・同じtopで並ぶ。
- `node --check` 変更JS通過。
- ベースはPC現行直読。前回ZIP
  （`FRB_BoxInsertBorderPerFrame_20261231_diff.zip`）適用済みを
  `markdown_editor.js` のハッシュ一致で確認。
- Windows実機は未検証。特にセグメント編集で展開ボタンが
  出る条件（内側が溢れた時）と、見出しカーソルの見え方は
  実機確認が要る。

## 確認手順

ZIPを `F:\FRB_Apps` に上書き展開して再起動し、
`TextBox_Component_Trial_v13.json` を開く。末尾「確認 v13」の
手順1（展開ボタンが同じ行）・手順2（見出しカーソル）・
手順3（低い文書カーソル、Box挿入、枠線個別の回帰）を
確認する。

## 未対応境界

- 見出しカーソルは行ボックス全体の高さ（padding含む）で
  出る。文字そのものの高さに切り詰める形ではない。
- クラスタを持たない場所の展開ボタンは従来通り浮動配置。
