# Box幅変更オブジェクト化 / Row・Column概念廃止（2026-12-31）

tamasub指示: 「Boxタグも幅変更できるオブジェクトにして、Row/Column概念をなくす方向、初期挿入状態の定義にする」

## 何が変わるか

- **容器はBoxだけ**。`<row>` / `<column>` タグは廃止。挿入メニューには
  Row（上下Box）/ Column（左右Box）として残るが、中身は初期状態の定義:
  - Row = `<box break-after>` 上段 ＋ `<box>` 下段
  - Column = `<box size=L>` 左側 ＋ `<box size=L>` 右側
- **Boxは文書オブジェクト**。コントロール・文章オブジェクトと同じ
  レイアウトフローに並び、右端バーで幅変更（ドラッグ／Shift+←→）、
  Enterで改行、Deleteで改行解除、バーで文字を打てば後ろに文章、
  矢印で文書カーソル移動、Shift+矢印でオブジェクト選択も同じ。
  左側AAの右端で改行すれば右側BBは下に来る。並びは改行だけで決まる。
- Boxの中・Fieldsetの中でも、入れ子Boxは同じ幅/改行操作で左右に並ぶ。
  内側コントロールのキーは外側Boxが奪わない（レイアウトマネージャ側でガード）。

## 幅の保存方法（属性を増やしたか）

新しい属性名は増やしていない。開き行に既存語彙のトークンだけが乗る:

```
<box size=L break-after>
```

`size=` / `break-after` は frb-markdown-flow（文章オブジェクト）と
同じトークン。書き手はレイアウトマネージャの操作（ドラッグ・Enter・
Delete）だけで、設定画面で属性を管理する形にはしていない。
トークンなし `<box>` は従来通りFULL幅。未知の属性（`width=300` 等）が
付いた行はBoxとして認識せず、原文のまま見える（大声）。

## 既存 row/column 文書の扱い

過去JSON無視方針で、互換読みは作っていない。`<row>` / `<column>` 行は
レイアウトとして読まれず、通常の文章として原文表示される（黙って
消えない）。中身のBox・コントロールはそのまま生きるので、タグ行を
消してBoxに size/break-after を付ければ移行できる。
`row_component/` / `column_component/` は未参照になった（ZIP上書きでは
削除できないためディスクには残る）。

## 変更ファイル

- `FRB_Studio/components/layout_core/layout_core.js`（kinds・テンプレート・開き行トークン解析/書換・renderBoxポート）
- `FRB_Studio/components/layout_core/layout_core.css`（Fieldset内フロー）
- `FRB_Studio/components/layout_core/README.md`
- `FRB_Studio/components/layout_core/tests/box_width_contract.test.mjs`（新規）
- `FRB_Studio/components/box_component/box_component.css`（Box内フロー）
- `FRB_Studio/components/markdown_editor/markdown_editor.js`（Boxをフロー内オブジェクトとしてマウント、layout patch保存、削除時break移譲、retained box内側保持）
- `FRB_Studio/components/markdown_editor/tests/layout_flow_contract.test.mjs`（Boxオブジェクト契約追加、旧Row/Column前提テスト更新）
- `FRB_Studio/components/component_layout_manager/component_layout_manager.js`（入れ子アイテムのキーを外側が奪わないガード）
- `FRB_Studio/components/component_layout_manager/component_layout_manager.css`（入れ子フォーカス時は内側バーだけ表示）
- `FRB_Studio/components/editor_contract/field_registry.js`（FRAME_KINDSからrow/column除去）
- `FRB_Studio/components/editor_contract/tests/field_registry_contract.test.mjs`
- `FRB_Studio/components/slash_menu/slash_menu.js`（挿入ラベル Row（上下Box）/ Column（左右Box））
- `TextBox_Component_Trial_v8.json`（ZIPルート、確認用）

## 検証

- 新規契約テスト `box_width_contract` 9件 pass（変更前は失敗確認済み）。
- `layout_flow_contract` 61件中59 pass。残り2件は変更前ベースでも同じく
  失敗する既存失敗（この環境ではvendor CodeMirrorをnpm版で代用。
  handle.tabIndex のアサーション等）。新規Boxテスト7件は全てpass。
- `component_layout_manager_contract` + `field_registry_contract` 38件 pass。
- `row_column_direction_contract` 3件 pass（挿入定義の向き固定として継続）。
- `node --check` 全変更JS通過。
- ベースはPC現行直読。Windows実機は未検証。

## 確認手順

ZIPを `F:\FRB_Apps` に上書き展開して再起動し、`TextBox_Component_Trial_v8.json` を開く。

1. 左側AA・右側BBが左右に並ぶこと。左側AA右端バーでEnter → 右側BBが下へ。Delete → 右に戻る。
2. 右端バーのドラッグ／Shift+←→で幅が変わり、保存後の原文が `<box size=...>` だけ変わること。
3. 上段・下段が上下、入れ子Box・Fieldset内Boxが左右に並ぶこと。
4. 右クリック → コンポーネント → Row（上下Box）/ Column（左右Box）挿入でBox初期状態が入ること。
5. 旧 `<row>` 行が原文のまま見えること。
6. Box内コントロール（既存Box節）の入力・Enter・矢印が従来通りで、外側Boxの改行に化けないこと。

## 未対応境界

- 表セル内・静的プレビュー（renderCell）ではBoxは従来通り全幅表示（幅トークンは効かない）。セル内挿入テンプレート自体はBox初期状態を入れる。
- Fieldset自体は幅変更オブジェクトにしていない（容器はBoxだけ、の指示通り）。
- Boxへのペースト挿入は文書カーソル位置への原文挿入として扱う（オブジェクト貼り付けの専用経路は未対応）。
