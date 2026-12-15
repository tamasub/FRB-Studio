# Logos SQL Context / 2026-12-15

## 設計仮説（今回の実装範囲）

- 記述者は Input / Condition / Value の区別や境界を意識しない。構成要素数でCV境界を決めない。
- ContextDef は目的の世界を選択する。今回の Type は FileSystem / Git / SQL。既存 FileSystem / Git の解釈経路は互換性のため温存し、Typeを付与した。
- SQL Context Type の目的 `テーブル更新` は、定義中の steps と登録Def参照から LogosData を組み立てる。同じSQL Context Typeの別DBに再利用する前提。個別DB名・カラム名をコードに埋め込まない。
- SQL Contextのテーブルと項目候補はDBのスキーマから取得。今回の変換は通常テーブルの非主キー・非生成TEXT列に限定。別名は ContextDef の column_aliases で定義する。
- SQL.Update（Input action）→ SQL.Transform（Condition）→ SQL.Execute（Value）。共通CV Runtimeの実行式は変更しない。SQL.Transform の配置は、明示された condition_ref と result/input_kind の一致で認める。
- SQL Context Typeの文法の種類は今回はテーブル更新のみ。Type間優先順位・厳密な従属関係チェック、SELECT/INSERT/DELETE等の追加、既存Contextの全面移行は今回実施しない。

## 適用

1. 差分ZIPを FRB_Launch / FRB_Studio の共通親ディレクトリに上書き展開。削除対象なし。前回の実行JSON/CV構造プレビュー差分を適用済みの状態が前提。
2. `FRB_Studio/container/logos/context/work.json` の `context_defs` 中、`FRB記事DB` の `database` を確認。暫定値は USERPROFILE/Downloads/frb_articles_categorized.db。別の場所なら `{"base":"absolute","path":"F:/.../frb_articles_categorized.db"}` 等に変更。実データではなくバックアップコピーで初回確認を推奨。
3. Launchを完全終了して再起動。業務Logos Consoleで入力する。DBのスキーマ候補はConsole起動時に取得するため、スキーマ変更後はConsoleを開き直す。

```text
FRB記事DB.テーブル更新.articles.カテゴリー.変換('bef','aft')
```

`bef`/`aft` は例。実行JSON / CV構造は未実行の定義を表示。実行時、対象件数が0でなければネイティブ確認を表示する。明示的な承認時のみ、パラメーター化したUPDATEをトランザクションで実行。取消は更新なし。引用符は SQL式の文字列規約として `''` でエスケープ。任意SQL入力は不可。

## 検証

- SQL専用テスト15件（候補、コンパイル、更新、取消、不正入力、SQL文字列エスケープ、DB不在、HTTP、ブラウザーUI）と既存Launch/Logosテスト22件：37 PASS。
- 既存ブラウザースモーク3本：PASS。
- 添付DBコピー（249件）で `rod_experiments` の82件をテスト用カテゴリーに変更し、総記事件数不変・添付元SHA256不変を確認。実DBは変更していない。
- Windows実機およびQtネイティブ確認ダイアログは未確認。ブラウザー試験の確認コールバックはMock。
- 依頼に incident_file / phase の指定がなく、基準ZIPにも対象インシデント実体がないため、インシデント更新は未実施。本ファイルに設計・検証・適用を記録。
