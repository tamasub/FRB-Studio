# 履歴・Consoleブロック削除 2026-12-13

ベース: FRB_Apps_AI_components_20261213_084904_561491.zip

## 変更内容
- 超わがまま検索・超わがまま集計の保存済み定義の各行右端に控えめな × を追加。共通 NamedDefinitions と Keyboarder Ex Web の行アクションを利用。
- Logos の ▼ 履歴・登録済みコマンドに同じ × を追加。表示上1行に統合される同一コマンドは、登録済み・履歴の両方から削除する。上下キーの履歴も更新。
- 保存済みの項目だけを削除し、選択・実行・現在の検索/集計の変更はしない。ポップアップを維持する。削除確認は出さない。
- Console の正常完了・キャンセル・エラーブロック右端に × を表示。実行中は表示しない。表示のみ削除し、Git の状態、保存済みコマンド履歴、外部ログには触れない。ブロック内のグリッドも既存 close を呼び出す。
- 保存処理は既存 API に action: delete を追加。検索・集計は対象 scope/kind/name のみを削除し、Logos は既存の atomic write を利用。

## 検証済み
- node --test components/data_explorer/tests/wagamama_definitions.test.mjs: 2 PASS（保存・削除・分離・再読込）
- python components/data_explorer/tests/wagamama_history_popup_smoke.py: PASS（モーダル、Quick Dive、別ウィンドウ、削除クリック、現在の検索条件を維持）
- python components/data_explorer/tests/wagamama_ui_smoke.py: PASS
- python container/logos/test_completion_smoke.py: PASS（履歴削除、入力維持、上下キー履歴更新、実行済みブロック削除、既存補完）
- python container/logos/test_ui_smoke.py: PASS
- FRB_Launch: python -m pytest -q tests/test_logos_git_20261213.py: 12 PASS（HTTP経由の削除と再起動、既存のGit一括操作含む）

ブラウザーは Linux Chromium。Windows / Qt のネイティブ画面・実際の利用者データ・全テストの実行は未確認。ブラウザー上の検索・集計削除テストは保存アダプターをテスト用に置換し、保存本体は Node のテストで別途確認。GitHub への実Pushは行っていない。
