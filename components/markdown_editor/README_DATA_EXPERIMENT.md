# FRB Markdown Editor v0.11 — データ探索 Draft

## 起動
v0.10 適用済みの FRB_Apps へ差分を上書きする。Python 3.10 以上（標準ライブラリのみ）が必要。
`FRB_Studio/components/markdown_editor/start_data_experiment.bat` を実行する。
localhost のブラウザー画面が起動する。開かない場合はコンソールの URL をコピーする。
終了時はコンソールで Ctrl+C。従来の experiment.html 直接起動も可能だが DB 接続はできない。

1. 「DB探索実験」を押す。ホスト登録済みの `%LOCALAPPDATA%/FRBLaunch/file_index.db` がヘッダーに設定される。
2. 本文の空行で `/` を入力 → `data` → `Launch Index` → `files`。
3. 超わがまま検索欄で `FRBLaunch 拡張子=.md` などを入力。検索欄の `/` で既存の項目・値候補が起動する。
4. 行選択・列選択 → 表として挿入。1行1列なら値として挿入も可能。
5. 挿入は取得時点の文字列を `frb-table` として保持し、通常のTable Editorで編集可能。Undo/Redo対応。DB更新なし。

プロパティは先頭の `---` で囲んだ YAML の単純なスカラー項目の Draft。`datasource: "C:\\Users\\...\\file_index.db"` （JSON互換の二重引用符）または一重引用符、引用符なしのパスに対応する。Live Previewの「原文」から変更する。未対応のYAML構文は原文に残す。正式なYAML処理や複数ソースは後続。

## 責務と再利用
- `document_properties`: ヘッダー解釈・表示
- `slash_menu`: コマンド選択
- `keyboarder_ex_web`: Web版階層ナビゲーション（↑↓、→、←、Space）。既存LaunchのPython/Qt実装そのものではない。
- `data_source`: adapter registry。`sources / collections / snapshot` を共通契約とする。SQLiteだけ実装。JSONは次に同じ契約で追加。
- `data_explorer`: 探索と選択。選択結果を呼び出し元に返す。SQLite専用検索ロジックや表の生成ロジックを持たない。
- Studio既存 `wwwroot/js/responsibilities/smart_search_engine.js` と `wwwroot/js/ui/studio_smart_search_editor.js` を直接読み込む。検索構文・項目候補・値候補の実装は変更なし。表示CSSは既存のスタイルを実験UIに移植。
- 表の生成は experiment.html 側で実行。現時点ではトップレベル本文のみ slash 連携。セル内・Generic Editorへの組み込みは次段階。

## 安全・制限
ホストは127.0.0.1限定・セッショントークン必須。登録されたDBパスとヘッダーが一致する場合のみ閲覧。`files` テーブルのみ、SQLite mode=ro / query_only、任意SQLや任意ファイルパスの読込APIなし。標準は環境変数LOCALAPPDATAのLaunch DB。別の実験DBを使うならホストを `python ../data_source/local_host.py --db "<path>"` で明示起動する。通常の読み取り専用SQLite接続はDBモードによりWAL/SHMにアクセスする場合がある。元DBの内容は更新しない。

20,000行または32MBまでの全件スナップショットをブラウザー内の既存検索エンジンで検索（100件ずつ表示）。上限超過時は部分検索せずエラー。表挿入は500行・5,000セルまで。BLOB不可、nullは空文字、数値等も文字列へ変換。動的同期、SQL JOIN、JSON接続、プロパティの完全なYAML仕様は未対応。元データのファイル名等がMarkdown構文を含む場合はMarkdownとして表示されることがある。AI共有用コピーには現時点ではヘッダーのローカルパスも含まれるので、外部共有前に確認すること。

## 検証
`tests/data_explorer_smoke.py` はLaunch実装と同じ主要列構成で作った10,476件のSQLiteを使用。既存検索エンジン、候補補完、階層移動、表挿入、Undo/Redo、読み取り専用、DB原本ハッシュ不変を確認する。Linux CI制限のため通常はHTMLをインライン化しHTTP APIをPython経由でブラウザーへ接続する。`FRB_TEST_HTTP=1` で実HTTPブラウザー接続を試せる。実Windows DB、bat、実際のブラウザーlocalhost通信は未確認。
