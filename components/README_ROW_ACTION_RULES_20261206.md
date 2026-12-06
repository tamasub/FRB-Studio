# Row Actions — Action切替とHTML参照 (2026-12-06)

## 責務

- `field_contract.mjs` の `matchesVisibility()` が条件判定の唯一の実体。従来の `field` / `equals` / `in` / `values` 等の定義は維持し、`property` / `condition` / `value` 形式で `empty`, `not_empty`, `equals`, `not_equals`, `in`, `not_in` を扱う。
- `caption_rules` と `action_rules` は同じ `matchingRule()` と条件判定を利用する。上から順に最初の一致を採用し、一致しなければ既定値。未知の条件や不正な比較値は不一致。欠落した項目は `empty` 以外には一致しない（`not_empty` は不一致）。比較値は既存の文字列比較の意味を維持。
- Row Actions は右クリックしたレコードから既定 Action ID を解決する。元定義・params・検索結果・選択状態は変更しない。未登録の解決先は既存同様無効表示。`markdown.preview` の既存定義はそのまま動作する。
- `html.preview` は既存 AirGrid Window の読み取り専用表示能力として追加。DOMPurify（同梱済み）で許可要素・属性のみ残し、sandbox 付き iframe と独自 CSP で隔離。スクリプト、埋め込み、フォーム、外部CSS、クリック可能なリンクは無効。HTTPS画像の表示は許可するが、相手サイト・環境の制限で表示できない場合がある。HTML原文コピーは既存のコピー経路。DBや原文は変更しない。

## 定義例

```json
{
  "view_def_id": "explorer_row_action",
  "caption": "記事参照",
  "action_id": "markdown.preview",
  "params": {"field": "body_markdown", "title_field": "title"},
  "action_rules": [
    {
      "view_def_id": "explorer_action_rule",
      "property": "platform",
      "condition": "in",
      "value": ["hatena", "note"],
      "action_id": "html.preview"
    }
  ]
}
```

`view_def_id` は汎用Forgerでルールを編集するためのIDで、実行には不要。Forgerの今回の編集ViewDefは配列比較 `in` / `not_in` を対象とし、既存 `objectArray` と `stringArray` を再利用する。比較値は1行1値。その他4条件は共通エンジンで対応するが、この編集ViewDefの対象外。

標準の `FRB_Launch/defaults/frb_treasure_box.json` は個人データを含めず、編集用定義と空の `action_rules` を追加。既存の UserData JSON には自動で上書きしない。個人設定の更新版は別ファイルとして配布する。`body_markdown` にMarkdown/HTMLが混在する現状をサービスで切り替える定義のため、将来同一サービスに異形式が混在する場合はルールを見直す。Markdown Export のHTML変換は今回の対象外。

## 検証

- `node --test tests/option_settings/action_rules.test.mjs tests/option_settings/nested_fields.test.mjs tests/option_settings/forge_action.test.mjs tests/option_settings/treasure_box_explorer.test.mjs`: 13/13 PASS。
- option_settings 全体: 44/51 PASS。変更前は41/48 PASS、同一7件失敗（未収録NativeShellファイル2件、Linux展開時の日本語ファイル名4件、旧簡易DOM fixture 1件）。新たな失敗なし。
- `python components/generic_editor/tests/launch_treasure_copy_smoke.py`: Chromiumの実DOMと既存loopbackホスト橋渡し方式で、同一DBからの3サービス切替、サニタイズ、検索・選択・DOM保持、既存Row Actions、コピー、SQLite探索を検証。Windows/Qtネイティブウィンドウと実際の外部画像表示は未検証。
