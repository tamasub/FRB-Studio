# boolean_onoff 選択肢セット（2026-12-29）

有効/無効のセットに名前を付け、選択肢セット資産として管理する。
単一コンボボックスが名前（enumRef）で参照して呼び出す形。

## やったこと

- `FRB_Launch/FRB_Assets/enum_definitions/enum_def.json` に
  `studio.enum.boolean_onoff`（legacy_id: `boolean_onoff`）を登録。
  items は CD `true` / 名称 `有効`、CD `false` / 名称 `無効`。
  承認は未承認（AIは承認を付けない）。
- BooleanBox に `combobox` 見せ方を追加。候補は ComboBox の
  `enumRef: 'studio.enum.boolean_onoff'` で引く。ホストが enum 資産を
  渡せなかった場合だけ、同じ内容の options スナップショットで表示する。
- `control` 未指定の boolean field は combobox 見せ方が既定になり、
  editor.js 旧分岐の有効/無効 select を置き換える。
  例: オプション設定の「Launch内部ブラウザを利用する」
  「ログイン状態を記憶する」。
- 名前辞書 `component_types.json` の boolean_onoff / boolean_tristate /
  combobox の note を現状に更新。

## 値の約束（既存画面を壊さない範囲）

- JSON に保存される値は今まで通り真偽値 `true` / `false`。
  CD 文字列 `'true'` / `'false'` は BooleanBox の境界で変換され、
  JSON には出ない。checkValue ポートも真偽値だけを判定する。
- 未指定状態は無い（boolean_onoff）。Delete で空にしても復元され、
  空の CD は保存されない。未指定と true/false の区別は
  boolean_tristate 側の未実装課題のまま。
- 旧 select の値の寄せ方を維持: `'true'`/`'false'` 文字列は解釈し、
  control 未指定で値が無い場合は有効（true）として表示・保存する。
  明示 `control:'combobox'` で値が無い場合は項目定義の
  default_value、無ければ false。
- `true_label` / `false_label` は combobox 見せ方では使わない
  （名称は選択肢セット側の有効/無効が正本）。旧 select も同じだった。
- 未知の control 名は BooleanBox が受けず、editor.js 旧分岐に残る。
  boolean strategy が読み込まれていない画面でも旧 select が残る。
  ComboBox が読み込まれていないホストでは、BooleanBox 内で
  旧 select と同じ姿にフォールバックする。

## 試用

- 既存の boolean field（control 未指定）を開く。候補リストは
  choice_combo 統一スタイルで、有効/無効が出る。
- Markdown では boolean-box フェンスに `"control": "combobox"`。
- combobox フェンスから直接引く場合（値は CD 文字列になる）:

```combo-box
{
  "type": "combobox",
  "dataPath": "$.data",
  "field": "enabled",
  "caption": "有効化",
  "enumRef": "studio.enum.boolean_onoff",
  "size": "S"
}
```

## 検証

- 契約テスト 34/34 pass（boolean_box + combo_box、PC現行の依存を
  取得した最小ツリーで実行）。
- 未検証: Windows 実機（WebView2 / IME / クリック）での候補表示と
  保存ラウンドトリップ、オプション設定画面での見た目。
