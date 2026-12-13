"""User-owned command history; atomic update, never executes a stored command."""
import json
from pathlib import Path
from threading import RLock
import os
import tempfile

_LOCK = RLock()

class CommandHistory:
    def __init__(self, path=None):
        self.path = Path(path) if path is not None else None
        self.memory = {'history': [], 'favorites': []}

    def read(self):
        with _LOCK:
            data = json.loads(self.path.read_text(encoding='utf-8-sig')) if self.path and self.path.exists() else self.memory
            if not isinstance(data, dict) or any(not isinstance(data.get(k), list) or any(not isinstance(v,str) for v in data[k]) for k in self.memory):
                raise ValueError('Logos履歴の形式が不正です')
            return {k:list(data[k]) for k in self.memory}

    def add(self, kind, command):
        if kind not in self.memory or not isinstance(command,str) or not command.strip() or len(command)>2000 or any(c in command for c in '\r\n\x00'):
            raise ValueError('履歴の入力が不正です')
        command=command.strip()
        with _LOCK:
            data=self.read()
            data[kind]=([command]+[v for v in data[kind] if v!=command])[:200]
            return self._write(data)

    def delete(self, command):
        if not isinstance(command,str) or not command.strip() or len(command)>2000 or any(c in command for c in '\r\n\x00'):
            raise ValueError('履歴の入力が不正です')
        with _LOCK:
            data=self.read()
            # The UI combines favorites and history into one row per command.
            for kind in data:
                data[kind]=[v for v in data[kind] if v!=command.strip()]
            return self._write(data)

    def _write(self,data):
        if self.path is not None:
            self.path.parent.mkdir(parents=True,exist_ok=True)
            fd,tmp=tempfile.mkstemp(dir=self.path.parent,prefix='.logos-history-')
            try:
                with os.fdopen(fd,'w',encoding='utf8') as f: json.dump(data,f,ensure_ascii=False,indent=2)
                os.replace(tmp,self.path)
            finally:
                if os.path.exists(tmp): os.unlink(tmp)
        self.memory=data
        return data
