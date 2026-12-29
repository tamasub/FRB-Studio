# multi_select カプセル化（2026-12-29）

複数選択リストを入力コントロールとしてカプセル化した。
候補ポップアップの姿・操作は choice_combo（超わがまま検索の
リストボックス）に統一し、multi_select は入力コントロール契約
（mount / getValue / spec / validation port / layout / gear）だけを持つ。

- type: `multi_select` / fence: `multi-select`
- 値: 文字列配列（valueKind `stringArray`）
- 候補: フェンス内 `options` 直書きと `enumRef` 参照の両立。
  両方あって enum が解決できれば enumRef が正本、options は互換
  スナップショット。enum 資産はホストが名前資産
  `studio.enum.registry`（FRB_Assets/enum_definitions/enum_def.json）
  から解決して mount へ渡す。コンポーネントはファイルを読まない。
- まず Markdown エディターで使用可能。Form 側も同じ registry 経由で
  動く（choice_combo を fieldScripts に追加）。既存の choice_combo
  利用先（Smart Search、property_grid）の置き換えは後段。

## 試用方法

文書 JSON のデータ側に文字列配列の項目を用意し、body にフェンスを書く。

options 直書き:

```multi-select
{
  "type": "multi_select",
  "dataPath": "$.data",
  "field": "platforms",
  "caption": "プラットフォーム",
  "options": ["qiita", "hatena", "note", "zenn"],
  "size": "M"
}
```

enumRef 参照（studio.enum.lifecycle_status は enum_def.json のサンプル）:

```multi-select
{
  "type": "multi_select",
  "dataPath": "$.data",
  "field": "statuses",
  "caption": "ライフサイクル状態",
  "enumRef": "studio.enum.lifecycle_status",
  "size": "M"
}
```

旧 enumRef（`studio.lifecycle_status`）も legacy_id で解決する。
クリック / Enter / Space / ↓ で候補リストが開き、チェックして
「複数選択を確定」で値が保存される。保存値は候補の並び順になる。

## 変更ファイル

- 新規: components/multi_select/{multi_select.js,multi_select.css,
  tests/multi_select_contract.test.mjs}
- components/editor_contract/field_registry.js
  （catalog が文字列配列リーフを stringArray として束縛可能に）
- components/generic_editor/markdown_assets.mjs（manifest 登録）
- components/generic_editor/editor.js（enum 資産の読み込みと供給）
- components/markdown_editor/markdown_editor.js
  （enumDefinitions 供給、validateValue へ spec 渡し）
- tools/option_settings/options_core.mjs
  （保存時 stringArray チェック、options 直書き時の所属チェック）
- wwwroot/js/components/common_named_asset_resolver/asset_sources.json
  （studio.enum.registry 登録）
- FRB_Launch/FRB_Assets/name_dictionary/component_types.json
  （multi_select 名前登録）

## 未検証

Windows 実機（WebView2 / IME / クリック）での候補リスト表示と
保存ラウンドトリップは未確認。契約テストは node で実行済み。
