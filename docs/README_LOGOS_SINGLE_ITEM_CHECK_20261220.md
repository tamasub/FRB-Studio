# Logos単項目チェックルーチン + TextBox検証ポート（2026-12-20）

適用: このZIPを F:\FRB_Apps に上書きして再起動。削除ファイルなし。

## 設計（tamasub確定）

- editor_contract内にLogos単項目チェックルーチン（single_item_check.js）を置く。
  そこからStudio本体共通ルーチン（FieldContractResolver +
  DefinitionValueValidator）へ委譲。本体から切り離す時はこのファイルの
  委譲先だけを直せばよい。
- 継承なし。共通インターフェースは約束＋注入。mountオプションで検証ポート
  checkValue(value) を渡す。コンポーネントはチェック内容を知らない。
- 同期判定。KEYPRESSで弾く＝後でダメでしたはない。入力時点でREJECTなら
  文字は入らない。IME変換中は弾かず、変換確定時に1回判定してREJECTなら戻す。
  貼り付け・ドロップも対象。削除は弾かない（必須・空は保存時判定）。
- Registry（validation_type_registry_v0_1.jsonの中身）はホストから渡す。
  コンポーネントは外部ファイルを見に行かない（憲法20条）。
- 項目定義受領時に1回 resolve して契約保持、KEYPRESSでは validate だけ。
- 言葉: 項目定義資産（Validation Type資産）。項目定義はValidation Typeを含む。
- 憲法21条: 単項目チェックは共通ルーチンのみ。範囲は項目定義の範囲まで。

## 変更ファイル

新規:
- FRB_Studio/components/editor_contract/single_item_check.js
- FRB_Studio/components/editor_contract/tests/single_item_check_contract.test.mjs

変更:
- components/text_box/text_box.js
  validateString/validateSingleLineString の名指しを廃止。
  defaultValidationType:'studio.string.single_line'、
  configKeys に validation_type / constraint_overrides、
  placeholder propertyDefinition も validation_type 宣言へ。
- components/editor_contract/field_registry.js
  validateString/validateSingleLineString を削除。validateValue は
  項目定義資産から Logos ルーチン経由で導出（未宣言Strategyは
  studio.string.multi_line へフォールバックし従来の文字列のみ判定を維持）。
  propertyDefinitions の検証も validation_type 宣言から導出
  （旧 validate 関数参照は互換として残置）。
  spec の validation_type / constraint_overrides の形を国境チェック。
- components/editor_contract/string_field.js
  mountオプション checkValue 追加。beforeinput でREJECTを弾く
  （IME・削除・貼り付けの扱いは上記）。checkValidity もREJECTを反映。
- components/editor_contract/README.md（契約の明記）
- components/generic_editor/markdown_assets.mjs
  fieldStrategyScripts に single_item_check.js、
  fieldScripts / markdownScripts に Studio definition サービス3点を追加。
- components/generic_editor/editor.js（Formホスト）
  Registry資産を取得して保持し、mount時に検証ポートを生成して渡す。
  Markdownホスト用 fieldComponentHost にも validationRegistry /
  checkValueFor を渡す。
- components/markdown_editor/markdown_editor.js（Markdownホスト）
  mount時に host.checkValueFor(spec,path) の検証ポートを渡す。
- components/generic_editor/document_core.mjs（保存ホスト）
  Studio definition サービスと Registry 資産を読み込み、
  保存時 validateValue が同じ Logos ルーチン経由になる。

## Registry取得経路（未確認）

既存の取得口が見つからなかったため、ホスト側に最小の取得口を作った。
editor.js が静的資産パス
/data/json/config/validation_type_registry_v0_1.json を fetch する。
このパスで配信されるかは Windows 実機未確認。取得できない場合は
Registry=null となり、判定は UNRESOLVED（勝手にACCEPTにしない）。
その場合 KEYPRESS では弾かれず（REJECTのみ弾く）、
保存時 validateValue は例外になるため、実機でまずここを確認すること。

## 検証

- 契約テスト 7/7 PASS（ACCEPT/REJECT同期、constraint_overrides、
  Registry・委譲先なしでUNRESOLVED、未知ID、assertValue、
  TextBox名指しなし、beforeinput/IME契約）。
- node --check 全変更ファイル PASS。
- 結合スモーク: TextBox登録→validateValue 改行REJECT、
  validateConfig placeholder改行REJECT を確認。
- Windows実機（Form/Markdown両ホスト、IME、貼り付け、Registry取得）は未確認。

## 外せなかった箇所

- propertyDefinitions の旧 validate 関数参照は互換として残置
  （Keyboarder Ex等の複合定義が使う可能性。TextBox側は外し済み）。
- editor.js gather の必須判定、property_grid の必須判定、
  document_core の options_core checkValue 二重呼びは今回のスコープ外。
  次に項目定義（constraint_overrides.required）へ寄せる候補。
- edit.required は未移行。required は constraint_overrides で表現できるが、
  既存定義との互換確認が先。
