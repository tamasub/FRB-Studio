"""Graph data contract, independent of SQL and any host UI."""
import math

def configure(payload, definition):
    graph=payload['graph']; columns=payload['columns']; rows=payload['rows']
    if set(graph)!={'type','x','y','title'} or graph['type'] not in ('line','bar') or graph['x'] not in columns or not isinstance(graph['y'],list) or not graph['y'] or len(set(graph['y']))!=len(graph['y']) or graph['x'] in graph['y'] or not set(graph['y'])<=set(columns) or not isinstance(graph['title'],str):
        raise ValueError('グラフ定義の契約違反')
    for row in rows:
        for key in graph['y']:
            v=row[key]
            if v is not None and (type(v) not in (int,float) or not math.isfinite(v)):
                raise ValueError('Y軸は数値項目を指定してください: '+key)
    return payload

def display(payload, definition):
    return payload
