# Layout Cursor（2026-12-20）

配置管理機構の縦バーを、常時表示のハンドルから「コンポーネントの後ろにあるテキストエディタのカーソル」に変更。

## 変更
- `component_layout_manager.css`
  - 縦バーは通常・ホバー・改行済みでは非表示。そのコンポーネント内にフォーカスがあるとき（`:focus-within`）だけ表示し、表の後ろのCodeMirrorカーソルと同じく点滅（1.06s周期、半周期530ms）。
  - 色は他のカーソルと揃えて `--frb-accent`（`.CodeMirror-cursor` の色。Markdownエディター外ではホストの `--accent`、最終フォールバック `#7954b3`）。
  - ドラッグ中は点滅せず常時点灯（リサイズの縁として）。`prefers-reduced-motion` では点滅なし。
  - 掴む領域（14px、右端-6pxで内側8px）は常時そのまま。ドラッグ幅調整は維持。バー自体は `user-select:none` で選択不可。
- `component_layout_manager.js`
  - ハンドルをタブ順序から外した（`tabIndex=-1`）。カーソルは選択できない。ドラッグ時の明示フォーカスで Enter/Delete/←→ は従来通り。
- 契約テスト1件追加（フォーカス時のみ表示・点滅・色・選択不可・掴み領域維持）。

## 適用
`F:\FRB_Apps` に上書き→アプリ再起動。削除なし。boolean toggle直修正38x22・承認済み資産・Trial文書は含めていない。

## 検証・未確認
- 契約テスト21/21 PASS（PC現行の field_registry.js を置いた状態で実行）、node --check PASS。
- Windows実機未確認: フォーカス時のみ点滅表示、色の揃い、ドラッグ幅調整、Enter改行/Delete解除、保存→再読込。旧表示のままならWebViewキャッシュを疑うこと。
