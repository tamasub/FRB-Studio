# FRB Forger 毛づくろい 2026-12-01

基準：FRB_Apps_AI_components_20261201_193107_339114.zip
適用：FRB_Apps ルートへ差分 ZIP を展開し上書き。Launch 側 Python も変更したため、起動中の Launch / Forger を終了してから適用し、再起動する。EXE版への反映には既存のビルド手順が必要。

## 対応内容

1. インラインコード：テーマのアクセント色と背景色から濃い背景を作り、既存のコードフェンスと区別。Live Preview・入れ子の静的プレビューで対応。
2. リンク：Ctrl＋左クリック時のみ開く。絶対 HTTP(S) URL（ユーザー情報付きURLは除外）に限定。通常クリックでは遷移しない。Launch のネイティブホストはユーザー操作で要求された HTTP(S) ウィンドウを QDesktopServices で既定外部ブラウザへ送る。AirGrid の空白ウィンドウ経路は維持。相対パス・ファイル・独自スキームの遷移は対象外。
3. Info / Warn / Alert：既存のアクセント線・淡い背景を維持して上端・下端を角丸にする。編集方式は変更しない。
4. 原文ボタン：FRBMarkdownCore.sourceButton と sourceIcon で SVG を共通化。文書全体、レイアウト、details/dl の各ボタンが同じ定義を使用。枠線なし、ホバーで背景色。アクセシビリティ用ラベルは保持。右クリックメニューの「Markdown原文」は説明ラベルのまま。
5. 原文のドラッグ選択：Source モードでカーソル移動だけによる再描画を抑え、CodeMirror と表の原文入力の user-select を明示。Chromium で文書全体、fieldset、dl の原文選択を実操作で確認。Windowsでの現象の根本原因までは特定できていない。
6. dl は従来の対応を維持（HTML標準の説明リスト）。
7. fieldset + legend：既存の Layout Core と局所編集セッションを利用。タイトルまたは本文をクリックして編集、枠を維持する。タイトルは Enter で確定、本文は Ctrl+Enter で確定。Escで取消、外部フォーカス移動・親文書保存で確定。原文ボタンからタグ自体も編集できる。本文は Markdown、属性なしの独立行タグ、単一行プレーンテキストの legend（直後の行）を対象とする。既存の入れ子上限を維持。未対応HTMLは実行しない。Showcase / スラッシュメニュー / 部品追加に反映。

## 制約

- 新しいエディターを作らず、既存の Markdown Editor / Layout Core の責務を再利用。
- 明示的保存のみディスクへ反映。原文・隣接ブロック・非公開JSON項目・探索元を維持。
- HTML全面対応（Launch READMEのHTML・画像等を含む）は今回対象外。
- Incidentの最新版・作業IDの指定なし。既存の古い台帳を推測更新せず、この記録を同梱。

## 確認結果

Linux / Chromium + Playwright で PASS：browser_smoke, extended_smoke, inline_edit_20261129_smoke, forger_remaining_20261130_smoke, ui_stability_20261130_smoke, forger_grooming_20261201_smoke, document_save_smoke, forge_git_smoke。新規テストはリンクの安全な発行（window.open スタブ）、角丸・コード装飾、共通アイコン、fieldset のタイトル/本文・Undo・Esc・フォーカス移動・保存前確定・読み取り専用・入れ子・不正HTML・原文ドラッグを確認。document_save_smoke は実際のNode保存API経由でタイトル/本文の保存・再読込と隣接JSON保持を追加確認。

JS/Python 構文確認および Launch 共通責務/ダイアログ/コンテキストメニューの契約チェック PASS。

未確認：Windows / Qt WebEngine から外部ブラウザが起動する実動作、実機のコピー動作、IME。Mermaid本体は基準ZIPに含まれず、実際のMermaid描画を要する layout_smoke の完走は未確認（既存スタブ/フォールバック試験は通過）。
