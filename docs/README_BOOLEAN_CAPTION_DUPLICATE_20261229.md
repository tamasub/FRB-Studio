# BooleanBox combobox Caption二重表示の修正（2026-12-29）

## 症状

オプション設定画面で、boolean項目（「Visual Studio Code をLaunch内部に表示する」
「サクラエディタ をLaunch内部に表示する」等）のタイトルが全部ダブって表示された。

## 原因

BooleanBoxのcombobox見せ方は、内側にComboBoxをmountする構成で、
Captionは外側BooleanBoxのラベル1つだけにする設計だった。
内側ComboBoxのCaptionは boolean_box.css の
`.frb-boolean-combo-host .frb-combo-box-label{display:none}` で隠す前提だったが、
combo_box.css の `.frb-combo-box-field>.frb-combo-box-label{display:block}` と
詳細度が同点（クラス2つ）で、fieldComponentStyles の読み込み順が
boolean_box.css → combo_box.css のため、後勝ちで display:block が勝っていた。
契約テストはfake DOMでCSSカスケードを見ていなかったため通っていた。

ホスト（editor.js）はregistry部品にCaptionラベルを付けていないので、
二重表示はBooleanBox外側ラベル＋内側ComboBoxラベルの2つ。

## 修正

CSSで隠すのをやめ、構造で描かない形にした。

- `combo_box.js`: mountオプション `hideCaption` を追加（specには保存されない）。
  trueのときCaption要素をhostに追加せず、Caption直接編集ポートも渡さない。
  Caption文字列は入力欄の aria-label として保持する。
- `boolean_box.js`: 内側ComboBoxを `hideCaption:true` でmountする。
- `boolean_box.css`: 内側部品のクラスへ手を伸ばす非表示ルールを削除。
- 契約テスト追加: hideCaption時にCaption要素が無くaria-labelが残ること、
  BooleanBox comboboxでCaption文字列がツリー内にちょうど1回だけ現れること、
  boolean_box.cssがComboBoxのクラスを参照しないこと。

## 検証

- boolean_box + combo_box 契約テスト 36/36 pass（PC現行依存を取得した最小ツリー）。
- node --check 通過。
- Windows実機は未検証。ZIPを F:\FRB_Apps に上書き展開して再起動し、
  オプション設定（アプリ連携タブ）でタイトルが1回だけ出るか確認してほしい。
  Markdown側のboolean-box（combobox見せ方）も同じ経路で直る。
