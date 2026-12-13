# FRB Forger 毛づくろい — タブ余白 / 右クリック / 高さ自動化

対象: FRB_Apps_AI_components_20261204_224428_385710.zip

## 判断・変更

1. タブの×と右端の間に余白を確保する。Forger専用QTabBarの右paddingを8→14 CSS px。タブ管理、ファイル操作、未保存判定は変更しない。
2. 共通Markdown Editorの本文右クリックは、コンテキストメニューを表示するだけでは編集位置・選択・文書・スクロールを変えない。右クリック地点をコマンドの挿入位置として記録し、コマンド実行時だけ使用する。既存範囲選択は従来どおり保持。CMの右mousedownとメニュー表示時の不要な再描画を抑制し、表・プロパティ・レイアウト独自のメニュー責務は変えない。通常のスクロールによる共通メニュー終了は維持。
3. 文書モードでは手動高さ指定を廃止し、旧editor_heightsを無視する。標準title/bodyのViewDefでは、保存・再読込を固定して本文が残り領域いっぱいに伸縮する。複数項目の任意ViewDefでは各Markdown項目をviewport基準の従来の初期高さで自動配置し、項目領域のスクロールを許容する。通常オプションモードの手動リサイズは維持。DataJSON、本文原文、ViewDef、他の編集コアに高さ情報を入れない。旧ネイティブ保存APIは互換性のため残す。

## 検証

- Chromium + 実Nodeサーバー: `forger_fixed_footer_20261204_smoke.py`（5 viewportで本文の下端がフィールド領域下端に一致、旧1500px希望値無視、保存固定、右クリック、保存再読込）、`document_save_smoke.py`（複数項目の自動高さ、保存、DB、他データ不変）。
- Chromium: `forger_grooming_20261204_r6_smoke.py`（クリック、範囲選択、JSON Explorer末尾aaa右クリック4位置、メニュー維持、挿入とUndo）、`forger_remaining_20261130_smoke.py`（プロパティ、右クリック選択装飾、貼り付け）。4スクリプト完走。
- Python: workspace / close / document route / third column 関連55件PASS（Qt依存箇所の契約テスト）。
- Windows Qt/WebEngine実機、タブの×のピクセル位置、報告されたOS固有のスクロール飛びの完全再現は未確認。Mermaid本体は提供ZIPに含まれないため実Mermaid描画は未確認。

## 実機で確認すること

- 3タブを開き、×の右に余白があること、×で対象のみ閉じること。
- JSON Explorerの末尾aaa付近、文書途中で右クリックしても位置が動かずメニューが表示されること。選択して右クリック、コピー、挿入も確認。
- Launch内と外部Windowで拡大・縮小、タブ切替を試し、本文が自然に伸縮し保存が常時見えること。

適用: Launch/Forger終了後 F:\FRB_Apps\ に上書き。exe運用は再ビルド。
