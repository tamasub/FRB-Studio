# FRB Choice Combo — 2026-12-13

## 責務と正本
候補表示・絞り込み（50件上限は絞り込み後）・単一/複数選択・チェック状態・操作・選択確定/取消・見た目をこのディレクトリのJS/CSSに閉じる。検索式の構文・候補生成・検索式への反映・保存は `StudioSmartSearchEditor` の責務。単独利用は `FRBChoiceCombo.setupChoices` または `setup`。検索式の永続化は既存経路を維持し、選択値は再オープン時に公開契約から渡す。独自の選択保存機構は追加しない。

Studio NativeShell は wwwroot だけをWebView2の仮想ホストに割り当てるため、正本は `FRB_Studio/wwwroot/js/components/choice_combo` に配置する。C#の変更や別コピーを作らない。Python側のHTTPホストも同じ正本を配信する。

```js
const combo = FRBChoiceCombo.setupChoices({
  input: anchor, section: container,
  getChoices: () => ['A', 'B', 'C'],
  multiple: true,
  getSelectedValues: () => ['A'],
  onChoose: values => apply(values),
  onCancel: () => anchor.focus()
});
combo.showChoices();
// 画面を破棄する際は combo.destroy()
```

`setup({input,section,popupId,onCancel})` は `open({items,multiple,selectedValues,multipleActive,filter,focusFilter,onChoose,onApply,...})` / `close()` / `isOpen()` / `destroy()` を公開する。候補は `{label,value,selectionValue?,detail?,copyValue?,deletable?}`。配置・密度・最大幅は内部判断であり公開設定ではない。旧 `layout` / `density` / `maxWidth` は互換入力として無視する。`multiple` の既定は false。不正な multiple は拒否。単独の複数選択では Enter / Tab / → が配列を確定する。検索補完の既存の「未チェックの候補をEnterで単一挿入」を維持するため、検索アダプターのみ `multipleActive:false` を指定できる。Space / Ctrl+Spaceでトグル、Shift+Spaceは文字入力。Escは確定せず閉じる。チェックボックス/行クリックは同じ操作。

履歴削除ボタンと右クリックコピーは既存のKeyboarderExWeb / ContextMenu / PopupUIを再利用。これらの機能を利用しないコンボでは依存不要。CSSのホスト側候補表示ルールを削除し、検索コンテナの外枠レイアウトだけ残す。任意の外部CSSによる強制上書きを防ぐShadow DOMまでは今回採用していない。

## 検証
`python wwwroot/js/components/choice_combo/tests/choice_combo_smoke.py` （CHROMIUM_PATHを任意指定）。`components/data_explorer/tests/multi_value_search_smoke.py` で検索式/保存済み検索復元、LogosのHTTP画面回帰、Forgerのプロパティコンボ回帰も確認。実機WebView2/Qtは未確認。

### 今回の検証結果
- 独立コンボ、Studio CSS、Explorer CSSの3環境で同一公開契約のチェック寸法14×14px・表示・左寄せ・操作が一致。
- 検索/集計構文テスト12 PASS。検索式保存/再編集、Logos検索結果の複数チェック・2行絞り込み・復元、Logosコマンド候補/履歴削除、Forgerプロパティ、宝箱/ちょい掘り、Gridコピーの回帰を確認。
- Studio旧静的テスト2ファイル：13 PASS / 2 FAIL。責務移動に伴う静的参照を更新。残り2件（候補なし時の値文脈・旧演算子補完期待）は変更前にも再現。
- Explorerの `search_help_navigation_smoke.py`（presence検索）と `aggregation_explorer_smoke.py`（候補操作の絞り込み86件期待）は今回の未変更ZIPでも同じ箇所で失敗。未解決として残す。
- Studio index.html/styles.cssと静的テストの元は直前の完全版 FRBStudio_App20261213_200426(1).zip。最新AI components ZIPにはこれらが含まれていない。共有SmartSearchEditorの元ファイルは両ZIPで一致を確認。完全版側の上書き以降に個別改修がある場合は差分を確認すること。
- 実機Windows未確認。今回変更していないGrid列幅永続化の残課題は別途。インシデントの正本データは今回のAI components ZIPに含まれていないため、登録済みとは扱わない。


## 第37条 是正（2026-12-13）— 配置判断のカプセル化

- Comboは通常の文書フローに配置しない。独立した固定位置レイヤーを開いている間だけ生成先（開いているdialog、またはdocument.body）に接続する。既存の候補表示を開く際、利用元のクラスやレイアウトを変更しない。
- 入力の座標・ビューポートの実測値に基づき、幅・上下の空き・最大高さ・密度を内部で解決する。通常の最大幅480px、最大高さ350pxを部品標準とする。上方向／下方向のいずれも十分な空きがない場合は、ビューポート内に重ねて表示する。極端に小さい場合はパネル全体もスクロール可能にする。インラインへの切替はしない。
- 表示中のリサイズ・スクロール・アンカー移動に追従し、候補のキーボード移動は候補リスト内のスクロールだけを変更する。閉じる際はレイヤー・追跡処理を解除する。
- SmartSearchEditor、DataExplorer、Logosの配置・密度・幅指定を除去。Explorer側のpopup-open時のレイアウトCSSも除去。呼び出し元から旧設定を指定しても基本表示を変えない。
- 検証: `python wwwroot/js/components/choice_combo/tests/choice_combo_placement_smoke.py`。通常・dialog、旧inline/compact/maxWidth指定、320×210への表示中リサイズ、画面右下端、候補スクロール／選択、背後のGrid位置・寸法維持を確認。既存 `choice_combo_smoke.py` の独立・Studio CSS・Explorer CSS、`multi_value_search_smoke.py`、`common_explorer_layout_smoke.py`、Logos `test_ui_smoke.py` / `test_completion_smoke.py`、Forger `forger_production_20261205_smoke.py`、Markdown `json_explorer_smoke.py` がPASS。Studio CSSは直前返却版を検証用に使用し、今回のZIPには含めない。
- `data_explorer_smoke.py` は現行複数選択仕様に合わせ確定操作を明示した上で、10,476行の検索と候補選択までPASS。その後の列選択数の期待値は改修前ソースでも同じ失敗を確認。今回の責務外として残す。オーバーレイに隠れた背後の操作は、必要に応じEscで候補を閉じてから行う（インライン表示へ戻すことはしない）。
- Windows実機Qt/WebView2、画面全体が物理的に操作不能な寸法、任意の外部CSSによる意図的な強制上書きは未保証。既存利用元CSSの干渉は上記テストで確認。インシデント正本は添付に含まれないため未登録。
