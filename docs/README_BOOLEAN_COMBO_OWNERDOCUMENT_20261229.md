# BooleanBox combobox 表示の例外修正（2026-12-29）

## 症状
オプション設定画面で boolean（control未指定＝combobox見せ方）の
コントロールが消え、Captionと⚙だけが残る。例外で後続フィールド
（新しいタブのURL等）の描画も止まるため、画面全体が壊れて見える。

## 原因
`boolean_box.js` の combobox 描画が、生成したばかりの comboHost に
`comboHost.ownerDocument=d` と代入していた。実DOMでは ownerDocument
は getter 専用で、strict mode では代入が TypeError になる。
契約テストの fake DOM は素のオブジェクトで代入できてしまったため、
テストでは再現しなかった。

## 修正
- `boolean_box.js`: 代入を削除（make() が既に正しい document で生成する）。
- `boolean_box` / `combo_box` 契約テスト: fake DOM の ownerDocument を
  getter 専用にして実DOMに合わせた。同型の代入は今後テストで落ちる。

## 検証
- 修正前に硬化したテストで症状を再現（combobox テスト2件が
  `Cannot set property ownerDocument` で失敗）。
- 修正後 boolean_box + combo_box 契約テスト 35/35 pass（PC現行依存を
  取得した最小ツリーで実行）。
- Windows実機は未検証。ZIPを F:\FRB_Apps に上書き展開して再起動し、
  オプション設定の「ログイン状態を記憶する」に有効/無効comboが出て、
  後続のURL欄も表示されるか確認してほしい。
