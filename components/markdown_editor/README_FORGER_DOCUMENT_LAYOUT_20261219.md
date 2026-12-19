# Forger — JSON文書の画像・表サイズ／配置 v0.1

- 基準: FRB_Apps_AI_components_20261219_090547_507089.zip
- 対象: FRB Forger / Generic Editor の JSON 文書本文（body）
- 適用: FRB_Studio と FRB_Launch の親フォルダーに差分ZIPを展開して上書きし、Forgerを再起動する。新規 document_layout.js も配置する。
- ユーザーの文書、設定、画像、ランタイム生成物は同梱しない。

## 操作

- 画像: 右クリックまたは画像上の歯車「画像のサイズ・配置」。
  - 表示幅: 400px / 60% 等。空欄で既存標準表示に戻す。
  - 配置: 標準／左／中央／右。縦横比は維持する。
  - Markdown画像の既存ドラッグハンドルもJSON書式保存に接続する。
  - 単独HTML imgにも設定ダイアログを追加する（ドラッグは従来のMarkdown画像のみ）。
- 表: セルを右クリック → 「表のサイズ・配置」。
  - 表の幅: px または %。空欄は自動。
  - 表全体の配置: 標準／左／中央／右。
  - 選択列の幅（px）、選択行の最小高さ（px）。
  - 選択セルの上下位置（標準／上／中央／下）。
  - 水平寄せは既存の書式ツールバー（左／中央／右）を再利用。
  - 幅・高さを空欄にして自動に戻す。複数選択時の設定は対応する選択範囲に反映する。
  - 表内の内容や画面幅により実寸が指定より広く／高くなる場合がある。
- Ctrl+S / 保存、再読込でJSON書式を保持する。未保存状態は既存の変更通知を利用する。
- 書式だけの変更ではMarkdown本文は同一。従来の独自リッチ表・画像幅記法は既存の読み込みに対応する。
- JSON→MD保存時は独自書式消失警告を出す。元JSONは保持する。Qiita / Zenn / GitHubへの変換は次フェーズ。

## Data / View / 責務

- JSON直下の document_layout（version:1, entries）へ書式差分を記録する。対象は kind、LF正規化本文上のUTF-16 start/end、source fingerprint、format。
- 同じ画像URLが複数箇所に出現しても、別範囲の設定として扱う。
- 既存Markdown本文、画像ファイル、ViewDefは書式変更だけでは変更しない。書式のない文書へ空の項目を追加しない。
- document_layout.js: 書式値検証、範囲追従、書式設定ダイアログ。Nodeとブラウザーで同一の値検証を利用する。
- MarkdownEditor: 既存の画像マーク・表ブロック・CodeMirror履歴へ接続。書式のみの変更も同一文字列の置換によりundo/redo世代を作る。直近64世代の書式履歴を保持する。
- TableEditor: 既存 sizes / styles / 列・行操作の拡張。水平寄せ、縦寄せ、サイズ、全体配置を同じモデルで扱う。
- Generic Editor: 既存のcompose/save/action/劣化確認/排他保存経路に接続。JSON本文フィールドを持つ文書に限定する。ViewDefが同名項目を公開している場合は独自書式を無効化し互換性を保持。
- 書式設定はMDファイルやJSONの一般フィールド、既存のコンパクトなセル内部の編集へ強制しない。既存のフレーム・リッチ表記法の表示は維持。
- 書式差分は対象範囲と指紋で関連付ける。通常の前後挿入、Forger表の行列操作、インデント処理では追従する。任意の原文置換など対象範囲自体が変化して識別できない場合は誤適用防止を優先し、書式が無効になる。外部変更による不一致は読み込み時に警告する。
- 既存リッチ表に独自書式が設定された後に本文を編集する場合、サイズ・位置の一部をJSON書式へ移行する。太字等の本文側の表現は既存出力に残す。

## 検証結果

実行済み:
- Node標準構文検査: 変更したJS/MJS PASS。
- Node test: document_core / object_viewdef_id / object_array / forge_action / action_rules / options_server 合計35 PASS。
- 新規4件: 書式だけの保存・本文バイト保持・重複画像の分離・保存再読込・書式リセット、無効値拒否・Markdown変換警告、インデントと範囲追従・外部変更不一致、共有TableEditor行列移動／削除と書式追従。
- Python構文検査: 変更した2本のブラウザスモーク PASS。

未検証:
- Chromiumの実行ファイルが環境に存在せず、Playwright実行時に起動エラーとなった。実画面・CSS位置・ドラッグ・Undo/Redo・既存IME/インデントのE2E回帰は未実行。Windows WebView2実機も未検証。
- 既存テスト forger_image_interaction_20261205_smoke.py のサイズ・undo/redo・保存期待値を新しいJSON書式契約へ更新。
- 既存テスト forger_table_ime_save_20261212_smoke.py に実UIの書式設定／同じ画像の個別設定／保存再読込を追加。
- 複雑なHTMLブロック内の複数画像、表セル内の入れ子画像／表の独立JSON書式は今回対象外。既存編集能力はそのまま。
- 全投稿先の実際の描画・書式変換は今回対象外。

実行例（FRB_Studioから）:
- node --test tests/option_settings/document_core.test.mjs
- python components/generic_editor/tests/forger_table_ime_save_20261212_smoke.py
- python components/generic_editor/tests/forger_image_interaction_20261205_smoke.py

## 構造健全性・変更量

- 既存のMarkdown画像マーク、TableEditor、ContextMenu、FormatToolbar、Generic Editorの保存契約を再利用。別の表エディターや個別の外部投稿処理は作らない。
- 追加責務は本文と独立した書式の値契約・対象管理・入力操作。
- 提供ZIP内に作業インシデントDataJSONがなかったため、既存インシデントの承認状態・台帳は変更していない。
- 人間承認前の実装差分。画面回帰はユーザー環境での確認が必要。

- 製品コード（変更JS/MJS/CSSの物理行差分、テスト・README除外）: +268行 / -32行 / 純増236行。FRB Family全体の有効Stepは未計測。
