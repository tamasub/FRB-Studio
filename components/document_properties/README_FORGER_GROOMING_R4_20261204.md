# Forger 毛づくろい r4 — 2026-12-04

ベース: FRB_Apps_AI_components_20261204_213231_213622.zip
適用: Launch/Forgerを閉じ、F:\FRB_Apps\ に上書き。

## 修正
- 空行の line-height:0.55 を廃止。通常の編集行高を初回から維持。YAMLと本文は変更しない。
- Forger文書モードのタイトルと直後の本文モードボタンを同じ行に配置。本文上端余白を4pxに。一般のMarkdown欄は従来配置。
- 型別のSVGアイコン（text/list/date/boolean/number/file/raw）をキー左側に追加。外部資産不要。
- 日付は値の直前にカレンダーを配置。編集時も幅150px以下、左にネイティブカレンダーインジケータ。日付入力・保存形式は維持。
- booleanは直接操作するcheckbox。変更は既存のMarkdown変更・Undo経由。未定義/読み取り専用は変更不可。

## 検証
Chromium + Playwright: properties_ui_smoke、forger_remaining_20261130_smoke、forger_grooming_20261204_r3_smoke、markdown_save_smoke、document_save_smoke の5本完走。入力/Backspace前後の行高、タイトルとプロパティの間隔20px以内、型アイコン、左カレンダー、showPicker呼出（テストダブル）、boolean変更/Undo/readonly、実Nodeホストで保存・再読み込み・他JSON保持、既存のリサイズや原文操作など。
Launchの共通ダイアログ/メニュー/責務チェック PASS、make_launch_zip.py --ai による生成 PASS（1346ファイル）。
Windows Qt WebEngine実機、ネイティブカレンダーのポップアップ自体は未確認。今回の指定外の外部ウィンドウ問題は変更なし。
