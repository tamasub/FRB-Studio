# 資産承認トグル化（2026-12-20）

承認をトグルにした。フッター「資産を承認」ボタンは廃止（重複回避）。

## 姿

- 承認状態はBoolean項目 `approved`。boolean_boxのtoggle
  （control:toggle）で見せる。OFF=未承認、ON=承認済み。
  文書にはtrue/falseが記録されるだけ（front matter `approved` も真偽値）。
- トグルを倒すと、ホスト（editor.js）がmountで渡す `runAction` ポート経由で
  共通Forger action `asset.approve` が走る。
  - ON: 資産 `approval` に承認者tamasub・日時・内容ハッシュを書く。
  - OFF: 承認取り消し。`approval` は未承認に戻り、承認者・日時は空になる。
- 資産内容が承認後に変わったら、文書がtrueでもトグルはOFF表示になる
  （資産が正本。getValueもfalseを返すので、次回保存で文書もfalseになる）。
- フッターボタンは出さない。action定義に `button:false` を足し、
  document_coreがregistered_actionsへ渡し、editor.jsがボタン生成を省く汎用形。
  アクション自体はトグルから実行できる。

## 実機不具合の修正

- 表の二重表示: 承認文書body内の ```asset-approval フェンスを除去。
  表はForm側の1つだけ。
- 赤字「データソースとして接続できません: approval_status」:
  フェンス接続先がForm項目と所有競合していたのが原因。フェンス除去で解消。
- approval_statusの生テキスト欄: Boolean項目 `approved`＋トグル化で解消。
  文書プロパティ側も `approved: false` の真偽値になった。

## 変更ファイル

- `FRB_Studio/components/asset_approval/`（js/css/README/契約テスト）
  valueKind boolean、boolean_box toggle内蔵、runActionポート。
- `FRB_Studio/components/generic_editor/editor.js`
  Strategy mountへrunActionポート、`button:false` のボタン生成省略。
- `FRB_Studio/components/generic_editor/document_core.mjs`
  registered_actionsへbuttonフラグ伝達。
- `FRB_Launch/FRB_Assets/format_definitions_approval.json`
  approved真偽値、フェンス除去。日本語名ファイルを開いている場合は
  英字名ファイルを開き直すこと（旧ファイルは手で消してよい）。
- `FRB_Launch/defaults/forger_actions.json` button:false、approved真偽値プロパティ。
- `FRB_Launch/src/assets/approve.py` OFF=承認取り消し。

boolean_box.css（toggle直修正38x22）は含めていない。

## 検証・未確認

- 契約テスト7/7 PASS（登録boolean化、表生成、ハッシュ、承認状態、
  options_core登録型許可、承認文書の真偽値・単一表・button:false）。
- fake DOMスモーク: 初期OFF→ONでgetValue true＋asset.approve呼び出し、
  OFFでfalse＋再呼び出しを確認（boolean_box不在時のフォールバック経路）。
- approve.pyスモーク: approved trueで承認記録、falseで取り消しを確認。
- 変更JS node --check PASS、py_compile PASS、JSON parse確認。
- Windows実機未確認: トグルの見え方、ON/OFFでのネイティブ実行確認と
  資産書き込み、自動保存、再読み込み後のトグル表示。
  アクションをキャンセル/失敗した場合、文書のトグルは倒した側に残る
  （再読み込みで資産側の状態に揃う）。
