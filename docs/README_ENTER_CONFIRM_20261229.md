# Enterは確定のみ（Caption / 単一行TextBox）2026-12-29

## 症状

- Caption直接編集で入力はできるが、Enterで確定せず改行が発生する。
- TextBox内（単一行）でもEnterで改行が発生する。

## 原因

`component_layout_manager` の wrap capture keydown が、部品内の
単一行inputのEnterを先に奪い、`break_after`（改行）／境界越えに
変換していた。Captionのインライン編集inputも部品wrapの中にあるため、
同じcaptureに奪われ、インライン編集側の「Enterで確定」ハンドラに
届かなかった。

## 修正

- `component_layout_manager.js`
  - 単一行input内の素のEnterは layout の対象外（`layoutKeyAction` が
    null）。改行済みでも境界を越えない。改行操作は緑バー
    （handle/frame Enter）、Shift+Enter、二重クリックに集約。
  - インライン編集セッション（`data-frb-inline-edit` 印の付いた
    input）からは全キーを譲る。Enter確定だけでなく、Shift+Enterの
    改行切替、キャレット端の矢印による境界ジャンプ、文字入力による
    文章開始も、Caption編集中は発生しない。
- `markdown_editor.js`
  - `_inlineTextTarget` の編集inputに `data-frb-inline-edit="true"` を
    付ける。Captionに限らずインライン編集全般の印。
- `string_field.js`（TextBox）
  - 素のEnterは確定のみ：preventDefault＋notify＋blur。
    IME変換中Enter、修飾キー付きEnter、Shift+Enterは確定にしない。
- `number_box.js`
  - 同じ単一行の規則。Enterでblurし、既存のblurハンドラが
    整形表示を確定する。
- 副次効果: `multi_select` のinput Enter（候補リストを開く）は
  layout captureに奪われていたが、部品に届くようになる。

## 変わらないもの

- 緑バー（handle/frame）Enter：改行。改行済みなら境界越え
  （次の文書行／次フィールド）。
- Shift+Enter：部品内のどこからでも改行切替（Caption編集中を除く）。
- 単一行input末尾のDelete：改行解除。キャレット端の矢印：境界移動。
- 緑バーでの文字入力：直後の文章開始。

## 検証

- `component_layout_manager_contract.test.mjs` 28/28 pass
  （単一行Enter確定のみ、バーEnter境界越え、インライン編集が
  全キーを所有、を追加・更新）。
- `multi_select_contract.test.mjs` にCaption印と単一行Enter確定の
  表明を追加（実行はフルツリー側）。
- 全変更JS `node --check` 通過。string_field は fake DOM で
  Enter→blur、IME/Shift+Enterでは blur しないことを確認。
- 未検証: Windows実機（WebView2/IME/クリック）。特にCaption Enterで
  確定して改行しないこと、TextBox Enterで確定（blur）して改行
  しないこと、IME変換確定Enterで blur しないこと。

## 適用

ZIPを `F:\FRB_Apps` に上書き展開してアプリ再起動。
