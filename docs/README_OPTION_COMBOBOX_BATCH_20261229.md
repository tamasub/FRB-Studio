# オプション設定 残り4項目 combobox標準化（2026-12-29）

オプション設定画面に残っていた旧分岐 `select` 4項目を、検索対象の方式（`index_mode`）と同じ標準形へ一括で寄せた。

## 変更

| field | enumRef | CD（保存値・不変） | 名称 |
|---|---|---|---|
| `mode` | `studio.enum.option_browser_mode` | `embedded` / `external` | 有効 / 無効（外部ブラウザーで開く） |
| `update_mode` | `studio.enum.option_update_mode` | `manual` / `auto` | 手動 / 自動 |
| `scan_error_policy` | `studio.enum.option_scan_error_policy` | `preserve_cached` / `fail_root` | 既存索引を保持（標準） / 対象ルートの更新を中止 |
| `markdown_editor` | `studio.enum.option_markdown_editor` | `obsidian` / `forger` | Obsidian / FRB Forger |

- 各fieldは `type: "combobox"` ＋ `enumRef` ＋ `{cd,name}` optionsスナップショット。enumRefが正本、optionsは互換スナップショット。
- 選択肢セット4件を `FRB_Launch/FRB_Assets/enum_definitions/enum_def.json` に登録。承認は未承認のまま（AIは承認を付けない）。
- 保存値は従来通りCD文字列で不変。`visibleWhen` 等の他キーも不変。
- guidance（？ボタン）は今回付けていない。付ける場合はfieldの `guidance` にMarkdownを書くだけ。
- これでオプション設定3タブ21項目から `select` 型がゼロになった。editor.js旧分岐とoptions_coreのselect判定自体は他画面用に残る。

## 検証

- PC現行の `options_core.mjs`（＋依存のfield_contract / resolver）を最小ツリーに取得して実行: 3 ViewDefの `viewDefFields` が21項目を通し、`select` 残り0。
- 4項目ともenumRefが資産に解決し、optionsスナップショットがenum itemsの `{cd,name}` と一致、各CDが `checkValue` を通過。
- JSON妥当性確認済み。Windows実機（オプション設定3タブの表示・保存ラウンドトリップ）は未検証。
