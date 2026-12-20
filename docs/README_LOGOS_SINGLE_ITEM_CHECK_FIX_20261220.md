# Logos単項目チェック修正（2026-12-20）

症状: 実機で「単項目チェックに合格しません: REGISTRY_NOT_SUPPLIED」赤字。

## 原因
1. editor.js は /data/json/config/validation_type_registry_v0_1.json を fetch するが、
   option_settings/server.mjs の静的配信は許可リスト方式で、そのパスが無く404。
   Registryがホストから渡らず UNRESOLVED になっていた。
2. single_item_check.js assertValue が UNRESOLVED でも例外を投げ、
   markdown_editor の初期チェックがそれを赤字エラー＋invalid として表示していた。
   UNRESOLVEDは「判定できない」であって「不合格」ではない。

## 変更
- tools/option_settings/server.mjs: Registry JSONを静的許可リストに追加。
  .json の Content-Type を application/json に。
- components/editor_contract/single_item_check.js: assertValue は REJECT のみ例外。
  UNRESOLVED は赤字にしない・編集を止めない。KEYPRESSでも弾かない（従来通りREJECTのみ）。
  保存時ゲートは document_core（サーバ側、Registryをディスクから読む）で判定される。
- components/editor_contract/string_field.css: フォント実測比較
  （Form入力 12px Yu Gothic UI lh1.35 / Markdown本文 Noto Sans JP 13px /
  string_field 12px Yu Gothic UI lh1.4固定）に基づき、
  Form文脈は lh1.35 に、Markdown文脈は本文フォント継承に変更。
- 契約テスト追加（UNRESOLVED非例外、サーバ配信）8/8 PASS、node --check PASS。

## 適用
F:\FRB_Apps に上書き → 再起動。削除なし。

## 未確認
Windows実機（Registry取得、赤字消滅、フォント見え方、IME・貼り付け）。
