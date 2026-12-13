# CV・Logos記述文法・Launch JSON起動（2026-12-13）

基準: `FRB_Apps_AI_components_20261213_164207_058367.zip`。

## 適用

1. Launchを完全終了する。
2. 差分ZIPを `F:\FRB_Apps` 直下へ上書き展開する（`FRB_Launch` と `FRB_Studio` が兄弟ディレクトリの場合）。
3. `FRB_Launch/src/logos_menu.py` は削除対象。旧内容は差分ZIPの `_archive/20261213/FRB_Launch/src/logos_menu.py` に退避した。通常の上書き展開では削除されないため、旧パスを手動削除する。
4. 開発版を再起動する。EXE運用は既存手順で再ビルドする。
5. My Work に以下2件を通常のファイル登録（Open）として追加する。ユーザーのLaunch DataJSONは変更していない。

| 表示名 | JSONへのOpen |
|---|---|
| FRB Logos Console | `F:\FRB_Apps\FRB_Studio\container\logos\templates\console.json` |
| FRB Git管理 | `F:\FRB_Apps\FRB_Studio\container\logos\templates\git_work.json` |

Launchのファイル一覧・索引・登録済みOpenから `type: logos` を識別し、Logosに絶対パスを渡す。ForgerのViewDef判定、通常のJSONと既存外部エディタ起動を維持。Logos文書の内容は既存load_documentで検証し、ロード時に実行しない。My Workの固定virtual投影、並べ替え除外、固定項目専用の解決を除去した。既存のトレイメニュー（サンプル・Qiita・業務Console）は別責務として残した。

## 新しい記述

```text
全FRBリポジトリ.Git.Status
ダウンロード.files.最新ZIPファイル名.RETURN
全FRBリポジトリ.Git.Commit(ダウンロード.files.最新ZIPファイル名.RETURN)
全FRBリポジトリ.Git.Push
```

`definitions/work.json` の登録Defから候補と能力ツリーを生成する。Conditionの初期値はWhereDef TRUE。文法からConditionが指定された場合だけ上書きする。人間はTRUEを選択しない。Git.Commitの外側CVのValueはActionDef Git.Commit。内部のCVはSearchDef 最新ZIPファイル名とExpressionDef RETURN。RETURNは入力を変えない。Gitの確認・実行は既存のネイティブ確認経路を維持する。

`Expressions.compile()` が実行用LogosDataを生成し、`execute_data()` が入力契約を確認してCVへ渡す。`CVRuntime.CV()` はCondition実行→Value実行のみ。Def参照は登録済みIDと型が一致する必要がある。ActionDefのCondition参照契約はCV実行前に照合し、実際の入力値はAction実体処理前に検証する。

## 既存資産の活用・今回の設計判断

- `studio_services.mjs` はNodeの薄い接続アダプター。既存 `FieldContractResolver` / `DefinitionValueValidator` と `validation_type_registry_v0_1.json` をそのまま使用。リポジトリID、コメント、フォルダー文字列の検証に既存のactive Typeを使用する。未登録・未解決・拒否の場合は失敗。Nodeがない場合も実行しない。Launchからは既存のresolve_nodeを使用する。
- ZIP拡張子の条件評価は既存 `StudioSmartSearch`、列挙・最新更新日時・同時刻の名前順・ファイル名抽出は既存work_operationsを再利用。最新ZIPがない場合はGitを呼ばない。
- Collectionの非空・重複、Condition参照、Git実体や確認は現行Catalogのスカラー型では表現できないため、構造契約・既存Gitの確認処理でチェックする。新Validation Typeの登録・人間承認はしていない。
- 旧履歴の文法は手入力・履歴実行の互換性のため残した。新候補には旧文法を出さない。旧Git実行も実体処理前に共通Validationを通すが、旧パーサーとQiitaの既存実行経路の完全CV移行は今回未実施。
- SearchDefの対応は今回の観測済み範囲（拡張子の等価条件、更新日時降順・1件、名前抽出）まで。任意検索・集計や永続LogosData編集は未実装。既存文書JSONのcommandを読み、実行時にLogosDataを生成する。Def管理UI・Catalogの集合/参照契約化も今後の課題。

## 確認結果

- Linux上で対象pytest 53 passed（Logos、Git一時リポジトリ、Launch起動、Forger判定、第三列登録ルート、索引）。
- Chromium: test_completion_smoke.py、test_work_document_ui.py PASS。候補だけで新Commit文法を構成、候補選択・JSONロードで未実行、文書順・再実行・削除・旧文法互換。
- Python compileall、変更JS/Node構文確認 PASS。
- 別途 `test_direct_registered_file_routing.py` の既存Stubに `open_bookmark_web_view` が欠ける失敗を検出。添付原本app.pyでも同じ失敗を再現。今回の修正対象外として残した。
- Windowsの実画面・EXE再ビルド・実FRBリポジトリへの操作は未確認。実ユーザーのファイル/リポジトリには変更を加えていない。
- incident_file/phaseの指定と該当台帳は添付内になかったため、インシデントを捏造せずこのREADMEを作業記録とする。人間承認の更新なし。
