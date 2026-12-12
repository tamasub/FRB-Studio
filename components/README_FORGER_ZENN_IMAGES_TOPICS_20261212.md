# Forger: topics / Zenn画像 / 画像収録デフォルト (2026-12-12)

- `topics` を既存の `tags` と同じタグUIで編集する。YAMLのフロー配列および単純なブロック配列に対応する。
- 通常文書は画像貼り付け時に未設定の `image_root` と `image_storage_mode` を設定する。標準設定では `%images_Root_FRB_Images%` と `hash`。既存の明示設定と旧来の storage ID による folder モードは維持する。
- `FRB_Launch/config/forger_image_roots.json` の `variables.zenn_articles_root` で Zenn 記事フォルダーを定義する（初期値 `F:/FRB/articles`）。User設定に同名変数がない場合はSystem設定を継承する。環境変数 `FRB_ZENN_ARTICLES_ROOT` で上書き可。空文字で無効化。
- 対象は指定フォルダー直下の `.md`。`/images/...` は記事フォルダーと同階層の `images` に解決する。貼り付けはそのルートにハッシュで保存し、`![画像](/images/aa/bb/<hash>.png)` を生成する。Zenn記事には不要な独自の画像プロパティを自動追加しない。既存プロパティは削除しない。
- Zennの画像パスはサーバーで文書の実パスと設定を基に解決し、画像ルート外へのアクセスを拒否する。通常の画像アクセス方式は維持する。

## 検証

- Node: `node --test tests/option_settings/forger_image_storage.test.mjs tests/option_settings/options_server.test.mjs` (FRB_Studioから実行): 6件 PASS。
- 新規 Playwright smoke: `components/generic_editor/tests/forger_zenn_images_topics_20261212_smoke.py`。この環境ではブラウザ試験がタイムアウトしたため、タグUIのクリック操作および画像貼り付けの画面確認、Windows実環境での確認は未完了。
