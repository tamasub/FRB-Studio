# Logos 入力補完・超わがまま検索 候補幅調整

基準: FRB_Apps_AI_components_20261213_074939_081456.zip + Logos_Work_Git_20261213_diff.zip。
親フォルダー FRB_Apps に差分を上書き。前回差分は先に適用すること。

- `StudioSmartSearchEditor.setup` の既存 choice mode を再利用。検索欄・候補絞り込み・上下選択・Tab/Enter/右矢印・Esc を共有。Logos は部分式の文脈と挿入範囲だけを管理。
- `.` `(` `:` `,`（全角対応）、Ctrl+Space、右クリックで候補表示。`/` は Logos では文字として扱う（超わがまま検索側は従来どおり）。補完確定は文字の挿入のみ。実行は既存の実行操作で行う。
- 定義の取得は既存 api/config。Qiita は読み取り専用の実行可能な能力のみ。Work の候補は definitions/work.json と context/work.json の名称から生成。未定義のファイル条件は提示しない。拡張子の Zip は入力例であり、それ以外の値は Esc 後に手入力可能。
- 検索候補幅は共有 CSS の全幅固定を解除し、最大480 CSS px、親領域より広くならないようにした。Logos の choice popup も最大480 CSS px。検索候補の高さと配置方式は維持。
- Git、確認・処理中・完了の既存メッセージ処理は変更なし。

## 検証
- Python `container.logos.test_console`: 6/6 PASS
- Launch `tests/test_logos_git_20261213.py tests/test_logos_launch_20261212.py`: 10/10 PASS（Git は一時リポジトリのみ）
- Chromium `container/logos/test_ui_smoke.py`: PASS
- Chromium `container/logos/test_completion_smoke.py`: PASS（候補による入れ子の Git 文組立、実行なし、途中語の置換、Ctrl+Space、右クリック、Esc、全角区切り、上下/Tab、IME合成イベント、Qiita読取候補、幅480px以下・狭いviewport）
- Chromium `components/data_explorer/tests/wagamama_ui_smoke.py`, `wagamama_history_popup_smoke.py`: PASS

実ブラウザのループバックURLへの直接遷移は環境の制限で不可。既存のUIテスト方式（HTTPで実資材を取得し、ブラウザに投入、fetchをHTTPブリッジに接続）で確認した。Windows/Qt WebView実機、日本語IME実機は未確認。現行の2種類の文法に対する部分式補完で、任意の将来文法・全ての不正構文の診断は対象外。候補表示のための別JSONは作成していない。
