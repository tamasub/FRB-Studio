# Layout Markdown Delete Fix（2026-12-20）

Markdownエディターで年齢（Markdown）の後ろでDeleteキーを押しても金額が一行にならない不具合の修正。

## 実測した原因（2つ重なっていた）

1. **キー判定**: 単一行入力欄ではDeleteが一律「文字編集」扱いで、配置操作にならなかった（現行コードで `layoutKeyAction({key:'Delete',targetKind:'single-line'})` → `null` を確認）。
2. **Markdown側の実体**: PC現行のTrial文書で年齢フェンスには `break_after` が無く、金額フェンスとの間には空行がある。各フェンスがCodeMirrorの独立したブロックウィジェットだったため、改行の実体はその空行で、`break_after` を消しても見た目は変わらなかった。配置スペーサーもMarkdown側では挿入先のflexフローが無く効いていなかった。

ついでに回帰も発見: WrapFix/Cursorで、BreakFixで入れたShift+Enter改行切替・コントロールでのDelete・ハンドル二重クリック・キー対象の最近接判定が落ちていた（PC現行はCursor版とバイト一致を確認）。

## 変更

- `components/component_layout_manager/component_layout_manager.js`
  - 単一行入力欄で、キャレットが末尾（選択なし）のDeleteは改行解除。前方に文字があるDelete・Backspace・矢印は文字編集のまま。縦バー＝コンポーネントの後ろのカーソル、という姿に合わせた。
  - Shift+Enter改行切替（全フォーカス位置）、コントロール（toggle/checkbox/radio/歯車）でのDelete/Backspace解除、ハンドル二重クリック切替、キー対象の最近接判定（contenteditable祖先に引きずられない）を復旧。
  - カーソル表示（フォーカス時のみ点滅・色・選択不可）と改行スペーサーは維持。
- `components/markdown_editor/markdown_editor.js`
  - 空行だけで隔てられた連続する項目フェンスを1つの `frb-layout-flow` グループとして描画。Form側と同じく、初期は改行なしに並び、`break_after` が改行を決める。空行は原文に残る（グループの置換範囲内）。
  - 文章が間にあるフェンスは別グループのまま。原文編集・歯車設定・値の書き戻しはフェンス単位の部分範囲で従来通り。
  - 変化のない配置パッチ（`break_after` が無い項目の後ろでDelete）はフェンスを書き換えない。
  - 配置パッチでグループが再構築されても、フォーカスとキャレット位置を同じ項目へ復帰させる（Enter/Deleteを続けて操作できる）。
- 契約テスト: 配置管理21件（末尾Delete・Shift+Enter等を更新）＋Markdown配置フロー3件を新規追加
  （`components/markdown_editor/tests/layout_flow_contract.test.mjs`、fake DOM/CodeMirrorで
  グループ化→Deleteで一行→Enterで改行→再描画・フォーカス復帰を確認）。

## 確認の姿（TextBox Component Trial.json）

- Markdown側の連続コンポーネントが初期サイズで並ぶ。年齢と金額は改行なしなので一行に並ぶ（金額が収まらなければ次の行へwrap）。
- 年齢の入力欄末尾でEnter → 金額が次の行へ。Delete（末尾）→ 金額が同じ行へ戻る。Shift+Enterでも切替。
- 保存→再読込で `break_after` の姿が再現される。

## 適用

`F:\FRB_Apps` に上書き→アプリ再起動。削除なし。boolean toggle直修正38x22・承認済み資産・Trial文書は含めていない。

## 検証・未確認

- 契約テスト24/24 PASS（配置管理21＋Markdownフロー3）、変更JS `node --check` PASS。
- Windows実機未確認: Markdown側の並びの見え方、年齢の後ろでDelete/Enter、保存→再読込の再現、原文編集・歯車の動作。旧表示のままならWebViewキャッシュを疑うこと。
