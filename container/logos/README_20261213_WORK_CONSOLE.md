# FRB Logos Console — 業務Console・Git一括コミット（2026-12-13）

## 適用と起動

1. Launchを完全終了する。20261213_074939_081456版に対する差分ZIPを `F:\FRB_Apps` 直下に上書き展開する。
2. 開発版の既存起動BATからLaunchを起動（EXE版は再ビルドが必要）。My Workの末尾に `FRB Logos Console` が現れる。トレイ → FRB Logos Console → 業務Consoleからも起動できる。
3. 業務Consoleの入力欄は空で開く。既存のサンプル／Qiita実データ専用ウィンドウは従来どおり読み取り専用。業務ConsoleのQiita読み取りは初回のQiita命令時に既存認証を解決するので、GitだけならQiita認証不要。
4. まず以下の2つの読み取り命令を実行し、対象とコメントを確認する。

```plaintext
Git.Status(全FRBリポジトリ)
ダウンロード.files(拡張子:Zip).最新.名前
```

続いて、必要な場合のみ下記を実行する。

```plaintext
Git.Commit(全FRBリポジトリ).コメント(ダウンロード.files(拡張子:Zip).最新.名前)
```

明示的な対象集合でも同じ意味になる。

```plaintext
Git.Commit(FRB,FRB_Launch,FRB_Studio).コメント(ダウンロード.files(拡張子:Zip).最新.名前)
```

## 仕様／責務

- `files(拡張子:Zip)` は大文字小文字を区別せず、直下のファイルのみを取得。`最新` は更新日時（mtime、LaunchのDownloads順と同じ考え方）。同時刻は名前の昇順で決定。`名前` は拡張子込みのファイル名。コメントは確認前に一度だけ解決する。最新ZIPがなければコミットしない。
- リポジトリ別名・集合は `context/work.json`。パスや未追跡ファイルの扱いは既存Launchの有効な `git_commit_options.json`（UserConfig優先）を参照する。3件のIDは `frb`, `launch`, `studio`。存在しないIDや無効なリポジトリがあれば承認前に中断。ZIPはコメントの元であり、解凍・Pushはしない。
- 全候補の確認は1回。既存 `git_confirmation_sections`、`ask_remote_confirmation` を利用。キャンセル時にはステージもコミットもしない。全件変更なしなら確認を出さず正常スキップする。
- 既存 `processing_display` で事前確認とコミット処理中のメッセージを表示。実行後は既存 `ScriptCompletionController.notify` の完了バルーンとログを一括処理につき1件だけ出す。結果一覧は既存わがままリストセットを利用。ブラウザから確認済みフラグを受け取らず、ネイティブ確認の結果だけで更新を許可する。
- コミットは既存 `git_commit_preview` / `commit_tracked_changes` に委譲する。承認後、全対象の設定と変更候補を再取得し、コミット直前にも変更候補を照合する。内容のハッシュ固定や複数リポジトリの原子的トランザクションではない。外部から並行編集・Git操作を行わないこと。途中で失敗した場合は後続を中止し、成功済みコミットは維持する。失敗したGit処理のステージ状態も自動ロールバックしない（既存処理と同様）。結果欄で成功・スキップ・失敗・未実行を区別する。
- My Workの起動項目は既存ユーザー所有DataJSONを上書きしないため、固定のシステム項目を実行時に投影する方式。現在はStudioによる通常の編集・削除・順序保存の対象外。My Workの `page_id=work` が有効な場合に出現する。

## ディレクトリ整理

```text
FRB_Studio/container/logos/
  definitions/qiita.json      # 既存Qiita能力定義
  definitions/console.json    # 一覧表示定義
  definitions/work.json       # Git・ファイル式の能力／接続定義
  context/work.json           # 利用環境のフォルダー・別名・集合
  engine/runtime.py           # 従来のRuntime
  engine/work_expression.py   # 新しい式の構造解決（既存Qiitaとは暫定併存）
  executors/                  # 実行能力（ファイル、Qiita、一覧等）
  fixtures/articles.json      # サンプル記事（実データとは別）
  console_ui/                 # 既存の画面資材
  host.py / run_console.py    # 起動・接続の入口
```

旧直下JSONは移動先を示す `moved_to` のみのファイルへ置換。旧Pythonモジュールは既存相対importを維持する薄い互換入口。ZIPの上書き展開で古い実体が残って二重管理にならないようにした。新しい正本を編集すること。業務文書の保存先は固定しない方針だが、作業JSONの新規・開く・保存・復元および途中挿入は今回の3要求の対象外（未実装）。

## 検証と制約

- Linux一時Gitリポジトリによる新規7テスト：対象別名、ファイル選択、同一コメント、3件一括確認、キャンセル、全件変更なし、部分失敗、候補変更、HTTP境界、My Work投影を検証。実際のFRBリポジトリにはアクセスしていない。
- 新規を含む関連pytest: 45 PASS / 3 SKIP / 3 DESELECTED。除外した3件は改修前ZIPで同一失敗を再現（既存メニューの区切り行にaction_idなし、ユーザー用config/frb_launch_data.json未収録、旧静的文字列期待値）。Qt依存のtest_ordering.pyは収集不能（PySide6なし）。
- 既存Logos unittest 6 PASS、Launch HTTP契約3 PASS、既存Chromium UI smoke PASS（Python HTTP中継）。
- Windows実機、Qtネイティブの確認・処理中・完了ダイアログの描画、配布EXEの再ビルド、実際のMy Work表示、実Qiita APIは未検証。確認1回はコールバック単位で検証済みであり、実機画面を操作した結果ではない。新しい式は今回の能力の範囲で動作し、汎用言語や既存Qiita文法の全面統合ではない。
