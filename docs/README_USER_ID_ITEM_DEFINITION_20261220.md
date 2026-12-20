# ユーザID項目定義（文書JSON内）2026-12-20

## 置き場所の判断
文書JSONのトップレベル `item_definitions` に置く。既存構造に文書内の
項目定義置き場は無かったため最小で新設。`view_def`/`body`/`document_layout`
と並ぶ文書の定義領域で、値の置き場ではない（接続先として予約済みにした）。
憲法24条: その文書の中でだけ意味を持つ定義は文書の管理領域。
共通資産側を使いたい時はIDの名前空間が変わる（`common.`/`studio.`）。
解決口は用意したが、共通資産側の実体は未実装（ホストが共通定義を
渡せば解決する。無ければUNRESOLVEDで、勝手に通さない）。

## 形
```json
"item_definitions": {
  "user_id": {
    "caption": "ユーザID",
    "validation_type": "studio.string.identifier",
    "constraint_overrides": {"required": true, "minimum_length": 3, "maximum_length": 20}
  }
}
```
プロパティ定義値（旧称spec）側は `"item_definition": "user_id"` と参照するだけ。
Property Gridの歯車に「項目定義」行が増え、文書内の定義IDを選べる
（自由入力も可）。桁数の編集は今は文書JSONの `item_definitions` を直接編集。
次の一手: Property Gridから桁数（minimum/maximum_length）を編集する行。

## 判定
単項目チェックは editor_contract/single_item_check.js 経由のみ（憲法21条）。
- 21文字目、先頭の数字: 入力時点で弾く（KEYPRESS、後でダメでしたはない）
- 3文字未満・空: 入力途中（INCOMPLETE）として通す。最小桁数で
  1文字目が打てなくなる罠を避けるため。保存時とcheckValidityで弾く
- 項目定義IDが解決できない場合: 入力は止めないが保存時にエラー

## 試し方
FRB_Launch/examples/forge/TextBox Component Trial.json を開く。
Form側・Markdown側の両方にユーザID欄がある。21文字目と先頭数字を
打ってみる。2文字にして保存してみる。

## 未確認
Windows実機（Form/Markdown両ホスト、Property Gridの項目定義行、
IME・貼り付け、保存ゲート）。契約テスト10/10 PASS、node --check PASS。
