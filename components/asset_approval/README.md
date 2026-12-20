# AssetApproval（資産承認）

資産定義を表で見て、人間が承認するための共通コンポーネント。
承認用の個別プログラムは作らない。承認は操作可能な Forger 文書が担い、
この部品は文書の中で「承認トグル＋定義の表」を描くだけ。

## 責務

- ホストから渡された資産定義（`formatDefinitions`）から表を自動生成する。
  列は形式ID／名前／パラメータ要約／実例プレビュー。
  実例は `FRBValueFormatter` で実際に変換した姿（手書きの表にしない）。
- 承認はBoolean項目で、boolean_boxのtoggle（control:toggle）で見せる。
  OFF=未承認、ON=承認済み。文書にはtrue/falseが記録されるだけ。
  トグルを倒すとホストのrunActionポート経由で共通Forger action
  `asset.approve` が走り、資産側に承認記録が書かれる。OFFは承認取り消し。
- 承認状態を表示する。承認済みなら承認者と日時。
  承認記録の `content_hash` と現在の内容ハッシュが違えば、
  記録が残っていても「未承認（承認後に内容が変わっています）」と表示する。
- editor_contract 登録型（type `asset-approval`、fence `asset-approval`）。
  Form / Markdown 両対応。

## 非責務

- ファイルを読まない。資産はホストが渡す（憲法20条）。
- 承認を書かない。承認は人間がトグルを倒し、共通の Forger action
  仕組み（`FRB_Launch/src/assets/approve.py`）が書く。
  フッターの承認ボタンは置かない（action定義の `button:false`）。
  AI は承認を付けない（憲法承認ポリシー）。
- 承認単位は資産全体で1つ。形式ごとの厳格な承認はしない。

## 内容ハッシュ

承認記録の `content_hash` は、承認記録（`approval` キー）を除いた資産全体の
正規化JSON（キー順正規化）の SHA-256。表示側（この部品）と書き込み側
（approve.py）で同じ正規化を使う。内容が変われば承認は未承認に戻る。
