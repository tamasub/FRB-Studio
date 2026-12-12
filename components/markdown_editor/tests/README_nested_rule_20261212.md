# Forger 階層内横線対応 2026-12-12

基準: FRB_Apps_AI_components_20261212_233116_683535.zip
適用: FRB_Studio / FRB_Launch の親フォルダーへ差分ZIPを展開。

## 変更
- markdown_core.js: listInfo で親項目の contentCol を基準に thematic break を判定。`---` / `***` / `___` と記号間の ASCII 空白をサポート。親コンテキストを維持し、後続の兄弟項目を正しく解釈する。静的セルプレビューも共通判定を利用する。
- markdown_editor.js: 所属リストの本文開始位置に横線を合わせる。編集中は原文記号を表示し、離れると横線に戻す。原文は変更しない。深いリスト内のフェンスについて横線の誤認識を防ぐ保護を追加。
- markdown_document.css: 階層内の横線は本文領域の幅・1px の既存グレー系配色。アクティブ行では線を非表示。ユーザー調整のフォント設定・箇条書き記号は維持。
- tests/forger_nested_rule_20261212_smoke.py: 追加回帰テスト。

## 検証 (Linux Chromium / Playwright)
環境: CHROMIUM_PATH=/usr/bin/chromium。各テストを `python tests/<name>.py` で実行。

| テスト | 結果 |
|---|---|
| forger_nested_rule_20261212_smoke | PASS (2/4スペース・Tab、3階層+最上位、座標差1px未満、編集/非編集、原文保持、後続リスト、コード・表・全角スペース、静的セル) |
| forger_indent_20261212_smoke | PASS |
| forger_list_structure_bs_20261212_smoke | PASS |
| forger_empty_list_input_20261212_smoke | PASS |
| forger_list_marker_alignment_20261212_smoke | PASS |
| forger_empty_list_caret_20261212_smoke | PASS |
| forger_table_input_20261212_smoke | 単独再実行14/14 PASS（並列実行時 IME open editor 1件失敗） |
| github_pages_style_smoke | PASS |
| forger_qiita_polish_20261212_smoke | PASS |
| extended_smoke | 画像件数の期待値で停止（67行目）。変更前の同じZIPでも同じ失敗を再現。そこまでのQiitaサンプル、チェック、表、details/dlはPASS。 |

## 範囲・留意点
- `---` が同一コンテナの段落直後にある場合は Setext 見出しの可能性がある。横線に誤変換しないよう原文記号を表示する。Setext見出し自体の描画（既存未対応）は今回対象外。横線を作る場合は前に空行を入れる。
- 深いリスト内のフェンスの記号を横線化しないよう保護するが、ネストしたフェンスの完全な描画・構文色分けまでは対象外。
- CommonMark全仕様への準拠、Windows WebView2、日本語IME実機、SharePoint/Qiita実機比較、全既存テストは未検証。
