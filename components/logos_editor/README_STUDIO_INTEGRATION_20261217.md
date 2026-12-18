# FRB Studio — Logos Editor 接続 v0.1
2026-12-17 / 基準: FRB_Apps_AI_components_20261217_203903_012933.zip

## 責務・境界
- StudioのViewDef Field Control Registryへ `logos-editor` を登録。明示指定 `"type":"text","editor":"logos-editor"` と `"type":"logos-editor"` の両方を受け付ける。
- FRBLogosEditorをそのままmount。共通の補完、能力ツリー、入力欄を再利用する。Studioの値の正本は既存data-field付きinputであり、F12・保存・コピー/ペーストの既存経路へ接続する。Editorは業務処理を実行しない。
- NativeShellの共有コンポーネント限定の資材マッピングを追加。wwwrootへコンポーネントを複製しない。要求のないViewDefは資材を読まない。通常のField Controlは既存の経路で動作する。
- 入力欄・候補選択のEnterはEditorが所有する。F12はStudioが所有する。再描画・閉じる時にEditorのリスナーとポップアップを破棄する。
- Studioは履歴Storeを指定しない（＋・▼は無効）。候補カタログは任意の `edit.logosCatalog` で注入できる。添付ViewDefのCatalogは接続確認専用の見本であり、関連項目用語彙ではない。実行/CV変換/Constraint Resolution/テスト生成・期待値生成は次段階。
- 既存単項目定義、関連項目定義、既存CV実行経路、Logos Consoleの画面と実行処理は変更しない。削除対象なし。

## 適用と実機確認
1. 差分ZIPを既存のFRB_Apps直下へ上書き展開（FRB_Studio等と同じ階層）。既存ファイルの削除なし。
2. FRB_Studioの `cmd_compile_NativeShell.bat` でNativeShellを再ビルドし、Studioを完全終了して再起動。
3. Studioで `FRB_Studio/fielddefs/samples/logos_editor_studio_smoke_v0_1.json` を開く。対応ViewDefは `defs/fielddefs/logos_editor_studio_smoke_view_def_v0_1.json`。
4. 行Aの詳細を開き、Logos欄の記述を変更。Ctrl+Spaceまたは右クリックで補完、？で能力ツリーを確認。Enterによって実行やF12相当の反映が起きないことを確認。
5. 別のLogos欄、読取専用欄、通常テキスト欄の動作を確認。F12で反映、保存、再読込。F7/F8で行を移動し入力値やポップアップが混ざらないことを確認。
6. 既存のFFT項目定義JSONを読み込み、従来の単項目・関連項目画面が変更されていないことを確認。Consoleの補完・履歴・実行操作も既存操作で確認。

## 自動検証と残課題
- Nodeテスト 39件PASS（共有Logos Editor契約、Studio Field Control接続、キーボードポリシー16シナリオ、既存Cross Field Definition、Change Core）。
- ViewDef JSON Schema検証PASS。変更JS構文確認、ZIP整合性確認。
- 接続テストはDOM/共有Editorポートをモックしたもので、NativeShellのコンパイル、Windows WebView2での起動・描画・IME、F12/保存のE2E、実Consoleの実機は未確認。非NativeShellのWeb配信ではcomponents/配下の同じ正本資材を配信する必要があり未確認。
- 新しいExecutorなし。既存実装のコピーなし。旧経路は単項目/従来関連項目のために維持する。実機の確認・人間承認待ち。
- incident_file/phaseの指定なし。インシデントJSONは推測して変更せず、この記録に残す。
- 今回変更した製品ファイルの物理行（JS/C#/HTML/CSS、JSON・テスト・README除外）: 6625 → 6764 行（+139行）。全FRB有効Stepは未計測。
