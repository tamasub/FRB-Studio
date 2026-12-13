# FRB Forger — 共通原文編集・画像参照 / 2026-12-05

基準: `FRB_Apps_AI_components_20261205_094316_667248.zip`。

## Context / Orientation
原文表示は表示状態の変更であり、文書レイアウトを変更しない。原文欄にスクロールが必要な場合だけ最大化を提示する。保存方式によって画像の操作性を区別しない。通常のMarkdown記法（太字、斜体等）の編集方式は今回変更しない。

## Restrictions
- 明示的な局所原文起動では、プレビューを文書内に残し、測定した枠内に原文欄を重ねる。最大化を明示した場合のみ一時拡大を許可する。復元・取消時は元の枠とスクロール位置に戻す。操作だけで原文、Undo履歴、画像サイズ記録を変更しない。
- 原文確定時は対象範囲だけを変更し、親のUndoで戻せる。無変更・取消は保存データを変更しない。
- 管理対象画像、通常パス、HTTP(S)画像で、同じ表示・原文編集・サイズ変更のUIを利用する。元画像の変更や削除を行わない。
- ローカル画像参照は文書フォルダー内または登録済み画像ルート内の実ファイルに限定し、実パスも検証する。PNG/JPEG/GIF/WebP/BMPの形式とサイズを検証する。外部画像はブラウザーが直接取得し、Referrerを送信しない。サーバーで外部URLの代理取得はしない。従来のAPIトークン・Origin確認は維持する。

## Accountability / 実装
- `MarkdownEditor._bindBlockSource` を新設。Box / Row / Column / Fieldset / Diagram / Mermaid / details / dl と画像の明示原文操作を一元化。旧 `_openBlockSource` およびカーソル連動の展開分岐を廃止。
- 既存の `_sourceExpansion` / `_startInline` を共通利用。表は既存のJSON/Markdownの検証付き原文パネルを維持。変数、details・DLの内部編集、Fieldsetタイトルにも共通拡大を使用。レイアウト内文章の局所Markdownエディターは枠を測定固定し、CodeMirrorのスクロール量で拡大を判定する。図のノード名などの直接値編集は既存方式を維持。
- 画像ウィジェットの表示元判定を分離し、同じ原文・リサイズ機構を利用。通常の参照パス用の読み取りAPI `/api/images/reference` を追加。相対パスは編集中のJSONのフォルダーが起点。未対応形式、読込不能な画像も原文編集可能なエラー表示とする。空の代替テキストの画像も認識する。

## Expected / 検証結果
- `forger_explicit_source_20261204_smoke.py`: 8種類の原文開始時の枠寸法と位置、後続行の高さ、スクロール位置、履歴、拡大・復元・取消、確定・Undo。PASS（Mermaid実ライブラリーなしのフォールバック）。
- `forger_common_image_reference_20261205_smoke.py`: 実NodeとChromium、相対パス・HTTPS（通信をテスト画像で代替）・欠落画像、原文寸法、拡大、縮小、ドラッグ、元PNG不変、file URL、許可範囲外と非画像の拒否。PASS。
- `forger_source_expansion_20261205_smoke.py`, `forger_image_interaction_20261205_smoke.py`, `forger_unified_menu_variable_layout_20261205_smoke.py`, `inline_edit_20261129_smoke.py`, `forger_single_click_20261201_smoke.py`, `extended_smoke.py`, `forger_grooming_20261201_smoke.py`, `forger_press_conference_20261201_smoke.py`: PASS（最後のMermaidはSVGアダプター代替）。以前の本文展開を要求するテストは局所原文方式へ更新。`layout_smoke.py` / `mermaid_smoke.py` は期待値更新のみ、実ライブラリー不足のため未実行。
- Launch共通責務・コンテキストメニュー・ダイアログの静的検査3本 PASS。

## 未確認・対象外
Windows Qt WebEngine実機、実Mermaidライブラリー、実外部ネットワークでの表示は未確認。通常Markdownの記法編集・文書全体の原文モードは対象外。表セルやレイアウト内部の受動プレビュー内の画像対応は別途（今回は通常本文、および局所Markdownエディターで認識される画像）。外部通信が必要な画像はネットワーク条件に依存する。画像ファイルの自動移動・削除、設定・DataJSONの変更は行わない。
