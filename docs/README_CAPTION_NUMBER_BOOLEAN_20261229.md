# Caption直接編集 — NumberBox / BooleanBox（2026-12-29）

TextBox（string_field）/ multi_select で試したCaption直接編集ポートを、
NumberBox と BooleanBox にも同じ形で広げた。AssetApproval は対象外
（tamasub判断）。

## 変更

- `components/number_box/number_box.js`
  - mount引数に `onCaptionEdit` を追加。
  - `updateSpec(spec)` の後で、label要素・
    `getCaption:()=>current.caption??''`・
    `render:()=>updateSpec(current)` をホストへ渡す。
- `components/boolean_box/boolean_box.js`
  - mount引数に `onCaptionEdit` を追加。
  - `render()` の後で、上段Captionのspan・
    `getCaption:()=>current.caption??''`・`render` をホストへ渡す。
  - 1つのmountが toggle / checkbox / radio の3姿を担うので、
    3姿すべてに効く。内側の true/false 表示名
    （`true_label` / `false_label`）は対象外。
- 契約テスト追加
  - `components/number_box/tests/number_box_contract.test.mjs`（+3件）
  - `components/boolean_box/tests/boolean_box_contract.test.mjs`（+5件、
    toggle / checkbox / radio 各姿）

Markdownホスト側は変更なし。既に全mountへ
`onCaptionEdit:(label,captionPort)=>this._bindCaptionEdit(entry,label,captionPort)`
を渡しているので、部品がポートを受け取るだけで直接編集が有効になる。

## 仕様（既存2部品と同じ）

- Caption未指定時はフォールバック表示のまま、編集開始値は空。
- 空で確定したら `caption` キー自体を削除してフォールバックに戻る
  （ホスト側 `_applyCaption`）。
- Enterは確定のみ（インライン編集セッションの既存規則）。
- Formホストはポートを渡さないので従来通りプロパティ画面のみ。

## 検証

- fake DOMで実mountするハーネス12/12 pass
  （NumberBox未指定/指定/ポート無し、BooleanBox 3姿×未指定/指定/ポート無し、
  render復元、値不変、updateSpec後のgetCaption追随）。
- 変更JS・テストとも `node --check` 通過。
- 未検証: Windows実機（WebView2/IME/クリック）。特にNumberBoxの
  labelクリックで入力欄へフォーカスが飛ばないこと、BooleanBox 3姿で
  Captionクリックから編集が開くこと、空確定でcaptionキーが消えること。

## 適用

ZIPを `F:\FRB_Apps` に上書き展開してアプリ再起動。
