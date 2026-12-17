# FRB Logos Editor — 独立コンポーネント v0.1

2026-12-17 / 基準: FRB_Apps_AI_components_20261217_201324_614690.zip

## 目的・範囲

Logos Consoleのオレンジ枠（1行のLogo記述欄・候補補完・＋登録・▼履歴・？能力ツリー）を共通化し、今後Studio等のEditor内に配置できるようにする。今回の利用者は既存Logos Consoleのみ。既存の文法・Catalog・CV Runtime・業務実行・確認処理・実行JSON/CVプレビュー・結果表示・履歴保存形式は変更しない。

## コンポーネントの契約

- `FRBLogosEditor.mount(root, options)`: 空のDOM要素に生成する。同一画面に複数配置可能な構造。固定IDは既定では付与しない。
- `getValue()` / `setValue(value, {notify:false})`: 記述文字列の取得・設定。外部設定の通知は既定で抑制し、`notify:true` で変更通知する。
- `onChange(value)`: 手入力、補完、履歴選択/上下移動、能力ツリー挿入による値変更を通知する。IME入力中は変更通知を保留する。
- `onSubmit(value)`: Enterの意味は呼び出し側で決定する。未指定時は何も実行しない。入力欄から親formを暗黙にsubmitしない。
- `setDisabled(flag)` / `focus()` / `closePopups()` / `destroy()`: 状態・ライフサイクル制御。Popupとイベントリスナーは破棄する。
- `rememberCommand(command)`: 利用側が使用済みコマンドを通知し、Editorの上下履歴移動に反映する。永続化・実行は行わない。
- `ready`: 初回の履歴読込完了Promise。
- `options.catalog`: 既存Logos補完Catalog（qiita/work/context）の再利用。未指定なら空。関連項目チェック用のLogos文法/Catalogは別フェーズ。
- `options.historyStore`: 任意の外部Port。非同期 `read()`, `add(kind,command)`, `delete(command)` は各々 `{history:string[], favorites:string[]}` を返す。未指定なら＋と▼は無効。エラーは呼び出し側でrejectする。EditorはfetchやURLを持たない。
- `options.onNotice(message)`: UI通知の受取。未指定時はEditor内のstatus領域を使う。
- `options.initialValue`, `placeholder`, `label`, `disabled`: 初期値・表示・状態。
- `options.ids`: 旧Console用互換IDの任意注入（input/favorite/history/tree/popup）。複数配置時は原則指定しない。指定する場合の一意性は呼び出し側責務。

共通Choice Combo（`wwwroot/js/components/choice_combo/`）とKeyboarder Ex Web（`components/keyboarder_ex_web/`）のJS/CSSを先に読み込む。必要に応じて既存Context MenuのJS/CSSも読み込む。その後、本ディレクトリの `logos_editor.css`, `completion.js`, `command_tools.js`, `logos_editor.js` を読み込む。能力ツリーとChoice Comboはモーダルdialog内のポータルを利用する構造。

Consoleは今までの `api/history`, `api/run`, `api/compile` のTransportを保持し、EditorからのEnter通知で既存form submitへ接続する。Editor側に業務処理・保存処理は追加していない。

## 適用方法・削除対象

FRB_Apps直下（FRB_Studioが見える階層）に差分ZIPを上書き展開。Launch / Logos Consoleを再起動する。

次の2ファイルは共通コンポーネントへ移動済み。上書きだけでも旧実装を無効化するよう1行の移動通知ファイルを収録している。適用後は両方とも削除可能（HTML・Hostからの参照解除済み）。
- FRB_Studio/container/logos/console_ui/completion.js
- FRB_Studio/container/logos/console_ui/command_tools.js

既存の管理JSON、データ、インシデント、Launch本体、実行・コンパイルエンジンには変更なし。incident_file/phaseの指定がなかったので既存インシデントを推測して変更せず、本READMEを記録とする。

## 検証結果・Foundation 028

- Node `node --test components/logos_editor/tests/logos_editor.test.mjs`: 3/3 PASS。Editor本体/補完/履歴・能力ツリーの実コードとDOM/Popup Portスタブによる契約検証。複数インスタンス、値設定/取得、変更通知、Enter、IMEイベント、外部履歴Port、履歴移動・削除、破棄を確認。DOMスタブなので実ブラウザの入力・フォーカス・描画保証ではない。
- Python `python -m unittest container.logos.test_console`: 6/6 PASS（FRB_Studioから実行）。
- Console Host HTTP資材確認: 30資材取得成功、共通Editorの4資材配信、旧2経路404、空マウント存在を確認。コンパイル・業務実行・Git pushは行っていない。
- Node構文確認・Python構文コンパイル成功。
- 既存 `test_completion_smoke.py`, `test_ui_smoke.py`, `test_work_document_ui.py`: Chromium起動時に実行ファイル未配置（/usr/lib/chromium/chromiumなし）で停止。PASSとはしない。実機ブラウザが使える環境で再実行すること。補完Smokeに独立2インスタンス/モーダル/Enter非実行/破棄の検証を追記済み（未実行）。
- Windows / Qt WebEngine実機および日本語IME実機: 未確認。
- 既存候補選択を再実装せず、Choice ComboとKeyboarder Exを再利用。業務固有コード/特例/追加Executorは0件。旧補完・履歴実装の中身は共通コンポーネントへ移動し、旧経路を削除。
- 今回の変更製品ファイルの物理行（JS/CSS/HTML/Python、テスト・README・実行生成物を除外）412 → 525行（+113行、旧通知ファイル2行含む）。移動済みコードは重複計上しない。物理行であり有効Stepではない。FRB Family全体の有効Stepは未計測。
- Studioの `type: logos-editor` 登録、関連項目チェック用のCatalog/CV、Constraint Resolution接続、実行JSON/CVビューの共通化は次フェーズ。本変更単独でそれらが動作するわけではない。

人間承認は未実施。
