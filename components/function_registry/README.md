# Function Registry v0.1 — 2026-12-05

目的：能力の仕様と実装を一元管理し、数式実行と将来の超わがままサーチ／入力支援で同じ能力情報を利用する。Forger、DOM、ファイルアクセスに依存しない。

## 配置と責務

- `supported_functions.js`: 製品標準関数の仕様と実装の唯一の正本。現在は `max` のみ。
- `function_registry.js`: 共通登録契約、ID解決、引数個数・型の検証、能力情報の公開。
- `expression_evaluator.js`: 数式の解析、項目ID解決、Registryへの実行委譲。

登録順は Registry → supported functions → evaluator。`FRBFunctionRegistry.standard.catalog()` は実行処理を除くJSON化可能な能力情報を返す。JSONの手動二重管理は行わない。例: `JSON.stringify(FRBFunctionRegistry.standard.catalog(), null, 2)`。

新しい関数は同じ `registerFunction({id, caption, description, keywords, supportedTypes, arguments, minArgs, maxArgs, nullPolicy, execute})` 契約で登録する。`execute(values, {type})` は値配列と宣言型を受け取る。登録元は限定しない。同じIDの再登録は現時点ではエラー。将来の `studio_overlays` からの読み込み、同名関数のオーバーライド、入力支援UIは未実装。Overlayは信頼済みの組織管理コードとして別途設計する。

## 数式の利用

Treasure Boxのデータソースの `columns` に次の定義を追加できる。

```json
{
  "view_def_id": "explorer_column",
  "field": "published_at",
  "caption": "投稿日",
  "width": 150,
  "type": "datetime",
  "value": "=max([created_at],[updated_at])"
}
```

`value` が省略・空文字・nullの場合は従来の元データ列。非空の値は数式として解釈する。現時点では `=関数([項目ID],[項目ID],...)` のみ。項目参照は変更可能なCaptionではなく安定したfield IDを使う。計算列IDは元データのキーと重複させない。計算列から他の計算列への参照、入れ子の式、リテラル引数、演算子は今回対象外。任意JS実行は行わない。

`max` は2個以上の項目参照に対応。`number` は有限の数値、`datetime` はタイムゾーン付きISO日時（実際の時刻で比較）を対象とする。null/undefined/空文字は無視し、全欠損ならnull（画面では空欄）。不正な非欠損値、未登録関数、非対応型・引数個数はエラー。表示・検索・ソート・出力テンプレートで評価結果を利用可能。元のAPIデータには変更を書き込まない。

## 既存の個人用宝箱に反映する方法

配布用 `FRB_Launch/defaults/frb_treasure_box.json` は更新済み。UserDataが優先されるため、上書きZIPを展開しただけでは個人用宝箱の列は変わらない。個人ファイルは自動変更しない。

1. `%LOCALAPPDATA%/FRBLaunch/UserData/frb_treasure_box.json` をバックアップ。
2. 既存Qiitaデータソースの `columns` に上の計算列を追加。
3. 最新作成・更新順を初期表示にするには `sort` を `{"field":"published_at","direction":"desc"}` に変更する。元の作成日順のままでも計算列は表示できる。
4. Forgerで計算式を編集したい場合は、`view_defs.explorer_column` のフォームに新defaultsと同じ `value`（text）項目を追加し、すべての既存の列オブジェクトに `value: ""` を補う（数式列の値は保持）。`view_defs.data_source` の `columns` の一覧列と `new_item` にも新defaultsと同じ `value` を追加する。既存の独自ViewDefは保持する。

個人用宝箱がQiitaだけで独自設定がなければ、バックアップ後に新defaultsをUserDataへコピーし、自分のQiitaユーザーIDを再設定する方法でもよい。

## 検証

```sh
node --test FRB_Studio/components/function_registry/tests/function_registry.test.mjs FRB_Studio/tests/option_settings/treasure_box_explorer.test.mjs FRB_Studio/tests/option_settings/object_array.test.mjs FRB_Studio/tests/option_settings/object_viewdef_id.test.mjs
```

`forger_treasure_explorer_smoke.py` は実NodeホストとChromiumで確認する。Qiita HTTPはモック。外側ダイアログのスクロールを抑え、グリッドのみスクロール、フッターとページ切替を維持する。Windows/WebView2実機は未検証。
