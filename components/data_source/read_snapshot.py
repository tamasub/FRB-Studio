# Read-only CLI for the loopback host. No arbitrary SQL input.
import json, sys
from pathlib import Path
from local_host import read_table, list_tables
if __name__ == '__main__':
    db=Path(sys.argv[1])
    result=read_table(db,'files') if len(sys.argv)==2 else list_tables(db) if sys.argv[2]=='tables' else read_table(db,sys.argv[3],generic=True) if sys.argv[2]=='rows' and len(sys.argv)==4 else None
    if result is None: raise ValueError('Unknown operation')
    sys.stdout.buffer.write(json.dumps(result,ensure_ascii=False,allow_nan=False).encode('utf-8'))
