# 配置管理機構（Component Layout Manager）試作 — 2026-12-20

## 適用
差分ZIPを `F:\FRB_Apps` に上書き展開 → アプリ再起動。削除なし。
boolean toggle 直修正 38x22 と承認済み資産（format_def 等）は含めていない。
ViewSizeDef 差分は PC 現行で適用済みを確認（`FRB_Assets/view_definitions/size_definitions.json`、
`name_dictionary/view_sizes.json` 実在）。

## 確認場所
Keyboarder Ex で `FRB_Launch/examples/forge/TextBox Component Trial.json` を開く。

- Form側コンポーネントが初期サイズで改行なしに並ぶ
  （form_title=L・amount=M は文書内size、age は文書内sizeなし→共通ViewDef common.person の XS、
  その他はコンポーネント宣言の標準分類）
- 右端ハンドルをドラッグ → 幅が XS/S/M/L/FULL に吸着し、文書内の `size` として保存
- ハンドルにフォーカスして Enter → 後ろに改行（`break_after:true`）、
  Delete/Backspace → 改行解除、←→ → サイズ分類を1段変更
- 歯車プロパティの「幅サイズ」を空にする → 文書内サイズが外れ、共通ViewDefが効く
- Markdown側の textbox/boolean-box/number-box フェンスにも同じ幅・改行が効き、
  フェンスJSONの `size` / `break_after` に保存される
- 保存して開き直すと同じ姿で再現される（第19条）

## 責務分離
- 配置管理機構 `components/component_layout_manager/`：順序に隣接する配置
  （幅サイズ分類・改行・リサイズ操作）だけを持つ。保存先・ファイル・ホストを知らない。
  永続化は利用側（Forger＝文書内のField定義、Studio＝ViewDef。今回はForger側のみ）。
- コンポーネント：変更可能性を宣言する（`layout:{defaultSize,resizable:{width,height}}`）。
  単一行 TextBox / BooleanBox / NumberBox は `height:false` なので高さ操作は存在しない。
  隣のコンポーネントや手前の改行を知らない。改行はコンポーネント間の関係で、配置管理が持つ。
- ViewDef：初期サイズ分類（XS/S/M/L/FULL）。解決順序は
  文書内 `size` → 共通ViewDef `editor.size` → コンポーネント標準分類。
  共通ViewDefを書き換えるのは明示したときだけ（今回は未実装、文書内保存のみ）。
- ViewSizeDef：分類→実寸。名前資産 `common.view.size.standard` /
  `common.person.view` として解決基盤に登録し、ホストが供給する。
  供給が無い場合のみ標準値（editor XS80/S120/M220/L360/FULL）にフォールバック。

## 触ったもの / 触っていないもの
- 新規：component_layout_manager（js/css/契約テスト）
- 変更：editor_contract/field_registry（size/break_after の共通プロパティ・検証・保存キー）、
  text_box/boolean_box/number_box（layout宣言のみ）、generic_editor/editor.js・editor.css・
  markdown_assets.mjs、markdown_editor/markdown_editor.js（フェンスへの配置バインド）、
  common_named_asset_resolver/asset_sources.json（名前資産2件追加）、
  TextBox Component Trial.json（size実例と確認手順の追記、既存値は保持）
- 未変更：live_view_design.js（Studio画面固有のため流用せず、責務だけ抽出）、
  document_layout（画像・表・Logos用は従来通り）、承認済み資産、boolean toggle CSS

## 後回し
整列ガイド、配置変更（並べ替え）、高さ変更可能なコンポーネント、共通ViewDefへの
「これを標準にする」書き戻し、Grid側サイズ、標準分類の算出基準（型・桁数）。

## 検証
契約テスト 8/8 PASS（文書優先・共通フォールバック・吸着・段変更）。
変更JS node --check PASS。Windows実機未確認：並びの見え方、ドラッグ感、
改行の効き、保存→再読込の再現、Markdown側フェンスの幅。
