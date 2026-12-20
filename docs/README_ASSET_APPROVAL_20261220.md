# 資産承認文書（2026-12-20）

format_def 資産を tamasub が表で見て承認する画面。
承認用の個別プログラムは作らず、Forger の操作可能な文書そのものにした。

## 開き方

Keyboarder Ex で `F:\FRB_Apps\FRB_Launch\FRB_Assets\表示形式定義資産_承認.json`
を指定して Forger で開く。

- 資産ファイル欄（Keyboarder Ex）で対象資産を指定できる。
  既定は `format_definitions/format_def.json`（FRB_Assets 相対）。
- 表は資産定義から自動生成（形式ID／名前／パラメータ要約／実例プレビュー）。
  実例は value_formatter で実際に変換した姿。
- 承認状態が表の上に出る。承認済みなら承認者と日時。
- フッターの「資産を承認」ボタン（文書 front matter の
  `actions:["asset.approve"]`）を押すと、資産ファイルの `approval` に
  承認者 tamasub・日時・内容ハッシュが書かれて保存され、
  文書プロパティへも反映・自動保存される。

## 変更

- 新規 `FRB_Studio/components/asset_approval/`（js/css/README＋契約テスト）。
  editor_contract 登録型（type `asset-approval`、fence `asset-approval`）、
  Form / Markdown 両対応。資産はホストが `formatDefinitions` で渡し、
  部品はファイルを読まない（憲法20条）。
- 新規 `FRB_Launch/FRB_Assets/表示形式定義資産_承認.json`（承認文書）。
  Qiita_Article_Template.json の流儀（view_def＋body、front matter に actions 宣言）。
- `FRB_Launch/defaults/forger_actions.json` に `asset.approve` を登録
  （既存 qiita.publish はそのまま）。実行部は新規
  `FRB_Launch/src/assets/approve.py` で、共通 Forger action 仕組みの
  1アクション。承認単位は資産全体で1つ。
- `markdown_assets.mjs` に asset_approval の js/css を登録。
- 内容ハッシュ: 承認記録を除いた資産全体の正規化JSONの SHA-256。
  表示側と書き込み側で同じ正規化。承認後に内容が変われば未承認に戻る
  （表示でも未承認として出る）。AI は承認を付けない。

## 検証

- 契約テスト5件 PASS（登録、表生成と実例プレビュー、正規化、
  承認状態の遷移、フォント一致）。
- JS/Python の内容ハッシュ一致を実資産（15形式）で確認。
- node --check、py_compile PASS。

## 未確認

- Windows 実機（文書を開いた姿、表の見え方、承認ボタン実行、
  資産ファイルへの書き込みと文書プロパティ自動保存、再読み込み後の承認表示）。
- ネイティブホスト側の action 実行経路（preflight なし設定の扱い）。
- 他資産（Validation Type 等）への横展開は未着手。表生成は
  format_definitions 形（formats を持つ資産）前提。
