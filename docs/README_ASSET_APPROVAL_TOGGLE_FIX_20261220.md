# 資産承認トグル修正 2026-12-20

## 症状
- トグルONで approve.py 異常終了: ValueError: Result JSON の property_updates は文字列プロパティの辞書です（資産への承認書き込み自体は成功していた）
- トグルON・「承認済み」表示なのに赤字「未承認」が残る
- 実行確認ダイアログが出る（tamasub要望: なくしてほしい）

## 原因と修正
1. property_updates に真偽値 approved を入れていた。Result JSON契約は
   文字列プロパティの辞書のみ（qiita.publish の qiita_id と同じ）。
   approved は文書トグル自体が記録するので返却から外し、
   approved_by / approved_at（文字列）のみ返す。result() でも検証。
2. トグルを倒しても状態ラベルが更新されなかった。flip時にラベルを
   同期し、runAction の結果コールバック（editor.js が finishAction で
   呼ぶ）で失敗時はトグル・ラベル・文書値を資産側状態へ戻す。
3. 確認ダイアログは forge_action_host が常に出していた。登録済み
   action の registry entry に confirm:false がある場合だけ確認を
   省略する汎用形にした。文書側フラグでは省略できない（任意コードを
   確認なしにできない）。asset.approve は confirm:false、
   show_progress/show_completion も false（トーストのみ）。

## 承認済み資産について
承認書き込みは成功済みのため、このZIPは資産・承認文書を含まない。
承認済みを未承認に戻すことはしない。再読み込みでトグルON・承認済み
表示に揃うはず。

## 検証
- 契約テスト8/8 PASS（Result形式・状態同期・確認なし含む）
- approve.py スモーク: property_updates が全て文字列
- node --check / py_compile PASS
- Windows実機未確認: トグルON/OFFで確認ダイアログが出ないこと、
  状態表示の一致、失敗時の戻り。
