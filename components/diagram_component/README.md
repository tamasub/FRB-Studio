# FRB Diagram Component — Mermaid連携 Draft v0.10

既存Studioの `wwwroot/js/lib/mermaid/mermaid.min.js` を通常scriptとして読み込み、`window.mermaid` を描画アダプターから利用する。ライブラリの複製・変更はしない。呼出側はMermaid原文を渡すだけ。標準の `mermaid` コードフェンスと `<diagram>` を同一アダプターで表示する。

- 描画は非同期・直列化、図ごとに一意なSVG ID。描画後に親ウィジェットへ高さ更新を通知。原文にSVG/CSSを埋め込まない。
- `securityLevel: strict`、外部資源・初期化指示・frontmatter設定を制限、コールバックを接続しない。失敗時はエラー表示と原文を残す。20,000文字、300辺の制限。これは安全対策の初期実装であり任意の入力に対する完全な安全保証ではない。
- neutralテーマ、図の背景は白（ダークモードでも読みやすくする暫定方針）。編集は原文方式。ヘッダーなしの旧簡易グラフは描画時のみ flowchart TD を補う。
- Mermaidライブラリは添付 lib.zip の既存版を用いて検証。Markdown Studio本体とその既存Mermaid読み込みは変更しない。
