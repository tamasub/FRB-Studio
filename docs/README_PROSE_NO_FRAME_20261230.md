# 文章オブジェクトの枠線・設定ボタン廃止、単一行固定、右端まで自動幅（2026-12-30）

## 背景

コントロールとコントロールの間に自動でできる文章オブジェクト
（frb-markdown-flow）が、枠線と設定ボタン（⚙）付きのテキストボックス
のように見えていた。謎の枠線を見せるより、文章として自然に入力
できる形にする（tamasub相談・決定）。

## 変更

- **枠線なし**: プレビューの hover outline を廃止。編集中の子
  Markdown Editor にも border/outline/background を付けない。
  オブジェクト選択（Shift+矢印）の塗りは選択表示なので残す。
- **設定ボタンなし**: プレビューの ⚙（componentControls）を廃止し、
  `_flowSettings`（行モード切替ダイアログ）も削除。幅調整ハンドル
  （緑バー）も文章オブジェクトには付けない。
- **単一行タイプ固定**: 新規 draft は前のオブジェクトが multi_line
  でも常に single_line。Enter は次の行へ進む（従来の単一行動作）。
  既に改行を含む文章だけは、テキストを失わないため編集時に
  multi_line のまま開く。新規に multi_line は作られない。
- **幅は右端まで自動**: サイズクラス（S/M/L）を持たず、
  `flex: 1 1 120px` で行の残り幅いっぱいに伸びる。120px は
  折り返し判定の下限だけ。保存形式からも `size=` トークンを
  書かなくなった（既存の size= は読めるが無視される）。
  layout manager に `autoWidth` オプションを追加し、文章
  オブジェクトの bind は改行スペーサの同期だけを行う。

## 触ったファイル

- `FRB_Studio/components/markdown_editor/markdown_editor.js`
- `FRB_Studio/components/markdown_editor/markdown_editor.css`
- `FRB_Studio/components/component_layout_manager/component_layout_manager.js`
- 契約テスト2件（layout_flow / component_layout_manager）

Form側、部品側、保存形式（mode/break-after）は不変。

## 検証

- layout_flow 契約テスト 32/34 pass（失敗2件は変更前と同一の既存分）。
  新規: 枠・⚙・ハンドルなし／auto width／単一行固定／Enterで次行／
  既存改行テキスト保持。
- component_layout_manager 契約テスト 28/30 pass（失敗2件は
  最小ツリーに無い依存ファイルによる既存分）。autoWidth テスト追加。
- `node --check` 通過。ベースはPC現行（LowCursorBlankRow適用済み、
  サイズ一致確認）。
- Windows実機は未検証。ZIPを `F:\FRB_Apps` に上書き展開して再起動し、
  Trial v2 で ①文章オブジェクトに枠線・⚙が出ないか ②幅が右端まで
  伸びるか ③クリックして入力・Enterで次の行へ進むか、確認してほしい。
