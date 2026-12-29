# TextBoxを綺麗にする最小変更（2026-12-29）

text_after生成停止 + documentFlow分岐解消。Form側文章入力は当面なし、過去JSONは無視。

## 変更
- component_layout_manager.js: documentFlowスイッチ廃止、1モデル化。text_after解決・表示・生成（syncText/startText/flushText）削除。ハンドルは全ホスト共通span。境界矢印はホストのonDocumentBoundaryポートへ。Enter/Delete/Shift+Enter/二重クリックの改行操作は全ホスト共通。
- component_layout_manager.css: text-after / form-handle / document-handle のホスト別ルール削除。
- field_registry.js: commonConfigKeysからtext_after除去、validateConfigのtext_after検査削除、settings保存でtext_afterを落とす。
- generic_editor/editor.js: FormホストがonDocumentBoundaryを渡す（隣フィールドへフォーカス）。
- 契約テスト: text_after廃止と境界ポートのテストに置換、24/24 pass。

## 未検証
- Windows実機（WebView2/IME/クリック）未確認。特にMarkdown側でEnterが改行patchになる点、ハンドルクリックでフォーカスが移る点。
- markdown_editor.jsの旧text_after移行処理は残置（過去JSON無視のため触っていない）。
- 名前統一（type text / fence textbox / 辞書textbox）は未実施。

## 適用
ZIPを F:\FRB_Apps に上書き展開してアプリ再起動。
Trial v2で文字入力してもtext_afterが復活しないことを確認してほしい。
