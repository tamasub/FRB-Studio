# Forger憲法と汎用JSON項目更新（2026-12-20）

## 何をしたか

Logos憲法の実体はほぼForger憲法であるため、Forger憲法として
`FRB_Launch/FRB_Assets/rules_docs/`（他と違うぞアピール）に置いた。

- `rules_docs/forger_constitution.json` — 憲法資産。Logos憲法 v0.2
  25条を移行。旧住所 `FRB_Studio/data/json/00_rules/` は参照用に残し、
  壊していない。承認は未承認から開始（AIは承認を付けない）。
  1〜24条の approval_decision 表記揺れは移行元そのまま。
- `rules_docs/forger_constitution_approval.json` — 承認文書。
  Keyboarder Exで指定してForgerで開く。条文表＋承認トグル
  （boolean_box toggle、文書にはtrue/falseのみ）＋更新履歴表
  （Date/User/Field/Before/After/Note）。
- `rules_docs/README.md` — 置き場所の説明。

## Python共通モジュール化

- 新規 `FRB_Launch/src/assets/json_update.py` — 汎用JSON項目更新の
  共通ルーチン。文書は宣言、実行はここ。
- `approve.py` はその利用側になった。既存の承認動作
  （トグルON承認/OFF取り消し、Result JSON文字列契約、確認ダイアログなし）
  は維持。
- 安全柵は場所制限ではない。FRB_Assets配下に限る制限は外した。
  JSON側が `update_policy` で「この項目は更新してよい」と宣言し、
  宣言に無い項目は更新できない。簡素な形（項目名のリスト）でよい。
- 自動更新履歴: 更新のたび `update_history` に自動記録。
  自動は記録まで（Date/User/Field/Before/After/Note）。
  Noteは任意の備考で、変更理由の義務ではない。意味の判断は人間。
  粒度は項目単位が基本。
- `approval` / `update_policy` / `update_history` はメタ記録として
  内容ハッシュの外。履歴記録やポリシー宣言で既存承認は無効にならない。

## format_def資産への適用

承認済み資産は上書きしていない。次回トグル操作時に共通ルーチンが
`update_policy: ["approval"]` と履歴を初回追加する（履歴Noteに記録）。
内容ハッシュはメタ除外のため承認は壊れない。

## 表示側

- `asset_approval.js`: 表変換は資産の形ごとに一部個別
  （format定義=実例プレビュー、憲法=条文表）。履歴表を追加。
  資産はホストが `assetDefinitions` で渡す（憲法20条）。
- `editor.js`: 文書の `asset_file` が指す資産をホストが取得して渡す。
- `server.mjs`: `/frb-assets/rules_docs/forger_constitution.json` を配信。

## 検証

- 契約テスト9/9 PASS（憲法行・履歴行・メタのハッシュ外を含む）。
- Pythonスモーク: 承認済みformat資産の取り消しでポリシー/履歴初回追加、
  憲法承認で履歴記録、未宣言項目の更新拒否を確認。
- node --check / py_compile / JSON parse PASS。
- Windows実機未確認: 憲法承認文書を開いた姿、条文表・履歴表の見え方、
  トグルON/OFFでの資産書き込みと再読み込み表示。

## 適用

差分ZIPを `F:\FRB_Apps` に上書き→アプリ再起動。削除なし。
boolean toggle直修正38x22と承認済みformat資産はZIPに含めていない。
