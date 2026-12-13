# Logos 業務JSONからの初期表示（2026-12-13）

> 旧版の作業記録。固定My Work項目とJSON起動の仕様は後続の `README_20261213_CV_JSON_ROUTING.md` に更新された。

## 適用・起動

- 09:10:58（808110）版ベース。Launchを完全終了し、差分ZIPを `F:\FRB_Apps` 直下へ上書き展開する。開発版を再起動（EXE運用の場合は既存手順で再ビルド）。
- My Work末尾に `FRB Git管理` が追加される。既存の `FRB Logos Console` は空の業務Consoleとして維持する。
- Git管理項目の起点JSONは `FRB_Studio/container/logos/templates/git_work.json`。業務定義・実行結果を混在させないため、今回はタイトルとコマンド配列だけを定義する。JSONを編集してウィンドウを閉じ、再度開くと変更が反映される。
- 起動時の4ブロックは未実行。各ブロックの「実行」を明示的に押す。再実行は同じブロック内の結果を置き換える。自由入力欄、履歴、補完、能力ツリー、×削除、既存のGit一括確認・処理中・完了通知は維持する。
- `取得結果：○件` の重複表示は削除。既存のわがままリストセットの件数表示に委譲する。
- コミットコメントはコミット実行時に最新ZIPを再評価し、既存の確認ダイアログに表示する。直前のZIP名確認ブロックの結果を固定値として使うわけではない。

## 設計

`type: logos`, `version: 0.1`, `title`, `blocks: [{command: ...}]` の定義JSONを `engine/work_document.py` で読み、Hostの設定APIからConsoleに渡す。ブロック生成と実行を分離し、JSONロードは実行APIを呼ばない。個別業務のコマンドはPythonに固定しない。旧Qiitaサンプル用入力値は `fixtures/qiita_console.json` に移した（従来のサンプル起動の入力値は維持）。

Launchの `LogosConsole` アクションに任意の `launch_logos_document` を指定する。相対指定はLogosの `templates/` を基準に解決し、絶対パスもHostアダプターで扱える。My Work項目は既存の固定システム項目と同様に投影し、ユーザー設定の書き換えは行わない。空Consoleと定義付きConsoleは独立のウィンドウとして扱う。同じ定義のウィンドウが開いている場合は再表示する。

## 検証

- `FRB_Launch`: `pytest -q tests/test_logos_work_document_20261213.py tests/test_logos_git_20261213.py tests/test_logos_launch_20261212.py` — 22 passed（新規7、既存15）。My Workの投影、任意JSONのロード、定義順、ロード時のGit未実行・履歴未書き込み、不正JSON形式、既存Gitの一時リポジトリテストを含む。
- `FRB_Studio`: `python -m unittest container.logos.test_console` — 6 passed。
- `python container/logos/test_ui_smoke.py`、`python container/logos/test_completion_smoke.py`、`python container/logos/test_work_document_ui.py` — 各PASS（Chromium／既存HTTP中継方式）。定義順の表示、未実行状態、個別実行、再実行、件数表示の重複除去、エラー削除、自由入力、定義JSON未変更を検証。新規UIテストはGit runnerをMockに差し替えている。
- Pythonコンパイル、console.js構文検査も実施。

## 今回の対象外・制約

- Forger埋め込み、ConsoleからのJSON保存、実行結果の永続化、任意JSONのファイル一覧ダブルクリックによる自動振り分け、ブロック途中挿入・並べ替え、自動連続実行は未実装。My Workから指定されたJSONを読み込むところまで。
- Windows/Qt実画面、EXE再ビルド、実FRBリポジトリへのCommit/Pushは未検証。既存Gitネイティブ確認経路は変更していない。今回のテストでは実ユーザーのリポジトリへ変更を加えていない。
