# 行間を詰める（2026-12-31）

tamasub依頼（Trial v15適用後）:
「行間を詰めたい。狭くしたい。キャプションとテキストボックスの
間隔も少し狭くして、余白も少し狭くして…。たぶん、今日なおした
上下のBoxの間がつまっているっていう修正の影響を受けている
気がするので…。Box間の隙間も意識して少し狭めてみてもらえる？」
スクショ: Box内で 11111（文章）/日付 の行と 22222/数値 の行の
あいだに大きな空白。日付キャプションと入力欄の間隔も詰めたい。

## 原因（実測、headless Chromium＋実CSS）

スクショの並び（Box内、11111＋日付S、明示改行、22222＋数値M）を
実CSSで再現して測った。支配的だったのは3つ:

1. **明示改行の空白20px**: 今日入れた文書サーフェスの
   `row-gap:10px` は、改行スペーサが独立したflex行になるため
   明示改行では2単位=20pxになる。入力欄の下端から次の行の
   上端まで、ちょうど20px空いていた（折り返し・上下Box間は10px）。
2. **キャプションと入力欄の背の高さ**: Markdown内のフィールド
   部品は `line-height:inherit` で文書の散文行高1.7を引き継いで
   いた。13pxの文書ではキャプションの箱が22.1px、入力欄が
   36.1px。同じ部品がFormではキャプション16.8px＋入力29px
   なので、場所で高さが違う状態だった（カプセル化の漏れ）。
   キャプション下の余白自体は4px。
3. **Boxの内側余白12px**、枠内部の行間10px。

行ピッチ（11111の上端から22222の上端）は82.2pxだった。

## 修正（汎用、少しずつ）

縦の単位を6pxに揃えた。Boxだけの特別扱いはしていない。

- 文書サーフェスの `row-gap` 10px → **6px**。
  折り返し行・上下Box間は6px、明示改行は2単位で12px。
- Box／Fieldset内部の行間 10px → **6px**（横の間隔10pxは不変）。
  Box内側余白 12px → **10px**、Fieldsetは
  margin 4px → 2px、余白 12/14/14px → 10/12/12px。
- キャプション付き部品すべて（string／boolean／combo／
  multi_select／string_array／asset_approval）:
  キャプション下の余白 4px → **2px**。
  Markdown内ではフォントサイズは文書に合わせたまま、
  行高の比率だけ部品本来の値（本体1.35、キャプション1.4）に
  戻した。散文の行高1.7は引き継がない。
- Form側の通常フィールドも同じ単位に:
  キャプションとの間隔 4px → 2px、フィールド間の余白
  10px → 6px。

カーソル／バーの位置・高さ（低い24pxバー、値アンカー実測）、
見出し尺度、文章オブジェクトの幅調整には触れていない。
boolean toggle 38×22と choice_combo のインターフェースも不変。

## 実測 before → after（同じ再現、headless Chromium）

| 項目 | before | after |
|---|---|---|
| 行ピッチ（11111→22222） | 82.2px | 63.7px |
| 入力欄下端→次の行の空白（明示改行） | 20px | 12px |
| 折り返し行・上下Box間の隙間 | 10px | 6px |
| キャプションの箱の高さ | 22.1px | 18.2px |
| キャプション→入力欄の余白 | 4px | 2px |
| 入力欄の高さ（日付） | 36.1px | 31.5px |
| コントロール行の高さ | 62.2px | 51.7px |
| Box内側余白 | 12px | 10px |
| Box全体の高さ（2行入り） | 168.4px | 135.5px |
| Formの行ピッチ | 63.4px | 57.4px |

## 変更ファイル

- `FRB_Studio/components/markdown_editor/markdown_editor.css`
  （サーフェス row-gap 6px）
- `FRB_Studio/components/box_component/box_component.css`
  （行間6px・余白10px）
- `FRB_Studio/components/layout_core/layout_core.css`
  （Fieldset行間6px・余白・margin）
- `FRB_Studio/components/editor_contract/string_field.css`
- `FRB_Studio/components/boolean_box/boolean_box.css`
- `FRB_Studio/components/combo_box/combo_box.css`
- `FRB_Studio/components/multi_select/multi_select.css`
- `FRB_Studio/components/string_array/string_array.css`
- `FRB_Studio/components/asset_approval/asset_approval.css`
  （以上6件: キャプション余白2px、Markdown内行高比率）
- `FRB_Studio/components/generic_editor/editor.css`
  （Formフィールド間隔）
- `FRB_Studio/components/markdown_editor/tests/layout_flow_contract.test.mjs`
  （契約テスト1件追加、旧row-gap期待値を新仕様に更新）
- `TextBox_Component_Trial_v16.json`（ZIPルート、確認用）

JSは変更していない。

## 検証

- 追加した契約テスト（6px単位・キャプション2px・行高比率・
  toggle 38×22不変・Form間隔）は修正前に失敗、修正後pass。
- `layout_flow_contract` + `component_layout_manager_contract`
  122件中120 pass。残り2件（field input ArrowRight /
  Form arrows）は修正前ベースでも同じく失敗する既存失敗
  （ベース121件中119 pass）。新規失敗なし。
- headless Chromium実測は上表の通り。
- ベースはPC現行直読。前回ZIP
  （`FRB_ProseWidthResize_20261231_diff.zip`、Trial v15）適用済みを
  `markdown_editor.js` / `markdown_editor.css` /
  `component_layout_manager.js` のハッシュ一致で確認し、
  変更対象CSSはすべてPCから直接取得した。
- Windows実機は未検証。特に詰めた感触が「少し」の範囲か、
  キャプション直接編集・IME編集中の見え方は実機確認が要る。

## 確認手順

ZIPを `F:\FRB_Apps` に上書き展開して再起動し、
`TextBox_Component_Trial_v16.json` を開く。末尾「確認 v16」の
手順1（11111/日付と22222/数値の行間、キャプション間隔）、
手順2（上下Boxの隙間、Enter改行12px/Deleteで戻る）、
手順3（Form側の間隔、toggle大きさ、見出し・aa幅の回帰）を
確認する。詰めすぎ／まだ広い場合は、どの間隔かを教えて
もらえれば単位を調整する。

## 未対応境界

- 文書の散文本体の行高（1.7）は変えていない。見出しの
  フットプリント計算と結び付いているため、今回の対象外。
  散文行そのものも詰めたくなったら別途相談。
- 横方向の間隔（column-gap 12px、枠内部10px）は変えていない。
- 表セル内・静的プレビューなど、マークダウンエディター外の
  Box表示の余白は従来通り（枠内部の行間・余白のCSS自体は
  共通なので、同じクラスを使う表示には効く）。
