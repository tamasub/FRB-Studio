# FRB Property Grid（2026-12-20）

## 責務
文書プロパティの値・型アイコン・値エディター・行アクション・タグ／選択肢・追加メニューを共通部品へ抽出した。
画像、表、コンポーネントのサイズ・配置ダイアログも同じ行描画、値エディター、CSSを使う。
文書のYAML解析・書き戻し、document_layoutの検証・実体保存、Undo履歴、データソース選択の制限は従来の所有者に残す。

## 呼び出し契約
- `FRBPropertyGrid.render({rows, available, canAdd}, options)`：埋め込み。
- `rows` の要素は `key, type, value, editable, canEdit, removable, definition`。未編集原文表示は `raw`、理由は `readOnlyReason`。
- `definition` は `key, label, type, editor, choices/options, defaultValue, validate` 等。追加候補は `available`。
- `canAdd` が偽または読取専用の場合は追加行を描画しない。行削除は `removable` によって個別制御。追加候補がない場合は追加操作を無効化。
- `options.prepareChange({operation,key,row,definition,value})` は検証して確定用関数を返す。埋め込みでは `start(host,prepare,restore,focus)` を利用元の編集セッションにつないで、文書のUndo/保存経路を維持する。
- `FRBPropertyGrid.dialog(title,fields,apply,{canAdd,available,readOnly})`：ドラフト編集のモーダル。適用時のみ値を返す。キャンセル／Escは破棄。既存レイアウトダイアログの値は従来通り文字列で返す。
- 既存 `frb-doc-*` DOMフックはMarkdown連携・既存テスト互換のため維持。描画・スタイルの正本は `property_grid.js/css`。
- Markdown用の資産リストと実験HTMLを更新。元の `document_properties.css` はルールを残さず移管先を記すのみ。

## 対応範囲
今回の対象は共通Property Gridと既存4種類の利用元（文書・画像・表・部品サイズ）。Keyboarder Ex入力欄のMarkdown挿入、データバインディング、Keyboarder Ex固有プロパティ定義、外部設定JSONメンテナンスは次フェーズ。
ポップアップの編集はコンパクトな2列の常時入力、文書内は従来のインライン編集。既存の確定タイミングを変更しない。
追加は宣言済み候補から。任意の未定義キーを新設する機能は今回含めない。

## 検証
基準：FRB_Apps_AI_components_20261220_091347_402068.zip。
`node --test components/property_grid/tests/*.test.mjs`：4件PASS。
`node --test tests/option_settings/*.test.mjs components/property_grid/tests/*.test.mjs components/keyboarder_ex_web/tests/*.test.mjs components/table_editor/tests/*.test.mjs`：88/93 PASS。
基準ZIPでも89件中84 PASS、同一の5件未通過（既存GenericEditor DOMスタブ1件、添付に例示JSONがない4件）。新規失敗なし。
実ブラウザーの実行ファイルが環境にないため、画面・Windows IMEは未確認。テストはNodeのDOM境界スタブと実Nodeホストで実施。
インシデント正本は添付ZIPにないため未更新。差分ZIPでFRB_Studioの親階層に上書き。削除対象なし。
