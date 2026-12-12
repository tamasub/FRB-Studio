"""A read-only projection of one record. Runtime owns the article loop."""
from ..engine.runtime import expand, get


def display_row(article, params):
    row = []
    for column in params['columns']:
        values = [get(article, p) for p in expand(article, column['path'])]
        row.append(values if column['multiple'] else values[0])
    return row
