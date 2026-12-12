"""Individual operations: no knowledge of Logos or loop control."""
import json
from pathlib import Path


def get_articles(value, params):
    # Local fixture only. No HTTP or credentials.
    return json.loads((Path(__file__).resolve().parents[1] / "fixtures" / "articles.json").read_text(encoding="utf-8"))


def replace_value(value, params):
    return params["to"] if value == params["from"] else value


def update_article(article, params):
    # One article per call. Deliberately no external side effect.
    return {"id": article["id"], "status": "SIMULATED", "tags": article["tags"]}


EXECUTORS = {
    "get_articles": get_articles,
    "replace_value": replace_value,
    "update_article": update_article,
}
