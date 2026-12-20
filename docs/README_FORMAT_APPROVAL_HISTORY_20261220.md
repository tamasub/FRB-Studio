# format承認文書の自動履歴対応（2026-12-20）

`F:\FRB_Apps` に上書き → アプリ再起動。削除なし。

## 意識合わせ

- `format_definitions_approval.json` は憲法文書と違い、別のファイル
  （資産 `format_definitions/format_def.json`）を更新しにいく。
  保存の仕組みが違う。
- その上で、承認トグル操作が自動で履歴に残り、文書で見える形にした。
- 履歴列は Date / User / Field / Before / After / Note。
  Note は任意の備考。自動は記録まで、意味の判断は人間。
- 承認済み状態は壊さない。確認ダイアログなし、確認トーストなし
  （既存の `confirm:false` / `show_completion:false` を維持）。

## 変更

- `FRB_Launch/FRB_Assets/format_definitions_approval.json`
  - 文書プロパティ（front matter）に `update_history: true`
    （「更新履歴つけてね」申請）と `author: "tamasub"` を宣言。
  - 承認項目に `approver: "tamasub"`（履歴の User 表示用）。
  - 本文に履歴の説明を追加。`approved: false` のまま
    （資産側の承認状態が正本で、開いた姿は資産に揃う）。
- `FRB_Studio/components/asset_approval/asset_approval.js`
  - 履歴表に「更新履歴」見出しと、履歴なし時の案内行を追加。
  - トグル操作が成功したら、その行（未承認→承認済み／
    承認済み→未承認）を履歴表に即時表示。再読み込み後は
    資産側 `update_history` の同じ行が正本として1行だけ見える。
  - 成功直後はホスト供給の資産が古いため、倒した側の状態を
    権威として表示（失敗時は従来通り資産側へ戻る）。
- 資産側の記録は既存の共通ルーチン
  `FRB_Launch/src/assets/json_update.py` が行う（変更なし）。
  `update_policy` / `update_history` は内容ハッシュ外のメタなので、
  履歴記録で既存承認は無効にならない。初回トグル操作時に
  ポリシーと履歴が初回追加され、その旨が Note に残る。

## 含めていないもの

- 承認済み format 資産（`format_def.json`）は上書きしない。
- boolean toggle 直修正 38x22 は含めていない。
- `forger_constitution.json` / `forger_constitution_approval.json`
  は再生成していない（削除済みのまま）。

## 検証

- 契約テスト asset_approval 10/10 PASS（履歴宣言・履歴行生成を追加）。
- Python スモーク: 承認取り消し→承認で資産側 `update_history` に
  2行（Before/After・Note・update_policy 初回追加）を確認。
  Result の `property_updates` は文字列のみ（既存契約維持）。
- node --check / py_compile / JSON parse PASS。
- Windows 実機未確認: 承認文書を開いた姿、更新履歴表の見え方、
  トグル ON/OFF 直後の行追加と再読み込み後の表示、
  文書保存時に本文末尾へ付く履歴表との並び。
