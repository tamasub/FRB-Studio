# 矢印上下：現在行の誤判定修正（2026-12-30）

## 症状（実機、TextBox Component Trial v2）

1. `cccc` テキストオブジェクトで下矢印が効かない。
2. `ffff` テキストオブジェクトで上矢印を押すと、一つ飛ばしで上の `cccc` に移動してしまう。

## 原因

`component_layout_manager.js` の `verticalRowTarget` が、現在行を
「caret の y を含む**最初**の行」で判定していた。

部品行は caption + 入力欄で背が高く（約72px）、その直下の文章行
（約24px）とは数pxしか離れていない。部品行の `bottom + 6px` の
許容範囲が文章行の caret 位置まで届くため、文章行にいる caret が
「一つ上の部品行にいる」と読まれていた。

- `cccc` で下：現在行＝上の部品行と誤判定 → 着地先が `cccc` 自身になり、動かないように見える。
- `ffff` で上：現在行＝Keyboarder Ex の行と誤判定 → その一つ上、`cccc` に着地する（Keyboarder 行を飛ばす）。

## 修正

現在行を「y を含む**最後**の行」とする。触ったのは
`verticalRowTarget` の現在行判定のみ。目標カラム保持、オブジェクト内
着地（先頭）、隙間・行末・行頭の規則、保存形式、Form 側は不変。
Form ハンドルの上下も同じ判定を通るので同じく直る。

## ZIP 内ファイル

- `FRB_Studio/components/component_layout_manager/component_layout_manager.js`
- `FRB_Studio/components/markdown_editor/tests/layout_flow_contract.test.mjs`
- `FRB_Studio/docs/README_VERTICAL_ROW_CURRENT_20261230.md`

## 検証

- 実寸に近い rect（部品行72px・文章行24px・行間4px）で両症状を再現してから修正。
  修正後は `cccc` 下・`ffff` 上とも間の部品行の先頭に着地。
- 契約テスト `layout_flow_contract.test.mjs` に回帰ケース追加。
  修正前は縦移動テストが失敗、修正後は pass。全体 26/28 pass
  （失敗2件は変更前から同一の既存分で、最小ツリー実行によるもの）。
- `node --check` 通過。ベースは PC 現行直読（VerticalRowMove ZIP 適用済みと一致確認）。
- Windows 実機は未検証。ZIP を `F:\FRB_Apps` に上書き展開して再起動し、
  Trial v2 で `cccc` の下矢印と `ffff` の上矢印を確認してほしい。
