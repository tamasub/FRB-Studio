# TextBoxClean ClickFix 2026-12-29

症状: 氏名テキストボックスの後ろ部分（layout handle）をクリックすると、次の項目へフォーカスが移動する。

原因: component_layout_manager の pointerup で、ドラッグなしクリック時に onDocumentBoundary('after') を呼んでいた。Form側には文章オブジェクトが無いため、後ろに文字入力できないのは論理として正しいが、クリックで次項目へ飛ぶのは意図しない移動。

修正: 平クリックは handle へのフォーカスのみ。境界越えは矢印キーのみ。ドラッグ幅調整、二重クリック改行切替、Enter/Delete は従来通り。

検証: 契約テスト 25/25 pass（平クリックで境界を越えないテスト追加）、node --check 通過。Windows実機は未検証。
