# Markdown Core — Draft
Markdown Editorのインライン構文認識・フェンス認識・水平線認識を共有し、安全なDOM表示も提供する。CodeMirror、Table Editor、ViewDef、永続化に依存しない。`FRBMarkdownCore.render(value,{readOnly,onChange})` はDOMノードを返す。任意HTMLは実行せず、リンクは安全な絶対HTTP(S) URLのみCtrl＋クリック用の属性を付与する。遷移の実行はMarkdown Editorとネイティブホストが担当し、通常クリックでは遷移しない。チェックリストの操作は変更後の原文を `onChange` に通知する。完全なCommonMarkパーサーではない。単体の契約・テストは今後強化し、現段階は両実験HTMLと既存回帰テストで検証する。
