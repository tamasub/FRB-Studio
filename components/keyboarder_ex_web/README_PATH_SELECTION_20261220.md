# Keyboarder Ex — Web版パス探索・選択 v0.1

## 公開契約と責務

既存 `FRBKeyboarderExWeb` に `select()`、物理ファイルシステム用 `filesystemProvider()`、既存の登録JSON探索用 `jsonProvider()` を追加した。利用元は探索開始点・モード・選択意図・コンテキストメニュー可否とデータアクセスAdapterのみを渡す。探索・絞り込み・階層移動・選択・キャンセル・メニュー呼び出し・Popupの生命周期はKeyboarder Exが担当する。

```js
const result = await FRBKeyboarderExWeb.select({
  anchor: button,
  provider,
  mode: 'folder',
  initial: {type: 'Files_Exp_Root'},
  contextMenu: false
});
```

- `mode`: `folder` / `file_and_folder`。後者では両方を選択可能。既存のファイル限定用途には `selectFolders: false`。
- `initial`: 指定なしは `Drives`、明示パスは `{type:'Path',path:'F:/FRB/images'}`、登録ルートは `{type:'Files_Exp_Root'}`。
- `filter`: 既存契約と同じ単一拡張子（例 `*.zip`）。フォルダー探索には適用しない。
- `signal`: AbortSignal（利用元の破棄、再ロード等）。遅延応答による再表示・書き戻しを防止。
- 選択結果は `{kind:'folder'|'file',path}`（物理パスAdapterでは既存保存契約のため `portablePath` も返す）、キャンセルは `null`。
- `↑↓`、`→`、`←`、Enter、0、Escは既存Keyboarder Exの操作を使用。フォルダー確定は「このフォルダーを選択」。物理ファイルの初期パスは親を開きファイルにフォーカスする。無効・アクセス不能な初期パスはドライブ一覧へ戻す。
- Context Menu自身の描画・実装は無変更。右クリック時の呼出・選択対象・表示制御はKeyboarder Ex内部。Web版は開く／選択／パスコピーのみで、削除・移動等は今回の範囲外。
- 新規画面内部はShadow DOMと同じコンポーネントのCSSを使用。既存共通Popupの配置・サイズ調整・表示枠は従来の共通実装を使用。テーマ変数のみ外部から継承。

## 旧利用元との接続

- Generic Editorの旧Downloadsファイル選択ロジックは削除し共通選択へ置換。入力欄と値の書き戻しだけを利用元に残す（Path Selector全体の独立化は次段階）。旧ViewDef、フィルター、ZIPの更新日時降順、ポータブルパス保存を維持。
- Markdown DocumentCommandsのJSONデータソース選択を同じ共通UIへ置換。登録済みJSON探索Adapter／サーバー側のアクセス許可範囲は無変更。
- 物理パス選択のHTTPサービスは認証済みForger文書セッションのみ。ファイル内容の読取り・変更を提供しない。既存のWindowsドライブ取得関数をCLIとして再利用。
- Files ExpルートはLaunchが既存の検証済み登録ルートをForger開始時に渡している経路 `--exp-roots` をそのまま利用。独自ルート設定は作らない。登録変更の反映は文書セッションを閉じて開き直す必要がある（開いたままの即時同期は未実装）。
- Python/Qt版Keyboard Ex（Launch Files / Commander）のGUIは今回変更していない。Web版との物理実装統一・Qtメニューの完全な機能同等化は今回対象外。

## 実機確認

`FRB_Launch/examples/forge/Keyboarder Ex Selection Trial.json` をForgerで開く。実設定への書き込みはなく、安全に試せる。

1. ドライブ開始、フォルダーだけが表示されること、階層移動と「このフォルダーを選択」。
2. Files Exp開始、登録済み実フォルダーの名称／順序、右クリックの共通Context Menu。
3. ファイル・フォルダー両方の選択、現在入力値を起点とする再選択、Esc／外側クリックで値不変。
4. 旧Downloads ZIP選択、最新ZIP優先、ZIP以外のファイルが表示されないこと。
5. 既存Git Commit文書とMarkdownのJSONデータソース選択。
6. 狭いForgerウィンドウ、ダークテーマ、複数タブ、CSSの相互干渉なし。

## 検証

- `node --test components/keyboarder_ex_web/tests/*.test.mjs`：7/7 PASS（実ファイル＋実HTTPホスト＋DOM境界テスト）。
- Option Settings、Data Explorer、Data Aggregationを含むテスト：修正前122/128、修正後129/135。失敗6件は同じ既存失敗（compact controls、古いDOMテスト、ZIP中の日本語ファイル名に関する4件）。
- 既存Launch 3種類の契約チェッカー PASS、試験用Forger文書のcomposeDocument成功。
- 実Chromium実行ファイル・Windows実機がなく、実ブラウザーにおける視覚・CSS隔離・ネイティブドライブ列挙は未検証。今回のセレクター検証はNodeのDOM境界テストに限定。
- インシデント正本は添付ソースに含まれず未更新。

適用：`F:\FRB_Apps` 直下に差分ZIPを上書き展開。削除対象なし。実行中のForger／Launchを再起動して確認する。
