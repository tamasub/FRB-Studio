# 文章オブジェクトの初期位置（2026-12-31）

tamasub報告（行間詰めZIP適用後のスクショ）:
「aaaaとbbbbの位置がおかしい。カーソルをおくと正常の位置にもどる。
読込直後（プレビュー直後）が少し位置がたかい。よろしく。」
Box内で、文章オブジェクトが隣のコントロールの値行ではなく
キャプション行あたりの高さに表示され、カーソルを置くと揃う。

## 原因（実測、headless Chromium＋実CSS＋実alignDocumentRows）

スクショの並び（aaaa＋キャプション付き日付、明示改行、
bbb＋キャプション付き数値）を実CSSで再現し、現行コードの
順序どおりに測った:

1. Box/Fieldset内部（フレームセグメント）の行揃えは、プレビューを
   組み立てた直後の `requestAnimationFrame` で一度だけ走る。
2. 文書の画面外の行にあるBoxは、CodeMirrorがその行を描画するまで
   DOMに挿入されていない。rAF時点ではコンテナが未接続
   （`isConnected=false`）で、`alignDocumentRows` は何も測らずに戻る。
3. スクロールで挿入されたあと、揃え直す仕組みがフレーム内部には
   無かった。カーソル配置（`_openFlowMarkdown` の resize）が
   初めて align を走らせるので、そこで正常位置に「戻る」。

実測値（13px文書）:

| 状態 | aaaa上端と値アンカー上端の差 | marginTop |
|---|---|---|
| 挿入直後プレビュー（現行） | aaaaが20.2px高い（キャプション18.2px＋余白2px） | なし |
| カーソル配置のalign後 | アンカー上端+2.8px（29.5pxのアンカーに24pxの文章行を中央揃え） | 23px |
| 修正後プレビュー（挿入時align） | アンカー上端+2.8px（カーソル後と同一） | 23px |

bbbも同じ20.2px高い状態で、同じalignで揃う。
Body側のグループは既に ResizeObserver で挿入・サイズ変化を
見張ってalignしていたためこの症状が出ず、フレーム内部だけが
rAF一回きりだった、という非対称が原因。

## 修正（汎用）

`_boxSegmentPreview`（Box / Fieldset 内部、入れ子含む全フレーム
セグメント共通の経路）に、Body側と同じ ResizeObserver の
見張りを付けた:

- コンテナのサイズが変わるたび（＝挿入されたとき、幅が変わって
  行が組み替わったとき、キャプション高さが変わったとき）に
  `alignDocumentRows` を走らせる。同じサイズの再通知では何もしない。
- 空カーソル（overlay）がこのセグメント内にある場合は、Body側と
  同じくカーソル位置も追従させる。
- alignで高さが変わった場合に親のCodeMirror markへ届くよう、
  接続済みのときだけ既存の `notify`（frb-diagram-resize経路）を呼ぶ。
- 見張りはセグメントの寿命に紐付けた: プレビュー再構築・
  セグメント編集開始（disposeInterior）・表面の破棄
  （`_retainBoxSurfaces` で落ちた表面）で disconnect する。

特定の文書・Box名・文章内容に依存する分岐はない。新しい属性も
増やしていない（見張りはノード上の内部参照のみ）。
boolean toggle 38×22、choice_combo のインターフェース、
カーソルの高さ・位置の決め方は不変。CSSは変更していない。

## 変更ファイル

- `FRB_Studio/components/markdown_editor/markdown_editor.js`
  （フレームセグメントのResizeObserver見張り＋破棄時のdisconnect）
- `FRB_Studio/components/markdown_editor/tests/layout_flow_contract.test.mjs`
  （契約テスト1件追加）
- `TextBox_Component_Trial_v17.json`（ZIPルート、確認用）

## 検証

- 追加した契約テスト（セグメント挿入時にカーソルなしで
  marginTop 23pxに揃う／同サイズ再通知で不変／破棄でdisconnect）は
  修正前に失敗（見張りが存在しない）、修正後pass。
- `layout_flow_contract` + `component_layout_manager_contract`
  123件中121 pass。残り2件（field input ArrowRight /
  Form arrows）は修正前ベース（122件中120 pass）でも同じく失敗する
  既存失敗。新規失敗なし。
- `node --check markdown_editor.js` OK。
- headless Chromium実測は上表の通り。
- ベースはPC現行直読。前回ZIP
  （`FRB_RowSpacingTighten_20261231_diff.zip`、Trial v16）適用済みを
  `markdown_editor.css` / `layout_flow_contract.test.mjs` の
  ハッシュ一致で確認し、変更対象はPCから直接取得した
  `markdown_editor.js` とテストを基にした。
- Windows実機は未検証。

## 確認手順

ZIPを `F:\FRB_Apps` に上書き展開して再起動し、
`TextBox_Component_Trial_v17.json` を開く。末尾「確認 v17」の
手順1（開いてすぐクリックせずスクロールし、aaaa/bbb/ccccが
入力欄の行に揃っている）、手順2（カーソル・編集で跳ねない）、
手順3（v16行間・toggle・セグメント編集の回帰）を確認する。
特に「開いた直後、遠くまでスクロールして初めて表示されるBox」
で見てほしい（今回の発生条件）。

## 未対応境界

- ResizeObserverが無い環境では従来どおりrAF一回きりになる
  （WebView2/Chromiumにはある）。
- Body側グループの見張りは既存のまま。今回触っていない。
- 表セル内など、フレームセグメント経路を通らない表示は対象外
  （そこでは文章オブジェクトとコントロールが同じ行に並ばない）。
