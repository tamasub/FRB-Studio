# MultiSelect 既定を {cd,name} に統一 (2026-12-29)

tamasub決定: multi_selectの既定をcomboboxと同じCDと名称セットに揃える。

## 変更

- `components/multi_select/multi_select.js`
  - 候補の既定形は `{cd:'qiita', name:'Qiita'}`。名称が候補リストと閉じた状態に出て、CDの配列がJSONに保存される。
  - `valueField`（既定 `cd`、保存キー）/ `labelField`（既定 `name`、表示キー）パラメタ追加。プロパティ画面にも「保存キー (CD)」「表示キー (名称)」行。
  - 正規化の優先順位をcomboboxと同一化: 保存値は `o[valueField] ?? o.value ?? o.cd ?? o.id`、表示名は `o[labelField] ?? o.label ?? o.name`。旧形（文字列、`{value,label}`、`{id,name}`）はフォールバックで読める。
  - 候補行の右列（detail）は description、無ければ名称と違うときCDを表示（comboboxと対）。
  - `defaults.options` を `[{cd:'1',name:'選択肢1'},{cd:'2',name:'選択肢2'}]` に変更。
  - `validateConfig`: CD必須、CD重複エラー、valueField/labelFieldのキー名検査を追加。
- `tools/option_settings/options_core.mjs`
  - stringArray（multi_select）の保存時所属判定が `valueField`（既定 `cd`）に追従。名称は値にならない。enumRef時はスナップショットで裁かない（従来通り）。
- `FRB_Launch/FRB_Assets/name_dictionary/component_types.json`
  - multi_selectのmeaning/responsibility/noteをCD/名称既定に更新。

## 触っていないもの

- `choice_combo` には一切触れていない。正規化はmulti_select内で閉じ、choice_comboへ渡る形は従来通り `{label,value,detail}`。超わがまま検索（Smart Search）はchoice_comboを直接使うため影響なし。検索側は名称をクエリに挿入し、保存側はCD、という分離も不変。
- enumRef参照・legacy_id解決・deprecated除外・Caption直接編集ポートは従来通り。

## 影響

- 文字列options、`{value,label}`、`{cd,name}`、enumRefはいずれも保存値・表示とも不変。
- 変わるのは value と cd（または label と name）を両方持ち値が食い違うoptionsだけ。優先が value→cd に反転する。

## 試用

```multi-select
{
  "type": "multi_select",
  "dataPath": "$.data",
  "field": "platforms",
  "caption": "プラットフォーム",
  "options": [
    { "cd": "qiita", "name": "Qiita" },
    { "cd": "zenn", "name": "Zenn" }
  ],
  "size": "M"
}
```

名称を選んでOKすると、JSONには `["qiita","zenn"]` のようにCD配列が保存される。

## 検証

- 契約テスト23/23 pass（既存16＋CD/名称既定・パラメタ・defaults・validateConfig CD必須/重複・validateValue CD判定・options_core CD判定を実import・mount名称表示）。
- `node --check` 通過、component_types.json妥当性確認済み。
- 未検証: Windows実機（WebView2/IME/クリック）での候補リスト表示と保存ラウンドトリップ。

適用はZIPを `F:\FRB_Apps` に上書き展開してアプリ再起動。
