# Forger憲法の文章と保存時更新履歴の共通化（2026-12-20）

## 意識合わせの反映

Forger憲法は承認表ではない。Markdownエディターでだらだらスクロールして
読む文章として作り直した。内容は今の憲法25条そのまま。

## 何をしたか

- 新規 `FRB_Launch/FRB_Assets/rules_docs/forger_constitution_doc.json`
  — Forger憲法の文章。view_def＋body の単一Markdown文書。
  Keyboarder Exで指定してForgerで開く。前文＋第1〜25条を条文そのまま
  （資産 `forger_constitution.json` から生成し、改変なしをテストで確認）。
  文書プロパティに `update_history: true` を宣言済み。
- 役割整理（詳細は rules_docs/README.md）: 憲法文章＝読む場所、
  憲法資産 `forger_constitution.json`＝構造化正本・承認記録、
  承認文書 `forger_constitution_approval.json`＝承認操作専用として残す。
  重なっていた「読む」部分だけを分けた。どちらも消していないし、
  このZIPでは上書きもしていない（承認履歴・承認状態を壊さないため）。
  AIは承認を付けない。

## 保存時更新履歴の共通化（第1弾）

Forger文書側に「更新履歴つけてね」申請があれば、みんな同じ方式で
保存時に履歴を追加する。

- 申請は文書プロパティ（front matter）: `update_history: true`。
  Property Gridにもチェックボックスとして出るので、そこで付け外しできる。
  宣言が無ければ今まで通りの保存（履歴なし、バイト列も同じ扱い）。
- 履歴は本文末尾のMarkdown表（`<!-- frb:update-history -->` 目印つき）。
  列は Date/User/Field/Before/After/Note。変更された項目ごとに1行。
  本文の変更は「行数 / 最初に変わった行」で要約する。
  履歴表自体の変更は記録対象外なので、履歴が履歴を記録しない。
  変更なし保存は今まで通り no-op。
- Noteは任意。文書プロパティ `update_note` に書いてあればその保存の
  行に入る。変更理由の義務ではない。自動は記録まで、意味の判断は人間。
- Userは文書プロパティ `author`、無ければOSユーザー名。
- 実行は保存ホストの共通モジュール
  `FRB_Studio/components/generic_editor/update_history.mjs`（新規）。
  `document_core.mjs` の saveDocument が、形式・確認トークン処理の前に
  呼ぶので、確認した内容と書かれる内容がずれない。
- Python共通モジュール `FRB_Launch/src/assets/json_update.py` は
  記録の形・要約・表形式を共有する側として拡張した
  （history_entry / history_declared / append_history_rows 等）。
  保存の実行そのものは、原子書き込みとリビジョン束縛を持つ保存ホスト側に
  置いた。JS/Python両実装が同一の表を出すことを契約テストで固定した。

## 確認トーストの修正

- 「確認 実行確認待ち…」は出さない。editor.js の
  `status('実行確認待ち…')` を削除した。
- 原因は message_toast の classify が「確認」を warn と判定し、
  トースト化していたこと。進捗メッセージ（…中…／…待ち…）は
  info として扱い、トーストにしない。
- 保存ボタンに被って押せない問題: トーストの積み場所を
  bottom:18px → 76px（文書フッターの上。editor.css から実測:
  container下余白16＋main下余白13＋フッター約37）へ上げ、
  流れる通知は pointer-events:none でクリックを奪わないようにした。
  判断を要する sticky 通知だけがクリックで閉じられる（×もその時だけ表示）。

## 検証

- 契約テスト: update_history 10件、message_toast 7件、
  asset_approval 既存9件（回帰）すべてPASS。
  Python側 test_json_update_history 5件PASS（pytest無し環境のため
  手動ランナーで実行。テスト自体は pytest 形式）。
- JS/Python の履歴表出力がバイト一致することを確認。
- node --check（editor.js / document_core.mjs / update_history.mjs /
  message_toast.js）、py_compile（json_update.py 等）PASS。
- 憲法文書の front matter が既存 document_properties パーサで
  読めること（update_history: boolean true）を確認。
- Windows実機未確認: 憲法文章を開いた姿とスクロール感、保存時の
  履歴行追加の実機動作、Property Gridのチェックボックス表示、
  トースト位置と保存ボタンの押しやすさ。

## 適用

差分ZIPを `F:\FRB_Apps` に上書き→アプリ再起動。削除なし。
憲法資産・承認文書・boolean toggle直修正38x22・承認済み資産は
ZIPに含めていない（上書きしない）。
