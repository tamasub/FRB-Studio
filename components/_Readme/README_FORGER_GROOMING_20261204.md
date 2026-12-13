# FRB Forger 毛づくろい — 2026-12-04

基準 ZIP: `FRB_Apps_AI_components_20261204_203937_425983.zip`。
Launch / Forger を終了してから FRB_Apps 直下に展開し上書きする。Python ソースから起動する場合は再起動、EXE 運用の場合は既存のビルド手順で再ビルドする。DataJSON・ViewDef の上書きなし。

## 今回の変更

1. 外部ウィンドウの黒い余白・操作不能：第3列との往復時に Qt WebEngine の表示面を作り直して同一 QWebEnginePage を接続する。ページ・プロファイル・Node サーバーは維持し、文書の再読込や暗黙の保存は行わない。背景はテーマに応じて不透明に描画し、レイアウトを再計算する。Windows の黒い余白の直接原因は未確定。実機確認が必要。
2. 外部編集：新しい表示面に同じ編集セッションを接続し、明示的な外部化時の既存のフォーカス引渡しを維持する。自動退避ではフォーカスを奪わない。既存の Ctrl+S・AirGrid・アクションブリッジを維持する。
3. 内部 Markdown 編集エリアの高さ：右下ハンドルで設定した CSS ピクセル高を文書絶対パスとフィールド単位で記憶。正常な終了状態取得時に Launch の `STATE/UserConfig/forger_layout/<path SHA-256>.json` へ保存する。再読込はメモリ内の値を復元、再起動はホストの保存済み値を復元する。文書の dirty 状態・DataJSON に影響しない。未指定項目は従来のレスポンシブ高さ。80〜20000px の整数値のみ対象。異常終了時は直前のサイズ変更を保証しない。
4. 編集状態確認：Qt と JS の境界を JSON 文字列に統一。保存済みは確認なし、未保存は既存共通確認、保存中は終了しない、状態が本当に不明なら警告を維持する。未確定の局所編集も close-state の gather で確定し、差分を確認する（ディスクには保存しない）。
5. 原文表示：DL / details / Box / Row / Column / Fieldset / Diagram / Mermaid は通常のカーソル移動や余白クリックで原文に切り替えない。原文ボタンで明示的に開き、ブロックから離れるとプレビューへ戻る。テーブルは既存の明示的な右クリック「Markdown原文」を維持。文書全体の原文ボタン、直接編集、通常の Markdown インライン編集、Undo、折り畳みを維持する。

広告機能・サービス化そのものは今回の対象外。Incident 最新台帳の指定がないため、古い台帳を更新せずこの記録を同梱する。

## 検証結果

- Python ポータブル契約テスト：32 pass（generic_editor_third_column / close_contract / document_route）。Qt 実体ではなく AST で実装メソッドを取り出しモックで検証。ページ・プロファイル・プロセスの再利用、正常・未保存・保存中・不明状態、レイアウト保存の分離を含む。
- Chromium / Playwright：forger_explicit_source_20261204_smoke（8種類の枠、原文ボタン、blur、ソース保持）、document_save_smoke（保存済み clean、実際のリサイズドラッグ、起動時の高さ設定、再読込、実 Node 保存 API と DataJSON 保持）、browser_smoke、extended_smoke、forger_single_click_20261201_smoke、forger_grooming_20261201_smoke、forger_press_conference_20261201_smoke、forger_press_finish_20261201_smoke、inline_edit_20261129_smoke、ui_stability_20261130_smoke、forger_remaining_20261130_smoke、properties_ui_smoke が通過。実 Mermaid 描画は同梱なしのため SKIP／アダプタのテストダブルを使用。
- JS/Python 構文確認、Launch 共通責務・共通ダイアログ・コンテキストメニュー契約 PASS。

## Windows 実機で確認すること（①②の描画と入力は未検証）

1. Showcase を第3列で開く。外部化ボタンを押す。黒い余白なし、四辺へリサイズ・最大化して全面追従すること。
2. 外部の Forger で文章、DL、Box、表を編集し、Ctrl+S で保存。未保存のまま第3列へ戻し再度外部化しても編集内容が残ること。別文書への切替による自動退避も確認。
3. 右下ハンドルで本文高さ変更、再読み込み、閉じて再度開く。文書別に高さが復元され、別文書や DataJSON を変更しないこと。
4. 保存直後に閉じる（警告なし）、未保存で閉じる（確認あり）、No で編集保持、Yes で閉じること。
5. 各部品の左右・上下余白をクリックしても原文が出ないこと。文字をクリックすれば従来どおり局所編集でき、原文ボタンでのみブロック原文を開けること。

未確認: Windows / PySide6 / Qt WebEngine での実際の再接続、入力、IME、描画、および EXE 再ビルド後の実動作。実機確認で不具合が残る場合は、同一ページ維持を前提にネイティブ描画・入力の追加診断を行う。
