# 2026-11-30 Forger 修正・FRB ちょい掘り！ 初回

基準: FRB_Apps_AI_components_20261130_213809_778628.zip

- Mermaid: ホストの light/dark に応じ neutral/dark を選択。描画を直列化し、テーマ変更時は図だけ再描画。SVG背景の白固定を解除。既存の strict 設定、外部資源制限、Markdown原文は維持。
- tags: 既存チップを消さず、末尾の追加位置に入力を重ねる。空き幅不足時は次の位置へオーバーレイ（行高・既存チップ位置を変更しない）。Enter/blur 確定、Esc 取消、ファイル保存は従来通り別操作。
- ちょい掘り！: Markdown本文の選択範囲がフルパスの JSON / .db / .sqlite / .sqlite3 のときだけコンテキストメニューに表示。選択パスは保存せず、既存 datasource を書き換えない。JSONは既存AirGridへ、SQLiteはテーブル・VIEW一覧から共通検索UIへ直結。情報を取り込む場合はパスがある行の後に挿入。取り消しでは原文変更なし。任意DBも既存の許可ルートまたは登録済みLaunch DBに限定。セッション内ID、SQLite mode=ro/query_only/trusted_schema=OFF、任意SQL禁止、件数・サイズ・列数上限維持。BLOB未対応。既存 / メニューは維持。
- コンテキスト貼り付け: Qt の ClipboardReadWrite 権限を専用localhost originのみに限定して許可する。Web側は選択範囲を復元し、読取拒否なら従来の paste コマンドを試行、失敗時は Ctrl+V を案内。既存表の貼り付けはQt側の権限対応の対象。

## テスト
- Chromium / Playwright: forger_remaining_20261130_smoke.py (タグ位置/行高、追加削除、日付/enum、貼付成功・拒否、Mermaidテーマ切替スタブ、既存スニペット)
- markdown_save_smoke.py: 実NodeホストへのJSON / SQLite探索、任意DBのテーブル/VIEW、抽出・パス保持、元ファイルのバイト保持、無効ID拒否、従来の保存処理。
- json_explorer_smoke.py / data_explorer_smoke.py: 従来の探索・検索・抽出、ウィンドウ寿命、元データ不変。
- JS syntax / Python compile。

未検証: Windows Qt実機のクリップボード、実Mermaidライブラリの描画（基準ZIPに未同梱）。初回範囲はForger Markdown本文。セル内/Box内の個別編集セッションからの直接探索、Launchファイル右クリック、Markdown探索、SQLiteのネイティブAirGrid連鎖表示は次段階。SQLiteは既存のモーダル型データ探索UIを利用する。
