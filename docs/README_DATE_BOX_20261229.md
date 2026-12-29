# DateBox（2026-12-29）

日付入力を自分たちのコンポーネントとしてカプセル化した。

- 場所: `FRB_Studio/components/date_box/`（date_box.js / date_box.css / tests）
- 登録: editor_contract registry に type `date` / fence `date-box`
- 値: `YYYY-MM-DD` 文字列（未設定は空文字）。既存 ViewDef type:'date' と同じ契約
- 姿: ネイティブ `<input type="date">`（カレンダーは WebView2 のピッカー）。
  枠とフォントは string_field 共通。Form / Markdown 共通 mount
- Caption 直接編集ポート込み（未指定時は空から開始、空確定で caption キー削除）
- 単一行 Enter は確定のみ（改行・境界越えなし）
- spec の `min` / `max`（YYYY-MM-DD、任意）で範囲指定。必須や範囲外判定の
  本体は項目定義 + Validation Type 側、候補は checkValue ポート経由（憲法21条）
- 保存時チェック: options_core は登録済み戦略の valueKind 'string' で判定。
  実在日チェックは validateValue が担う
- name_dictionary の datebox note を現状に更新

## 試用（Markdown）

データ側に文字列項目（例 `data.created_at: "2026-12-29"`）を用意し、
body にフェンスを書く。

```date-box
{
  "type": "date",
  "dataPath": "$.data",
  "field": "created_at",
  "caption": "作成日",
  "size": "S"
}
```

範囲を付けたい場合:

```date-box
{
  "type": "date",
  "dataPath": "$.data",
  "field": "due",
  "caption": "期限",
  "min": "2026-01-01",
  "max": "2026-12-31",
  "size": "S"
}
```

Form 側は ViewDef の field type:'date' がそのままこの mount に来る
（従来の未知型→text 化は解消）。

## 検証

- 契約テスト 8/8（登録、フェンス往復、validateConfig、validateValue、
  catalog 束縛、manifest、mount + Caption ポート、checkValue REJECT）
- 未検証: Windows 実機（WebView2 のカレンダーピッカー表示、保存
  ラウンドトリップ、Caption クリック編集）
