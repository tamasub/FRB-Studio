# Forger — Logosコンポーネント単位の原文表示 v0.1

- 基準: 2026-12-19 時点の `F:\FRB_Apps`（markdown_editor.js / markdown_editor.css の現行ファイル）
- 対象: FRB Forger / Markdown Editor の ```logos フェンス・コンポーネント
- 適用: `FRB_Apps` 直下（`FRB_Studio` と `FRB_Launch` が並ぶ階層）に差分ZIPを上書き展開し、Forgerを再起動する。削除対象なし。

## 操作

- 通常表示（Live Preview）でLogosコンポーネント（集計表・グラフ等）にマウスを乗せると、右上に原文アイコン（`</>`）が出る。サイズ・配置の歯車の隣。
- クリックすると、そのコンポーネント部分だけが ```logos フェンス＋Logos Editor（補完・＋登録・▼履歴・？能力ツリー）の姿になる。他の本文・他のコンポーネントは通常表示のまま。開いた直後はLogos入力欄にフォーカスする。
- 原文表示中は同じ位置のアイコンが常時表示され、クリックでコンポーネント表示に戻る。
- 文書全体の原文モードは従来通り。その場合は全LogosフェンスがLogos Editor表示になり、戻るボタンは出ない。
- 読み取り専用・無効時は原文アイコンも無効。

## 責務・境界

- 変更は `markdown_editor.js` の `_syncLogosWidgets` と `markdown_editor.css` のみ。新しい実行経路・保存経路は作らない。
- コンポーネントごとの `localSource` フラグで実効モード（全体モード、またはそのコンポーネントだけ原文）を決める。トグル時の再描画ではフラグを後継エントリへ引き継ぐ。
- Logos記述の編集・検証・履歴は既存のLogos Editor／historyStore経路そのまま。本文の正本はCodeMirror側のMarkdown文字列で、表示切替だけでは本文を変更しない。Undo/Redo・保存は既存経路。
- document_layout（サイズ・配置）の書式追従は既存の仕組みをそのまま使う。原文表示中は歯車・リサイズグリップは出ない（コンポーネント表示に戻ってから調整する）。

## 検証結果

- `node --check markdown_editor.js`: PASS
- 静的契約テスト `tests/logos_local_source_contract.test.mjs`: 同梱（Node標準テストランナーで実行可能）
- 未検証: Windows / WebView2 実機でのホバー・クリック・IME・フォーカス挙動。実画面での確認はユーザー環境でお願いしたい。
- 人間承認前の実装差分。

## 変更量

- 製品コード物理行: markdown_editor.js +約20行 / markdown_editor.css +5行（テスト・README除外）。FRB Family全体の有効Stepは未計測。
