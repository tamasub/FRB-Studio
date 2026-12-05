# FRB Forger — メニュー統合・変数表示領域維持・title 画像収録 / 2026-12-05

基準: `FRB_Apps_AI_components_20261205_090635_019059.zip`。

## Context / Orientation
- `/` と右クリックで起動する Markdown コマンドの機能差・二重実装を解消する。
- 変数原文を表示するとき、表示済みの文章を動かさない。画像部品で定義した制約を一般化する。
- `image_storage_id: "%title%"` が実用タイトルでも動作すること。文書プロパティと本文の値を壊さない。

## Restrictions（共通制約）
1. 同じ編集機能のメニュー定義・描画・実行処理は一元管理し、起動方法だけを分ける。スラッシュ文字そのものの入力は `/` 起動に固有。選択・編集可否による操作可否は維持する。
2. 局所的な Live Preview と原文編集の切り替えは表示状態の変更であり、文書レイアウトの変更ではない。プレビューが占有していた領域を維持し、周囲の文章・部品・改行位置・スクロール位置を変えない。原文が枠を超える場合は枠内スクロールで対応する。内容変更の確定、明示的なサイズ変更、ウィンドウのサイズ変更、文書全体の原文モードは対象外。
3. 画像の物理削除・移動・上書きは行わない。既存の許可ルート・パス検証を維持する。

## Accountability / 実装
- `MarkdownEditor._openCommandMenu` を共通入口とし、`FRBContextMenu` で描画。既存 `FRBMarkdownSnippets` を共通カタログとして使用する。旧 `FRBSlashMenu` の専用描画実装を廃止（資産ファイル名はカタログの読み込み互換性のため維持）。`DocumentCommands` のデータ探索を両入口から利用可能にした。右クリックはマウス位置、`/` はカーソル位置から開く。データ探索ポップアップのアンカーは選択したメニュー項目の閉じる前の位置。矢印・Enter・Esc に対応。
- 変数は常に原文を保持する atomic mark。クリック／フォーカス時 Enter で局所編集し、解決値を非表示にしてもその表示領域を残し、上から入力欄を絶対配置する。Enter/Ctrl+Enter/フォーカス移動で確定、Esc で取消。原文は長い場合に枠内で横スクロール。文書全体の原文モードでは従来どおり全文表示。コード内の変数は展開しない。
- 添付の実文書 `FRB Forger Preview.json` は Markdown プロパティの title に `Markdown / Table Editor サンプル` を持つ。従来の Windows フォルダー名制約では `/` により収録失敗する。変数解決から得たフォルダー名の禁止文字を `_` へ変換する方式を採用（通常の変数プレビュー・本文・プロパティの値には適用しない）。収録・読込で同じ `storageName` を利用する。固定文字列での禁止文字、パス移動を意味する `.` / `..` のセグメント、未定義・循環変数は拒否する。末尾の空白・ピリオド、予約名も変数から得た名前の場合のみ補正する。
- Markdown の title が未定義の場合、Generic Editor 上部の JSON title を参照する。両方が存在すれば Markdown プロパティ優先。上部 title 編集を即時反映する。

## Expected / 確認
- `forger_unified_menu_variable_layout_20261205_smoke.py`: スラッシュを含む title のPNG実収録と表示、上部 title のフォールバック・編集反映、短い／長い変数の原文編集前後の幅・高さ・前後文・スクロール位置（1.1px許容）、原文変更とUndo、両メニューの同一項目、変数挿入、スラッシュ文字入力、キーボードによるサブメニュー選択。PASS。
- `forger_image_template_20261205_smoke.py`, `forger_image_interaction_20261205_smoke.py`, `forger_multi_session_20261204_smoke.py`, `forger_remaining_20261130_smoke.py`, `json_explorer_smoke.py`, `data_explorer_smoke.py`: PASS。実 Node/ローカルデータホスト＋Chromium、または共通コンポーネントのブラウザテスト。
- `node --test FRB_Studio/tests/option_settings/forger_image_storage.test.mjs`: 3 PASS。
- Launch 共通契約3種: PASS。

## 未確認・対象外
Windows Qt WebEngine 実機は未検証。レイアウト不変の共通制約は今後の設計にも適用するが、今回の新規適合確認は変数と既存画像が対象。既存すべてのMarkdown記法・部品の再実装・適合認定は行っていない。禁止文字の置換で異なるタイトルが同じフォルダー名になる可能性がある（収録領域共有は既存仕様で許容、画像名は一意）。タイトル変更・ルート変更による既存PNGの移動は行わない。半自動画像削除・Web Storageは保留。

適用: Launch / Forger を終了し `F:\FRB_Apps\` 直下に差分を展開上書きして再起動する。DataJSON、ViewDef、設定ファイル、PNGは含めない。
