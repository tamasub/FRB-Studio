# FRB Logos Console — Launch 接続 v0.1（2026-12-12）

## Context / Orientation

FRB Logos Lab の業務記述・Runtimeを、FRB Studio Family の新しい `container/logos` に接続する。コンテナは既存の FRB わがままリストセットを組み合わせ、Launchは起動とウィンドウのライフサイクルだけを担当する。旧 Lab は変更・削除しない。Forgerへの埋め込みや汎用コンテナ基底クラスは作らない。

## 適用・起動

差分ZIPを `F:\FRB_Apps` 直下に展開（`FRB_Launch` と `FRB_Studio` が並ぶ場所）。Launchを完全終了し、開発版の `_★run_windows.bat` または既存のビルド手順で再ビルドしたEXEを起動する。トレイアイコン右クリック → FRB Logos Console → サンプルデータ / Qiita実データ（読み取り専用）。サンプルを先に確認する。

- コマンド入力に `ブログ.Qiita.全記事.タグ.一覧表示(タイトル,タグ)` がセットされる。Enterで実行、結果が履歴として追加される。↑↓で入力履歴。
- `ブログ.Qiita.全記事.一覧表示(記事ID,タイトル,タグ)` も実行できる。
- 検索欄に `タグ=ESP32` を入力しEnter。Σで集計、集計結果から素データへの深掘り。検索・集計は取得時点の表示データだけを扱う。
- 実データモードは既存ブログ投稿のQiita CLI既定認証情報を読み取る（UserConfig/blog_publish.json → config → defaults、認証情報の既定は ~/.config/qiita-cli/credentials.json）。環境変数による上書きは行わない。読取権限が必要。認証情報をUIやログへ渡さない。実際の記事のタイトル等（限定共有記事を含み得る）が画面に出る。
- サンプルと実データは別ウィンドウ。同じモードを再起動すると既存ウィンドウにフォーカス。閉じるとそのHTTPホストを停止。Launch終了時も閉じる。処理中の読取リクエスト自体の即時キャンセルは未実装。

## Restrictions / Accountability

- Runtime、LogosDef、一覧表示処理をLabから引き継ぎ、Python相対importへ変更。Launch側で文法やデータ処理を実装しない。
- 表は `FRBWagamamaListSet.ListSet` の実物を `mountArray` で利用。共通SmartSearch、Aggregation、ValueFormatter、ExplorerViewDefを直接参照し、共有コンポーネントのソースは複製・変更しない。
- 既存の結果JSONではタグは配列のまま。初版ではView境界のみカンマ区切り文字列へ変換し、記事単位で検索・集計する。個々のタグを別々の集計軸としてカウントする機能ではない。
- 読み取りのみ。更新命令や未定義命令はデータ取得前に拒否。ローカルHTTPは127.0.0.1の空きポートとランダムなセッションパス、Host/Origin制限、静的資材の許可リストを使用。外部サイトへのナビゲーションを許可しない。実行結果のHTTP応答に記事本文を含めない。
- 共通の列幅/表示形式はLaunch既存のSystem定義を利用。個別の幅・書式調整はセッション内のみ。検索・集計定義の永続保存は未接続のため＋/▼を無効。作業履歴もセッション内のみ。挿入/コピー先の設計は未実施。
- 開発版のみ。配布用パッケージへの収録・Windows実機・Qt描画・PyInstaller再ビルド・実Qiita APIは未検証。AI引継ぎZIPにはcontainerを収録するよう変更した。

## Test / Expected

実行した検証（Linux）：

```text
python -m unittest logos.test_console -v  # FRB_Studio/container を PYTHONPATH に設定: 6 PASS
python FRB_Launch/tests/test_logos_launch_20261212.py -v  # 3 PASS
python FRB_Studio/container/logos/test_ui_smoke.py  # PASS
```

ブラウザの直接loopbackアクセスは検証環境のポリシーで拒否されたため、Chromiumへ実資材を読み込み、実HTTP APIはPython経由で接続した。検索、件数集計、一覧へ戻る、2回の独立した結果表示、履歴を確認。これはQt WebEngineやCSPを含む完全なブラウザHTTP統合の検証ではない。Launchの共通責務・ダイアログ・コンテキストメニュー静的チェックは各PASS。Windowsでまずサンプルを確認すること。
