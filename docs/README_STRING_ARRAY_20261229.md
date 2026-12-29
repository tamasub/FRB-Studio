# StringArray 部品化（2026-12-29）

文字列配列を「1行に1つ」で編集する入力コントロールを、editor.js 旧分岐の素 textarea から独立部品へ切り出した。

## 部品

- 場所: `FRB_Studio/components/string_array/`（js / css / 契約テスト）
- 登録: type `stringArray` / fence `string-array` / valueKind `stringArray`、値は文字列配列（空は `[]`）
- 変換は部品内に閉じる:
  - 表示: `value.join('\n')`
  - 保存: `text.split(/\r?\n/).map(trim).filter(空行除去)`
  - これは旧 editor.js 分岐（textarea 表示）＋ `gather()`（文字列→配列変換）が分け合っていた変換と同一。重複行は旧来通り保持する。
- 編集中の textarea 原文は壊さない（空行・前後空白は入力中そのまま。正規化は読み取った値だけ）。
- `getValue()` は型付き配列を返す。ホストは変換しない。
- Caption 直接編集ポート込み（未指定時は空から開始、空確定で caption キー削除はホスト側の既存契約）。
- Enter は改行（複数行リストなので、単一行コントロールの「Enter は確定のみ」とは逆）。キーは部品内で止め、配置管理の改行・境界操作へ漏らさない。
- `rows`（1〜50、既定は値の件数から 3〜10）/ `placeholder`（既定「1行に1つ」）を spec で指定可。
- textarea（必ずマークダウンエディターになる、2026-12-28 決定）とは別物。プレーンな複数行リストはこちら。

## 差し替え先

- **Launch オプション設定（ファイル検索）**: `index_folders` / `extensions` / `exclude_name_contains` / `exclude_directories` / `exclude_directory_globs` の type `stringArray` 項目は、registry 経由でこの部品に差し替わる。ViewDef 側の変更は不要。
- **Markdown**: `string-array` フェンスで名前呼び出し可能。

```string-array
{
  "type": "stringArray",
  "dataPath": "$.data",
  "field": "extensions",
  "caption": "対象拡張子",
  "size": "M"
}
```

データ側は文字列配列項目（例 `data.extensions: [".md", ".txt"]`）を用意する。

## 触った既存ファイル

- `components/generic_editor/markdown_assets.mjs`: fieldStrategyScripts / fieldComponentStyles に string_array を追加（Form・Markdown 両ホストへ供給）。
- `components/generic_editor/editor.js`: `gather()` の stringArray 変換を型付き対応（配列ならそのまま、文字列なら旧変換）。旧分岐 textarea 自体は、部品スクリプト読み込み失敗時のフォールバックとして残置。
- `FRB_Assets/name_dictionary/component_types.json`: `string_array` 名前登録。

options_core 側は type `stringArray` の文字列配列判定が既にあるため変更なし。

## 検証

- 契約テスト 9/9（登録、フェンス往復、変換の旧意味論、validateConfig/validateValue、catalog 束縛、manifest、mount＋Caption ポート、オプション設定 Form 形、checkValue REJECT）。
- 未検証: Windows 実機（WebView2 / IME / クリック）でのオプション設定画面表示と保存ラウンドトリップ、Markdown フェンスでの表示・保存。
