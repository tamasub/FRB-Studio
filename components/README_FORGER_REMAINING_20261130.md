# Forger / Markdown Editor 残改修 2026-11-30

基準：FRB_Apps_AI_components_20261130_210914_462326.zip
適用：FRB_Apps ルートに差分 ZIP を展開して上書き。差分には変更したコンポーネントとテストのみを含む。

## 対応

1. Launch の theme 属性の変更を Generic Editor の Markdown Field に伝達。ネスト編集にも伝播。Forger 文書の背景色と本文、プロパティ、Webポップアップを調整。
2. 外側タイトルの枠線とフォーカス枠を廃止。ファイル名、DataJSON の title/body、保存・ロック責務は変更なし。
3. Web Keyboarder Ex の行密度、矢印の右端配置、ダーク配色を調整。Qt版とWeb版の実装統合は行わない。JSON AirGrid の既存カスケード・寿命・親状態を維持。
4. プロパティの左側矢印で折り畳み。文書内容・保存状態を変更せず、同じエディターインスタンスで状態維持。開閉は意図的なレイアウト変更として扱う。
5. Forger が定義する property catalog: title (standard), datasource, description, tags, author, created_at, updated_at, type (tech/idea), published。日付は手動、type 選択肢は定義から拡張可能。既存の type 値は保持。未定義のプロパティや複雑な YAML は原文保持。追加候補が無い場合はボタンを無効表示。既存 frontmatter のない文書への新規作成は今回対象外。
6. tags はチップ表示、追加・削除・重複防止。既存の単純なフロー配列と安全な単純ブロックリストを認識。変更時は文字列の JSON 形式配列で保存（YAML のフロー配列）。複雑な YAML は原文編集のみ。編集中は同じ行内の入力欄を使用する。
7. セル編集中の CodeMirror の行高をプレビューと合わせ、単一行の余分なバーを解消。外枠サイズ・複数行ドラフトの内部スクロールを維持。
8. `/` メニューをカテゴリ化。見出し、リスト、注記、装飾、色・コード、Details、Box/Row/Column、表、Mermaid、FRB Diagram、リンク。選択可能なプレースホルダー。既存の datasource 探索を維持。画像表示は既存レンダラー未対応のため候補に追加していない。
9. 文字列の右クリックは共通コンテキストメニュー。切り取り・コピー・貼り付け、選択範囲に対応するスニペットで包む、太字・斜体・打ち消し・コードの簡易バー。`/` と共通カタログを利用。セル内の既存グリッド操作は維持。ネイティブ入力欄のメニューは維持。Qt 側のクリップボード権限によってはキーボードの Ctrl+V が必要。

## 制約

- 明示的保存のみがディスクへ反映。データ探索元は読み取り専用。
- 一時UIはオーバーレイ。行編集による不要なレイアウト変動はさせない。折り畳み・確定済みの内容変更は例外。
- コンボ幅、AirGrid のホスト、既存 datasource 経由の処理は変更しない。
- FRB ちょい掘り！の新しい探索入口（選択パス、Launch、Markdown探索）は今回対象外。

## 検証

Linux / Chromium + Playwright で以下 12 スクリプト PASS（計55 PASSグループ）。ui_stability は並列実行中に set_content が 3秒タイムアウトしたため単独再実行し、4グループ全て PASS。

- markdown_editor: browser_smoke, extended_smoke, properties_ui_smoke, forger_remaining_20261130_smoke, ui_stability_20261130_smoke, json_explorer_smoke, data_explorer_smoke
- generic_editor: document_save_smoke, markdown_save_smoke, forge_git_smoke
- table_editor: context_menu_smoke, live_cell_smoke

新規テストは Forger 実カタログ、タグ追加・重複防止・削除・ブロックリスト、日付、type/published、折り畳みと原文保持、ダークテーマ、スニペット、右クリックラップ、単一行セルのバーを検証。document_save_smoke にはテーマ切替の検証を追加。

添付 ZIP には Mermaid 本体が含まれないため、テストハーネスで任意アセットとして扱う修正も含めた。Mermaid 原文保持・フォールバックは確認済みだが、実描画は未検証。Windows / Qt WebEngine、実際のクリップボード動作は未検証。

## 実機チェック推奨

- Launch をダークに切り替え、Forger の背景・タイトル・セル・プロパティ・ポップアップを確認。
- tags の追加/削除、日付、type、published、開閉後の保存状態を確認。
- `/` から Warn などを挿入、選択文字列の右クリックから太字・注記を適用。
- 単一行と複数行セル編集、従来の datasource 経由探索を確認。
