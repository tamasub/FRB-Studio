# CLI adapter for the Generic Editor loopback host. Reuse the existing read-only contract.
import json, sys
from pathlib import Path
from local_host import read_table
if __name__ == '__main__':
    sys.stdout.buffer.write(json.dumps(read_table(Path(sys.argv[1]), 'files'), ensure_ascii=False, allow_nan=False).encode('utf-8'))
