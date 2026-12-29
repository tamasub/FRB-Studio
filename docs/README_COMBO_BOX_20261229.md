# ComboBox カプセル化（2026-12-29）

単一選択の入力コントロール `combobox` を、choice_combo（multiple:false）を
包んで editor_contract registry に登録した。まず Markdown エディターで使用可能。
候補ポップアップの姿・操作は choice_combo 統一のまま。

## CDと名称（既定）

候補は **CDと名称のセット** が既定。名称が選択肢に出て、CDがJSONに保存される。

```combo-box
{
  "type": "combobox",
  "dataPath": "$.data",
  "field": "status",
  "caption": "状態",
  "options": [
    { "cd": "draft", "name": "ドラフト" },
    { "cd": "active", "name": "有効" }
  ],
  "size": "M"
}
```

- 閉じた状態では名称を表示し、保存値はCD文字列（`data.status: "draft"`）。
- 候補リストでは名称が左、CDが右の補助表示（description があればそちら）。
- 未選択は空文字。Delete / Backspace で未選択に戻せる。必須判定は項目定義側。

## パラメタで選べる

保存キー・表示キーはパラメタで変更できる（プロパティ画面にも行あり）。

| パラメタ | 既定 | 意味 |
|---|---|---|
| `valueField` | `cd` | JSONに保存されるキー |
| `labelField` | `name` | 選択肢に表示されるキー |

```combo-box
{
  "type": "combobox",
  "dataPath": "$.data",
  "field": "kind",
  "caption": "種別",
  "valueField": "code",
  "labelField": "title",
  "options": [{ "code": "A", "title": "甲" }]
}
```

旧形もフォールバックで読める：文字列（CD＝名称）、`{value,label}`、`{id,name}`。

## enumRef参照

フェンス内直書きと参照の両立。両方あって enum が解決できれば enumRef が正本、
options は互換スナップショット。enum資産の items はもともと cd/name 形なので
変換なしでそのまま候補になる。deprecated 項目は候補から除外。

```combo-box
{
  "type": "combobox",
  "dataPath": "$.data",
  "field": "status",
  "caption": "ライフサイクル状態",
  "enumRef": "studio.enum.lifecycle_status",
  "size": "M"
}
```

enum資産はホストが mount へ渡す（enumDefinitions）。コンポーネントは
ファイルを読まない（憲法20条）。

## 契約

- type `combobox` / fence `combo-box` / valueKind `string` / emptyValue `''`
- Caption直接編集ポート込み（未指定時は空から開始、空確定で caption キー削除）
- 単一行 Enter / Space / ↓ で候補を開く。開いている間のキーは choice_combo 所有
- 保存時チェック（options_core）：CD（valueField）で所属判定、名称は値にならない。
  enumRef 時はスナップショットで裁かない
- validateConfig：options か enumRef 必須、CD必須、CD重複はエラー
- Form側も同じ registry 経由で動く（editor.js は enumDefinitions を渡し済み）。
  editor.js 旧分岐の `select` 型は残置（過去JSONは無視の方針、移行は別判断）
- name_dictionary/component_types.json の combobox を現状に更新

## ファイル

- `FRB_Studio/components/combo_box/{combo_box.js,combo_box.css,tests/combo_box_contract.test.mjs}`（新規）
- `FRB_Studio/components/generic_editor/markdown_assets.mjs`（manifest登録）
- `FRB_Studio/tools/option_settings/options_core.mjs`（CD所属判定）
- `FRB_Launch/FRB_Assets/name_dictionary/component_types.json`（combobox現状更新）

## 未検証

Windows実機（WebView2/IME/クリック）での候補リスト表示と保存ラウンドトリップ。
