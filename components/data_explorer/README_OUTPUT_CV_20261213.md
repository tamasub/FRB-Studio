# 超わがままセット Output CV（2026-12-13）

## 適用
基準: FRB_Apps_AI_components_20261213_221244_242114.zip と FRBStudio_App20261213_221301.zip。FRB_Apps の直下に上書き。削除対象なし。既存実行環境のNode/Pythonを使用。CVの共通化は旧Logos importを維持したまま、元のCV実装を `components/cv_runtime/runtime.py` に移した（実装内容は同一）。本体Studioのメイングリッド移行は今回含まない。

## 責務・公開契約
- 既存 `FRBWagamamaListSet.ListSet` を唯一のセット実装として育てる。Grid、Choice Combo、検索エンジン、集計エンジンは再利用。集計UIの状態遷移はセットの内部Output policyを使う。利用元は内部DOMを非表示・操作しない。
- `features: {aggregation: true, output: true, columns: true, definitionPersistence: true}` を既定とし、それぞれbooleanで意図を指定できる。aggregation falseでは集計UIもコントローラも生成しない。output falseではOutput操作を提供しない。columns falseでは取込項目編集を非表示にする。definitionPersistence falseでは定義保存/選択を無効化する。
- `outputLabel` で主ボタン名を指定可能。未指定なら既存のテンプレート・表のコピー/挿入の名称を維持。解除の右に主ボタン＋▼、▼の候補を選ぶと実行。主ボタンは既存既定（登録テンプレートまたは表）。既存の表/値の構造化Forger挿入、Launchのネイティブクリップボード境界を維持。Logosは共通クリップボード処理でコピーし、結果を維持。Ctrl+CのGrid標準TSVは別の既存操作として維持。
- `outputRequest(endpoint,params,options)` は任意の接続ポート。通常は既存データAdapterのrequestを自動利用。接続がない場合はOutput CVのエラーを明示する。LogosはローカルAPIの接続だけを渡す。出力UIや適用条件を実装しない。
- 既存Keyboarder Ex Web浮動ポップアップを利用し、メニュー表示でGridを押し下げない。選択・検索条件・集計状態変更時に古いメニュー/応答を破棄。ボタンの見た目はForger保存の結合形状を踏襲（Forger自体の保存部品共通化は対象外）。

## CV資産
`components/data_explorer/output_catalog.json` に名前付きWhereDef/ExpressionDefとCV参照ペアを定義。`output_cv.py` は全ペアを既存共通CVで実行し、条件成立したValueの集合を返す。データの実体をサーバへ送らず、選択範囲の有効性と全選択行で利用可能な文字列項目名のみ送る。本文・リンク・表等の変換はセット側で既存のテンプレート・表変換・Grid TSV資産を利用する。登録済みテンプレート、Markdown表、単一値、TSV、title/urlによるMarkdownリンク、title/bodyまたはtitle/body_markdownによる本文出力を提供する。集計行に生データ向けテンプレートを提示しない。新しいテンプレートの定義ペアを追加するだけで候補を追加可能。新規の実行能力（PDF等）は必要になった時に追加する。定義正本の承認済みへの変更は行っていない。

実際のUserDataの宝箱登録は添付外。既存のoutput_templateを壊さず、同一のQiita記事一覧からリンクと本文を選択できるようにした。重複登録を自動削除・統合しない（定義が異なる可能性があるため）。ユーザー定義の整理は別作業。旧記事テンプレートによる主ボタンの出力は保持する。

## 確認と残課題
- Node 対象43テストPASS。Chromium: 新Output CVの定義追加のみ・集計/Output OFF・ラベル・Grid不動、Logos実HTTP、宝箱実NodeホストのCV本文出力、Forger挿入/Undo/Redo、ちょい掘りのレイアウト、選択性能テストを確認。
- 既存 `aggregation_explorer_smoke.py` の都市選択後の待機、`explorer_viewdef_smoke.py` のデータバー背景位置/サイズは入力ZIP原本でも同じ箇所で失敗。今回未修正。
- Launch総合テストの宝箱9ケースは通過。後半のSQLite AirGrid全ケースは一括完走未確認。Windows/Qt/WebView2実機、全テスト、Studioメインへのセット接続は未確認。既存の宝箱/AirGrid内部のレイアウト別CSS・探索ホストの外枠は維持しており、全レイアウト責務のさらなる棚卸しは残る。今回のOutput以外の全既存制約の再認定は行っていない。
- incident_file/phase と正本台帳が添付にないため未登録。READMEを実施記録とする。
