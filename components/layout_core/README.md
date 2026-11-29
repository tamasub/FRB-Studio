# FRB semantic layout Draft v0.1

Markdown Editor v0.9にBox / Row / Column / Diagramを追加。既存のv0.8環境に上書き適用する。外部通信なし。

- Box: 情報のまとまりを表現する。Row: 横並び（狭い領域では折り返す）。Column: 縦並び。Diagram: 関係を表示する。
- Markdown原文の独立した行に `<box>` / `</box>` 等を記述する。属性なし。閉じタグを正しく対応させる。入れ子上限12（Table Editorの既存3階層制限は変更しない）。コードフェンス内は認識しない。未対応・不完全な構文は原文を保持する。
- 各コンポーネントはDOMを返すだけ。構文解析と合成はlayout_core。Markdownおよび表の描画は既存部品を利用する。HTML/CSSは保存データに埋め込まない。
- v0.10ではDiagramの独自DAG描画を既存Mermaidライブラリへ置換。詳細は `../diagram_component/README.md`。
- 部品の追加は現段階で文書/セルの末尾。表示された部品にマウスを近づけて「原文」をクリック（またはダブルクリック）するとブロック原文を編集可能。フォーカスを外すとプレビューに戻る。Box内の表やチェック項目はこの版では閲覧用。表セル内の部品はセルを開いて編集できる。視覚的な部品内直接編集・D&D・スラッシュメニューは今後の課題。
- 「AI共有用をコピー」は現在の原文をそのままコピー。新部品のCSSや描画座標は含めない。既存frb-tableの書式データは保持する。意味と装飾を切り分ける専用AI出力の仕様は別途検討。
- 標準Markdown出力はBox/Row/Columnのタグを外し、DiagramをMermaidコードフェンスへ変換する（表セル内は従来の平坦化）。元の原文は変更しない。
- `markdown_editor/tests/layout_smoke.py` は6検証グループ。既存8ブラウザーテストも実施。Windows実機、IME、Studio/ViewDef連携は未検証。
