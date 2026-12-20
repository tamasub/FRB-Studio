# Layout Manager 改行が次の行へ落ちない修正（2026-12-20）

## 症状
Shift+Enterで次の項目との間隔は変わるが、次の行へ落ちない。

## 実測した原因
headless Chromium実DOM（幅900pxのflow、220px項目×3、先頭にbreak_after）:
- 旧CSS `margin-right:auto`: 次項目は同行のまま x=448。auto marginは
  flexの行分割の後に配分されるため、行は割れず間隔だけが広がる。

## 修正（配置管理機構のみ、汎用）
- `margin-right:auto` を廃止。break_afterの項目の直後に
  `flex:0 0 100%;height:0` の改行スペーサー（`.frb-layout-break`）を
  配置管理機構が挿入/除去する。100%幅は誰とも同行できないので
  次項目が確実に次の行へ落ちる。解除でスペーサーを除去し同行に戻る。
- スペーサーはレイアウトflow内でのみ挿入（Markdownウィジェット等の
  ホストDOMは触らない）。冪等（再refreshで二重にならない）。
- 保存形式（break_after）は不変。boolean toggle直修正38x22・承認済み資産・
  Trial文書は含めていない。

## 検証
- 実DOMハーネス: 改行なし b.x=232,y=0 → break後 b.x=0,y=50（次行）→
  解除で b.x=232,y=0 に復帰、再設定でもスペーサー1個。
- 契約テスト20/20 PASS、node --check PASS。
- Windows実機未確認: Trial文書でShift+Enter改行/解除、保存→再読込の再現。
  旧表示のままならWebView側の旧JS/CSSキャッシュを疑うこと。

## 適用
F:\FRB_Apps に上書き→アプリ再起動。削除なし。
