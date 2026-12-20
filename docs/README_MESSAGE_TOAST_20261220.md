# MessageToast 共通通知コンポーネント（2026-12-20）

憲法第25条「通知共通コンポーネント原則」の実装。NumberBox実機でエラーバナーが残り続けた違和感から。

## 変更

- 新規 `components/message_toast/`（js/css/README三点セット＋契約テスト）。
  - 口は1つ: `FRBMessageToast.show(message,{kind,title,duration,sticky})`。kind は info/success/warn/error。
  - 右下スタック、クリック（×でも可）で閉じる。自動消去はエラー6.8秒・その他4.2秒・下限1.2秒（Studio本体トーストの流儀）。sticky は重大・判断を要するものだけ残る。
  - 同じ文面・同じkindの再通知は重ねず表示時間を更新。最大5件。
  - モーダル（子Forger dialog）表示中はスタックを dialog 内へ移す。
  - 見た目はStudio本体トースト寄せ（右下・柔らかい枠・kind色の縁）、フォントは周囲と実測一致（12px/1.35 'Yu Gothic UI'系、タイトル600）。
- `components/generic_editor/editor.js`: `status(text,bad,options)` が共通口へ委譲。warn/error はトースト、それ以外はステータス欄の一時表示で時間で既定文（準備OK／未保存の変更があります／子Forgerは空）へ戻る。「読み込み中…」は状態なので次のstatusまで保持。子Forgerの `.ge-child-status` も同じ `status()` 経由。
- `components/generic_editor/editor.css`: 旧エラーバナー表示（#status.error の全幅赤帯）を廃止。ステータス欄はバッジのまま。
- `components/generic_editor/markdown_assets.mjs`: message_toast の css/js を field / markdown 両資産一覧へ登録（サーバ静的配信の許可リストはこの一覧由来）。
- `tools/option_settings/web/index.html`: 資産読み込み前に出る初期エラーにも効くよう、message_toast を直接読み込み。editor.css/editor.js のバージョン文字列更新（旧CSS保持対策）。
- 憲法第25条は正本JSONへ直接追加済み（このZIPには含めない）。rule_count 25、approved_count 0、未確認・未承認。

## 適用

`F:\FRB_Apps` に上書き → アプリ再起動。削除なし。

## 試し方

試用文書で年齢欄に範囲外を入れる等してエラーを出す。右下にトーストが出て、約6.8秒で自動で消える。クリックで即閉じ。赤バナーはもう居座らない。保存成功などの通常メッセージはステータス欄に出て、時間で既定文へ戻る。

## 検証・未確認

- 契約テスト7件PASS（時間・分類・自動消去・クリック・sticky・重複抑制・フォント・委譲と資産登録）。変更JS全て node --check PASS。
- Windows実機（見た目、自動消去、子Forger dialog内表示、ダークテーマ）は未確認。
- Studio本体トースト（wwwroot/app.js）の置き換えは次の一手。今回は流儀を寄せただけ。
