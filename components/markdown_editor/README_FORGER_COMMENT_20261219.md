# Forger Markdown コメントサポート（2026-12-19）

契機: 憲法第19条の合図コメント `<!-- 2026-12-19 Museが追加：… -->` が通常表示で本文として見えた。

## 変更

- 新規 `components/comment_component/`（js / css / README / tests）
  - コメントブロック1件の解析と、水色吹き出し＋先頭行のマーカー描画、トグルアイコンの見た目。
- 変更 `components/markdown_editor/markdown_editor.js`
  - 文書構造がブロックコメントを認識し、通常表示ではマーカー帯、ホバー原文アイコンでその部分だけ原文編集。
  - `commentCount()` / `comments` イベント / `setCommentsVisible()`。
- 変更 `components/generic_editor/markdown_field.mjs`
  - 右上バーの左端に吹き出しトグル。コメントが無い文書ではアイコン自体を出さない。件数バッジ付き。原文モードでは無効。
- 変更 `components/generic_editor/markdown_assets.mjs`
  - comment_component の css / js を読み込み対象に追加（markdown_editor より前）。
- 変更 `components/slash_menu/slash_menu.js`
  - 右クリック「コンポーネント」に「コメント」を追加（Details の隣）。選択範囲があれば `<!-- 選択 -->` で包む。

## 責務分け

- comment_component: コメント1件の解析と描画。ツールバーを知らない。
- markdown_editor 本体: 文書構造での認識、件数通知、表示可否の受け口。
- markdown_field（右上バーの所有者）: アイコンの出し入れ、バッジ、トグル状態。

コメントの実体は文書JSONの `body`（Markdown文字列）の中。別Dataは作らない。表示切替は描画だけ変え、Dataは変えない。切替状態はセッション状態で保存しない。

## 範囲（v1）

- ブロックコメントのみ（行頭から始まる単独ブロック、複数行可、リスト内可）。
- コードフェンス内、文書プロパティ内は対象外。
- 終端 `-->` が無いもの、閉じた後に文字が続くものはコメントとみなさず通常テキスト。
- インラインコメントは対象外。details / Box 等の内側のコメントは v1 では特別扱いしない。

## 適用

`F:\FRB_Apps` 直下に上書き展開して Forger 再起動。削除対象なし。

## 検証（Muse側）

- `node --check`: 変更・新規JS 5ファイル PASS。
- `node --test components/comment_component/tests/comment_component_contract.test.mjs`: 12/12 PASS。
- 文書構造の実動確認: 単独行・複数行・リスト内コメントを認識、フェンス内・未終端・末尾文字ありは非コメント、空行を含む複数行コメント可。
- Windows / WebView2 / IME での実機確認は未実施。人間承認は tamasub。

## 追記（同日）: 複数行表示と共通コントロール

- コメント帯は中身を全文表示する（複数行はそのまま改行表示）。
- 右上ボタンは markdown_core の共通部品 `componentControls` の束（[拡大□][コピー][原文]）に統一し、コメントで先行適用。他コンポーネントへの移行は棚卸し文書 `FRB-Component-Controls-Audit-20261219.md` の順でひとつずつ。
