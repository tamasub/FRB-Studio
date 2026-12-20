# Editor Contract v0.1 — 登録型の入力コンポーネント
Form と Markdown の入力部品を同じ Strategy で再利用する。最初の実証は TextBox / Keyboarder Ex。
従来の全コンポーネントの置き換えではない。

## 共通資産と責務

| 資産 | 責務 |
|---|---|
| field_registry.js | type / fence による Strategy の解決、値制約・プロパティ定義、接続定義の解決 |
| string_field.js / .css | ラベル・単一行入力・共通ホバー操作・ライフサイクル。固有アクションは注入 |
| property_grid | 既存の共通プロパティグリッド。固定行の編集（canAdd=false） |
| markdown_core | 既存の共通操作ボタン |
| markdown_assets.mjs | ブラウザと保存基盤が共有する登録モジュール一覧 |
| document_core.mjs | 親文書側で編集可能範囲、保存、競合検出、値変換を保証 |

## Strategy の登録契約

```js
FRBFieldRegistry.register({
  type: 'text',
  fence: 'textbox',
  label: 'TextBox',
  defaultField: 'text_value',
  defaults: {caption: 'テキスト'},
  propertyDefinitions: [
    {key:'placeholder', label:'プレースホルダー', type:'text',
     defaultValue:'', validate:FRBFieldRegistry.validateString}
  ],
  validateValue: FRBFieldRegistry.validateSingleLineString,
  mount: (host, options) => FRBStringField.mount(host, options)
});
```

共通プロパティは caption。固有 propertyDefinitions は同じ定義から表示、変更許可キー、適用、検証を導出する。
複合的な旧定義（Keyboarder Ex）は独自の properties / applyProperties / validateConfig を登録可能。
valuePolicy（既定 literal）、emptyValue（既定空文字）は保存基盤の名前付き契約を参照する。
type、fence は一意。登録モジュールを共通マニフェストに加えることでメニューと両ホストで利用できる。

## mount のインターフェース
呼び出し: mount(host, {spec, value, readOnly, id, onChange, onError, onSettings, sourceButtons}).
Keyboarder Ex 専用の外部能力（provider）はホストから追加注入する。
戻り値（共通）:
- getValue(): 編集中の値
- setValue(value): 外部同期。変更通知なし
- updateSpec(spec): 定義と表示の同期
- setReadOnly(boolean): 操作状態制御
- checkValidity(): 入力の妥当性
- focus(): 入力にフォーカス
- commit(): 編集確定（TextBox は即時メモリ更新のため no-op）
- destroy(): ライフサイクル終了

onChange は値変更通知。JSON への永続化は親文書のみが行う。
sourceButtons は Markdown ホストが渡す原文操作。Form は渡さない。
onSettings で共通 Property Grid を起動し、Form は接続先参照のみ、Markdown は dataPath / field も編集可能。

## 制約・今回の境界
- コンポーネント型ごとの IF / switch をホストに足さない。TextBox の登録コードに IF / switch / 三項演算子なし。
- 共通の登録済み型への入口、旧型の互換経路、値検証・権限・ライフサイクルの安全ガードは残る。
  これらは全プロジェクトの IF 禁止例外を承認した意味ではない。
- 今回は単一行の文字列用。既存の checkValue と名前付き文字列検証を利用し、新規 CV 実行基盤を構築しない。
- Markdown は親 JSON の body 直下に置くフェンス + 同一 JSON の文字列 leaf への接続。配列やオブジェクトへの直接接続は対象外。
- Markdown が Form の所有項目や予約項目に書き込むことは不可。同一パスへの異種契約も拒否。
- Form 定義の設定変更は編集可能なインライン ViewDef のみ。外部定義・参照定義は参照のみ。
- TextBox の値はパスに見えても文字列そのまま。Keyboarder Ex のパス変換は保存基盤の portable-path。
- 既存 type: text と file-select の互換を維持。他の旧 Form 型は今後の移行対象。

試用: FRB_Launch/examples/forge/TextBox Component Trial.json
