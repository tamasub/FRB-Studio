# 文章オブジェクトの枠線が残っていた件（2026-12-30）

## 症状
FRB_ProseNoFrame_20261230 適用後も、コントロール間の文章（cccc）に
テキストボックスのような枠線がおもっきり残っていた（実機スクショ）。

## 原因
文章オブジェクトの wrap が `frb-source-object frb-component-hover-host`
クラスを持ったままだった。hover 枠は
`.frb-markdown-editor .frb-source-object:hover`（詳細度 クラス3つ分）で
描かれており、前回追加した `.frb-document-markdown-run:hover{outline:none}`
（クラス2つ分）は詳細度で負けて効いていなかった。
前回の契約テストは CSS 文字列の存在だけ見ていたので素通りした。

## 修正
- `markdown_editor.js`: 文章 wrap のクラスを `frb-document-markdown-run`
  のみにした。文章は hover コントロール付きの source object ではない。
  （空クリック除外は `cm-ignore-events` 属性で従来通り効く。）
- `markdown_editor.css`: hover/focus-within の無枠ルールを
  source-object hover より強い詳細度にし、border/box-shadow も消した。
  Shift+矢印のオブジェクト選択の塗りは選択表示なので除外して残置。
  編集中の子エディタ（compact / CodeMirror）にも box-shadow:none。
- 契約テストに回帰アサーション追加（wrap が frb-source-object /
  frb-component-hover-host を持たないこと）。修正前コードでは失敗、
  修正後 pass を確認。

## 検証
- layout_flow 契約テスト 32/34 pass（失敗2件は変更前と同一の既存分、
  最小ツリー実行）。node --check 通過。
- ベースは PC 現行直読（ProseNoFrame 適用済みとサイズ一致確認:
  markdown_editor.js 222516 / .css 44611 / test 56002 bytes）。
- Windows 実機は未検証。ZIP を F:\FRB_Apps に上書き展開して再起動し、
  Trial v2 で cccc の枠線が hover 時・編集中とも出ないか確認してほしい。
