# FRB Forger — シングルクリック革命・記者会見前の仕上げ

- 基準: FRB_Apps_AI_components_20261201_202353_684479.zip
- 適用: FRB_Appsルートへ上書き展開し、Forgerを閉じて再度開く。共通コンポーネントの修正。Python/Node本体変更なし。

## 対応

- details: 編集時の寸法を数値で固定し直す前回方式から、元の表示を不可視のまま保持し同じ位置に編集欄を重ねる方式へ変更。通常の本文は表示区間単位、フェンス付きコードはフェンス内のコード単位を編集する。JSONの囲み記号・空行・detailsタグを変更しない。表示上の折り畳み状態、確定・Esc・Undoも維持する。dlとsummaryも同じ寸法保持方式。
- Mermaid/FRB Diagram: ノードIDとSVGラベルの照合を拡張。既知IDとラベルが矛盾する場合や複数の候補がある場合は推測で編集しない。SVGの実ヒットに加え一意のノード矩形で判定。ノードの枠・線を残し、文字の位置に一行入力欄を配置する。ノードラベル確定で原文の該当箇所のみ更新する。複雑な図・背景クリックは定義文編集を維持。
- 原文アイコン: オブジェクト単位のホバー時のみ薄い灰色の角丸アウトラインと `</>` を表示（キーボードのフォーカス時も操作可能）。既存のBox/fieldset/details/dlなど本来の枠線は維持。文書全体のモード切替ツールバー、表の既存コンテキストメニューは変更しない。
- プロパティ tags: 紫系の丸い背景・文字色とホバー色を設定、明暗テーマ対応。タグ追加・削除・YAML保持の責務は変更なし。

## 検証

- forger_press_finish_20261201_smoke.py: PASS。実Showcaseのdetails、13px/狭幅での寸法・JSONフェンス保持、オブジェクトごとのホバー、タグ明暗色、ShowcaseのMermaidとFRB Diagramのノード編集・Undo。
- forger_press_conference_20261201_smoke.py: PASS。details/dl、明暗選択色、Mermaidノード・定義文・取消。
- forger_single_click_20261201_smoke.py: PASS。既存の局所編集・連続クリック・Undo・読み取り専用。
- forger_remaining_20261130_smoke.py: PASS。プロパティ・タグの既存操作、テーマ等。
- forger_grooming_20261201_smoke.py: PASS。原文アイコン/選択、fieldset、リンクの既存契約。
- generic_editor/tests/document_save_smoke.py: PASS。Nodeの実ホスト経由でdetailsの編集途中Ctrl+S、再読込、フェンス/非対象JSON/DBの保持。

元ZIPにMermaid本体がないため、実Mermaid検証にはローカルJupyterLab同梱の実ライブラリをテスト専用にロードした（差分には含めない）。ユーザーのWindows/Qt環境・インストール済みMermaidのバージョンは未確認。実機では対象ノードが編集できなければSVGのID/ラベルを調査する必要がある。図形・矢印・配置の完全GUI化は対象外。最新インシデント台帳未指定のため台帳未更新。

新テストは既存Mermaid本体が存在すれば利用し、ない場合は図の実描画をスキップする。任意のローカルテスト用実ライブラリは FRB_TEST_MERMAID で指定可能。
