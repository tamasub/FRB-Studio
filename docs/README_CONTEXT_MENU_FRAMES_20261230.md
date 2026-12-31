# コンテキストメニュー改善と次フレーム対応（2026-12-30）

## 問いへの答え

Boxの中で右クリック → コンポーネントに
Box / Row / Column / Fieldset / Details / コメントしか出なかった理由は、
部品カタログ（slash_menu.js）にフィールド部品が無かったからではない。
登録済み戦略（TextBox / NumberBox / BooleanBox / ComboBox /
MultiSelect / DateBox / StringArray 等）は最初からカタログに
レジストリ駆動で並んでいたが、`allowed()` が
「Bodyエディタ（depth 0・非compact）でだけ許可」していたため、
Boxのセグメント編集（compact・nested）と、コントロール間の
文書カーソル子エディタでは全部除外されていた。

制約は「挿入先がフィールドサーフェスかどうか」に置き換えた。
許可されるのは次の3経路で、テーブルセルや通常の文章エディタは
従来通り除外される。

1. Bodyエディタ（トップレベル）
2. フレームのセグメント編集（`nestedFieldComponents`）
3. 文書カーソルの子エディタ（`blockInsertHost` が親サーフェスの
   境界へ splice する）

あわせて、フレームプレビューのコントロール間の空白で右クリック
した場合もメニューが開き、クリックした境界へ挿入される
（従来はレイアウトウィジェット内としてメニュー対象外だった）。

挿入されるソースは従来のBody挿入と同じ
`<!--textbox\n{JSON spec}\n-->` 形式で、spec は登録戦略の
`defaultField` / `defaults` から生成され、`dataPath` は `$`。
フィールド名の一意性は、セグメントやカーソル子エディタからでも
文書全体（親が渡す `fieldComponentBody`）に対して判定されるので、
Bodyに `text_value` があればフレーム内挿入は `text_value_2` になる。
型ごとの分岐はどこにも追加していない。

## 次フレーム（Row / Column / Fieldset）

Document Surface 共通化の上に、そのまま乗った。
変更は「どのフレームがオブジェクトを持てるか」の宣言1か所だけ:

- `claimedLines`（markdown_editor.js と field_registry.js で同一ルール）:
  box だけ透明 → box / row / column / fieldset が透明。
  囲まれるのは開始・終了タグ行と fieldset の legend 行だけ。
  子は再帰するので Row の中の Box、Box の中の Fieldset も同じ。
- `_layoutPreview`: セグメントがフィールドサーフェスになる条件を
  「自分と全祖先が上記フレーム」に一般化。サーフェスの `kind` は
  フレーム名（box / row / column / fieldset）になる。
- セグメント編集の host 受け渡しも同じ条件で一般化。

これで Fieldset / Row / Column の中でも、Boxと同じく
コントロールのライブ表示、文書カーソル、文章オブジェクト、
オブジェクト選択・削除、Caption直接編集、原文ボタン、
レイアウトバー、セグメント編集、右クリック挿入が効く。
Row直下に直接コントロールを置く形も、Row > Box > コントロールの
形も両方動く（Trial v6 に両方入れた）。

境界（今回やっていないこと）:

- **Diagram** の中は対象外。本文は Mermaid ソースであり、
  コンポーネント記号は図の文字として扱われる（従来通り全行 claim）。
- **Details** の中は対象外。HTMLブロックであり、レイアウト
  サーフェスではない。Details自体をフレーム内へ挿入することはできる。
- コントロールが1つも無いフレームのプレビュー（文章だけ）で
  右クリックしてもメニューは開かない。文章をクリックして
  セグメント編集を開けば、そこで右クリック挿入できる。
- フレーム内オブジェクト削除の Ctrl+Z は親文書の履歴で戻るが、
  カーソルはフレーム内へ復帰しない（Boxのときと同じ既知の境界）。

注意: 既存文書で Row / Column / Fieldset の中に書かれていた
`<!--textbox ...-->` は、今回から本物のコントロールとして
表示され、バインディング宣言・保存チェックの対象になる。
過去JSON互換は作っていない（方針通り）。

## 変更ファイル

- `components/slash_menu/slash_menu.js`
  - `allowed()`: フィールド部品の許可条件をサーフェス基準に変更
  - 挿入ソース生成を `fieldEntry` に切り出し、文書全体で
    フィールド名の一意性を判定（`nextField` に valueKind も渡す）
- `components/markdown_editor/markdown_editor.js`
  - `claimedLines`: フレーム透明化（field_registry と同一）
  - 右クリック: フレームグループの空白でもメニューを開き、
    境界（サーフェス＋位置＋前後）を捕捉。メニューの実行は
    ブロック部品だけをセグメントへ splice し、コピー/切り取り/
    貼り付け/インデント/テンプレート/探索系は出さない
  - `_groupInsertionBoundary`（旧 `_groupInsertionPoint` は
    Body用ラッパーとして残置）、`_insertSourceAtBoundary`
  - `_insertSnippetAtDocumentCaret`: フィールド部品とフレームを
    カーソルのサーフェスへ挿入（Bodyは従来通りカタログ適用）
  - `insertComponent`（＋部品ピッカー）: Box以外のフレーム内
    カーソルでも境界へ挿入
  - フレームセグメントプレビュー/セグメント編集の一般化、
    文書カーソル子エディタへ host と全文アクセサを受け渡し
- `components/editor_contract/field_registry.js`
  - `claimedLines`: 同上（scan / declarations がフレーム内を見る）
- テスト: `layout_flow_contract.test.mjs`（+5件、旧境界の2件を
  新仕様に更新）、`field_registry_contract.test.mjs`（フレーム
  全種＋Diagram除外に更新）
- `TextBox_Component_Trial_v6.json`（ZIPルート）: v5 に
  Fieldset / Row（Box×2と直下）/ Column のコントロールを追加

## 検証

- 変更前再現: Boxセグメントとカーソル子のメニューに
  フィールド部品が出ないこと、Fieldset/Row/Column/Row>Box の
  scan が空であることをスクリプトで確認してから直した。
- 変更後: layout_flow 52/54（失敗は変更前からある2件のみ:
  `field input is value editing...` の tabIndex 期待値と
  `Form arrows step adjacent handles...`）、field_registry 8/8。
- Trial v6 の本文を実レジストリ＋layout構造で scan し、
  フレーム内8フィールド全部が拾われ、エラー0件を確認。
- Windows実機（WebView2 / IME / Rowの見た目）は未検証。

## 実機確認手順

1. ZIPを `F:\FRB_Apps` に上書き展開して再起動する。
2. `TextBox_Component_Trial_v6.json`（ZIPルート直下）を開き、末尾で:
   - Fieldset / Row / Column のコントロールがライブ表示され、
     値が入っていること。入力して保存・再読込で残ること
   - 各フレームの文章をクリック → セグメント編集で右クリック →
     コンポーネントに TextBox 等が出て、挿入できること
   - コントロール間の空白をクリック → 文書カーソル → 右クリック →
     TextBox を挿入すると、その境界に入ること
   - コントロール間の空白（プレビュー）で右クリック → 挿入できること
   - Row直下コントロールの見た目（横並びの崩れが無いか）
   - BodyとBoxの従来操作（カーソル、Enter、Delete、Caption編集）も確認
