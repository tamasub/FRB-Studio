# FRB Forger — 画像操作性改善 / 2026-12-05

基準: `FRB_Apps_AI_components_20261205_084747_467240.zip`。

## Context
画像の貼り付けが Windows 実機で成立したため、画像を編集部品として自然に扱えるようにする。既存の画像収録ルート・変数解決・PNG収録方式は変更しない。

## Forger 共通制約（ユーザー指定）
**表示部品の原文は、明示的な `</>` 操作でのみ局所表示する。原文表示／プレビューの切替は、当該部品の表示枠内で完結し、部品の外にある文章・他部品の位置やスクロール位置を変えない。** 原文を表示するために新たな行や領域を追加しない。原文領域は必要に応じて内部スクロールさせる。文書全体を明示的に原文モードへ切り替える操作と、ユーザーが実際に寸法を変更する操作はこの制約の対象外。

今回は画像部品に適用する。既存のすべての表・図・レイアウト部品をこの制約に照らして再設計・認定する作業は今回の対象外。

## Accountability / 実装
- 画像はカーソル位置によらず atomic widget として表示。マウスホバーで右上に共通 sourceButton (`</>`)、右下にサイズ変更ハンドルを表示。画像本体のクリックでは原文を開かない。キーボードフォーカスでも原文ボタンを操作できる。
- 原文編集は画像と同寸の絶対配置 textarea（画像の表示枠はそのまま、画像のみ visibility:hidden）。ボタン再押下 / Ctrl+Enter / 外側へフォーカス移動で有効な原文を確定、Esc で取消。不正な原文は入力欄内に留める。対象は今回の収録方式の一行の Markdown 画像リンク。
- 画像 mark は他の装飾 mark の再生成から分離し、カーソル移動・無関係な本文編集では読み込み済み DOM と mark を維持する。文書変更時は範囲・原文・ブロック種別・解決済み収録コンテキスト・編集可否を検証し、不一致の画像だけを再生成する。文書全体の原文モードでは解除する。
- サイズ変更は右下ハンドルの左右ドラッグ。縦横比維持、表示領域上限、最小幅32 CSS px。ドラッグ中は表示幅を変更し、終了時に一回の Markdown 変更として確定。ポインタキャンセル・ウィンドウ blur は元の表示幅へ戻す。PNGは変更しない。
- 幅は Forger 独自の Markdown リンク title 末尾の `frb-width=320` として保存する。例: `![画像](%image_root%/%image_storage_id%/image.png "frb-width=320")`。既存 title 文字列があれば幅指定を末尾に追加／更新する。幅なしの既存リンクは読み込みだけでは書き換えない。他の Markdown 環境では幅が反映されず、title として見えることがある。
- 画像リンク削除・Undo/Redo は従来の CodeMirror 原文履歴に統合。画像物理削除、自動移動、画像一覧管理は実装しない。

## Expected / 検証
実 Node ホスト + Chromium / Playwright（Windows Qt WebEngine ではない）:
- `forger_image_interaction_20261205_smoke.py`: hover、明示原文、開閉前後の枠と前後の文章とスクロール位置の比較（1px程度の許容差）、原文編集・Undo・不正原文・Esc、下の行を反復クリック（9回）・本文変更時の画像 DOM 同一性、300→400→250px の拡大縮小・比率・Undo/Redo・JSON保存と再読込、500px幅の画面での原文切替、Backspace と Undo、PNGのSHA-256不変を検証。PASS。
- `forger_image_template_20261205_smoke.py`: 貼り付け・初期化・連続貼り付け・再読込・変数・タイトル名フォルダー・文書分離・不正パス拒否。PASS。
- `forger_explicit_source_20261204_smoke.py`, `forger_grooming_20261204_r6_smoke.py`, `forger_remaining_20261130_smoke.py`, `forger_multi_session_20261204_smoke.py`, `forger_fixed_footer_20261204_smoke.py`: PASS。Mermaid本体は添付にないためテストダブル等での既存検証のみ。
- `node --test tests/option_settings/forger_image_storage.test.mjs`: 2 PASS。
- Launch共通契約3種: PASS。

## 未確認・対象外
Windows 実機での画面描画・ドラッグ・ちらつきの体感は未検証。通常 Markdown 本文の Forger 管理 PNG が対象。外部画像や表セル内画像は今回の対象外。`image_storage_id: %title%` の特定文書での失敗は別件として保留し、変数解決仕様を変更していない。

適用: Launch / Forger を終了し `F:\FRB_Apps\` 直下に差分を展開上書きして再起動する。DataJSON、ViewDef、設定ファイル、PNGは差分に含めない。
