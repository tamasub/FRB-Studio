# FRB Forger 毛づくろい 第3弾 — 2026-12-04

基準: FRB_Apps_AI_components_20261204_211613_023021.zip。Launch・Forgerを終了して F:\FRB_Apps\ 直下に上書き。EXE運用では再ビルド。DataJSON・ViewDef・UserConfigは変更しない。

## 変更内容
- 外部ウィンドウ: 既存のForger本体を新しいシェルに再親子化する経路を廃止。外部専用シェルの直接の子として新規QWebEngineViewを生成し、古いViewのPageを明示的に解除して同じPage/Profile/Nodeを接続する。Qtのフッターだけ移す。Ctrl+S、ダイアログ所有者、AirGrid所有者も外部シェルに合わせる。内部へ戻す際も新規Viewを使用。保存・未保存状態・Undoを破棄する再読込は行わない。Windows実機で描画/inputの改善は未確認。
- 外部表示の診断: forge.log に desktop.surface（Qt側の実サイズ、シェルサイズ、直接の親、可視性）と desktop.viewport（JS内幅・高さ・DPR）を追加。URL、トークン、本文は記録しない。
- プロパティ: 下マージン14→2px、下パディング4→0px、直後の既存空行を非選択時のみコンパクト表示。YAMLと本文の原文は維持。
- テーブル: ポインターが表にある時、表のフォーカスまたは表の位置にキャレットがある時のみ右上に原文ボタン。行列の寸法は変更しない。標準Markdown表・rich tableとも既存原文編集経路を使用。右クリックも保持。
- 通常本文クリック: 表や複合ウィジェットを除く単一クリックについて、クリック行とその画面上の位置を記録し、再描画後に同じ行・表示位置を維持する。ドラッグ、範囲選択、編集後、IME入力中の通常操作に介入しない。元のWindows事象はChromium単体で完全再現できず、対策の効果は実機確認待ち。

## 検証
- Python: 関連56件PASS、1件SKIP（Qt実機依存）。
- Chromium: 既存5スクリプト、追加R3 smoke、実Generic Editor保存smoke完走。追加テスト: プロパティ空行高さ、原文保持、標準・rich表の原文ボタン表示・取消・寸法維持、Showcase見出しクリック・カーソル行・表示位置維持。
- AI用ZIP生成: 3つの既存品質ゲートを維持して確認（別途実行結果参照）。
- Windows/PySide6/Qt WebEngine環境なし。Windows確認: 直接外部起動と第3列からの外出しを分け、全面描画、リサイズ、ホイール、IME、Ctrl+S、×→取消、内部復帰、再外出しを確認。未保存データとUndoも保持されること。残る場合は forge.log の desktop.surface / desktop.viewport を添付する。実Mermaidライブラリは今回の添付にない。最新インシデント台帳は同梱なし、改修記録は本READMEのみ。
