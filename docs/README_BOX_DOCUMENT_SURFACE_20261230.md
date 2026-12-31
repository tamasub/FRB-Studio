# 文書カーソルと文章オブジェクトの共通化（Body / Box、2026-12-30）

## 問いへの答え

Boxタグの中がMarkdownエディターモードになっていなかった理由は、
文書カーソルと文章オブジェクトの仕組みが「Body（トップレベル）の
CodeMirror文書の中のグループ」という前提で書かれていたから。
エントリの列も、グループ判定も、ソースの書き換えも、全部
`_fieldComponentMarks` と CodeMirror の mark/range を直接見ていた。
Boxプレビューは別実装で、コントロールをマウントするだけだった。

そこで、仕組みを複製せず、**文書サーフェス（Document Surface）**
という契約に切り出した。

## 共通化の設計

エントリ（コントロール／文章オブジェクト）は共通の形を持つ:

- `raw` / `spec`（または `flow` + `text` / `breakAfter` / `mode`）
- `wrap`（DOM）、`groupKey`（空白行だけでつながる連続オブジェクト＝1グループ）
- `range()` / `canEdit()` / `replace(next)` — サーフェスのソース座標で
- `surface` — 自分がどのサーフェスにいるか

サーフェスが知っているのは4つだけ:

- `entries()` — 現在のエントリ列（再描画で作り直されるので同一性は序数）
- `replaceRange(from, to, replacement, origin)` — ソースの splice
- `notify(entry)` — リサイズ通知
- `outside(index, side, outside)` / `leave(from)` — 端から出る／最後の
  オブジェクトを消したときの着地

サーフェスは2つ:

- **Body**: トップレベルのグループ mark。座標はこの文書の
  CodeMirror 位置、`replaceRange` は `cm.replaceRange`、
  外に出たら前後の通常Markdown行へ。
- **Box**: レイアウトセグメント文字列。座標はセグメント内の行、
  `replaceRange` はセグメントを splice してレイアウトブロックへ
  戻す（親文書への書き込みは従来の `replaceSegment` のまま）。
  端では `<box>` のソース行へ逃げず、境界で止まる。

この契約の上に、次が**1つのコード**で Body / Box 両方に効く:

- `_openFlowMarkdown`（文書カーソル、ドラフト、Enter空白行/分割、
  Delete/BS、矢印・上下移動と目標カラム、Shift+矢印の
  オブジェクト選択、Ctrl+C/X、オブジェクト貼り付け）
- `_deleteDocumentUnit` / `_deleteDocumentObjects`
- `_fieldBoundary` / `_fieldVertical`（境界矢印・バーの上下・
  バーで文字入力して文章開始）
- 空白クリック／左余白クリック（`_bindDocumentRowEmptyClick` /
  `_bindDocumentRowMarginClick`）
- コントロールのマウント（`_mountFieldComponent`: host
  read/write/subscribe、設定、Caption直接編集、原文ボタン、
  レイアウトバー）— Box側にあった複製マウントは削除
- 文章オブジェクトの束縛（`_bindFlowEntry`: 枠なし・設定ボタン
  なし・自動幅・クリックでその場編集）

ついでに、Boxセグメントエディタ（文章チャンクをクリックして開く
子エディタ）でも空白クリックと境界ブリッジが効くようになった。
深度ガードで止めていたが、コンテナが存在するのはサーフェス上
だけなので、ガード自体が不要だった。

## Boxの中でできるようになったこと

- コントロール前後の文書カーソル点滅（境界矢印、バーの文字入力含む）
- コントロール間の空白／左余白クリックでカーソル
- 文字入力でコントロールの間に文章オブジェクト開始
- Enterで改行／空白行、Delete/BSでオブジェクト・改行削除
- Shift+矢印でオブジェクト選択 → Delete/BS、Ctrl+C/X、貼り付けで復帰
- 上下矢印の真下/真上移動（目標カラム保持、オブジェクト内は先頭着地）
- 文章オブジェクトのクリックその場編集（枠なし）

普通の文章チャンク（見出し・段落）は従来通りクリックで
セグメント編集が開き、Bodyで段落がグループを分けるのと同じく
オブジェクトグループの境界になる。カーソルは文章チャンクを
飛び越えず、セグメント端で止まる。

## まだやっていないこと（境界）

- Row / Column / Fieldset の中は未対応（Boxのみ）。それらの中の
  Boxも従来通り拾わない。Boxの中のFieldsetセグメントも対象外。
- Box内での右クリックメニュー（コンポーネント挿入）は未対応。
  部品ピッカー（＋部品）でBox内カーソル位置へBox/Fieldsetを
  挿入することはできる。
- Box内オブジェクト削除のCtrl+Zは親文書の履歴で戻るが、
  カーソルはBox内へ復帰しない。
- 複数のBoxがある文書で、あるBoxの最後のオブジェクトを消すと
  サーフェスの序数がずれて着地がフォーカスのみになる場合がある
  （別のBoxを誤って開くことはない）。

## 検証

- 契約テスト追加（layout_flow、+7件）: Box内カーソルの境界矢印・
  空白クリック・左端クリック、文字入力で文章挿入、Enter空白行、
  Delete/BS、Shift選択→コピー/削除/貼り付け、文章チャンクの
  グループ分離と端クランプ、文章オブジェクトのクリック編集、
  上下移動、セグメントエディタ内の空白クリック。
- 変更前ベースライン（PC現行ファイルで実行）: layout_flow
  40/42、field_registry 8/8。失敗2件は変更前からあるもの
  （`field input is value editing...` の tabIndex 期待値と
  `Form arrows step adjacent handles...`）。
- 変更後: layout_flow 46/49（新規7件すべて合格、失敗は
  ベースラインの2件のみ）、field_registry 8/8。
- Windows実機（WebView2 / IME）は未検証。

## 実機確認手順

1. ZIPを `F:\FRB_Apps` に上書き展開して再起動する。
2. `TextBox_Component_Trial_v5.json`（ZIPルート直下）を開き、
   末尾のBoxで:
   - TextBoxとNumberBoxの間の空白をクリック → カーソル点滅 →
     文字入力 → 間に文章が入る → 保存・再読込で残る
   - コントロール入力の右端で→キー → カーソルが外に出る
   - Enterで空白行、Shift+→で選択してDelete、Ctrl+Zで戻る
   - 文章チャンク（見出し／末尾の文章）クリックは従来通り
     セグメント編集が開く
   - トップレベル（Body）の操作が従来通りかも合わせて確認
