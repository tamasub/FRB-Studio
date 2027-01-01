# Component Trial ShowCase（2026-12-31）

Trial v21まで積み上がった確認節を、対応している状況が1枚で分かる
ショーケースJSONに圧縮した。コード変更は無い。

## 中身

- `Component_Trial_ShowCase.json`（ZIPルート）
  - 上部Form（TextBox / Boolean toggle / NumberBox×2）とMarkdown本体
  - 1. 基本部品: TextBox、文章オブジェクト（aa、幅変更）、NumberBox、
    Boolean toggle/checkbox/radio/combobox（有効/無効）、
    ComboBox（CD保存・名称表示・enumRef・guidanceの？）、
    MultiSelect（CD配列）、DateBox、StringArray、Keyboarder Ex
  - 2. 文章・見出し・コメント（Bodyのコメント帯、検索zzfindzz、
    空行＋111…のShift+↓/ドラッグ選択の実例）
  - 3. Box/Fieldset: 左右Box、上段/下段（Row初期状態）、入れ子Box、
    Box内コメントとコントロール、枠線offのBox、Fieldset内Box、
    階層保存 `$.data.nested.published`
  - 4. 操作の対応状況（文書カーソル、移動、選択、挿入、検索、見た目）
  - 5. 未対応・境界の一覧（Diagram/Details内、objectArray、
    DateTimeBox/boolean_tristate、FormとMarkdownの住所未統一、
    enum未承認、名前辞書の強制未実装、旧フェンス/旧row・column）

Trial v21本体21,356文字に対して、ショーケース本体は約5,900文字。
値の住所はMarkdown側 `$.data`、Form側 `$` で、未統一であることも
文書内に明記した（連動しないことが見える形）。

## 検証

- ベースはPC現行。`markdown_editor.js` / `.css` のサイズが
  FRB_CommentObject ZIPと一致し、コメントオブジェクト適用済みを確認。
- PC現行 `field_registry.js` でscan: 部品16件・8種
  （textbox / number-box / boolean-box / combo-box / multi-select /
  date-box / string-array / keyboarder-ex）、エラー0。
  全16件の束縛先がJSON内に存在し、値の種類も一致。
  declarationsも16件で型の衝突なし。
- box開閉10/10、fieldset1/1、本物のコメント3件、
  文章オブジェクト4件、旧row/columnタグなし。
- Windows実機は未検証。特にStringArrayとguidance付きComboBoxは
  Trial文書には無かった組み合わせなので、表示と保存の往復を見てほしい。

## 確認手順

ZIPを `F:\FRB_Apps` に上書き展開して再起動し、
ルートの `Component_Trial_ShowCase.json` を開く。
基本部品が一通り並び、Box/Fieldsetの中でも同じ操作ができ、
保存して開き直しても同じ姿で戻ることを確認する。
