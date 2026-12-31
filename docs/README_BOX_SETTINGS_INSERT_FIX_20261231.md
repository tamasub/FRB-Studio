# Box右上の設定ボタン / コントロール入りBoxへのBox挿入で崩れる件（2026-12-31）

tamasub報告（Trial v10適用後）: 「おっとずれた。Boxとかも
マークダウンエディターとおもっている。設定ボタンがでていない。
Boxの中に日付テキストbox挿入後、同じBoxの中にBoxを挿入しようと
すると壊れる。なぜ？確認お願い」

## 原因

- **設定ボタン**: Body右上の⚙はホスト（`markdown_field.mjs`）の
  バーにだけあり、Box/Fieldsetのフレーム描画
  （`_layoutPreview`）の右上クラスタは⧉（コピー）と<>（原文）
  だけだった。Boxもマークダウンエディターのサーフェスなのに、
  その入口がフレーム側に無かった。
- **壊れる**: 挿入そのもの（原文の継ぎ足し）は全経路で正常だった。
  右クリック境界・文書カーソル・セグメント編集のどれでも、
  日付＋テキスト入りBoxへBoxを入れると原文は正しく入れ子になる
  （契約テストで確認）。壊れていたのは高さの通知で、2か所あった。
  1. 文書オブジェクト群の `ResizeObserver` が幅しか見ておらず、
     同じ幅で背が高くなる変化（Box内へBox挿入）を
     CodeMirrorへ通知しなかった。後続行が古い高さのまま残り、
     伸びたBoxと重なって表示が崩れる。
  2. フレーム（Box）オブジェクトのwrapには高さ変化シグナル
     （`frb-diagram-resize`）の転送が無かった。フィールド
     コンポーネントと単独ウィジェットにはあったが、文書
     フロー内のBoxエントリだけ欠けていた。

## 何が変わるか

- BoxとFieldsetの右上クラスタに⚙（マークダウンエディターの
  設定）が⧉・<>と並んで出る（hover/focus-within表示は従来の
  クラスタと同じ）。開くのはBody右上⚙と**同じダイアログ**で、
  枠線off/on・箇条書き記号・保存先（localStorage）・他エディタ
  同期は既存の仕組みをそのまま使う。二重化なし。
  入れ子Box・セグメント編集中の内側フレームも同じ⚙を持つ。
  Diagramはマークダウンサーフェスではないので対象外。
- 高さ通知の汎用修正: 群のResizeObserverは幅・高さのどちらが
  変わってもCodeMirrorへ再計測を通知する。フレームエントリは
  高さ変化シグナルを親サーフェスへ転送し、Bodyのマークまで
  連鎖する。Box個別の特別扱いではなく、フレーム共通の経路。

## 変更ファイル

- `FRB_Studio/components/markdown_editor/markdown_editor.js`
  （フレーム⚙、高さシグナル転送、ResizeObserverの高さ判定、
  セグメント子エディタへの設定ポート継承）
- `FRB_Studio/components/generic_editor/markdown_field.mjs`
  （既存ダイアログを開くポート `onOpenSettings` をエディタへ渡す）
- `FRB_Studio/components/markdown_editor/tests/layout_flow_contract.test.mjs`
  （契約テスト3件追加）
- `TextBox_Component_Trial_v11.json`（ZIPルート、確認用。
  日付＋テキスト入りBoxと手順を末尾に追加）

## 検証

- 追加した契約テスト3件（フレーム⚙／コントロール入りBoxへの
  Box挿入＋高さ通知／高さだけの変化の通知）は修正前に全て
  失敗、修正後は全てpass。挿入の原文・順序・入れ子自体は
  修正前から正常であることも同テストで確認した。
- `layout_flow_contract` 78件中76 pass。残り2件
  （field input ArrowRight / Form arrows）は修正前ベースでも
  同じく失敗する既存失敗。
- `component_layout_manager_contract` 32件 pass。
- `node --check` 変更JS/mjs通過。
- ベースはPC現行直読。前回ZIP
  （`FRB_BoxBorderSpacingSettings_20261231_diff.zip`）は適用済みで、
  `markdown_editor.js` のハッシュ一致を確認した。
- Windows実機は未検証。特に「壊れる」がこの高さ通知の欠落で
  説明できるか（重なり・崩れの再現解消）は実機確認が要る。

## 確認手順

ZIPを `F:\FRB_Apps` に上書き展開して再起動し、
`TextBox_Component_Trial_v11.json` を開く。末尾「確認 v11」の
手順1〜2（Box右上⚙で枠線off/on、日付＋テキスト入りBoxへ
Box挿入して後続行と重ならない）を確認する。

## 未対応境界

- ⚙は既存クラスタと同じhover/focus-within表示。常時表示では
  ない。入れ子Boxでは外側・内側両方のクラスタが右上に出るため、
  hover時に近接して見える場合がある（⧉・<>も従来通り）。
- 表セル内・静的プレビューなど、ホストの設定ポートが無い
  場所のフレームには⚙が出ない（Bodyの⚙も無い場所と同じ）。
