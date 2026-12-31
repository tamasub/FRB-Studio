# 文章オブジェクトの幅調整（2026-12-31）

tamasub報告（Trial v14適用後）:
Box内に「日付（Box内）」「aa」「テキスト（Box内）」が並ぶ。
aa はコントロール間の文章オブジェクト。aa を入れたら次の
コントロールとの間がすごく空いてしまい、間隔を狭くできない。
対策案: 「aaのテキストボックスの右端をクリックすると、
幅をせまくできると解決するねぇ」→ その通りに実装。

## 原因

2026-12-30 の仕様で文章オブジェクトは「枠線なし・設定ボタン
なし・単一行固定・幅は右端まで自動で伸びる（flex:1 1 120px）・
size= は書かない」だった。短い aa でも行の残り全部を占有し、
次のコントロールを押しやる。flow 開始行の size= トークンは
読み取り可能だが、描画では無視されていた。

## 修正（汎用）

文章オブジェクトを、コントロール／Box と同じ文書オブジェクト
の幅調整に乗せた。新しい属性名は増やしていない。

- レイアウトマネージャの autoWidth の意味を拡張:
  size トークンなし＝自動幅（右端まで伸びる、デフォルト不変）、
  size=XS/S/M/L＝その幅で固定（コントロールと同じ px 換算、
  ViewSizeDef があればそれを使う）。
  L より広げる操作（Shift+→／右へ大きくドラッグ）は
  自動幅に戻り、size= トークンが消える。size=FULL は文章には
  書かない（100% 幅は次のコントロールを次の行へ押しやるため。
  既存の size=FULL は自動幅として読む）。
- 自動幅からの Shift+← は、現在の描画幅より小さい最大の
  クラスへ一段下がる（広い自動幅なら L、狭ければそれ以下）。
  最初の一押しで必ず狭くなる。
- 文章オブジェクトに右端バーを付けた（Body／Box／Fieldset 内
  すべて同じ _bindFlowEntry 経路）。枠線がないので、ホバーで
  バーが見える（コントロールはフォーカス時）。バーの線は
  文章の行（top:0、低い24pxバー）に置く。
  バーのキーはコントロールのバーと同じ: Enterで改行、
  Deleteで改行解除、矢印で文書カーソルへ、文字入力で後ろに
  文章開始。文章編集中の Shift+Enter／Shift+←→ は文章編集の
  キーのままで、幅や改行に化けない（autoWidth のレイアウト
  キーはバー上だけ、とマネージャ側でスコープした）。
- 保存: 幅は flow 開始行の既存 size= トークン
  （例 `<!--frb-markdown-flow mode=single_line size=XS`）。
  文章の書き換え・改行切替・削除時の改行引継ぎでも size は
  保たれる。Enter分割の後半と新規の空行は自動幅で生まれる。
- 再bindの冪等化: 文章の wrap は編集セッション終了ごとに
  再bindされるため、同じ wrap への bind が前回のリスナー／
  バーを置き換えるようにした（積み重なると Shift+← が
  編集回数分ステップしてしまう）。全ホスト共通の修正。

## 実測（headless Chromium、実CSS＋実レイアウトマネージャ）

Box内 760px、日付 S(120px) → aa → テキスト M(220px):

| 状態 | aa幅 | テキスト左端 |
|---|---|---|
| 自動幅（sizeなし、従来） | 370px | x=527 |
| size=XS | 80px | x=237 |
| size=S | 120px | x=277 |
| 自動幅に戻す | 370px | x=527 |

バーを左へドラッグ中も幅はライブで狭まり（100px時点で
テキストは x=257 まで寄る）、離すと XS にスナップして
`{size:'XS'}` パッチが出ることを確認。

## 変更ファイル

- `FRB_Studio/components/component_layout_manager/component_layout_manager.js`
  （autoWidth の解決／ステップ／ドラッグ、再bind冪等化）
- `FRB_Studio/components/markdown_editor/markdown_editor.js`
  （文章へのバー bind、size= の保存・保持）
- `FRB_Studio/components/markdown_editor/markdown_editor.css`
  （ホバーでバー表示、バーの線を文章行に）
- `FRB_Studio/components/markdown_editor/tests/layout_flow_contract.test.mjs`
  （契約テスト4件追加、旧仕様テスト2件を新仕様に更新）
- `FRB_Studio/components/component_layout_manager/tests/component_layout_manager_contract.test.mjs`
  （旧仕様テスト2件を新仕様に更新）
- `TextBox_Component_Trial_v15.json`（ZIPルート、確認用）

boolean toggle CSS（38×22）と choice_combo のインターフェース
には触れていない。属性も増やしていない。

## 検証

- 追加した契約テスト4件（自動幅デフォルト＋Shift+←→で
  狭小・自動復帰／Box内ドラッグで aa 狭小・自動復帰／
  文章編集・改行切替で size 保持／編集中キー非干渉と
  再bindでリスナーが積み重ならない）は修正前に失敗、
  修正後 pass。
- `layout_flow_contract` 89件中87 pass。残り2件
  （field input ArrowRight / Form arrows）は修正前ベースでも
  同じく失敗する既存失敗（ベース85件中83 pass）。
- `component_layout_manager_contract` +
  `component_controls_contract` 38件 pass（ベースも38件 pass）。
- headless Chromium実測は上表の通り。
- `node --check` 変更JS通過。
- ベースはPC現行直読。前回ZIP
  （`FRB_HeadingSizeUnified_20261231_diff.zip`）適用済みを
  `markdown_editor.js` / `markdown_editor.css` のハッシュ一致で
  確認。レイアウトマネージャはPC現行を直読した。
- Windows実機は未検証。特にバーの掴みやすさ（ホバー表示）、
  ドラッグの感触、IME編集中のキーは実機確認が要る。

## 確認手順

ZIPを `F:\FRB_Apps` に上書き展開して再起動し、
`TextBox_Component_Trial_v15.json` を開く。末尾「確認 v15」の
手順1（aaにホバー→右端バーを左ドラッグで狭く、テキストが
寄る）、手順2（バーで Shift+←→、Enter/Delete）、
手順3（右へ大きくドラッグで自動幅に戻る）、
手順4（保存・再読込で幅が保たれる）を確認する。

## 未対応境界

- 幅は XS/S/M/L のクラス単位（既存の語彙）。aa の文字幅
  ぴったり（XS=80px未満）にはできない。
- 狭くした文章をクリック編集すると、編集欄もその幅のまま
  （行が跳ねないため）。長い文章は横に隠れるので、編集前に
  バーで広げるか、自動幅に戻してから編集する。
- ドラッグで少しだけ狭めて離すと、スナップ先が自動幅の
  まま（L の中点より広い場合）元の右端まで戻る。次の
  コントロールが寄る所までドラッグして離すこと。
