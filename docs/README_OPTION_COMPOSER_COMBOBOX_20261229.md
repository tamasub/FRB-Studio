# Option Composer combobox未対応修正 2026-12-29

## 症状
FRB Launch起動時にUser設定エラー:
`ファイル検索: Option Composer失敗: UNSUPPORTED_VIEWDEF_FIELD: 未対応のField Type: index_mode/combobox`

## 原因
検索対象の方式（index_mode）を標準combobox化した際、GUI側は
editor_contract registryでcomboboxを解決できるが、Launch起動時の
Option ComposerはNode（tools/option_settings/cli.mjs）で動き、
DOM部品のstrategyモジュールを読まない。options_core.mjsの
対応Field Type判定が「組み込み型 or registry登録済み」だったため、
Node側ではcomboboxが未対応扱いになった。checkValueのcombobox判定も
registry登録がある場合だけ動く形だった。

## 修正
- options_core.mjs: 標準コンポーネント型（combobox / multi_select / date）を
  宣言済みvalueKind（string / stringArray / string）としてComposer側でも既知にする。
  未知型は従来通りUNSUPPORTED_VIEWDEF_FIELDで大声エラー。
- checkValueはregistryの有無によらずvalueKindで判定する
  （comboboxのCD所属、multi_selectのCD配列・重複、dateの実在日）。
  enumRef時は従来通りoptionsスナップショットで裁かない。
- 回帰テスト追加: DOM registry無しで標準型がcomposeできること、
  不正値が弾かれること、未知型が大声エラーになること。

## 検証
- 症状再現（index_mode/comboboxでUNSUPPORTED_VIEWDEF_FIELD）→修正後OK。
- options_core契約テスト11/11 pass（PC現行依存を取得した最小ツリー）。
- Windows実機未検証。ZIPをF:\FRB_Appsに上書き展開して再起動し、
  User設定エラーが出ないこと、オプション設定（ファイル検索タブ）で
  検索対象の方式が表示・保存できることを確認してほしい。
