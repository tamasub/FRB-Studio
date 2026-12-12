"""Reusable file operations and side-effect-free Git intent constructors."""


def files(folder, filters):
    return [p for p in folder.iterdir() if p.is_file() and
            (not filters or p.suffix.casefold()=='.'+filters['拡張子'])]


def latest(files, _):
    if not files:
        raise ValueError('条件に合うファイルがありません')
    return min(files, key=lambda p: (-p.stat().st_mtime_ns, p.name.casefold(), p.name))


def name(file, _):
    return file.name


def repositories_intent(_, repositories):
    return {'repositories': repositories}


def comment(intent, text):
    if not text.strip() or any(c in text for c in '\r\n\x00'):
        raise ValueError('コミットコメントが不正です')
    return {**intent,'message':text}


EXECUTORS={'files':files,'latest':latest,'name':name,'commit_intent':repositories_intent,
           'push_intent':repositories_intent,'status_intent':repositories_intent,'comment':comment}
