# FRB Forger 画像貼り付け実験 Phase 1 / 2026-12-05

## Context / 責務
Ctrl+V または既存の貼り付けメニューで画像を受け取り、PNGを登録済み画像ルート内へ収録する。元のMarkdownは変数式を保持し、Live Previewのみで解決する。画像の廃棄は別責務として保留する。

## 使用方法
- `FRB_Launch/config/forger_image_roots.json` の `image_roots` に物理ルートを定義する。初期値は `images_Root_1: F:/FRB/images`。追加ルートは同じ辞書に追加する。`default_image_root` は辞書のキー。`variables` は任意の共通文字列・数値・真偽値。必要なら Launch の UserConfig に同名の設定ファイルを置いて全体を上書きできる。
- Markdown本文先頭のYAMLプロパティ `image_root` と `image_storage_id` を使う。初回貼り付け時に未設定のものだけ自動追加（ルートは既定変数、storageはGUID）。手動で名前や `%title%` 等を指定してよい。
- 例 `![画像](%image_root%/%image_storage_id%/20261205_...png)`。本文の画像は PNG 収録成功後に挿入し、カーソルを次の行へ移して表示する。JSON保存は従来通り保存ボタン。
- 変数は文書プロパティ優先、共通設定は次順位。再帰展開、循環・未定義の検出を行う。本文の通常行では既存のLive Previewと同様、編集行は原文、他の行は解決値。インラインコード・フェンスは展開しない。右クリック「テンプレート」→文書プロパティ／共通変数。
- ルートやstorageやtitleの変更は参照先の切替であり、既存PNGを移動・削除しない。JSONコピーによる画像領域の共用を許容する。既存フォルダー・PNGへの上書きはしない。画像の物理削除・所有者管理は今回実装しない。

## 設計上の制約
- 変数解決はブラウザ側の共通部品 `variable_resolver.js`。物理I/Oはtoken付きローカルホストAPI `image_storage.mjs` に分離。許可ルート外、階層指定、Windows予約名、収録先シンボリックリンク等は拒否する。画像データは上限20MB程度、4000万画素まで。JSONにBase64は保存しない。
- 今回は通常のMarkdown本文の画像貼り付け・変数表示に限定。表のセルやレイアウト内の子エディター・HTMLコンポーネント内は未対応。既存の通常リンクは維持。Web Storage、公開用展開、条件・ループ、画像一覧／半自動削除は別枠。
- 収録中は別の貼り付け・保存・再読込・終了を抑止する。収録完了前に本文が変わった場合はリンクを挿入しない。収録済みPNGは削除しない方針のため残ることがある。
- タブの閉じるボタンはQtネイティブの余白指定をやめ、右8pxの実スペーサーを持つ専用ボタンに置換。Windows実機の表示・OSクリップボードは未確認。

## 検証
- `node --test tests/option_settings/forger_image_storage.test.mjs` : 2 PASS（再帰変数、循環、PNG収録・読込・重複回避、禁止パス、シンボリックリンク拒否）。
- `components/generic_editor/tests/forger_image_template_20261205_smoke.py` : 実Nodeサーバー・Chromium（合成ClipboardEvent）の新規収録、Undo/Redo、再読込、タイトル名フォルダー、2文書コンテキスト分離、原文モード、メニュー挿入、不正パス拒否。
- 既存複数セッションと右クリックのブラウザ回帰、Launchワークスペース17件、共通制約3種PASS。
- 既存Option Settings全体30件は27 PASS、3件未通過（ベースラインでもDOMモックが不完全な1件、添付AI ZIPにNativeShellがない2件）。
