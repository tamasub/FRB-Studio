# Forger 空リストのカーソル位置修正（2026-12-12）

基準: FRB_Apps_AI_components_20261212_223731_826452.zip

## 現象と修正
- 空の箇条書き `- ` で入力待ちのカーソルが本文開始位置より左に表示される。CodeMirror は空項目の末尾座標を固定幅のマーカー領域の右端ではなく、原文末尾の文字矩形から求めていた。
- 文書のLive Previewで、空リストの入力位置にカーソルがある場合だけ既存の表示用マーカーを維持する。カーソルを原文記号の内側へ移すと従来の編集用記号を表示する。同一行で状態が切り替わる場合も再描画する。
- CSS・フォント・記号設定・Markdown原本・コンパクトセルの描画は変更しない。CodeMirror本体も変更しない。

## 検証（Linux Chromium / Playwright）
- 修正前、本文16pxの実験画面で最上位のカーソル x=67.375 / 本文開始 x=83.1875、子階層 x=76.28125 / 本文開始 x=108.796875。
- 修正後、13/16/20px × 6パターン（通常・2スペース・4スペース・Tab・番号・チェックリスト）のカーソル座標および表示上のカーソルが本文開始位置と1px未満で一致。18/18 PASS。
- Enter、左右キーによる記号編集、直接日本語挿入、Tab、空項目の終了、Backspace、原文切替: PASS。
- 既存インデント回帰: 7項目 PASS。既存テーブル入力回帰: 14件 PASS（CDPによるIME模擬を含む）。
- Windows WebView2、実機IMEおよび全既存テストは未検証。Linuxの代替フォント環境での座標比較であり、Windows上のNoto Sans JPの描画自体は未確認。

## 適用・実行
FRB_Studio と FRB_Launch の親フォルダーに差分ZIPを展開する。Forgerを再起動し、箇条書きの末尾でEnterを押して確認する。

テスト: `CHROMIUM_PATH=/usr/bin/chromium python tests/forger_empty_list_caret_20261212_smoke.py` （markdown_editor ディレクトリから、Playwright導入済みのLinux環境で実行）
