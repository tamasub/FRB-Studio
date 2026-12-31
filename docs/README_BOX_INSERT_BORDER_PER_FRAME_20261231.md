# コントロール入りBoxへのBox挿入が直っていなかった件 / 枠線はBox個別（2026-12-31）

tamasub報告（Trial v11適用後）:
「コントロールが存在するBoxの中に、新しいBoxを挿入すると、壊れるのが直ってない」
「Boxの枠線をonoffかえると他のBoxにも影響しちゃっている。一緒に直してほしい」

## 原因（前回推定との差分）

前回は「高さ通知不足で後続行と重なる」と推定して高さシグナルを
足したが、それは本丸ではなかった。実際の壊れ方は2つ重なっていた。

1. **挿入したBoxが表示されない（文書カーソル経路）**
   空白クリックで文書カーソルを立ててから右クリック →
   コンポーネント → Box、という手順（Trial v11確認2の後半）で起きる。
   メニューのボタンは mousedown を preventDefault するので
   フォーカスはカーソルの子エディタに残り、カーソルセッションが
   挿入後も生き続ける。`_paint` はインライン編集が開いている間
   再描画を拒否するため、原文にはBoxが入っているのに画面は
   古いDOMのまま（新しいBoxが見えない）。その後カーソルを
   確定しようとすると「編集中の文書が変わりました」で失敗する。
   カーソル自体を右クリックした場合は確定してから挿入していたが、
   カーソルを立てたまま別の空白を右クリックする経路が漏れていた。
   修正: 右クリックメニューを開く前に文書カーソルを確定し、
   再描画後のDOMに対してクリック位置の境界を解決する。
   メニュー実行側にも、未変更カーソルを確定する安全網を入れた。
   Box個別の特別扱いではなく、メニュー挿入全般（どのサーフェスでも）の修正。

2. **日付キャプションが縦に潰れる**
   日付は size=S（120px）。キャプションは右上の操作クラスタ用に
   固定76pxを予約していたため、残り44pxで「日付（Box内）」が
   縦に折り返していた。挿入前から起きていたが、スクショで
   「壊れている」姿の一部だった。
   修正: レイアウトフロー内のキャプション予約は、キャプションが
   最低112px読める幅を保つよう譲る
   （`padding-right:min(76px,max(0px,calc(100% - 112px)))`）。
   headless Chromium実測: キャプション高さ 72px → 24px（1行）。
   全フィールド部品共通（Form/Markdown両方）。

挿入そのもの（原文・入れ子・順序）と、新しいBoxが
日付・テキストの下に全幅で入るレイアウトは前回確認通り正常。
実測でも date 120px / text 220px の下に新Box 842px（全幅）が入る。

## 枠線on/offはBox個別に

- これまで: エディタ全体の表示設定（localStorage）で、どの⚙から
  切り替えても全部のBox/Fieldsetに効いていた。
- これから: そのBox/Fieldsetだけ。保存先は原文の開始行トークン
  `border-off`（例 `<box border-off>`、`<fieldset border-off>`）。
  size=/break-after と同じトークン語彙で、新しい属性名は増やしていない。
  設定UIで属性を管理させる形ではなく、操作は今まで通り
  そのBox右上の⚙ →「このBoxの枠線を表示する」チェック → 適用。
- 全体設定は廃止。Body右上の⚙には枠線のチェックが出ない。
  以前の全体off保存値は読まない（枠線はトークンの無いBoxは表示）。
- 親をoffにしても子Boxは変わらない（属性はそのフレームノード自体に付き、
  CSSは子孫にカスケードしない）。逆も同様。
- offでも枠線は透明化のみで、位置・大きさは動かない。
- コピー/貼り付け・オブジェクト選択削除・保存/再読込では
  トークンが原文と一緒に運ばれるので、そのまま再現される。

判断の理由: Box個別の状態を文書外（localStorageのBox単位キー等）に
持つと、Boxに安定したIDが無いためコピー・移動・再読込で対応が壊れる。
原文トークンは size/break-after で既に確立した「Boxの状態は開始行」
という置き場所そのもので、属性名を増やさずに済む唯一の形だった。

## 変更ファイル

- `FRB_Studio/components/markdown_editor/markdown_editor.js`
  （右クリック前のカーソル確定、メニュー実行時の安全網、
  フレーム個別の枠線ポート、border-off のパース/描画）
- `FRB_Studio/components/layout_core/layout_core.js` / `layout_core.css`
  （border-off トークンのパース・書換え、Fieldset個別枠線CSS）
- `FRB_Studio/components/box_component/box_component.css`
  （枠線offをそのBoxノードだけに適用）
- `FRB_Studio/components/component_layout_manager/component_layout_manager.css`
  （キャプション幅の予約を譲る）
- `FRB_Studio/components/generic_editor/markdown_field.mjs` / `editor.css`
  （ダイアログの枠線チェックをフレーム個別に、全体設定と同期を廃止）
- `FRB_Studio/components/markdown_editor/tests/layout_flow_contract.test.mjs`
  （契約テスト追加・更新）
- `TextBox_Component_Trial_v12.json`（ZIPルート、確認用）

## 検証

- 追加した契約テスト5件（カーソル確定してから挿入／Box個別枠線で
  他Box・親・子が変わらない／border-offトークン／ダイアログが
  フレーム個別／キャプション幅）は修正前に全て失敗、修正後pass。
- `layout_flow_contract` 81件中79 pass。残り2件
  （field input ArrowRight / Form arrows）は修正前ベースでも
  同じく失敗する既存失敗。
- `component_layout_manager_contract` 32件 pass。
- `layout_core` 契約テスト12件 pass。
- headless Chromiumで実CSSを測り、キャプション1行・
  親off/子onの枠線色・新Boxが下に入ることを確認。
- `node --check` 変更JS/mjs通過。
- ベースはPC現行直読。前回ZIP
  （`FRB_BoxSettingsInsertFix_20261231_diff.zip`）適用済みを
  `markdown_editor.js` / `markdown_editor.css` のハッシュ一致で確認。
- Windows実機は未検証。特にカーソル経路の挿入表示と、
  ⚙ダイアログからの個別枠線切替は実機確認が要る。

## 確認手順

ZIPを `F:\FRB_Apps` に上書き展開して再起動し、
`TextBox_Component_Trial_v12.json` を開く。末尾「確認 v12」の
手順1（カーソルを立てて右クリック挿入、キャプション1行）と
手順2（左Boxだけ枠線off、右・内側は残る）を確認する。

## 未対応境界

- セグメント編集（見出しクリックでBox内エディタを開いた状態）で
  Boxを挿入した場合、その内側エディタは開いた時点の高さで
  固定され、増えた分は内側スクロール／展開ボタンになる。
  確定して閉じれば通常表示で下に入る。今回の修正対象外。
- 枠線offのBoxをコピーすると、貼り付け先でもoffのまま入る
  （状態が原文と一緒に運ばれる仕様）。
