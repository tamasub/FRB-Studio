# Logos Console — 実行JSON / CV構造プレビュー (2026-12-15)

## 目的
Logos文法から実際に生成される LogosData を実行前に観測し、CVとDefの設計を人間が確認できるようにする。

## 操作
- 入力欄および既存のコマンドブロックに「実行JSON」「CV構造」を追加。実行・再実行ボタンは右端。
- 実行JSONはコンパイル結果そのものを整形表示し、共通の FRBMarkdownCore.copyText でコピーできる。
- CV構造は同じJSONをInput/Condition/Value/Output（未実行）として表示。入れ子の引数も展開表示。
- プレビューは入力を保持し、実行履歴を登録しない。既存の実行処理・確認処理は変更しない。実行時は当該プレビューを閉じる。
- `api/compile` は既存 `Expressions.compile()` を使用。`execute_data()` やGit実行、ファイル一覧取得を呼ばない。Qiita旧経路は既存 `parse()` の旧定義を表示し、CV未移行と明示。旧Git文法はプレビュー対象外（従来の実行は維持）。
- CV Runtime / Def / 実行JSONの形式の変更なし。

## 適用
基準: FRB_Apps_AI_components_20261215_194242_572824.zip。
基準ZIPと同じ親フォルダーに差分ZIPを上書き展開し、Launch / Logos Consoleを再起動する。削除対象なし。Launch側のファイル変更なし。
incident_file / phase 指定および対象インシデントデータが添付にないため、既存インシデントは変更せず本書に記録。

## 確認
Linux / Python / Chromium環境。実Gitテストは一時リポジトリを使用、実ネットワークへのpushなし。
- Logos Console unit: 6件 PASS
- Playwright browser smoke: 2スクリプト PASS（JSONの内容、入れ子のCV、コピー、未実行、履歴不変、右端の実行、旧文法、エラー、既存一覧、検索、集計、実行・再実行）
- Launch Logos関連pytest: 22件 PASS
- JavaScript構文確認 PASS
- Windows / Qt WebEngine実機での表示確認は未実施。
