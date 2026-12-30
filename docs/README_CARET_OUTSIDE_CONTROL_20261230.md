# 文書カーソルをコントロールの外に置く（2026-12-30）

## 症状
複数選択（multi_select）の直前に文書カーソルを置くと、緑のカーソル線が
コンボボックスの枠の中、選択肢の文字の左に表示されていた。
テキストボックス等、行頭のコントロール全般で同じ。

## 原因
`component_layout_manager.js` の `positionDocumentCaret` は、
直前カーソルを `bounds.left - 5`（2pxの線、枠との隙間3px）、
直後カーソルを `bounds.right + 3`（隙間3px）と対称に置いていたが、
その後 `x` をグループ内側（`frame.left + 1` 〜 `frame.right - 10`）へ
クランプしていた。行頭オブジェクトでは直前カーソルがグループ左端+1px、
つまりコントロール枠の内側に押し込まれていた。全幅オブジェクトの
直後カーソルも同様に枠内へ戻されていた。

## 修正
クランプを撤去。左右ともコントロールの外、隙間3pxで対称。
エディタの行パディングは左右16pxあるので、文書端でも線は切れない。
部品側・保存形式・Form側は変更なし。文書カーソルは全コントロール共通の
この1か所で位置決めするので、TextBox / ComboBox / MultiSelect /
NumberBox / DateBox / StringArray / BooleanBox すべてに効く。

## 検証
- 契約テスト `layout_flow_contract.test.mjs`：
  行頭オブジェクト直前カーソルの期待値を `1px`（枠内）から `-5px`（枠外）へ変更。
  全幅オブジェクトの直後 `503px`（グループ右端の外）・直前 `-5px` の
  アサーションを追加。
- 実行結果：31/33 pass。失敗2件
  （field input ArrowRight / Form arrows）は変更前と同一の既存分。
- `node --check` 通過。ベースはPC現行直読
  （LeftMarginOutside適用済みとハッシュ一致を確認）。
- Windows実機は未検証。ZIPを `F:\FRB_Apps` に上書き展開して再起動し、
  Trial v2 で複数選択・テキストボックスの直前カーソルが枠の外
  （右側と同じ距離感）に出るか確認してほしい。
