"""Definition-only Logos work document. Loading never evaluates commands."""
import json
from pathlib import Path


def load_document(path):
    path = Path(path)
    if path.stat().st_size > 1024 * 1024:
        raise ValueError('Logos文書が大きすぎます')
    data = json.loads(path.read_text(encoding='utf-8-sig'))
    if not isinstance(data, dict) or data.get('type') != 'logos' or data.get('version') != '0.1':
        raise ValueError('未対応のLogos文書形式です')
    title, blocks = data.get('title'), data.get('blocks')
    if not isinstance(title, str) or not title.strip() or len(title) > 200:
        raise ValueError('Logos文書のタイトルが不正です')
    if not isinstance(blocks, list) or len(blocks) > 100:
        raise ValueError('Logos文書のブロック定義が不正です')
    result = []
    for block in blocks:
        command = block.get('command') if isinstance(block, dict) else None
        if not isinstance(command, str) or not command.strip() or len(command) > 2000 or any(c in command for c in '\r\n\x00'):
            raise ValueError('Logos文書のコマンド定義が不正です')
        result.append({'command': command.strip()})
    return {'type': 'logos', 'version': '0.1', 'title': title.strip(), 'blocks': result}
