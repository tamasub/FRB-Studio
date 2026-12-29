# enumRef設定後にデフォルト選択肢を消さなくて済む修正（2026-12-29）

## 症状

combo-boxを挿入して `enumRef: studio.enum.boolean_onoff` を設定すると、
表示は「無効」なのに `許可されていない選択値です: false` が出た。

## 原因

- combo-box挿入時、defaultsの `options: [{cd:'1',name:'選択肢1'},{cd:'2',name:'選択肢2'}]`
  がspecに書かれる。後からenumRefを設定してもoptionsは残る。
- 表示（mount）はホスト供給のenumDefinitionsで解決するので「無効」と出る。
- 一方、registry経由の `validateValue(value, spec)` はenumDefinitionsを
  受け取らないため、enumRefが解決できず、残ったデフォルトoptionsで
  所属判定して `'false'` を弾いていた。
- options_core側は既に「enumRef時はスナップショットで裁かない」規則
  だったが、部品側validateValueがその規則に揃っていなかった。
  multi_selectにも同じ欠落があった。

## 修正

- `components/combo_box/combo_box.js` / `components/multi_select/multi_select.js`
  のvalidateValue: enumRefが設定されていて、ここで解決できない場合は
  optionsスナップショットで所属判定しない（enumRefが正本）。
- enum資産が供給されて解決できる場合は従来通りenumで判定する
  （名称は値にならない、デフォルトCD `'1'` も弾かれる）。
- デフォルト選択肢を手で消す必要はない。残っていても表示はenumRef優先。

## 検証

- 症状を再現（registry validateValueで `許可されていない選択値です: false`）
  してから修正。
- 契約テスト combo_box + multi_select 40/40 pass（回帰テスト2件追加）。
- Windows実機は未検証。ZIPを `F:\FRB_Apps` に上書き展開して再起動し、
  boolean_onoffを設定したcombo-boxでエラーが消えるか確認してほしい。
