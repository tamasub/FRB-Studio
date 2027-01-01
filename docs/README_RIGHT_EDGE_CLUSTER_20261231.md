# テキストボックスの右端が切れて見える問題（2026-12-31）

tamasub依頼:
「うし、右端切れないように調整お願い」
スクショは Fieldset 内で、数値コントロール（値0）の右に
文章オブジェクト bbeee、さらに右に選択コンボ（選択肢1）が
並び、下に aa / bbb / ccc の文章行がある並び。数値の右端が
bbeee に重なって切れて見えた。

## 原因（実測、headless Chromium＋実CSS＋実CodeMirror）

スクショの並び（Fieldset内、数値S → bbeee size=XS →
選択M、明示改行、aa / bbb / ccc）を実エディタで再現して
矩形を測った。オブジェクト同士の配置自体は重なっていない:
数値入力欄の右端から bbeee の左端までは column-gap の
12px が保たれていた（幅クラス・コンテナ幅を変えても同じ）。

切れて見えていたのは、ホバー／フォーカスで出る右上の
ボタン束（コピー・原文・⚙）だった。

- ボタン束は高さ23px、top:0 / right:0、不透明な背景。
  右端は入力欄の右端と一致する。
- キャプション行は13px文書で 18.2px＋下余白2px＝20.2px。
  つまりボタン束の下端（23px）が入力欄の上辺より
  2.8px 下にあり、上辺の右側と右上の角の丸みを
  背景で覆っていた。Form側（12pxキャプション
  16.8px＋2px）では重なりは4.2px。
- 隣に bbeee の文字があると、角の欠けが「右端が隣に
  食い込まれて切れた」ように見える。

実測値（13px文書、数値S）:

| 状態 | ボタン束の下端 − 入力欄の上辺 | 入力欄右端→bbeee左端 |
|---|---|---|
| 修正前 | +2.8px（覆っている） | 12px |
| 修正後 | −2.2px（離れている） | 12px（不変） |

## 修正（汎用）

文書名・Box名・特定フィールド名への分岐はなく、Box特別扱いも
増やしていない。配置管理機構の共通CSSに2点だけ入れた。
キャプションのボタン束予約（76px）と同じ場所・同じ考え方で、
Form／Markdown、Body／Box／Fieldset の全サーフェス共通。

- ボタン束を5px上げる（top:-5px）。下端は18pxになり、
  Markdown（値行の上端20.2px）でも Form（18.8px）でも
  値行に届かない。上の行との間隔は row-gap 6px なので、
  前の行にもかぶらない。原文パネルを開いたときの
  ボタン束（bounded-source）と枠の上に置くボタン束
  （controls-above）は従来位置のまま除外した。
- レイアウトアイテムに box-sizing:border-box を明記。
  サイズクラス＝外側の幅であることを、ホスト側の全体規則
  （*{box-sizing:border-box}）に依存させない。padding や
  border を持つ wrap でも外側がクラス幅を超えて隣との
  12pxの隙間を食わない。

新しい属性名は増やしていない。boolean toggle 38×22、
choice_combo のインターフェース、幅クラス・gap・バーの
位置と高さには触れていない。過去JSON互換の分岐もない。

## 変更ファイル

- `FRB_Studio/components/component_layout_manager/component_layout_manager.css`
  （ボタン束を5px上げる共通規則、アイテムの border-box 明記）
- `FRB_Studio/components/component_layout_manager/tests/component_layout_manager_contract.test.mjs`
  （契約テスト1件追加）
- `TextBox_Component_Trial_v20.json`（ZIPルート、確認用。
  末尾に確認 v20 の節、Fieldset内に数値S→bbeee→選択Mと
  aa / bbb / ccc、テキストS→ddddd）

## 検証

- 追加した契約テスト（ボタン束の共通規則と除外、
  border-box、column-gap 12px）は修正前に失敗、
  修正後pass。
- `component_layout_manager_contract` +
  `layout_flow_contract` 126件中124 pass。残り2件
  （field input ArrowRight / Form arrows）は修正前ベース
  （125件中123 pass）でも同じく失敗する既存失敗。
  新規失敗なし。
- `component_controls_contract` +
  `logos_local_source_contract` を含めると137件中134 pass。
  残り1件（logos source toggleの位置）も既存失敗。
- headless Chromium実測は上表の通り。フォーカス状態の
  撮影でも、入力欄の上辺が右上の角までつながることを
  確認した。
- ベースはPC現行直読。前回ZIP
  （`FRB_ObjectRowSelectDrag_20261231_diff.zip`、Trial v19）
  適用済みを `markdown_editor.js` / `markdown_editor.css` /
  `layout_flow_contract.test.mjs` のSHA-256一致で確認し、
  変更対象の `component_layout_manager.css` とその契約
  テストはPCから直接取得したファイルに基づく。
- Windows実機は未検証。

## 確認手順

ZIPを `F:\FRB_Apps` に上書き展開して再起動し、
`TextBox_Component_Trial_v20.json` を開く。末尾「確認 v20」の
手順で、数値とテキストにホバー／フォーカスしてボタン束を
出し、右端の角まで枠線が見えること、bbeee / ddddd との
隙間、上の行にかぶらないこと、回帰を確認する。

## 未対応境界

- キャプションが2行に折り返す場合は値行が下がるので、
  もともと重ならない（ボタン束はキャプション行の上寄りに
  出るだけ）。
- 原文パネルを開いた状態のボタン束は従来通りパネル内に
  置く（右端の原文ボタン位置は変えていない）。
- 文章オブジェクト自体の幅・間隔（column-gap 12px）は
  変えていない。隙間そのものを広げたい場合は別途相談。
