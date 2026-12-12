"""Qiita adapters. Runtime still controls the article and tag loops."""
import json
from copy import deepcopy
from urllib.request import Request, build_opener, HTTPRedirectHandler
from urllib.error import HTTPError, URLError
from urllib.parse import quote
from .operations import replace_value


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None  # never forward the credential to another URL


class QiitaAPI:
    def __init__(self, token):
        self.token = token
        self.opener = build_opener(NoRedirect())

    def request(self, method, path, payload=None):
        data = None if payload is None else json.dumps(payload, ensure_ascii=False).encode('utf-8')
        req = Request('https://qiita.com/api/v2/' + path, data=data, method=method,
                      headers={'Authorization': 'Bearer ' + self.token,
                               'Content-Type': 'application/json', 'Accept': 'application/json'})
        try:
            with self.opener.open(req, timeout=30) as res:
                return json.load(res), res.headers
        except HTTPError as exc:
            raise RuntimeError(f'Qiita HTTP {exc.code} ({method})') from None
        except (URLError, TimeoutError, OSError, ValueError):
            raise RuntimeError(f'Qiita通信・応答エラー ({method})') from None

    def articles(self):
        rows, ids = [], set()
        for page in range(1, 101):
            batch, headers = self.request('GET', f'authenticated_user/items?page={page}&per_page=100')
            if not isinstance(batch, list):
                raise ValueError('記事一覧の形式が不正')
            for article in batch:
                if article['id'] in ids:
                    raise ValueError('ページ間で記事IDが重複。再実行してください')
                ids.add(article['id'])
                rows.append(article)
            if len(batch) < 100 or ('Link' in headers and 'rel="next"' not in headers['Link']):
                total = headers.get('Total-Count')
                if total is not None and int(total) != len(rows):
                    raise ValueError('取得件数が総件数と不一致。再実行してください')
                return rows
        raise ValueError('ページ上限に到達。安全のため中止')


FIELDS = ('title', 'body', 'private', 'slide', 'organization_url_name', 'tags')


def payload(article):
    return {key: deepcopy(article[key]) for key in FIELDS}


def guard(before, after):
    if any(before[k] != after[k] for k in FIELDS if k != 'tags'):
        return 'タグ以外の変更を検出'
    expected = deepcopy(before['tags'])
    for tag in expected:
        if tag['name'] == 'FRB':
            tag['name'] = 'FRB研究所'
    if expected != after['tags']:
        return '今回許可したタグ置換以外の変更を検出'
    names = [tag['name'].casefold() for tag in expected]
    if len(names) != len(set(names)):
        return '置換後のタグ名が重複（手動確認）'
    if before.get('posting_campaign_uuid') or before.get('advent_calendar_items'):
        return 'キャンペーン・アドベントカレンダー関連の記事（手動確認）'
    return None


def comparable(article):
    return (payload(article), article.get('updated_at'), article.get('posting_campaign_uuid'),
            article.get('advent_calendar_items'))


class QiitaOperations:
    def __init__(self, api, articles, user_id, journal=lambda result: None):
        self.api = api
        self.articles = deepcopy(articles)
        self.baseline = {a['id']: a for a in self.articles}
        self.user_id = user_id
        self.journal = journal
        self.apply = False
        self.limit = None
        self.attempts = 0
        self.blocked = False

    def get_articles(self, value, params):
        return deepcopy(self.articles)

    def update_article(self, article, params):
        item_id = article['id']
        before = self.baseline[item_id]
        reason = guard(before, article)
        status = 'SKIPPED' if reason else 'PLANNED'
        if not reason and self.apply:
            if self.blocked or (self.limit is not None and self.attempts >= self.limit):
                status, reason = 'NOT_RUN', '停止または実行上限'
            else:
                self.attempts += 1
                status, reason = self.update_one(before, article)
        result = {'id': item_id, 'title': article['title'], 'status': status,
                  'before_tags': before['tags'], 'tags': article['tags']}
        if reason:
            result['reason'] = reason
        if self.apply:
            self.journal(result)
        return result

    def update_one(self, before, after):
        path = 'items/' + quote(before['id'], safe='')
        sent = False
        try:
            current, _ = self.api.request('GET', path)
            if current['user']['id'] != self.user_id or comparable(current) != comparable(before):
                return 'SKIPPED', '取得後に記事が変化、または所有者不一致'
            self.journal({'id': before['id'], 'status': 'PATCH_START'})
            sent = True
            self.api.request('PATCH', path, payload(after))
            actual, _ = self.api.request('GET', path)
            if payload(actual) != payload(after) or actual.get('posting_campaign_uuid') != before.get('posting_campaign_uuid') or actual.get('advent_calendar_items') != before.get('advent_calendar_items'):
                self.blocked = True
                return 'UNVERIFIED', '再取得結果が期待値と不一致。以降停止'
            return 'UPDATED', None
        except (RuntimeError, KeyError, TypeError, ValueError):
            self.blocked = True
            return ('UNVERIFIED' if sent else 'ERROR'), 'API・応答エラー。以降停止。Qiitaを確認してください'

    def executors(self):
        return {'get_articles': self.get_articles, 'replace_value': replace_value,
                'update_article': self.update_article}
