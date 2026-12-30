# コンポーネント識別をコメント記号ベースへ（2026-12-30）

Box の中に TextBox 等を入れる前段のスモールステップ。``` フェンスは
入れ子で壊れるため、まず「部品の識別記号」だけをコメント記号ベースに
変更した。Box 入れ子そのものは次ステップで、今回は未対応。

## 新しい形式

フィールド部品（`<!--` の直後に部品名、スペースなし）:

```text
<!--textbox
{
  "dataPath": "$",
  "field": "text_value",
  "type": "text",
  "caption": "名前",
  "size": "M"
}
-->
```

文章オブジェクト（メタデータは開始行、本文が中。単一行固定が現行仕様）:

```text
<!--frb-markdown-flow break-after mode=single_line
cccc
-->
```

本物のコメント（`<!--` の次がスペース。これだけがコメント部品）:

```text
<!-- コメント -->
<!-- 
複数行コメント
-->
```

## ルール詳細

- 識別は記号だけを見る。`<!-- `（スペースあり）＝コメント、
  `<!--部品名`（スペースなし）＝部品。部品名は `[a-z][a-z0-9-]*`。
- フィールド部品の JSON 内に `-->` が入る場合（caption 等）は
  `--\u003e` と書く。`source()` が自動で逃がし、`JSON.parse` で
  元の文字に戻るので往復は正確。
- 文章オブジェクトの本文に `-->` が入る場合は `--&gt;` と書く。
  `flowSource` が自動で逃がし、読み取りで戻す。本文に元からある
  `--&gt;` / `&gt;` 等は `&amp;` 側を先に逃がすので往復は正確。
- 文章オブジェクトの `size=` は書かない方向（自動幅）。既存の
  `size=S` 等は読める。V3 変換でも `size=` は落とした。
- 未登録の部品名（例 `<!--unknown-box ... -->`、`<!--todo-->`）と
  壊れた JSON は、従来通りエラー表示（error entry）で大声になる。
  スペースなしの `<!--name` は「部品の主張」として扱うため、
  普通の HTML コメントのつもりならスペースを入れること。
- コードフェンス（``` / ~~~）の中、実コメントの中、レイアウト
  （Box 等）・note・html・表の中にある部品記号は拾わない。
  Box の中に入れた部品が部品として認識されるのは次ステップ。
- 終了記号 `-->` が無い部品・コメントは部品／コメントにならず、
  普通の文章として見えたままになる（壊れた記法を隠さない）。
- コメントの複数行 serialize は `<!-- \n...\n-->`（スペース保持）。
  旧形式の `<!--\n...\n-->`（スペースなし改行）はもうコメントでは
  ない。
- 標準 Markdown エクスポートでは文章オブジェクトは通常の文章に
  展開される。フィールド部品は `<!--textbox ... -->` のまま残る
  （標準レンダラでは HTML コメントとして見えない。原文には残る）。

## 旧形式は読めなくなる（過去 JSON 無視方針）

- 旧 ```textbox / ```frb-markdown-flow フェンス形式の文書は、
  部品として認識されなくなる（普通のコードブロックとして表示）。
  V2（TextBox Component Trial v2.json）は旧形式のまま残るので、
  開いても部品は出てこない。確認は V3 で行うこと。
- `text_after` 移行も新形式の部品に対してだけ働く。

## 変更ファイル

- `FRB_Studio/components/editor_contract/field_registry.js`
  parse / source / scan をコメント形式へ。登録キーは `name` が
  現在の言葉で、旧 `fence` も受け付ける（既存部品の登録と
  slash_menu の `K.fence()` 参照はそのまま動く。strategy には
  `name` と `fence` の両方が同じ値で入る）。
- `FRB_Studio/components/markdown_editor/markdown_editor.js`
  documentStructure のコメント／部品判定（`components` マップ追加、
  部品行は fences マップにも `fence:false` で入れて占有を伝える）、
  flowSource / flowRuns、貼り付け判定、export / analyze、
  _syncFieldComponents への full structure 渡し。グループ化・
  カーソル・選択削除・コピーは block start/end が同じなので従来通り。
- `FRB_Studio/components/comment_component/comment_component.js`
  parse は `<!-- ` のみ、serialize 複数行は `<!-- \n...`。
- テスト: layout_flow（モック registry を新形式へ＋識別／`-->`
  往復／フェンス内不拾いの追加）、comment_component（新ルール）、
  field_registry 契約テスト新規追加。
- `TextBox_Component_Trial_v3.json`（ZIP ルート直下）
  V2 コピーをベースに body 内の全フェンスを変換。フィールド 15 件・
  文章オブジェクト 28 件、spec 一致・本文／break／mode 一致を
  機械確認済み（flow の `size=` のみ意図的に落とした）。
  データ値はそのまま。view_def の name / caption と見出しだけ v3 表記。

## 適用手順

1. この ZIP を `F:\FRB_Apps` へ上書き展開する。
2. アプリを再起動する。
3. `F:\FRB_Apps\TextBox_Component_Trial_v3.json` を開く。

実機確認の観点: 部品 15 件と文章（cccc / dd 等）が V2 と同じ並びで
出ること、Enter / Delete の改行操作、Shift+矢印選択→Ctrl+C→
貼り付けで部品として戻ること、右クリック／スラッシュから部品追加
（原文が `<!--textbox` 形式になること）、`<!-- コメント -->` が
コメントとして出て部品と混ざらないこと、保存→再読込で値が保たれる
こと。

## 検証（VM 側、Windows 実機未検証）

- `node --check`: 変更 JS / テスト全件 OK。
- 契約テスト最小ツリー実行: layout_flow + comment_component +
  field_registry = 60 件中 58 件 pass。失敗 2 件
  （field input ArrowRight、Form arrows）は変更前から同じ最小
  ツリーで失敗していた既知分で、本変更による新規失敗ではない。
- V3 機械確認: 旧部品フェンス残存ゼロ、scan 部品数 15・flow 数 28
  が V2 と一致、spec 全件一致、データ値一致。

## 未検証・注意

- Windows 実機（WebView2 / IME 含む）は未検証。上記観点で確認を。
- Box の中への部品入れ子は未対応（次ステップ）。レイアウト内の
  部品記号は今は拾わない。
- 表セル内・Details 内など、占有ブロックの中の部品も拾わない
  （従来のフェンス形式と同じ扱い）。
- 部品の原文編集で `<!--textbox` のスペース有無を変えると、
  コメント／部品の判定が変わる（それが識別ルールそのもの）。
