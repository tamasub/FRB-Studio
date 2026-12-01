# FRB Forger — シングルクリック革命・記者会見前の毛づくろい

- 日付: 2026-12-01
- 基準: FRB_Apps_AI_components_20261201_200648_615685.zip
- 適用: FRB_Apps ルートへ差分ZIPを上書き展開。Forgerを閉じて開き直す。Python/Nodeホストの変更なし。

## 対応内容

1. `details/summary`: シングルクリック編集開始時の枠および編集対象の寸法を実測して保持。本文は同じ領域内でスクロール可能。確定/取消で寸法ロックを解除する。内容変更後の通常プレビューは自然なサイズに戻る。開閉用三角とタイトル編集は従来どおり別操作。
2. Mermaid / FRB Diagram: 単純なフローチャート（明示的な `A[ラベル]` と `-->` の組み合わせ）の一意に対応するノードは、図の上をクリックしてノード名を直接編集できる。SVG内のIDと表示ラベルが原文に一致したときだけ許可し、原文の当該ラベル範囲のみを変更する。曖昧な定義、複雑な構文、ノード未対応の場合は定義文編集を使う。図の背景をクリックすると従来の定義文編集欄を表示し、約240msの入力待ち後にプレビューを更新する。編集中の構文エラーは最後の有効な図を保持して通知。古い非同期描画の結果を破棄する。Esc取消は元の図に戻す。図形の追加・接続変更・ドラッグ配置等のGUI化は対象外。
3. `dl/dt/dd`: 枠およびクリック対象の寸法を同様に保持。長い用語や説明は入力欄内で横スクロール、確定後は通常表示。改行やタグ構造を増やす場合は原文編集。
4. 原文選択: CodeMirrorの選択描画レイヤーを背景付きテキストより前面に移動し、青系半透明の選択色を共通化。ネイティブinput/textarea等の `::selection` も明暗テーマごとに設定。選択範囲・コピーの仕組み自体は従来どおり。

## 境界・未確認

- 保存モデル・Markdown原文の形式・既存のシングルクリック編集方針・バッククオートの色は変更しない。
- `fieldset`/Box/表の既存操作は維持する。
- `mermaid.min.js` は基準ZIPに含まれていないため、実際のMermaid描画およびWindows/Qtでの確認は未実施。新テストはライブラリが存在すれば実物を使う。なければSVGアダプターのテストダブルで編集・保存・取消・エラー保持のみ確認する。実物が出力するSVGの構造が条件に合わなければノード直接編集は適用せず、定義文編集へフォールバックする。
- 既存 layout_smoke.py は実Mermaidが描画済みになるのを待つため、本環境ではタイムアウト（依存ファイルなし）。成功として扱わない。
- 最新インシデント台帳の指定がないため、台帳は未更新。本メモを改修記録とする。

## テスト

Chromium / Playwright（Linux、Pillowを使用した画素確認を含む）:

- `markdown_editor/tests/forger_press_conference_20261201_smoke.py`: PASS — details/dlの編集時幅・高さ、後続行位置、原文確定とUndo、明暗両テーマの選択色の画素差、ノード編集・定義文プレビュー（SVGアダプターのテストダブル）。
- `markdown_editor/tests/forger_single_click_20261201_smoke.py`: PASS — 既存クリック動作、Undo、読み取り専用、保存。
- `markdown_editor/tests/forger_grooming_20261201_smoke.py`: PASS — 既存のfieldsets、Ctrlクリック、原文選択など。
- `generic_editor/tests/document_save_smoke.py`: PASS — Nodeの実ForgerホストとJSON保存・再読込、非対象データ保持。
- `markdown_editor/tests/layout_smoke.py`: 未完了 — Mermaid未同梱のため描画待ちでタイムアウト。

実機で新テストを実行する例（FRB_Appsルート、Playwright・Pillow・Chromiumが必要）:

```powershell
python FRB_Studio/components/markdown_editor/tests/forger_press_conference_20261201_smoke.py
```
