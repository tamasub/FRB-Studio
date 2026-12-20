# エラーバナーフォント修正・再診断（2026-12-20）

実機指摘: 前回修正後もエラーバナーのフォントが変わらない。

診断:
- PC現行 editor.css には前回修正（#status.error に Yu Gothic UI 明示）が入っていた。
- ヘッドレスChromiumで実CSS（editor.css＋markdown系CSS）を当てて計測:
  バナー・ラベル・入力欄とも computed font-family は
  "Yu Gothic UI","Segoe UI",Meiryo,sans-serif で一致。詳細度で負ける指定は無かった。
- 残る差は太さ: バナー400、ラベル600。細い赤文字が別フォントに見える要因。
- あわせて、文書の再読み込みではページ自体は再読み込みされず、
  WebViewが旧CSSを保持し続ける可能性がある（サーバは no-store だがページ保持は別）。

修正:
- #status.error / .ge-child-status.error を font:600 12px/1.35 ... !important にし、
  ラベルと同じ太さ・書体に固定。
- body にも font を明示（:root 継承任せをやめる）。
- index.html の editor.css / editor.js 参照に ?v= を付け、WebViewの旧CSS保持を断つ。

適用: F:\FRB_Apps に上書き→アプリ再起動（文書の再読み込みだけではページが変わらない）。
検証: ヘッドレス計測でバナー=ラベル（600・同一family・12px・行高16.2px）を確認。
Windows実機の見え方は未確認。
