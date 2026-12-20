# Layout Manager Fix 2026-12-20

## 症状
TextBox Component Trial.json で TextBox（Form）が幅最小（ラベル切れ）になり、ハンドル／←→で戻せなかった。

## 原因（実測・PC現行確認）
- PC現行の Trial 文書: form_title は size なし（既定 M=220px）、break_after:true。
- 旧CSSは改行を `margin-right:calc(100% - 1px)` で表現し、旧JSは `flex:0 1 220px`（shrink=1）。
- 容器900pxなら overflow=219px を唯一の shrinkable item が吸収し、min-width:60px まで潰れる。
- ←→で size 分類を変えても margin が潰し続けるため制御不能に見えた。
- あわせてドラッグ下限60px・CSS min-width:60px は最小分類XS=80pxより狭く、ラベルが切れる幅だった。

## 修正（汎用・配置管理機構のみ）
- `flex:0 0 <幅>`（FULLも `0 0 100%`）。収まらない項目は潰れず次行へ wrap。
- 改行は `margin-right:auto`（行の残りを吸収して次項目を wrap）。
- ドラッグ下限はXS分類の実寸（dragFloor）。CSS min-width は `min(80px,100%)`。
- ラベルは `overflow-wrap:anywhere` で切れずに折り返す。
- ハンドルは幅14px・right:-6px（内側に8px残り、容器右端でも掴める）。

## 含まないもの
- Trial 文書（tamasubの操作状態を上書きしない）、boolean toggle 直修正38x22、承認済み資産。

## 適用
F:\FRB_Apps に上書き→アプリ再起動。削除なし。
確認: Trial を開き直すと form_title が220pxで表示され、改行のまま幅調整／←→／Delete解除ができること。

## 検証
- 契約テスト12/12 PASS（回帰4件追加）、node --check PASS。
- Windows実機未確認: 実際の見え方、ドラッグ感、改行解除後の並び。
