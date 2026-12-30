# 低いカーソル統一・空白行Delete/BS（2026-12-30）

tamasubの観察から3件。

## 1. 背の高いカーソルを止めて低いカーソルに統一

- 原因: レイアウトバー（緑の縦バー）の見える線が
  `.frb-layout-resize-handle::after{top:2px;bottom:2px}` で
  キャプション＋コントロールの全高に伸びていた。同じ位置の
  文書カーソルは24pxの低い線で、高さが2種類あった。
  `--frb-form-caret-top` は計算されていたがCSSが読んでおらず、
  バー自体をクリック／ドラッグ／矢印着地した時しか更新されなかった。
- 修正: 見える線を24pxにし、`top:var(--frb-form-caret-top, …)` で
  値アンカー行に揃える。掴む領域（14px×全高）はそのまま。
  アンカーが無い部品は枠下部寄りの24px。
  レイアウトマネージャが focusin / refresh / バーフォーカス時に
  `--frb-form-caret-top` を更新する（`syncCaretTop`）。
- 触った所: `component_layout_manager.js/.css` のみ。
  部品側・保存形式・Form/Markdownのホストは不変（両方に効く）。

## 2. 空白行Deleteの着地を次のコントロールの前へ

- 空白行＝空の文章オブジェクト（text=''、break-after付き）。
- 原因: 空白行編集中のDeleteは改行解除（clear-run-break）止まりで、
  その後の着地が次のコントロールの後ろ（after＝最後尾）になっていた。
  文書カーソル（空draft）からDeleteで空白行を消した場合も、
  着地は前オブジェクトの after-break だった。
- 修正: 空白行のDeleteは行自体を削除し、次のオブジェクトの
  `before`（文章なら `text-start`）に着地する。
  `_deleteDocumentUnit` に明示の着地指定（landing）を追加。

## 3. 空白行先頭のBSで空行を削除

- 原因: 空の文章オブジェクト編集中、BSの受け皿が無く、
  空の子エディタに落ちて何も起きなかった。
- 修正: 元から空の文章オブジェクトで、先頭BS／末尾Deleteは
  行自体を削除する。BSは前行の末尾（コントロールなら after、
  文章なら text-end）へ戻る。セッション中に文字を消して空に
  した場合（ゾンビcccc対策の経路）は従来通りで、この経路には入らない。

## 検証

- 契約テスト追加2件（layout manager 1件、layout_flow 1件で
  Delete着地／BS削除／空draftからDeleteの3経路）。
  修正前に両方とも症状を再現（Delete着地が amount の after、
  バーが全高）してから修正し、pass。
- 全体（最小ツリー実行）: layout_flow 31/34、
  component_layout_manager 27/29。失敗はどちらも変更前と同一の
  既存分（最小ツリーに無い依存等）で、新規失敗なし。
- `node --check` 通過。ベースはPC現行直読。
- Windows実機未検証。ZIPを `F:\FRB_Apps` に上書き展開して再起動し、
  Trial v2で①キャプション付きコントロールの右バーが低い24pxで
  コントロール行に揃うか ②空白行Deleteで次のコントロールの前に
  着地するか ③空白行先頭BSで空行が消えるか、確認してほしい。
