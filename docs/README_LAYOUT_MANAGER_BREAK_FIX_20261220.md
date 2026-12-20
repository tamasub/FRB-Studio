# Layout Manager 改行操作修正（2026-12-20）

## 症状
KeyFix 適用後も「改行できない、改行削除もできない」。

## 実測（推測ではなく再現した）
- PC現行を確認: `component_layout_manager.js` は KeyFix 版と一致、
  `editor.js` は Trial 版と一致、Trial 文書は form_title / user_id /
  published_radio / age が既に `break_after:true`、published_toggle /
  published_checkbox / amount が改行なし。
- 実DOM（headless Chromium）で再現: 単一行入力欄の Enter と
  ハンドルの Delete は効いていた。効かなかったのは操作位置の側:
  - 既に改行済みの項目で Enter → 見た目が変わらない
  - 入力欄で Delete → 文字削除（改行解除ではない）
  - Boolean toggle/checkbox/radio には単一行入力欄が無く、
    Enter はコントロール自身の操作で改行操作が存在しなかった
  - ハンドルは不可視の14px帯で、掴む・フォーカスする場所が分からない
  - 判定は `closest()` でコンポーネント外の祖先まで見ていたため、
    contenteditable 祖先配下（Markdownフェンス）の入力欄が
    editable 扱いになり得た

## 修正（配置管理機構のみ、汎用）
ネイティブキーを奪わず、どのフォーカス位置からでも改行を操作できる:
- 単一行入力欄: Enter=改行、Shift+Enter=改行切替
  （Delete/Backspace/←→は文字編集のまま）
- コントロール（toggle/checkbox/radio/歯車）: Shift+Enter=改行切替、
  Delete/Backspace=改行解除（Enter/Spaceは本来の操作のまま）
- ハンドル/枠: Enter=改行、Shift+Enter=切替、Delete/Backspace=解除、
  ←→=幅分類
- textarea/select/contenteditable: Shift+Enter=切替のみ、他は本来通り
- ハンドル二重クリック=改行切替（マウスのみの操作位置を追加）
- 改行済み項目のハンドルは薄く常時表示し、状態と操作対象が見える
- キー対象判定は対象から wrap までの最近接祖先で決める

保存先・解決順序・プロパティグリッド（幅/改行行なし）は変更なし。
boolean toggle 直修正38x22・承認済み資産・Trial文書は含めていない。

## 検証
- 契約テスト 20/20 PASS（Shift+Enter切替、control上Delete、
  最近接判定、二重クリック、改行表示の回帰を追加）
- 実DOMハーネス（headless Chromium）: 入力欄Enter、入力欄Shift+Enter解除、
  ボタンShift+Enter/Delete、ハンドル二重クリック切替を確認
- node --check PASS
- Windows実機未確認: Trial文書で各項目の改行/解除、保存→再読込の再現。
  適用は差分ZIPを F:\FRB_Apps に上書き→アプリ再起動（削除なし）。
  再起動しても旧表示のままなら、WebView側の旧JSキャッシュを疑うこと。
