# Boxの中にコントロール（2026-12-30、Boxのみチャレンジ）

## やったこと

`<box>...</box>` の中に `<!--textbox ...-->` 等のコンポーネントタグを置くと、
Boxの中でライブなコントロールとして表示・編集できるようになった。
単純にタグを貼り付けても駄目だった理由は2つで、両方直した。

1. scan が layout 行を全部 claimed として拾わなかった
   - `field_registry.js` / `markdown_editor.js` の claimedLines を
     「最内 layout が box の行だけ claimed から外す」に変更。
   - Row / Column / Fieldset / Diagram は従来通り全体 claimed。
     それらの中にある Box の中も拾わない（Boxのみ）。
   - これで declarations（保存チェック・バインディング）も Box 内を見る。
2. Box プレビューが静的な文章表示だった
   - Box の文章セグメントを、通常の Markdown 文章チャンクと
     コントロール／文章オブジェクトの混在フローとして描画する。
   - コントロールはトップレベルと同じ host read/write/subscribe、
     設定（歯車）、Caption 直接編集、原文ボタン、レイアウトバー
     （幅・改行）でマウントする。値はバインド先 JSON へ、定義の
     書き換えはセグメントを Box ブロックへ splice して戻す。
   - 文章チャンクをクリックすると従来通りセグメント編集が開く。
     その子エディタも Box のときだけ fieldComponentHost を受け取る
     （nestedFieldComponents）ので、編集中にタグを貼り付けても
     その場でコントロールになる。
   - トップレベルの sync は layout 内のオブジェクトを除外するので、
     Box 内コントロールが二重にマウントされることはない。
   - layout_core の render が range.ancestors（祖先 layout の kind 列）
     を渡すようになった。Box in Row のように非 Box 祖先がある場合は
     マウントしない（scan 側の claimed と一致させるため）。

## 使い方

- 既存の Box の文章をクリックして編集を開き、コンポーネントタグを
  貼り付ける。または原文で `<box>` の中にタグを書く。
- 確認用に `TextBox_Component_Trial_v4.json`（ZIP ルート直下）を同梱。
  末尾の Box に TextBox（data.box_text）と NumberBox（data.box_number）
  が入っている。

## まだやっていないこと（スモールステップの境界）

- Box 内の文書カーソル（コントロールの前後で点滅するカーソル、
  Shift+矢印のオブジェクト選択、バーで文字入力して文章開始）は未対応。
  境界の左右矢印は Box 内の隣コントロールへ移動し、端では止まる。
  文章はクリックで編集する。
- Row / Column / Fieldset の中は未対応（Boxのみ）。
- Box 内コントロールの右クリック挿入メニュー対応は未確認。
  貼り付けと原文編集が入口。

## 検証

- 契約テスト追加:
  - layout_flow: Box プレビューがコントロールをマウントし、文章が
    前後に並び、値書き込みが host へ行き、トップレベルと二重に
    ならず、改行切替が Box 内 spec へ splice され、再描画で
    dispose されること。Box セグメント子エディタが field surface
    であること。Box in Row ではマウントしないこと。
  - field_registry: 最内 layout が box のときだけ scan が拾い、
    Row 内 Box / Fieldset 内は拾わないこと。
- Windows 実機（WebView2 / IME）は未検証。
  ZIP を F:\FRB_Apps に上書き展開して再起動し、Trial v4 末尾の
  Box で表示・入力・保存・再読込を確認してほしい。
