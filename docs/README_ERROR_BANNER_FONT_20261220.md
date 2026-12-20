# エラーバナーのフォント統一（2026-12-20）

実機指摘: 上部エラーバナー「単項目チェックに合格しません: …」のフォントが他と違う。

実測比較:
- 入力欄（.field>input）: font 12px 'Yu Gothic UI','Segoe UI',Meiryo,sans-serif / line-height 1.35
- バナー（#status.error）: font-size 12px / line-height 1.45、font-family は継承任せで明示なし

修正: #status.error,.ge-child-status.error に
font:12px/1.35 'Yu Gothic UI','Segoe UI',Meiryo,sans-serif を明示し入力欄と揃えた。

挙動変更なし。入力途中の最小桁数でエラーになるのは正しい、との tamasub 確認により
判定・表示タイミングは変更していない。

検証: 契約テスト11/11 PASS。Windows実機の見え方は未確認。
適用: F:\FRB_Apps に上書き→再起動。削除なし。
