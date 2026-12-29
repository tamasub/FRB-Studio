# editor.js 旧型分岐の削除（2026-12-29）

tamasub指示: 「editor.jsのいやなif文消しちゃおう。objectArrayは置いておく。過去JSONは無視。」

## 消したもの

- `buildField` の旧分岐全部
  - `boolean` → 有効/無効 `<select>` 直接生成
  - `select` → optionsから `<select>` 直接生成
  - `stringArray` → 素 `<textarea>`（改行区切り）
  - その他 → `<input type=text|number>`（未知型が黙ってtext化していた）
- `gather()` のホスト側型変換（boolean文字列→真偽値、number文字列→数値、
  stringArray文字列→配列）。部品の `getValue()` が型付きJSON値を返し、
  `checkValidity()` が未完成入力の門番なので、二重所有を解消。
  必須文字列チェックと妥当性チェックは残置。
- 情報フィールド（readonly textarea）の「直前selectを探して?トグル」分岐。
  select生成が無くなり死にコード化。コントロール横のガイダンスは
  help_button部品（guidanceプロパティ）が標準。情報フィールド自体は
  visibleWhenに従って表示するだけに単純化。

## 未知型は大声エラー

registry部品でもobjectArrayでもないfieldは例外:

```
<caption>: 未対応のField Type: <type> (control: <control>)
```

- `select` / `datetime` / `chat` / `json` / type無し等はここで落ちる。
  移行先は combobox 等の登録済み型（過去JSONは無視の方針）。
- booleanの未知control（handlesFieldが拒否）もここで落ちる。
- registry自体が読み込まれていない場合もその旨を付けて落ちる。

## 残したもの

- `objectArray` の行表示・追加・削除・移動・子Forger（置いておく指示通り）。
- Markdown body特別扱い、情報フィールド表示、visibleWhen、Action、
  レイアウトpatch保存先などホスト責務。
- `options_core.mjs` 側のselect判定（他画面・Composer用）は今回触っていない。

## 検証

- 新規契約テスト
  `components/generic_editor/tests/editor_legacy_branch_contract.test.mjs`
  6/6 pass（旧分岐なし、大声エラー位置、objectArray残置、
  gather変換なし、抽出gatherの型付き値素通し・必須/妥当性拒否）。
- `node --check` editor.js / boolean_box.js 通過。
- boolean_box.js の「旧分岐へ落ちる」コメントを現状（大声エラー）に更新。
- Windows実機は未検証。適用後、オプション設定3タブとForger文書Formが
  開けること、保存できることを確認してほしい。旧select型ViewDefを
  開くと大声エラーになるのが仕様。
