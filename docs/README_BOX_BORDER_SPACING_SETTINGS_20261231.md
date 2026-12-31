# オレンジ枠線の除去 / Box上下の余白 / 枠線off・on設定（2026-12-31）

tamasub依頼（Trial v9）: 「オレンジ枠線は消してほしい。Boxの上下の
重なり部分は適度な余白を入れてほしい。マークダウンエディターの
右上ボタンに設定ボタンを追加して、枠線のoff・Onを指定できるように
してほしい」

## 原因

- **オレンジ枠線**: 読み込まれるCSSのどこにもオレンジ色の定義は
  ない。Box右端にある全高のフォーカス可能要素は配置管理のバー
  （`.frb-layout-resize-handle`、右端-6px・幅14px・高さ100%）だけで、
  ここだけ `outline` が抑制されていなかった。ブラウザ（WebView）の
  既定フォーカス枠がそのまま縦長の枠として描かれていたと推定する。
  背景色は既に全状態で透明化されていたが、outlineは残っていた。
- **上下の重なり**: 文書サーフェス（`.frb-field-widget-group`）の
  flexフローには `column-gap:12px` しかなく、`row-gap` が無かった
  （=0px）。幅で折り返したBoxは上のBoxの下枠にそのまま接する。
  改行（break-after）後だけ `margin-top:10px` が付く非対称だった。
- **設定ボタン**: 右上バーには既に⚙（箇条書き記号の設定）があった。
  二つ目の⚙は作らず、その設定ダイアログに枠線の項目を足した。
  ボタン名は「マークダウンエディターの設定」に広げた。

## 何が変わるか

- バーの `outline:none`（通常時＋hover/focus/focus-visible/active）。
  フォーカス表示は従来通り点滅する細いバーだけ。コントロール・
  Box共通の汎用修正で、個別分岐なし。
- 文書サーフェスに `row-gap:10px`（枠内部の既存gapと同じ値）。
  上下に並ぶBox・コントロール・文章の行間に一律10px入る。
  改行スペーサは独立したflex行なので、明示改行は2単位=20pxに
  なり、従来の改行後marginは削除した（重複回避）。
  Form側のフィールド並びは対象外で、間隔は変わらない。
- 右上⚙の設定ダイアログに「枠線を表示する（Box・Fieldset）」
  チェックを追加。offでBoxとFieldsetの枠線が透明になる
  （1pxの枠自体は残すので、切り替えても位置・大きさは動かない）。
  既定はon（従来表示）。
- 設定の保存先は箇条書き記号と同じ表示設定の棚:
  `localStorage` の `frb.markdown.frameBorder.v1`（`on`/`off`）。
  文書JSON・Markdown原文には入らない。開いている他の
  マークダウンエディターにも即時反映され、再起動後も保持される。
  「標準に戻す」で枠線on＋記号標準に戻る。

## 変更ファイル

- `FRB_Studio/components/component_layout_manager/component_layout_manager.css`
  （バーoutline除去）
- `FRB_Studio/components/component_layout_manager/tests/component_layout_manager_contract.test.mjs`
  （outline契約を追加）
- `FRB_Studio/components/markdown_editor/markdown_editor.css`
  （文書サーフェスrow-gap）
- `FRB_Studio/components/markdown_editor/markdown_editor.js`
  （`setFrameBorder`、mount時の適用）
- `FRB_Studio/components/markdown_editor/tests/layout_flow_contract.test.mjs`
  （余白・枠線off・設定配線の契約3件追加）
- `FRB_Studio/components/layout_core/layout_core.css`
  （改行後margin削除、Fieldset枠線off）
- `FRB_Studio/components/box_component/box_component.css`
  （Box枠線off）
- `FRB_Studio/components/generic_editor/markdown_field.mjs`
  （右上⚙ダイアログに枠線チェック、localStorage、他エディタへ同期）
- `FRB_Studio/components/generic_editor/editor.css`
  （ダイアログ内チェックボックス幅）
- `TextBox_Component_Trial_v10.json`（ZIPルート、確認用）

## 検証

- 追加した契約テスト4件（配置管理1＋レイアウトフロー3）は修正前に
  全て失敗、修正後は全てpass。
- `layout_flow_contract` 75件中73 pass。残り2件は修正前ベースでも
  同じく失敗する既存失敗（field input ArrowRight / Form arrows）。
- `component_layout_manager_contract` 32件 pass。
- `box_width_contract` + `row_column_direction_contract` +
  `field_registry_contract` 20件 pass。
- `node --check` 変更JS/mjs通過。
- ベースはPC現行直読（前回ZIP適用済みとハッシュ一致を確認）。
  Windows実機は未検証。特にオレンジ枠は実機で消えたか要確認
  （色定義がコードに無いため、既定フォーカス枠の推定に基づく）。

## 確認手順

ZIPを `F:\FRB_Apps` に上書き展開して再起動し、
`TextBox_Component_Trial_v10.json` を開く。末尾「確認 v10」の
手順1〜3（バーfocusでオレンジ枠が出ない、上下Boxの余白、
右上⚙で枠線off/on・再起動後も保持）を確認する。

## 未対応境界

- 枠線offでもBoxの背景色と、hover時のオブジェクト枠
  （薄い灰色のoutline）は残る。消すのはBox・Fieldset自体の枠線。
- 表セル内・静的プレビューなど、マークダウンエディター外の
  Box表示には設定が効かない（従来通り枠線on）。
- ダークテーマでは枠線offでも背景の面は見える場合がある。
