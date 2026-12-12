"""Small experimental runtime. Paths are token arrays, not full JSONPath."""
from copy import deepcopy


def expand(node, pattern, path=()):
    """Resolve '*' over arrays, and field names over objects, to concrete paths."""
    if not pattern:
        yield path
        return
    token, *rest = pattern
    if token == "*":
        if not isinstance(node, list):
            raise ValueError(f"Expected array at {path}")
        for i, item in enumerate(node):
            yield from expand(item, rest, path + (i,))
    else:
        if not isinstance(node, dict) or token not in node:
            raise ValueError(f"Missing field {token!r} at {path}")
        yield from expand(node[token], rest, path + (token,))


def get(data, path):
    for key in path:
        data = data[key]
    return data


def put(data, path, value):
    if not path:
        return value
    get(data, path[:-1])[path[-1]] = value
    return data


def format_path(path):
    return "$" + "".join(f"[{p}]" if isinstance(p, int) or p == "*" else f".{p}" for p in path)


def resolve(definitions, workflow):
    defs = definitions["definitions"]
    by_id = {d["id"]: d for d in defs}
    if len(by_id) != len(defs):
        raise ValueError("Duplicate definition ID")
    chain = []
    for step in workflow["steps"]:
        d = by_id[step["ref"]]
        allowed = chain[-1][0]["next"] if chain else definitions["roots"]
        if d["id"] not in allowed:
            raise ValueError(f"Invalid next step: {d['id']}")
        chain.append((d, step.get("params", {})))
    return chain


def render(chain):
    parts = []
    for d, params in chain:
        name = d["name"]
        if "from" in params and "to" in params:
            name += f"({params['from']} → {params['to']})"
        parts.append(name)
    return ".".join(parts)


def execute(definitions, workflow, executors):
    chain = resolve(definitions, workflow)
    data = baseline = None
    selection = None
    trace, results = [], []
    for d, params in chain:
        event = {"step": d["name"], "kind": d["kind"], "label": render([(d, params)])}
        trace.append(event)
        if d["kind"] == "namespace":
            continue
        if d["kind"] == "selector":
            selection = d["path"]
            event["path"] = format_path(selection)
            continue
        fn = executors[d["executor"]]
        event.update(mode=d["mode"], executor=d["executor"], result_mode=d["result"], calls=[])
        if d["mode"] == "once" and d["result"] == "source":
            data = deepcopy(fn(None, deepcopy(params)))
            baseline = deepcopy(data)
            selection = None
            event["calls"].append({"action": "source", "count": len(data)})
            continue
        if d["mode"] != "foreach" or data is None:
            raise ValueError("Unsupported execution mode or missing source")
        pattern = selection if d["target"] == "selection" else d["target"]
        if pattern is None:
            raise ValueError("No selection")
        event["path"] = format_path(pattern)
        # Freeze concrete paths before executing. This prototype only replaces values.
        paths = list(expand(data, pattern))
        event["targets"] = len(paths)
        for path in paths:
            value = get(data, path)
            if d.get("changed_only") and value == get(baseline, path):
                call = {"path": format_path(path), "action": "skip"}
                if isinstance(value, dict) and "id" in value:
                    call["id"] = value["id"]
                event["calls"].append(call)
                continue
            result = fn(deepcopy(value), deepcopy(params))
            call = {"path": format_path(path), "action": d["result"]}
            if d["result"] == "write_back":
                call.update(before=deepcopy(value), after=deepcopy(result), changed=value != result)
                data = put(data, path, result)
            elif d["result"] == "collect":
                results.append(deepcopy(result))
                call.update(result=deepcopy(result))
            else:
                raise ValueError("Unsupported result mode")
            event["calls"].append(call)
    return {"view": render(chain), "before": baseline, "after": data, "results": results, "trace": trace}
