# AssetApproval 実機不具合修正 2026-12-20

## 症状

承認文書を開くと「オプション設定／設定を選択」画面のままになり、
右下トーストに「エラー 未対応のField Type: approval_status/asset-approval」が出た。

## 原因

2つの症状は同じ原因。サーバ側 `tools/option_settings/options_core.mjs` の
`viewDefFields` が Field Type の許可リスト
（boolean / text / select / number / stringArray / file-select / objectArray
＋情報項目・Markdown項目）だけを通していた。

TextBox（text）・BooleanBox（boolean）・NumberBox（number）・
Keyboarder Ex（file-select）は既存の型名を使うため通っていたが、
AssetApproval は自前の型名 `asset-approval` を登録したため、
文書読み込み（composeDocument）が例外で止まり、
editor は初期表示のオプション設定画面のまま残っていた。

## 修正

- `options_core.mjs`: editor_contract に登録済みの Strategy 型を汎用に許可。
  文書ホスト（document_core）は compose 前に Strategy モジュールを
  読み込んでいるため、登録済み型は対応済みとして扱う。
  未登録の型は従来通り「未対応のField Type」で失敗する。
- `checkValue`: 登録済み型は宣言された valueKind（string / boolean / number）
  で値の種類だけ検証する。単項目チェック自体は Logos 共通ルーチンの責務のまま
  （憲法21条）。
- 承認文書の Markdown フェンス接続先を `data.approval_status` に分離。
  Form 項目 `approval_status` と同じ葉を指すと接続カタログで
  所有済みとして弾かれるため（試用文書が data.* に接続する流儀に合わせた）。

## ファイル名

前回ZIP内の承認文書ファイル名はエンコーディングが壊れて文字化けした。
英字名 `FRB_Launch/FRB_Assets/format_definitions_approval.json` に寄せる。
tamasub が直した日本語名ファイル（表示形式定義資産_承認.json）は
そのままでも開けるはずだが、今後は英字名を正とする。
不要になった日本語名ファイルは手で消してよい（ZIPは削除を行わない）。

## 適用

F:\FRB_Apps に上書き → アプリ再起動 → Keyboarder Ex で
`F:\FRB_Apps\FRB_Launch\FRB_Assets\format_definitions_approval.json`
を指定して開く。

## 検証・未確認

- 契約テスト6/6 PASS（登録済み型の許可・未登録型の拒否・値の種類検証を追加）。
- 承認文書の view_def に対して viewDefFields / checkValue が通ることを確認。
- node --check PASS。
- Windows実機未確認: 文書が承認表として開く姿、承認ボタン実行。
- boolean toggle 直修正（38x22）はZIPに含めていない。
